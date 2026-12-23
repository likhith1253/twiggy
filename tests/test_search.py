import json
from pathlib import Path

import pytest

from app.catalog import matcher

DATA = Path(__file__).parent.parent / "data"
SHOPS = {r["id"]: r for r in json.loads((DATA / "restaurants.json").read_text("utf8"))}
MENU = [
    {
        **d,
        "restaurant": SHOPS[d["restaurant_id"]]["name"],
        **{k: SHOPS[d["restaurant_id"]][k] for k in ("cuisine", "city")},
    }
    for d in json.loads((DATA / "dishes.json").read_text("utf8"))
]


def find(query, city):
    dishes = [d for d in MENU if d["city"] == city]
    return list(filter(matcher(query, sorted({d["name"] for d in MENU})), dishes))


@pytest.mark.parametrize("city", sorted({s["city"] for s in SHOPS.values()}))
def test_a_dish_search_never_returns_another_dish(city):
    for d in find("chicken biryani", city):
        assert "chicken" in d["name"].lower() and "biryani" in d["name"].lower()


def test_cuisine_and_restaurant_names_still_work():
    chinese = find("chinese", "Bengaluru")
    assert chinese and {d["cuisine"] for d in chinese} == {"Chinese"}
    shop = SHOPS["R001"]
    assert len(find(shop["name"], shop["city"])) >= sum(d["restaurant_id"] == "R001" for d in MENU)
