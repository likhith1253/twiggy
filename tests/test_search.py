import json
from pathlib import Path

import pytest

from app.catalog import matcher, wanted, wants_sweet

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


def find(query, city, diet="nonveg"):
    dishes = [d for d in MENU if d["city"] == city]
    return list(filter(matcher(wanted(query, diet), " ".join(d["name"] for d in MENU)), dishes))


@pytest.mark.parametrize("city", sorted({s["city"] for s in SHOPS.values()}))
def test_a_dish_search_never_returns_another_dish(city):
    for d in find("chicken biryani", city):
        assert "chicken" in d["name"].lower() and "biryani" in d["name"].lower()


def test_cuisine_and_restaurant_names_still_work():
    chinese = find("chinese", "Bengaluru")
    assert chinese and {d["cuisine"] for d in chinese} == {"Chinese"}
    shop = SHOPS["R001"]
    assert len(find(shop["name"], shop["city"])) >= sum(d["restaurant_id"] == "R001" for d in MENU)


@pytest.mark.parametrize("query", ["dosa", "dosas", "a dosa please"])
def test_one_word_means_the_dish_not_the_place(query):
    found = find(query, "Pune")
    assert found and all("Dosa" in d["name"] for d in found)


def test_everyday_phrases():
    assert find("Biriyani", "Mumbai") == find("biryani for two", "Mumbai") != []
    assert {d["cuisine"] for d in find("chinese food", "Bengaluru")} == {"Chinese"}
    assert len(find("light jain lunch", "Pune", "jain")) == 500


@pytest.mark.parametrize("query", ["something sweet", "sweets", "kuch meetha", "मीठा", "dessert"])
def test_sweet_means_only_desserts(query):
    found = find(query, "Bengaluru", "veg")
    assert found and {d["cuisine"] for d in found} == {"Desserts"}


def test_sweet_with_a_dish_and_sweet_in_a_restaurant_name():
    assert {d["name"].split(" (")[0] for d in find("sweet gulab jamun", "Bengaluru")} == {
        "Gulab Jamun"
    }
    corner = find("sweet corner", "Bengaluru")
    assert corner and all(d["restaurant"].startswith("Sweet Corner") for d in corner)
    assert not wants_sweet("not too sweet") and wants_sweet("Something sweet.")
