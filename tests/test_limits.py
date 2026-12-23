import os

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import limits


@pytest.fixture
def client(monkeypatch):
    def make(redis_url=None):
        monkeypatch.setenv("RATE_LIMITS", "on")
        monkeypatch.setenv("REDIS_URL", redis_url or "")
        monkeypatch.setattr(limits.time, "time", lambda: 1_000_000_000)  # stay in one window
        app = FastAPI()
        app.add_middleware(limits.RateLimit)
        app.post("/api/login")(lambda: "in")
        app.get("/api/me")(lambda: "me")
        return TestClient(app)

    return make


def test_too_many_logins(client):
    http = client()
    codes = [http.post("/api/login").status_code for _ in range(21)]
    assert codes == [200] * 20 + [429]
    refused = http.post("/api/login/")  # another spelling of the address is no way around it
    assert refused.json()["code"] == "TOO_MANY" and int(refused.headers["retry-after"]) <= 60
    assert http.get("/api/me").status_code == 200


def test_still_works_and_counts_without_redis(client):
    http = client("redis://127.0.0.1:1")
    codes = [http.post("/api/login").status_code for _ in range(21)]
    assert codes == [200] * 20 + [429]


@pytest.mark.skipif(not os.environ.get("REDIS_URL"), reason="needs Redis")
def test_two_servers_share_one_count(client):
    url = os.environ["REDIS_URL"]
    one, two = client(url), client(url)
    with one, two:
        codes = [http.post("/api/login").status_code for _ in range(11) for http in (one, two)]
    assert codes.count(200) == 20 and codes[-1] == 429


def test_the_visitor_cannot_choose_the_address(monkeypatch):
    scope = {
        "client": ("10.0.0.1", 1),
        "headers": [(b"x-forwarded-for", b"9.9.9.9"), (b"cf-connecting-ip", b"1.2.3.4")],
    }
    assert limits.address(scope) == "10.0.0.1"  # outside Render nobody vouches for the header
    monkeypatch.setenv("RENDER", "true")
    assert limits.address(scope) == "1.2.3.4"
