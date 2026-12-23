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
