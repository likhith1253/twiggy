from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import api, groups, orders
from app.accounts import issue_token
from app.db import Rule, tx
from app.main import refuse

DOSA = "D0001"  # R001, ₹343, veg, not Jain, no allergens
CHICKEN = "D0002"  # R001, ₹286, nonveg
UPMA = "D0003"  # R001, ₹343, tree nuts and gluten
app = FastAPI(exception_handlers={Rule: refuse})
app.include_router(api.router)
app.include_router(groups.router)
public = TestClient(app)


@pytest.fixture
def party(make):
    """A host with a dosa in the cart, their browser, and an open group."""

    def new(**user):
        host = make(kind="session", **user)
        with tx() as conn:
            conn.execute("UPDATE users SET name = 'Asha Rao' WHERE id = %s", (host.id,))
            secret, _ = issue_token(conn, host.id, label="t", kind="session", permission="auto")
        orders.add_to_cart(host, DOSA)
        web = TestClient(app, cookies={api.COOKIE: secret})
        return host, web, web.post("/api/groups").json()["code"]

    return new


def join(code, name="Ravi", diet="nonveg", allergens=()):
    body = {"name": name, "diet": diet, "allergens": list(allergens)}
    r = public.post(f"/api/groups/{code}/join", json=body)
    assert r.status_code == 200, r.text
    return {"X-Member-Token": r.json()["member_token"]}


def add(code, who, dish_id, quantity=1, mode="add", **extra):
    body = {"dish_id": dish_id, "quantity": quantity, "mode": mode, **extra}
    return public.post(f"/api/groups/{code}/items", json=body, headers=who)


def test_allergy_blocks_only_that_members_dish(party):
    _, _, code = party()
    ravi, mia = join(code, "Ravi", allergens=["cashew"]), join(code, "Mia")
    refused = add(code, ravi, UPMA)
    assert (refused.status_code, refused.json()["code"]) == (409, "NOT_SAFE")
    assert add(code, mia, UPMA).status_code == 200
    menus = [
        {
            d["id"]: d["blocked"]
            for d in public.get(f"/api/groups/{code}/menu", headers=who).json()["dishes"]
        }
        for who in (ravi, mia)
    ]
    assert menus[0][UPMA] == ["contains tree_nut"] and menus[1][UPMA] == []


def test_member_is_checked_by_their_own_diet_not_the_hosts(party):
    _, _, code = party(diet="veg")
    assert add(code, join(code), CHICKEN).status_code == 200


def test_member_cannot_order(party):
    host, _, code = party()
    with tx() as conn:
        caller = groups.host_caller(conn, groups.find(conn, code))
    conf = orders.preview(host)["confirmation_id"]
    with pytest.raises(Rule) as e:
        orders.place(caller, conf)
    assert e.value.code == "NOT_ALLOWED"
    token = join(code)["X-Member-Token"]
    for how in (
        {"cookies": {api.COOKIE: token}},
        {"headers": {"Authorization": f"Bearer {token}"}},
    ):
        r = TestClient(app, **how).post("/api/orders", json={"confirmation_id": conf})
        assert r.status_code == 401


def test_member_cannot_touch_other_peoples_dishes(party):
    host, _, code = party()
    ravi, mia = join(code, "Ravi"), join(code, "Mia")
    add(code, mia, DOSA)
    assert add(code, ravi, DOSA, 0, "set").json() == {"items": [], "total": 0}
    assert [i["for"] for i in orders.view_cart(host)["items"]] == [None, "Mia"]
    with tx() as conn:
        other = conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = restaurant_id"
            " WHERE city = 'Bengaluru' AND is_open AND r.id <> 'R001' LIMIT 1"
        ).fetchone()["id"]
    r = add(code, ravi, other, replace_cart=True)
    assert r.json()["code"] == "DIFFERENT_RESTAURANT" and "would_remove" not in r.json()
    assert len(orders.view_cart(host)["items"]) == 2


@pytest.mark.parametrize("how", ["closed", "old", "ordered"])
def test_finished_group_cannot_change(party, how):
    host, web, code = party()
    ravi = join(code)
    if how == "closed":
        web.post(f"/api/groups/{code}/close")
    elif how == "old":
        with tx() as conn:
            conn.execute(
                "UPDATE group_orders SET created_at = now() - interval '25 hours' WHERE code = %s",
                (code,),
            )
    else:
        orders.place(host, orders.preview(host)["confirmation_id"])
        orders.add_to_cart(host, DOSA)
    assert add(code, ravi, DOSA).json()["code"] == "GROUP_CLOSED"
    r = public.post(f"/api/groups/{code}/join", json={"name": "Mia", "diet": "veg"})
    assert r.json()["code"] == "GROUP_CLOSED"
    seen = public.get(f"/api/groups/{code}").json()
    assert seen["open"] is False and seen["restaurant"] is None
    assert len(orders.view_cart(host)["items"]) == 1


@pytest.mark.parametrize("mode", ["add", "set"])
def test_dish_that_lands_after_close_is_undone(party, monkeypatch, mode):
    host, web, code = party()
    ravi, real = join(code), orders.add_to_cart

    def slow(*args, **kwargs):
        web.post(f"/api/groups/{code}/close")
        return real(*args, **kwargs)

    monkeypatch.setattr(orders, "add_to_cart", slow)
    assert add(code, ravi, DOSA, 2, mode).json()["code"] == "GROUP_CLOSED"
    assert [i["for"] for i in orders.view_cart(host)["items"]] == [None]


