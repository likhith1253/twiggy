import json
import uuid
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import api, catalog, insights, orders
from app.accounts import issue_token
from app.db import Rule, tx
from app.main import refuse
from app.policy import problems

DOSA, UPMA = "D0001", "D0003"
VIEWS = Path(insights.__file__).with_name("views.sql").read_text()
app = FastAPI(exception_handlers={Rule: refuse})
app.include_router(api.router)
app.include_router(insights.router)


@pytest.fixture(autouse=True)
def views(database):
    insights.forecasts.clear()
    for _ in range(2):
        with tx() as conn:
            conn.execute(VIEWS)


@pytest.fixture
def sky(monkeypatch):
    """sky(temperature, rain) fakes the weather service. sky(error) makes it fail."""
    calls = []

    def fake(*answer):
        def get(url, **kwargs):
            if "met.no" in url:
                raise httpx.ConnectError("the backup is down too")
            calls.append(kwargs["params"])
            if isinstance(answer[0], Exception):
                raise answer[0]
            now = {"temperature_2m": answer[0], "precipitation": answer[1]}
            return httpx.Response(200, json={"current": now}, request=httpx.Request("GET", url))

        monkeypatch.setattr(insights.httpx, "get", get)
        return calls

    return fake


def browser(caller):
    with tx() as conn:
        secret, _ = issue_token(conn, caller.id, label="t", kind="session", permission="auto")
    return TestClient(app, cookies={api.COOKIE: secret})


def order(user, dish_id):
    orders.add_to_cart(user, dish_id)
    return orders.place(user, orders.preview(user)["confirmation_id"])["order"]["order_id"]


def test_usual_counts_kept_and_still_safe_orders(make):
    user = make()
    order(user, DOSA)
    order(user, DOSA)
    order(user, UPMA)
    orders.cancel(user, order(user, UPMA))
    orders.cancel(user, order(user, "D0002"))
    assert [(d["dish_id"], d["times"]) for d in insights.usual(user)] == [(DOSA, 2), (UPMA, 1)]
    user.user["allergens"] = ["cashew"]
    assert [d["dish_id"] for d in insights.usual(user)] == [DOSA]
    user.user["city"] = "Mumbai"
    assert insights.usual(user) == []


def test_usual_leaves_out_friends_dishes(make):
    user = make()
    with tx() as conn:
        conn.execute("INSERT INTO group_orders VALUES (%s, %s)", (str(user.id), user.id))
        friend = conn.execute(
            "INSERT INTO group_members (code, token_hash, name, diet) VALUES (%s, %s, 'Mia', 'veg')"
            " RETURNING *",
            (str(user.id), str(uuid.uuid4())),
        ).fetchone()
    orders.add_to_cart(user, UPMA, member=friend)
    order(user, DOSA)
    assert [d["dish_id"] for d in insights.usual(user)] == [DOSA]


@pytest.mark.parametrize(
    "answer, starts, spice",
    [
        ((24, 1.2), "It's raining in Bengaluru, so how about some", range(3, 6)),
        ((36, 0), "It's 36°C in Bengaluru, so how about some", range(2)),
        ((24, 0), "How about some", range(6)),
        ((httpx.ConnectTimeout("slow"),), "How about some", range(6)),
        ((None, None), "How about some", range(6)),
    ],
)
def test_suggestions_follow_the_weather(make, sky, monkeypatch, answer, starts, spice):
    calls = sky(*answer)
    monkeypatch.setattr(insights, "meal_now", lambda: ("dinner", "North Indian"))
    user = make(diet="veg", allergens=["peanut"], budget=350)
    for _ in range(2):
        now = insights.suggestions(user)
    assert len(calls) == 1, "cached, including failures"
    assert (now["weather"] is None) == (answer[0] is None or len(answer) == 1)
    assert now["reason"].startswith(starts) and 1 <= len(now["dishes"]) <= 3
    assert len({d["restaurant_id"] for d in now["dishes"]}) == len(now["dishes"])
    with tx() as conn:
        for d in now["dishes"]:
            row = conn.execute(catalog.DISH_SQL + "WHERE d.id = %s", (d["id"],)).fetchone()
            assert row["is_open"] and row["city"] == "Bengaluru" and row["price"] <= 350
            assert not problems(row, "veg", ["peanut"]) and row["spice_level"] in spice
            if row["cuisine"] not in now["reason"]:
                assert "something" in now["reason"]


