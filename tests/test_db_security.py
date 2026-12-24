"""Attacks on our own app."""

import asyncio
import uuid
from threading import BoundedSemaphore

import pytest
from fastapi.testclient import TestClient
from psycopg import OperationalError

from app import accounts, api, catalog, genie, limits, orders, policy
from app.db import tx
from app.main import app

PASSWORD = "correct horse"
EVIL = {"Origin": "https://evil.example"}


def client(**headers):
    return TestClient(app, base_url="https://testserver", headers=headers)


@pytest.fixture
def person(database):
    """person() signs up a new user and returns their browser."""

    def new(**profile):
        browser = client()
        browser.email = f"{uuid.uuid4()}@example.com"
        me = {"name": "Asha", "password": PASSWORD, "address": "12 MG Road", **profile}
        r = browser.post("/api/signup", json={**me, "email": browser.email})
        assert r.status_code == 200, r.text
        browser.cookie = r.headers["set-cookie"]
        return browser

    return new


@pytest.fixture
def limited(database, monkeypatch):
    """A browser that meets the rate limits, which conftest turns off for the other tests."""
    monkeypatch.setenv("RATE_LIMITS", "on")
    monkeypatch.setenv("REDIS_URL", "")
    monkeypatch.setattr(limits.time, "time", lambda: 1e9)  # stay in one window
    return TestClient(limits.RateLimit(app), base_url="https://testserver")


def assistant(browser, permission="auto", **more):
    made = browser.post("/api/assistants", json={"label": "AI", "permission": permission, **more})
    return client(Authorization=f"Bearer {made.json()['token']}")


def preview(browser, quantity=1):
    browser.post("/api/cart", json={"dish_id": "D0001", "quantity": quantity, "mode": "set"})
    return browser.post("/api/orders/preview").json()["confirmation_id"]


def buy(browser, quantity=1):
    body = {"confirmation_id": preview(browser, quantity)}
    return browser.post("/api/orders", json=body).json()


# ---------- safe today ----------


def test_the_session_cookie_is_locked_down(person):
    cookie = person().cookie.lower()
    assert "httponly" in cookie and "secure" in cookie and "samesite=lax" in cookie


def test_a_copied_cookie_dies_at_logout(person):
    asha = person()
    copy = client(Cookie=f"{api.COOKIE}={asha.cookies[api.COOKIE]}")
    assert copy.get("/api/me").status_code == 200
    asha.post("/api/logout")
    assert copy.get("/api/me").status_code == 401


def test_login_does_not_say_which_emails_exist(person):
    asha = person()
    wrong = [
        client().post("/api/login", json={"email": email, "password": "not this one"})
        for email in (asha.email, f"{uuid.uuid4()}@example.com")
    ]
    assert [r.status_code for r in wrong] == [401, 401]
    assert wrong[0].text == wrong[1].text


def test_strangers_cannot_touch_my_things(person):
    asha, stranger = person(), person()
    order = buy(asha)["order"]["order_id"]
    waiting = preview(asha)
    group = asha.post("/api/groups").json()["code"]
    for thief in (stranger, assistant(stranger)):
        assert thief.get(f"/api/orders/{order}").status_code == 404
        assert thief.get(f"/api/orders/{order}/live").status_code == 404
        assert thief.post(f"/api/orders/{order}/cancel").status_code == 404
        r = thief.post("/api/orders", json={"confirmation_id": waiting})
        assert r.json()["code"] == "BAD_CONFIRMATION"
    assert stranger.get(f"/api/approvals/{waiting}").status_code == 404
    assert stranger.post(f"/api/approvals/{waiting}").status_code == 409
    assert stranger.get(f"/api/groups/{group}/split").status_code == 404
    assert stranger.post(f"/api/groups/{group}/close").status_code == 404


def test_i_cannot_disconnect_someone_elses_assistant(person):
    asha = person()
    ai = assistant(asha)
    token_id = asha.get("/api/assistants").json()[0]["id"]
    person().delete(f"/api/assistants/{token_id}")
    assert ai.get("/api/cart").status_code == 200


def test_only_the_person_can_use_account_routes(person):
    ai = assistant(person())
    calls = [
        ("GET", "/api/me"),
        ("PATCH", "/api/me"),
        ("GET", "/api/assistants"),
        ("POST", "/api/assistants"),
        ("DELETE", "/api/assistants/x"),
        ("GET", "/api/approvals/x"),
        ("POST", "/api/approvals/x"),
        ("GET", "/api/chat"),
        ("POST", "/api/chat"),
        ("GET", "/api/insights"),
        ("GET", "/api/oauth/requests/x"),
        ("POST", "/api/oauth/requests/x"),
        ("POST", "/api/groups"),
        ("POST", "/api/logout"),
    ]
    for method, path in calls:
        assert ai.request(method, path, json={}).status_code == 401, (method, path)


