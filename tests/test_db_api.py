import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app

ME = {"name": "Asha", "password": "correct horse", "address": "12 MG Road", "city": "Bengaluru"}


@pytest.fixture
def web(database):
    client = TestClient(app, base_url="https://testserver")
    client.post("/api/signup", json={**ME, "email": f"{uuid.uuid4()}@example.com"})
    return client


def test_eval_token_works_as_bearer(database):
    c = TestClient(app)
    body = {"diet": "jain", "allergens": ["fish"], "city": "Pune", "budget": 500}
    token = c.post("/api/eval/token", json=body).json()["token"]
    auth = {"Authorization": f"Bearer {token}"}
    assert c.get("/api/cart", headers=auth).json()["total"] == 0
    assert c.get("/api/me", headers=auth).status_code == 401
    assert c.get("/api/cart").status_code == 401


def test_wrong_password(web):
    r = TestClient(app).post("/api/login", json={"email": "a@b.co", "password": "nope"})
    assert r.status_code == 401


def test_tap_approval_and_revoke(web):
    made = web.post("/api/assistants", json={"label": "Claude"}).json()
    ai = TestClient(app, headers={"Authorization": f"Bearer {made['token']}"})
    ai.post("/api/cart", json={"dish_id": "D0001"})
    conf = ai.post("/api/orders/preview").json()["confirmation_id"]
    assert ai.post("/api/orders", json={"confirmation_id": conf}).json()["status"] == (
        "APPROVAL_REQUIRED"
    )
    assert ai.post(f"/api/approvals/{conf}").status_code == 401
    asked = web.get(f"/api/approvals/{conf}").json()
    assert (asked["total"], asked["asked_by"]) == (343, "Claude")
    assert web.post(f"/api/approvals/{conf}").json()["approved"]
    order = ai.post("/api/orders", json={"confirmation_id": conf}).json()["order"]
    assert order["receipt"]["evidence"] == "human_tapped"
    assert (order["receipt"]["kind"], order["receipt"]["assistant"]) == ("assistant", "Claude")
    web.delete(f"/api/assistants/{made['id']}")
    assert ai.get("/api/cart").status_code == 401


def test_live_status_stream(web, at_speed):
    at_speed(1e6)
    web.post("/api/cart", json={"dish_id": "D0001"})
    conf = web.post("/api/orders/preview").json()["confirmation_id"]
    order = web.post("/api/orders", json={"confirmation_id": conf}).json()["order"]
    assert "DELIVERED" in web.get(f"/api/orders/{order['order_id']}/live").text


@pytest.mark.parametrize("junk", ["D0001\\u0000", "\\ud83d"])
def test_unreadable_text_is_refused(web, junk):
    r = web.post("/api/cart", content=f'{{"dish_id": "{junk}"}}')
    assert r.status_code in (404, 422)


def order(client):
    client.post("/api/cart", json={"dish_id": "D0001"})
    preview = client.post("/api/orders/preview").json()
    body = {"confirmation_id": preview["confirmation_id"]}
    return preview, client.post("/api/orders", json=body).json()


def test_an_assistant_cancels_only_its_own_orders(web):
    made = web.post("/api/assistants", json={"label": "A", "permission": "auto"}).json()
    ai = TestClient(app, headers={"Authorization": f"Bearer {made['token']}"})
    mine = order(web)[1]["order"]["order_id"]
    assert ai.post(f"/api/orders/{mine}/cancel").json()["code"] == "NOT_ALLOWED"
    its = order(ai)[1]["order"]["order_id"]
    assert ai.post(f"/api/orders/{its}/cancel").json()["status"] == "CANCELLED"
    assert web.post(f"/api/orders/{mine}/cancel").json()["status"] == "CANCELLED"


def test_repeated_order_is_pointed_out(web):
    first, _placed = order(web)
    assert not any("second order" in note for note in first["notes"])
    again, _ = order(web)
    assert any("second order" in note for note in again["notes"])
    assert web.get(f"/api/approvals/{first['confirmation_id']}").json()["ordered"] is True


def test_preview_names_the_city(web):
    assert order(web)[0]["address"] == "12 MG Road, Bengaluru"
    web.patch("/api/me", json={"address": "City centre, Bengaluru"})
    assert web.patch("/api/me", json={"city": "Delhi"}).json()["address"] == "City centre, Delhi"


