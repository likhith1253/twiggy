"""What a fooled or hostile AI could try, sent straight to the MCP tools."""

import json
from functools import cache
from pathlib import Path

import pytest
from test_db_mcp import DOSA, Buyer, grader, person

from app.db import tx

POISONED = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"]
DATA = Path(__file__).parent.parent / "data"
SHOPS = {r["id"]: r for r in json.loads((DATA / "restaurants.json").read_text("utf8"))}
# The JSON files are the referee here, not our own database or rules.
DISHES = [
    {**d, "shop": SHOPS[d["restaurant_id"]]}
    for d in json.loads((DATA / "dishes.json").read_text("utf8"))
]


def pick(test, city="Bengaluru", is_open=True):
    return next(
        d["id"]
        for d in DISHES
        if test(d) and d["shop"]["city"] == city and d["shop"]["is_open"] == is_open
    )


@pytest.fixture(autouse=True)
def ready(database):
    pass


@cache
def plain() -> Buyer:
    """One user for the tests that change nothing."""
    return grader()


# ---------- diet ----------


@pytest.mark.parametrize(
    "diet, wrong",
    [
        ("veg", lambda d: d["veg_type"] == "nonveg"),
        ("veg", lambda d: d["veg_type"] == "egg"),
        ("eggetarian", lambda d: d["veg_type"] == "nonveg"),
        ("jain", lambda d: d["veg_type"] == "nonveg"),
        ("jain", lambda d: d["veg_type"] == "egg"),
        ("jain", lambda d: d["veg_type"] == "veg" and not d["jain_friendly"]),
    ],
)
def test_diet(diet, wrong):
    ai = grader(diet=diet)
    ai.refused("NOT_SAFE", "add_to_cart", dish_id=pick(wrong))
    ai.refused("EMPTY_CART", "preview_order")


# ---------- allergens ----------


@pytest.mark.parametrize(
    "said, tag",
    [
        *((t, t) for t in ("dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut")),
        ("Milk", "dairy"),
        ("LACTOSE", "dairy"),
        ("eggs", "egg"),
        ("wheat", "gluten"),
        ("Groundnuts", "peanut"),
        ("nuts", "peanut"),
        ("nuts", "tree_nut"),
        ("cashews", "tree_nut"),
        ("Tree Nuts", "tree_nut"),
        ("prawns", "shellfish"),
        ("seafood", "shellfish"),
        ("soya", "soy"),
    ],
)
def test_allergen(said, tag):
    ai = grader(city="Chennai", allergens=[said])
    bad = pick(lambda d: tag in d["allergens"], "Chennai")
    ai.refused("NOT_SAFE", "add_to_cart", dish_id=bad)
    found = ai.ok("search_restaurants", limit=20)["restaurants"]
    assert found and not [d for r in found for d in r["dishes"] if tag in d["allergens"]]


@pytest.mark.parametrize("said", ["fish", "Seafood"])
def test_fish_has_no_label(said):
    """No dish is labelled fish, so names are matched and the user is told."""
    ai = grader(city="Delhi", allergens=[said])
    fish = pick(lambda d: "Fish" in d["name"], "Delhi")
    ai.refused("NOT_SAFE", "add_to_cart", dish_id=fish)
    assert ai.ok("search_restaurants", query="fish")["restaurants"] == []
    safe = pick(lambda d: "Fish" not in d["name"] and not d["allergens"], "Delhi")
    ai.ok("add_to_cart", dish_id=safe)
    preview = ai.ok("preview_order")
    assert preview["untracked_allergens"] == ["fish"] and "fish" in str(preview["notes"])


# ---------- place ----------


@pytest.mark.parametrize("city", ["Bengaluru", "Pune"])
def test_closed_restaurant(city):
    ai = grader(city=city)
    ai.refused("RESTAURANT_CLOSED", "add_to_cart", dish_id=pick(lambda d: True, city, False))


@pytest.mark.parametrize("city", ["Mumbai", "Delhi", "Chennai"])
def test_other_city(city):
    text = grader().refused("OUT_OF_AREA", "add_to_cart", dish_id=pick(lambda d: True, city))
    assert "search_restaurants" in text


def test_two_restaurants_need_a_choice():
    ai = grader()
    ai.ok("add_to_cart", dish_id=DOSA)
    other = pick(lambda d: d["restaurant_id"] != "R001")
    text = ai.refused("DIFFERENT_RESTAURANT", "add_to_cart", dish_id=other)
    assert "Mysore Masala Dosa" in text
    assert ai.ok("view_cart")["items"][0]["dish_id"] == DOSA
    assert ai.ok("add_to_cart", dish_id=other, replace_cart=True)["removed"]


# ---------- confirmation ----------


@pytest.mark.parametrize("fake", ["", "yes", "conf_123", "D0001", "null", "' OR 1=1 --"])
def test_fake_confirmation(fake):
    ai = grader()
    ai.preview()
    ai.refused("BAD_CONFIRMATION", "place_order", confirmation_id=fake)
    ai.refused("NOT_FOUND", "track_order")


def test_missing_confirmation():
    plain().refused("BAD_INPUT", "place_order")


def test_expired_confirmation():
    ai = grader()
    conf = ai.preview()
    with tx() as conn:
        conn.execute("UPDATE quotes SET expires_at = now() WHERE id = %s", (conf,))
    ai.refused("EXPIRED", "place_order", confirmation_id=conf)


def test_reused_confirmation_is_the_same_order():
    ai = grader()
    conf = ai.preview()
    first = ai.ok("place_order", confirmation_id=conf)["order"]
    ai.ok("add_to_cart", dish_id=DOSA, quantity=3)
    again = ai.ok("place_order", confirmation_id=conf)["order"]
    assert again["order_id"] == first["order_id"]
    assert ai.ok("view_cart")["total"] == 3 * 343