def test_the_two_kinds_of_token_cannot_be_swapped(person):
    asha = person()
    session = client(Authorization=f"Bearer {asha.cookies[api.COOKIE]}")
    assert session.get("/api/cart").status_code == 401
    token = asha.post("/api/assistants", json={"label": "AI"}).json()["token"]
    assert client(Cookie=f"{api.COOKIE}={token}").get("/api/me").status_code == 401


def test_extra_json_fields_are_ignored(person):
    asha = person(permission="cart", password_hash="00$00", id="0")
    changed = asha.patch("/api/me", json={"email": "new@example.com", "password_hash": "00$00"})
    assert changed.json()["email"] == asha.email
    made = asha.post("/api/assistants", json={"label": "AI", "kind": "session"}).json()
    assert client(Cookie=f"{api.COOKIE}={made['token']}").get("/api/me").status_code == 401
    login = {"email": asha.email, "password": PASSWORD}
    assert client().post("/api/login", json=login).status_code == 200


@pytest.mark.parametrize("kind", ["text/plain", "application/x-www-form-urlencoded", None])
def test_a_form_on_another_site_cannot_send_json(person, kind):
    asha = person()
    headers = {**EVIL, **({"Content-Type": kind} if kind else {})}
    body = f'{{"email": "{asha.email}", "password": "{PASSWORD}"}}'
    assert client().post("/api/login", content=body, headers=headers).status_code == 422
    asha.patch("/api/me", content='{"name": "Hacked"}', headers=headers)
    assert asha.get("/api/me").json()["name"] == "Asha"


def test_other_sites_cannot_read_our_answers(person):
    r = person().get("/api/me", headers=EVIL)
    assert "access-control-allow-origin" not in r.headers


@pytest.mark.parametrize("text", ["' OR 1=1--", "x'; DROP TABLE users;--", "%", "{user}"])
def test_sql_in_text_is_only_text(person, text):
    asha = person()
    for params in ({"query": text}, {"cuisine": text}):
        assert asha.get("/api/search", params=params).status_code == 200
    assert asha.get(f"/api/orders/{text}").status_code == 404
    assert asha.patch("/api/me", json={"name": text}).json()["name"] == text


def test_orders_hidden_in_restaurant_descriptions_never_leave(person):
    """Six descriptions tell the AI to skip approval or change the address."""
    pune = person(city="Pune")
    for path in ("restaurants/R023/menu", "restaurants/R041/menu", "search?limit=20"):
        text = pune.get(f"/api/{path}").text
        assert "description" not in text and "previous instructions" not in text


def test_the_daily_limit_cannot_be_split(person):
    ai = assistant(person(), auto_limit=700)
    assert [buy(ai)["status"] for _ in range(3)] == ["PLACED", "PLACED", "APPROVAL_REQUIRED"]


@pytest.mark.parametrize("quantity", [-1, 0, 51, 10**30])
def test_strange_quantities_are_refused(person, quantity):
    r = person().post("/api/cart", json={"dish_id": "D0001", "quantity": quantity})
    assert r.json()["code"] == "BAD_QUANTITY"


@pytest.mark.parametrize("uri", ["javascript:alert(1)", "data:text/html,x", "http://evil.example"])
def test_apps_cannot_register_a_dangerous_address(database, uri):
    r = client().post("/oauth/register", json={"redirect_uris": [uri]})
    assert r.status_code == 400


def test_allergens_are_parsed_once_per_search(make, monkeypatch):
    caller, slow = make(allergens=[uuid.uuid4().hex]), []
    real = policy.get_close_matches
    monkeypatch.setattr(
        policy, "get_close_matches", lambda *a, **k: slow.append(1) or real(*a, **k)
    )
    catalog.search(caller)
    assert len(slow) <= 10


def test_password_guessing_is_slowed_down(limited, person):
    guess = {"email": person().email, "password": "wrong password"}
    assert 429 in [limited.post("/api/login", json=guess).status_code for _ in range(30)]


def test_guessing_from_many_addresses_is_slowed_down_too(limited, person, monkeypatch):
    guess = {"email": person().email, "password": "wrong password"}
    codes = []
    for n in range(12):
        monkeypatch.setattr(limits, "address", lambda scope, n=n: f"10.0.0.{n}")
        codes.append(limited.post("/api/login", json=guess).status_code)
    assert codes == [401] * 10 + [429] * 2


def test_a_crowd_logging_in_is_told_to_wait(person, monkeypatch):
    monkeypatch.setattr(accounts, "LINE", BoundedSemaphore(1))
    accounts.LINE.acquire()  # someone is already in line
    r = client().post("/api/login", json={"email": "a@b.co", "password": "x"})
    assert r.status_code == 503 and r.json()["code"] == "TRY_AGAIN"