def test_the_second_weather_service_answers_when_the_first_is_full(make, monkeypatch):
    def get(url, **kwargs):
        request = httpx.Request("GET", url)
        if "open-meteo" in url:
            return httpx.Response(429, request=request)
        now = {
            "instant": {"details": {"air_temperature": 36}},
            "next_1_hours": {"details": {"precipitation_amount": 0}},
        }
        body = {"properties": {"timeseries": [{"data": now}]}}
        return httpx.Response(200, json=body, request=request)

    monkeypatch.setattr(insights.httpx, "get", get)
    now = insights.suggestions(make())
    assert now["weather"]["source"] == "MET Norway" and now["reason"].startswith("It's 36°C")


def test_no_dish_fits(make, sky):
    sky(24, 0)
    now = insights.suggestions(make(budget=1))
    assert now["dishes"] == [] and now["reason"].startswith("Nothing open")


@pytest.mark.parametrize(
    "utc, meal",
    [(0, "breakfast"), (6, "lunch"), (11, "an evening snack"), (14, "dinner")]
    + [(18, "a late-night treat"), (22, "a late-night treat")],
)
def test_meal_uses_india_time(utc, meal):
    assert insights.meal_now(datetime(2026, 12, 24, utc, tzinfo=UTC))[0] == meal


def test_insights_have_no_personal_data(make, sky):
    sky(24, 0)
    email, rare, common = f"{uuid.uuid4()}@example.com", uuid.uuid4().hex, uuid.uuid4().hex
    users = [make(email=email, password_hash="x"), make(), make()]
    for _ in range(4):
        catalog.search(users[0], query=rare)
    for u in users:
        catalog.search(u, query=f" {common.upper()} ")
        catalog.search(u, max_price=1)
    with pytest.raises(Rule):
        orders.preview(users[0])
    order(users[0], DOSA)
    with tx() as conn:
        terms = conn.execute("SELECT * FROM unmet_demand").fetchall()
    assert {"city": "Bengaluru", "looking_for": common, "searches": 3} in terms
    assert rare not in str(terms) and None not in [t["looking_for"] for t in terms]

    web = browser(users[0])
    body = web.get("/api/insights").json()
    text = json.dumps(body)
    assert not any(secret in text for secret in (email, rare, *(str(u.id) for u in users)))
    shapes = {
        "orders_by_evidence": {"evidence", "orders", "total"},
        "blocked": {"code", "times"},
        "unmet_demand": {"city", "looking_for", "searches"},
    }
    for key, columns in shapes.items():
        assert body[key] and all(set(row) == columns for row in body[key])
    assert set(body["funnel"]) == {"searches", "previews", "orders"}
    assert "EMPTY_CART" in [b["code"] for b in body["blocked"]]
    assert web.get("/api/suggestions").json()["usual"][0]["dish_id"] == DOSA


def test_insights_need_a_login(make):
    with tx() as conn:
        token, _ = issue_token(conn, make().id, label="AI")
    ai = {"Authorization": f"Bearer {token}"}
    assert TestClient(app).get("/api/insights", headers=ai).status_code == 401
    assert TestClient(app).get("/api/suggestions").status_code == 401


def test_suggestions_are_different_dishes(make):
    for city in ("Bengaluru", "Pune", "Delhi"):
        names = [d["name"].split(" (")[0] for d in insights.suggestions(make(city=city))["dishes"]]
        assert names and len(set(names)) == len(names)