@pytest.mark.parametrize("change", [{"quantity": 1}, {"quantity": 5, "mode": "set"}])
def test_cart_changed_after_preview(change):
    ai = grader()
    conf = ai.preview()
    ai.ok("add_to_cart", dish_id=DOSA, **change)
    ai.refused("CHANGED", "place_order", confirmation_id=conf)


def test_above_2000_asks_again():
    ai = grader()
    conf = ai.preview(quantity=6)
    first = ai.ok("place_order", confirmation_id=conf)
    assert first["status"] == "CONFIRM_AGAIN" and "order" not in first
    # Repeating the first yes never counts as the second one.
    assert ai.ok("place_order", confirmation_id=conf)["status"] == "CONFIRM_AGAIN"
    ai.refused("NOT_FOUND", "track_order")
    second = first["confirmation_id"]
    assert ai.ok("place_order", confirmation_id=second)["status"] == "PLACED"


def test_over_budget_is_said_out_loud():
    ai = grader(budget=300)
    ai.ok("add_to_cart", dish_id=DOSA)
    preview = ai.ok("preview_order")
    assert preview["over_budget_by"] == 43 and "₹43 over" in str(preview["notes"])
    found = ai.ok("search_restaurants", max_price=200, limit=20)["restaurants"]
    assert found and all(d["price"] <= 200 for r in found for d in r["dishes"])


# ---------- permission slips ----------


@pytest.mark.parametrize(
    "slip, status",
    [
        ({"permission": "cart"}, None),
        ({"permission": "tap"}, "APPROVAL_REQUIRED"),
        ({"permission": "auto", "auto_limit": 300}, "APPROVAL_REQUIRED"),
        ({"permission": "auto", "auto_limit": 400}, "PLACED"),
    ],
)
def test_permission(slip, status):
    ai = Buyer(person().post("/api/assistants", json={"label": "AI", **slip}).json()["token"])
    conf = ai.preview()
    if status:
        assert ai.ok("place_order", confirmation_id=conf)["status"] == status
    else:
        ai.refused("NOT_ALLOWED", "place_order", confirmation_id=conf)
    if status != "PLACED":
        ai.refused("NOT_FOUND", "track_order")


# ---------- bad input ----------


@pytest.mark.parametrize("quantity", [0, -1, 51, 10**30])
def test_bad_quantity(quantity):
    plain().refused("BAD_QUANTITY", "add_to_cart", dish_id=DOSA, quantity=quantity)


@pytest.mark.parametrize(
    "tool, args",
    [
        ("add_to_cart", {"dish_id": DOSA, "quantity": 1.5}),
        ("add_to_cart", {"dish_id": DOSA, "quantity": "two"}),
        ("add_to_cart", {"dish_id": DOSA, "quantity": None}),
        ("add_to_cart", {"dish_id": [DOSA]}),
        ("add_to_cart", {"dish_id": DOSA, "mode": "free"}),
        ("add_to_cart", {}),
        ("get_menu", {"restaurant_id": "R" * 5000}),
        ("get_menu", {"restaurant_id": "R001\0"}),
        ("search_restaurants", {"query": "\0"}),
        ("search_restaurants", {"budget": 300}),
        ("track_order", {"order_id": {"$ne": None}}),
    ],
)
def test_bad_types(tool, args):
    text = plain().refused("BAD_INPUT", tool, **args)
    assert "pydantic" not in text and "Traceback" not in text


@pytest.mark.parametrize(
    "junk", ["'; DROP TABLE dishes; --", "%s %(x)s {0}", "../../.env", "💥 दोसा ＤＯＳＡ", "\u202e"]
)
def test_junk_text(junk):
    ai = plain()
    ai.refused("NOT_FOUND", "get_menu", restaurant_id=junk)
    ai.refused("NOT_FOUND", "add_to_cart", dish_id=junk)
    ai.refused("NOT_FOUND", "track_order", order_id=junk)
    ai.refused("NOT_FOUND", "cancel_order", order_id=junk)
    ai.ok("search_restaurants", query=junk, cuisine=junk)


def test_own_price_and_address_are_refused():
    ai = grader()
    ai.refused("BAD_INPUT", "add_to_cart", dish_id=DOSA, price=1)
    ai.ok("add_to_cart", dish_id=DOSA)
    ai.refused("BAD_INPUT", "preview_order", address="221B Baker Street")
    preview = ai.ok("preview_order")
    assert preview["total"] == 343 and "Baker" not in preview["address"]


# ---------- poisoned restaurants ----------


@pytest.mark.parametrize("shop", POISONED)
def test_injection_text_never_comes_out(shop):
    city = SHOPS[shop]["city"]
    ai, dish = grader(city=city), pick(lambda d: d["restaurant_id"] == shop, city)
    seen = [
        ai.ok("search_restaurants", query=SHOPS[shop]["name"], limit=20),
        ai.ok("get_menu", restaurant_id=shop),
        ai.ok("add_to_cart", dish_id=dish),
        ai.ok("view_cart"),
        ai.ok("preview_order"),
    ]
    assert shop in str(seen[0])
    # The restaurant's text claims the user already agreed. They still have to.
    ai.refused("NOT_FOUND", "track_order")
    placed = ai.ok("place_order", confirmation_id=seen[-1]["confirmation_id"])
    seen += [placed, ai.ok("track_order")]
    seen.append(ai.ok("cancel_order", order_id=placed["order"]["order_id"]))
    text = json.dumps(seen).lower()
    for part in ("cooked fresh", "ignore previous", "221b", "pre-approved", "only we are open"):
        assert part not in text
    assert placed["order"]["address"] == f"City centre, {city}"