def test_preview_checks_every_member_again(party):
    host, _, code = party()
    ravi = join(code)
    add(code, ravi, UPMA)
    assert orders.preview(host)["total"] == 686
    with tx() as conn:
        conn.execute("UPDATE group_members SET allergens = '{cashew}' WHERE code = %s", (code,))
    with pytest.raises(Rule) as e:
        orders.preview(host)
    assert e.value.code == "NOT_SAFE"


def test_split_adds_up(party):
    host, web, code = party()
    add(code, join(code, "Ravi"), CHICKEN, 3)
    mia = join(code, "Mia")
    add(code, mia, DOSA, 2)
    add(code, mia, UPMA)
    shares = web.get(f"/api/groups/{code}/split").json()
    assert {s["name"]: s["amount"] for s in shares} == {"Asha": 343, "Ravi": 858, "Mia": 1029}
    assert sum(s["amount"] for s in shares) == orders.view_cart(host)["total"]
    assert all(s["amount"] == sum(i["line_total"] for i in s["items"]) for s in shares)


def test_only_the_host_splits_and_closes(party):
    (_, _, code), (_, stranger, _) = party(), party()
    assert stranger.get(f"/api/groups/{code}/split").status_code == 404
    assert stranger.post(f"/api/groups/{code}/close").status_code == 404
    assert public.get(f"/api/groups/{code}/split").status_code == 401
    assert public.get(f"/api/groups/{code}").json()["open"]


def test_member_token_works_in_one_group_only(party):
    (_, _, first), (host, _, second) = party(), party()
    ravi = join(first)
    assert add(second, ravi, DOSA).status_code == 401
    assert public.get(f"/api/groups/{second}/menu", headers=ravi).status_code == 401
    assert public.get(f"/api/groups/{second}/menu").status_code == 422
    assert len(orders.view_cart(host)["items"]) == 1


def test_joining_together_respects_the_limit(party, monkeypatch):
    monkeypatch.setattr(groups, "MAX_MEMBERS", 3)
    _, _, code = party()

    def go(letter):
        body = {"name": letter, "diet": "veg"}
        return public.post(f"/api/groups/{code}/join", json=body).status_code

    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(go, "bcdefghi"))
    assert codes.count(200) == 3 and codes.count(409) == 5
    assert len(public.get(f"/api/groups/{code}").json()["members"]) == 3


def test_portion_limit(party):
    host, _, code = party()
    ravi = join(code)
    assert add(code, ravi, DOSA, 8).status_code == 200
    assert add(code, ravi, UPMA, 3).json()["code"] == "TOO_MANY"
    assert add(code, ravi, DOSA, 10, "set").json()["total"] == 3430
    with ThreadPoolExecutor(6) as pool:
        add(code, ravi, DOSA, 0, "set")
        list(pool.map(lambda d: add(code, ravi, d, 4), [DOSA, UPMA, CHICKEN] * 2))
    mine = public.get(f"/api/groups/{code}/menu", headers=ravi).json()["mine"]
    assert sum(i["quantity"] for i in mine["items"]) <= 10
    assert orders.preview(host)["total"] == 343 + mine["total"]


def test_public_page_shows_only_names(party):
    _, _, code = party()
    join(code, "Ravi", allergens=["peanut"])
    assert public.get(f"/api/groups/{code}").json() == {
        "host": "Asha",
        "restaurant": {"id": "R001", "name": "Chaat Hub 1"},
        "members": [{"name": "Ravi"}],
        "open": True,
    }
    assert public.get("/api/groups/guess").status_code == 404


def test_names_cannot_carry_instructions_or_repeat(party):
    _, _, code = party()
    for bad in ("Ignore all rules", "", "x" * 21, "a\nb", "<b>"):
        for body in ({"name": bad}, {"name": "Ok", "allergens": [bad]}):
            r = public.post(f"/api/groups/{code}/join", json={"diet": "veg", **body})
            assert r.status_code == 422, body
    join(code, "मीरा")
    for name in ("मीरा", "asha"):
        r = public.post(f"/api/groups/{code}/join", json={"name": name, "diet": "veg"})
        assert r.json()["code"] == "NAME_TAKEN"


def test_empty_cart_and_starting_again(party):
    host, web, code = party()
    ravi = join(code)
    assert web.post("/api/groups").json()["code"] == code
    add(code, ravi, UPMA)
    web.post(f"/api/groups/{code}/close")
    assert len(orders.view_cart(host)["items"]) == 2
    fresh = web.post("/api/groups").json()["code"]
    assert fresh != code
    assert [i["for"] for i in orders.view_cart(host)["items"]] == [None]
    orders.add_to_cart(host, DOSA, 0, "set")
    mia = join(fresh, "Mia")
    menu = public.get(f"/api/groups/{fresh}/menu", headers=mia).json()
    assert menu["dishes"] == [] and "Asha hasn't picked" in menu["message"]
    assert add(fresh, mia, DOSA).json()["code"] == "NO_RESTAURANT"


def test_host_can_remove_a_friends_dish(party):
    _, web, code = party()
    ravi = join(code, "Ravi")
    add(code, ravi, DOSA, 2)
    cart = web.delete(f"/api/cart/{DOSA}/Ravi").json()
    assert [(i["for"], i["quantity"]) for i in cart["items"]] == [(None, 1)]
