"""What a user usually orders, what suits them right now, and totals for the insights page."""

import logging
import time
from datetime import UTC, datetime, timedelta, timezone

import httpx
from fastapi import APIRouter

from .accounts import Caller, city_centre
from .api import Anyone, Session
from .catalog import DISH_SQL, brief
from .db import tx
from .policy import problems

router = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)
INDIA = timezone(timedelta(hours=5, minutes=30))
HOT = 32  # °C
MEALS = [  # from this hour in India, the meal, and a cuisine that suits it
    (5, "breakfast", "South Indian"),
    (11, "lunch", "Biryani"),
    (16, "an evening snack", "Street Food"),
    (19, "dinner", "North Indian"),
    (23, "a late-night treat", "Desserts"),
]
forecasts: dict[str, tuple[float, dict | None]] = {}  # city: (good until, weather)


def can_have(dish: dict, user: dict) -> bool:
    return (
        dish["is_open"]
        and dish["city"] == user["city"]
        and not problems(dish, user["diet"], user["allergens"])
    )


def usual(caller: Caller, limit: int = 3) -> list[dict]:
    """The dishes this user orders most for themself. Friends' dishes don't count."""
    with tx() as conn:
        rows = conn.execute(
            DISH_SQL.replace("SELECT", "SELECT u.times,", 1)
            + "JOIN (SELECT item->>'dish_id' AS id, count(*) AS times, max(placed_at) AS latest"
            " FROM orders, jsonb_array_elements(snapshot->'items') AS item"
            " WHERE user_id = %s AND cancelled_at IS NULL AND item->>'for' IS NULL GROUP BY 1) u"
            " ON u.id = d.id ORDER BY u.times DESC, u.latest DESC, d.id",
            (caller.id,),
        ).fetchall()
    return [
        {
            "dish_id": d["id"],
            "name": d["name"],
            "restaurant": d["restaurant"],
            "restaurant_id": d["restaurant_id"],
            "times": d["times"],
        }
        for d in rows
        if can_have(d, caller.user)
    ][:limit]


def open_meteo(at: dict) -> tuple[float, float]:
    r = httpx.get(
        "https://api.open-meteo.com/v1/forecast",
        params={
            "latitude": at["lat"],
            "longitude": at["lon"],
            "current": "temperature_2m,precipitation",
        },
        timeout=2,
    )
    now = r.raise_for_status().json()["current"]
    return float(now["temperature_2m"]), float(now["precipitation"])


def met_norway(at: dict) -> tuple[float, float]:
    r = httpx.get(
        "https://api.met.no/weatherapi/locationforecast/2.0/compact",
        params=at,
        headers={"User-Agent": "food-weather/1.0"},  # they refuse the default one
        timeout=3,
    )
    now = r.raise_for_status().json()["properties"]["timeseries"][0]["data"]
    rain = now["next_1_hours"]["details"]["precipitation_amount"]
    return float(now["instant"]["details"]["air_temperature"]), float(rain)


# Open-Meteo counts calls per address, and a host's address is shared with other apps.
SOURCES = [
    ("Open-Meteo", "https://open-meteo.com/", open_meteo),
    ("MET Norway", "https://www.met.no/en", met_norway),
]


def weather(city: str) -> dict | None:
    """Now, at the city's centre: the user's own location is never sent."""
    until, seen = forecasts.get(city, (0, None))
    if time.monotonic() < until:
        return seen
    with tx() as conn:
        place = city_centre(conn, city)
    at = {"lat": round(place["lat"], 2), "lon": round(place["lng"], 2)}
    seen, minutes = None, 5  # don't make every visitor wait while the services are down
    for name, link, ask in SOURCES:
        try:
            degrees, rain = ask(at)
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
            logger.warning("weather from %s: %r", name, error)
            continue
        seen = {"temperature_c": degrees, "raining": rain > 0, "source": name, "link": link}
        minutes = 30
        break
    forecasts[city] = (time.monotonic() + minutes * 60, seen)
    return seen


def weather_now(city: str) -> str:
    """For Genie's prompt. Uses the forecast the page already loaded, so a reply never waits."""
    until, seen = forecasts.get(city, (0, None))
    if not seen or time.monotonic() > until:
        return ""
    rain = ", raining" if seen["raining"] else ""
    return f" Weather: {seen['temperature_c']:.0f}°C{rain}."


def meal_now(now: datetime | None = None) -> tuple[str, str]:
    hour = (now or datetime.now(UTC)).astimezone(INDIA).hour
    # Before 5 it is still last night.
    return next((m[1:] for m in reversed(MEALS) if hour >= m[0]), MEALS[-1][1:])


def suggestions(caller: Caller) -> dict:
    user, sky, (meal, cuisine) = caller.user, weather(caller.user["city"]), meal_now()
    with tx() as conn:
        rows = conn.execute(
            DISH_SQL + "WHERE r.city = %s AND d.price <= %s ORDER BY d.rating DESC, d.price, d.id",
            (user["city"], user["budget"]),
        ).fetchall()
    dishes = [d for d in rows if can_have(d, user)]
    suited = [d for d in dishes if d["cuisine"] == cuisine]
    cuisine = {"Desserts": "dessert"}.get(cuisine, cuisine)
    options = [
        (f"How about some {cuisine} for {meal}?", suited),
        ("These are open now and fit your diet and budget.", dishes),
        ("Nothing open near you fits your diet and budget right now.", []),
    ]
    if sky and (sky["raining"] or sky["temperature_c"] >= HOT):
        if sky["raining"]:
            why, word = f"It's raining in {user['city']}", "spicy"
        else:
            why, word = f"It's {sky['temperature_c']:.0f}°C in {user['city']}", "mild"

        def fits(d):
            return d["spice_level"] >= 3 if word == "spicy" else d["spice_level"] <= 1

        options = [
            (f"{why}, so how about some {word} {cuisine} for {meal}?", list(filter(fits, suited))),
            (f"{why}, so how about something {word} for {meal}?", list(filter(fits, dishes))),
            *options,
        ]
    # The first idea with a dish behind it wins, so the sentence is always true.
    reason, picks = next((o for o in options if o[1]), options[-1])
    best: dict[str, dict] = {}  # one dish per restaurant, and never the same dish twice
    names = set()
    for d in picks:
        name = d["name"].split(" (")[0]  # "Pav Bhaji (Large)" is still Pav Bhaji
        if d["restaurant_id"] not in best and name not in names:
            best[d["restaurant_id"]] = d
            names.add(name)
    return {
        "reason": reason,
        "weather": sky,
        "dishes": [
            {
                **brief(d, user),
                "restaurant": d["restaurant"],
                "restaurant_id": d["restaurant_id"],
            }
            for d in list(best.values())[:3]
        ],
    }


@router.get("/suggestions")
def suggest(caller: Anyone):
    return {"usual": usual(caller), "now": suggestions(caller)}


@router.get("/insights")
def insights(caller: Session):
    with tx() as conn:
        return {
            "orders_by_evidence": conn.execute(
                "SELECT * FROM orders_by_evidence ORDER BY orders DESC, evidence"
            ).fetchall(),
            "blocked": conn.execute(
                "SELECT * FROM blocked_actions ORDER BY times DESC, code"
            ).fetchall(),
            "unmet_demand": conn.execute(
                "SELECT * FROM unmet_demand ORDER BY searches DESC, city, looking_for LIMIT 20"
            ).fetchall(),
            "funnel": conn.execute("SELECT * FROM funnel").fetchone(),
            "note": "A search shows up here once 3 different people have tried it.",
        }