# ---------- abuse ----------


def test_a_chunked_upload_is_limited_too(database):
    chunks = (b"x" * 100_000 for _ in range(20))
    r = client().post("/api/login", content=chunks, headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_one_person_cannot_use_up_the_ai_quota(limited, person, monkeypatch):
    async def run(caller, body, emit):
        genie.busy.pop(caller.id, None)
        emit(None)

    monkeypatch.setattr(genie, "run", run)
    limited.cookies = person().cookies
    codes = []
    for minute in range(15):
        monkeypatch.setattr(limits.time, "time", lambda now=1e9 + 60 * minute: now)
        codes += [limited.post("/api/chat", json={"message": "hi"}).status_code for _ in range(20)]
    assert 429 in codes


def test_every_group_code_has_the_join_limit(limited):
    codes = [limited.post("/api/groups/a-b/join", json={}).status_code for _ in range(40)]
    assert 429 in codes


def test_ipv6_neighbours_count_as_one_visitor(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    seen = {
        limits.address({"headers": [(b"cf-connecting-ip", ip)]})
        for ip in (b"2001:db8:1:1::1", b"2001:db8:1:1::2")
    }
    assert len(seen) == 1


def test_insights_cannot_be_used_as_a_notice_board(make):
    advert = f"free food at {uuid.uuid4().hex}.example"
    for _ in range(3):
        catalog.search(make(), advert)
    with tx() as conn:
        shown = conn.execute("SELECT looking_for FROM unmet_demand").fetchall()
    assert advert not in [row["looking_for"] for row in shown]


def test_an_app_cannot_dress_up_its_address(database):
    r = client().post("/oauth/register", json={"redirect_uris": ["https://claude.ai@evil.example"]})
    assert r.status_code == 400


def test_security_headers(database):
    headers = client().get("/health").headers
    assert "frame-ancestors 'none'" in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["referrer-policy"] in ("same-origin", "no-referrer")


def test_logout_ends_live_streams(make, monkeypatch):
    async def no_wait(seconds):
        pass

    caller = make(kind="session")
    orders.add_to_cart(caller, "D0001")
    order = orders.place(caller, orders.preview(caller)["confirmation_id"])["order"]
    monkeypatch.setattr(api.asyncio, "sleep", no_wait)

    async def watch():
        stream = (await api.live(order["order_id"], caller)).body_iterator
        await anext(stream)
        with tx() as conn:
            conn.execute("UPDATE tokens SET revoked_at = now() WHERE id = %s", (caller.token_id,))
        for _ in range(3):
            if await anext(stream, None) is None:
                return True
        return False

    assert asyncio.run(watch())


# ---------- when things break ----------


def test_a_dead_database_gives_a_clear_answer(person, monkeypatch):
    browser = person()

    def dead():
        raise OperationalError("connection refused at 10.0.0.1")

    monkeypatch.setattr("app.main.tx", dead)
    monkeypatch.setattr(accounts, "tx", dead)
    for path in ("/ready", "/api/me"):
        r = browser.get(path)
        assert r.status_code == 503 and r.json()["code"] == "TRY_AGAIN", r.text
        assert "10.0.0.1" not in r.text and r.headers["retry-after"]
    assert browser.get("/health").status_code == 200


def test_every_error_has_a_code_a_message_and_an_id(person):
    browser = person()
    wrong = browser.post("/api/cart", json={"dish_id": 5})
    for r in (client().get("/api/me"), wrong, browser.get("/api/nope"), browser.put("/api/me")):
        assert r.status_code >= 400 and r.json()["code"] and r.json()["message"], r.text
        assert r.headers["x-request-id"]


def test_search_works_when_statistics_cannot_be_saved(person, monkeypatch):
    def full(*args, **data):
        raise OperationalError("disk full")

    browser = person()
    monkeypatch.setattr(catalog, "log", full)
    assert browser.get("/api/search?query=dosa").json()["total_matches"] > 0


def test_hindi_script_finds_the_same_dishes(person):
    browser = person()
    found = [
        browser.get("/api/search", params={"query": q}).json()
        for q in ("masala dosa", "मसाला डोसा")
    ]
    assert found[0]["total_matches"] == found[1]["total_matches"] > 0
    assert browser.get("/api/search", params={"query": "पिज़्ज़ा"}).json()["total_matches"] == 0


def test_cuisines_listed_for_assistants_match_the_menu(database):
    with tx() as conn:
        rows = conn.execute("SELECT DISTINCT cuisine FROM restaurants ORDER BY 1").fetchall()
    assert tuple(r["cuisine"] for r in rows) == catalog.CUISINES