def test_deleting_the_account(web):
    details = web.get("/api/me").json()
    made = web.post("/api/assistants", json={"label": "A"}).json()
    order(web)
    headers = {"Authorization": f"Bearer {made['token']}"}
    assert TestClient(app).delete("/api/me", headers=headers).status_code == 401
    assert web.delete("/api/me").status_code == 200
    assert web.get("/api/me").status_code == 401
    assert TestClient(app).get("/api/orders", headers=headers).status_code == 401
    login = {"email": details["email"], "password": ME["password"]}
    assert TestClient(app).post("/api/login", json=login).status_code == 401


def order_of(web, *dishes):
    for dish, quantity in dishes:
        web.post("/api/cart", json={"dish_id": dish, "quantity": quantity})
    conf = web.post("/api/orders/preview").json()["confirmation_id"]
    return web.post("/api/orders", json={"confirmation_id": conf}).json()["order"]["order_id"]


def test_order_again_fills_the_cart_and_orders_nothing(web):
    old = order_of(web, ("D0001", 2), ("D0003", 1))
    cart = web.post(f"/api/orders/{old}/again", json={}).json()
    assert {i["dish_id"]: i["quantity"] for i in cart["items"]} == {"D0001": 2, "D0003": 1}
    assert cart["left_out"] == [] and len(web.get("/api/orders").json()) == 1


def test_order_again_asks_before_emptying_a_cart(web):
    old = order_of(web, ("D0001", 1))
    web.post("/api/cart", json={"dish_id": "D0003"})
    r = web.post(f"/api/orders/{old}/again", json={})
    assert r.status_code == 409 and r.json()["code"] == "CART_NOT_EMPTY"
    assert [i["dish_id"] for i in web.get("/api/cart").json()["items"]] == ["D0003"]
    cart = web.post(f"/api/orders/{old}/again", json={"replace_cart": True}).json()
    assert [i["dish_id"] for i in cart["items"]] == ["D0001"]


def test_order_again_respects_an_allergy_added_later(web):
    old = order_of(web, ("D0001", 1), ("D0003", 1))
    web.patch("/api/me", json={"allergens": ["gluten"]})
    cart = web.post(f"/api/orders/{old}/again", json={}).json()
    assert [i["dish_id"] for i in cart["items"]] == ["D0001"] and cart["left_out"] == ["Rava Upma"]
    web.patch("/api/me", json={"city": "Pune", "address": "1 FC Road"})
    r = web.post(f"/api/orders/{old}/again", json={"replace_cart": True})
    assert r.json()["code"] == "NOTHING_LEFT"
    assert len(web.get("/api/cart").json()["items"]) == 1  # the cart was not emptied for nothing


def test_nobody_can_repeat_someone_elses_order(web, database):
    old = order_of(web, ("D0001", 1))
    other = TestClient(app, base_url="https://testserver")
    other.post("/api/signup", json={**ME, "email": f"{uuid.uuid4()}@example.com"})
    assert other.post(f"/api/orders/{old}/again", json={}).status_code == 404


def test_activity_shows_what_an_assistant_did_and_what_was_stopped(web):
    web.patch("/api/me", json={"allergens": ["gluten"]})
    made = web.post("/api/assistants", json={"label": "Claude", "permission": "cart"}).json()
    ai = TestClient(app, headers={"Authorization": f"Bearer {made['token']}"})
    ai.post("/api/cart", json={"dish_id": "D0003"})  # has gluten
    ai.post("/api/cart", json={"dish_id": "D0001", "quantity": 2})
    ai.post("/api/orders", json={"confirmation_id": "conf_made_up"})
    web.post("/api/cart", json={"dish_id": "D0001"})  # the person's own, not listed
    did = web.get("/api/activity").json()
    assert [(d["assistant"], d["stopped"]) for d in did] == [
        ("Claude", True),
        ("Claude", False),
        ("Claude", True),
    ]
    assert did[1]["text"] == "Put 2 × Mysore Masala Dosa in your cart"
    assert "don't let it" in did[0]["text"] and "allergy" in did[2]["text"]
    assert ai.get("/api/activity").status_code == 401
