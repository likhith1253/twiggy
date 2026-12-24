import base64
import json
import time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from app import google
from app.db import tx
from app.main import app


@pytest.fixture
def visit(database, monkeypatch):
    """visit(sub="1", email="a@b.c") goes through Google's login and returns the browser."""
    monkeypatch.setattr(google, "CLIENT_ID", "us")
    monkeypatch.setattr(google, "CLIENT_SECRET", "secret")
    answers = {}

    def exchange(code, verifier):
        claims = answers[code]
        return f"x.{base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip('=')}.x"

    monkeypatch.setattr(google, "exchange", exchange)

    def go(state=None, keep_cookie=True, **claims):
        browser = TestClient(app, base_url="https://testserver", follow_redirects=False)
        sent = browser.get("/api/auth/google").headers["location"]
        asked = {k: v[0] for k, v in parse_qs(urlsplit(sent).query).items()}
        assert asked["code_challenge_method"] == "S256"
        code = str(time.perf_counter_ns())
        answers[code] = {
            "iss": "https://accounts.google.com",
            "aud": "us",
            "exp": time.time() + 60,
            "nonce": asked["nonce"],
            "email_verified": True,
            "name": "Asha",
            **claims,
        }
        if not keep_cookie:
            browser.cookies.clear()
        browser.went = browser.get(
            "/api/auth/google/callback", params={"code": code, "state": state or asked["state"]}
        ).headers["location"]
        return browser

    return go


@pytest.fixture
def person():
    n = str(time.perf_counter_ns())
    return {"sub": n, "email": f"g{n}@example.com"}


def test_new_person_gives_their_allergies_before_ordering(visit, person):
    browser = visit(**person)
    assert browser.went == "/profile"
    assert browser.get("/api/me").json()["profile_done"] is False
    with tx() as conn:
        dish = conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
            " WHERE r.is_open AND r.city = 'Bengaluru' AND d.veg_type = 'veg' LIMIT 1"
        ).fetchone()
    browser.post("/api/cart", json={"dish_id": dish["id"]})
    assert browser.post("/api/orders/preview").json()["code"] == "PROFILE_NEEDED"
    browser.patch("/api/me", json={"allergens": ["peanut"]})
    assert browser.get("/api/me").json()["profile_done"] is False
    browser.patch("/api/me", json={"diet": "veg", "allergens": []})
    assert browser.post("/api/orders/preview").status_code == 200
    again = visit(**person)
    assert again.went == "/"
    assert again.get("/api/me").json()["email"] == person["email"]


def test_two_quick_clicks_make_one_account(visit, person):
    with ThreadPoolExecutor(4) as pool:
        went = list(pool.map(lambda _: visit(**person).went, range(4)))
    assert set(went) == {"/profile"}


@pytest.mark.parametrize(
    "bad",
    [
        {"state": "wrong"},
        {"keep_cookie": False},
        {"aud": "another app"},
        {"iss": "https://evil.example"},
        {"exp": 1},
        {"nonce": "wrong"},
        {"email_verified": False},
    ],
)
def test_bad_answers_log_nobody_in(visit, person, bad):
    browser = visit(**{**person, **bad})
    assert browser.went == "/?login=google_failed"
    assert browser.get("/api/me").status_code == 401


def test_google_never_takes_over_a_password_account(visit, person):
    details = {"name": "A", "email": person["email"], "address": "1 Road"}
    http = TestClient(app, base_url="https://testserver")
    assert http.post("/api/signup", json={**details, "password": "a real one"}).status_code == 200
    browser = visit(**person)
    assert browser.went == "/?login=email_taken"
    assert browser.get("/api/me").status_code == 401


def test_no_password_opens_a_google_account(visit, person):
    visit(**person)
    http = TestClient(app, base_url="https://testserver")
    for password in ("no such user", "", "None"):
        r = http.post("/api/login", json={"email": person["email"], "password": password})
        assert r.status_code == 401


def test_cancel_and_not_set_up(visit, monkeypatch):
    http = TestClient(app, base_url="https://testserver", follow_redirects=False)
    r = http.get("/api/auth/google/callback?error=access_denied")
    assert r.headers["location"] == "/"
    assert http.get("/api/auth/options").json() == {"google": True}
    monkeypatch.setattr(google, "CLIENT_ID", "")
    assert http.get("/api/auth/options").json() == {"google": False}
    assert http.get("/api/auth/google").headers["location"] == "/?login=google_failed"
