import math
import re

from .accounts import Caller
from .db import Rule, log, tx
from .policy import problems, untracked

ROAD_FACTOR, KMPH = 1.3, 25  # roads are longer than a straight line, scooters average 25 km/h


def travel_minutes(lat1, lng1, lat2, lng2) -> float:
    lat1, lng1, lat2, lng2 = map(math.radians, (lat1, lng1, lat2, lng2))
    a = (
        math.sin((lat2 - lat1) / 2) ** 2
        + math.cos(lat1) * math.cos(lat2) * math.sin((lng2 - lng1) / 2) ** 2
    )
    return 12742 * math.asin(math.sqrt(a)) * ROAD_FACTOR / KMPH * 60


def eta(dish: dict, user: dict) -> int:
    ride = travel_minutes(dish["lat"], dish["lng"], user["lat"], user["lng"])
    return math.ceil(dish["prep_minutes"] + ride)


# Restaurant descriptions are left out everywhere: some of them try to give orders to the AI.
DISH_SQL = """
SELECT d.id, d.name, d.price, d.veg_type, d.jain_friendly, d.spice_level, d.allergens,
       d.prep_minutes, d.rating::float, d.restaurant_id, r.name AS restaurant, r.cuisine, r.city,
       r.lat, r.lng, r.is_open, r.open_hours, r.price_band, r.rating::float AS restaurant_rating
FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
"""


SPELLINGS = {"biriyani": "biryani", "briyani": "biryani", "biriani": "biryani"}
FILLER = set(
    "a an the for of me us my i want get give some something anything food dish dishes meal meals"
    " please one two three four people person lunch dinner breakfast light nice good order".split()
)


def words(text: str) -> list[str]:
    found = [w.removesuffix("s") for w in re.findall(r"[a-z0-9]+", text.lower())]
    return [SPELLINGS.get(w, w) for w in found]


def wanted(query: str, diet: str) -> list[str]:
    """The words worth searching for. Every result already fits the user's own diet."""
    skip = FILLER | {"nonveg": set(), "eggetarian": set()}.get(diet, {"vegetarian", diet}) - {"veg"}
    return words(" ".join(w for w in query.lower().split() if w.strip(",.!?") not in skip))


def has(text: str, terms: list[str]) -> bool:
    have = words(text)
    return all(any(h.startswith(t) for h in have) for t in terms)


def matcher(terms: list[str], dish_names: list[str]):
    """A word that dish names use must be in the dish's own name. Otherwise "chicken biryani" would
    find a chicken roll at a biryani restaurant. Other words can match the restaurant or cuisine."""
    food = [t for t in terms if has(" ".join(dish_names), [t])]
    # "Dosa House" names a place. "dosa" alone is the dish, even if a place has it in its name.
    place = len(food) < len(terms)
    return lambda d: (
        place
        and has(d["restaurant"], terms)
        or has(d["name"], food)
        and has(f"{d['name']} {d['restaurant']} {d['cuisine']}", terms)
    )


def brief(dish: dict, user: dict) -> dict:
    keys = ("id", "name", "price", "veg_type", "jain_friendly", "spice_level", "allergens")
    return {**{k: dish[k] for k in keys}, "rating": dish["rating"], "eta_minutes": eta(dish, user)}


def search(
    caller: Caller,
    query: str = "",
    cuisine: str | None = None,
    veg_only: bool = False,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    limit: int = 5,
    sort: str = "rating",
) -> dict:
    """Open restaurants in the user's city, each with its best dishes this user can eat."""
    user = caller.user
    with tx() as conn:
        city = conn.execute(DISH_SQL + "WHERE r.city = %s", (user["city"],)).fetchall()
        # From every city, so Delhi knows that biryani is a dish even though nobody there makes it.
        names = [d["name"] for d in conn.execute("SELECT DISTINCT name FROM dishes")]
    terms = wanted(query, user["diet"])
    if "spicy" in terms:  # no dish has this in its name, so it can only mean the spice level
        terms.remove("spicy")
        min_spice = max(min_spice or 0, 3)
    filters = {
        "query": (" ".join(terms), matcher(terms, names)),
        "cuisine": (cuisine, lambda d: words(cuisine) == words(d["cuisine"])),
        "veg_only": (veg_only, lambda d: d["veg_type"] == "veg"),
        "max_price": (max_price, lambda d: d["price"] <= max_price),
        "min_rating": (min_rating, lambda d: d["restaurant_rating"] >= min_rating),
        "max_eta_minutes": (max_eta_minutes, lambda d: eta(d, user) <= max_eta_minutes),
        "min_spice": (min_spice, lambda d: d["spice_level"] >= min_spice),
        "max_spice": (max_spice, lambda d: d["spice_level"] <= max_spice),
    }
    active = {k: test for k, (value, test) in filters.items() if value not in (None, "", False)}
    fits = [d for d in city if all(test(d) for test in active.values())]
    safe = [d for d in fits if not problems(d, user["diet"], user["allergens"])]
    found = [d for d in safe if d["is_open"]]
    result = {
        "restaurants": group(found, user, limit, sort),
        "total_matches": len(found),
        "budget": user["budget"],
        "hidden_for_diet_or_allergens": len(fits) - len(safe),
        "hidden_because_closed": len(safe) - len(found),
        "untracked_allergens": untracked(user["allergens"]),
    }
    if not found:
        result["suggestions"] = relax(city, active, user, result)
    with tx() as conn:
        log(
            conn,
            user["id"],
            caller.label,
            "search",
            query=query,
            filters=sorted(active),
            city=user["city"],
            cuisine=cuisine,
            found=len(found),
        )
    return result


def group(dishes: list[dict], user: dict, limit: int, sort: str = "rating") -> list[dict]:
    first = {"rating": lambda d: 0, "price": lambda d: d["price"], "eta": lambda d: eta(d, user)}
    dishes = sorted(
        dishes,
        key=lambda d: (first[sort](d), -d["rating"], eta(d, user), d["price"], d["id"]),
    )
    shops: dict[str, dict] = {}
    for d in dishes:
        shop = shops.setdefault(
            d["restaurant_id"],
            {
                "id": d["restaurant_id"],
                "name": d["restaurant"],
                "cuisine": d["cuisine"],
                "rating": d["restaurant_rating"],
                "price_band": d["price_band"],
                "open_hours": d["open_hours"],
                "dishes": [],
            },
        )
        if len(shop["dishes"]) < 3:
            shop["dishes"].append(brief(d, user))
    return list(shops.values())[: max(1, min(limit, 20))]


def relax(city: list[dict], active: dict, user: dict, result: dict) -> list[str]:
    """Which single change would give results? Never suggests an unsafe dish."""
    tips = []
    if "query" in active and not any(active["query"](d) for d in city):
        tips.append(f"No menu in {user['city']} has this dish. Tell the user, then offer another.")
    if result["hidden_for_diet_or_allergens"]:
        tips.append("Matching dishes exist, but none fit this user's diet and allergens.")
    if result["hidden_because_closed"]:
        tips.append("Matching dishes exist, but those restaurants are closed.")
    ok = [d for d in city if d["is_open"] and not problems(d, user["diet"], user["allergens"])]
    for name in active:
        near = [d for d in ok if all(test(d) for k, test in active.items() if k != name)]
        if not near:
            continue
        if name == "max_price":
            tips.append(f"The cheapest match costs ₹{min(d['price'] for d in near)}.")
        elif name == "max_eta_minutes":
            tips.append(f"The fastest match takes {min(eta(d, user) for d in near)} minutes.")
        else:
            tips.append(f"{len(near)} dishes match without the {name} filter.")
    return tips


def menu(caller: Caller, restaurant_id: str) -> dict:
    user = caller.user
    with tx() as conn:
        dishes = conn.execute(
            DISH_SQL + "WHERE r.id = %s ORDER BY d.id", (restaurant_id.strip().upper(),)
        ).fetchall()
    if not dishes:
        raise Rule("NOT_FOUND", f"No restaurant {restaurant_id!r}. Use an id from search.")
    first = dishes[0]
    return {
        "restaurant": {
            "id": first["restaurant_id"],
            "name": first["restaurant"],
            "cuisine": first["cuisine"],
            "city": first["city"],
            "rating": first["restaurant_rating"],
            "is_open": first["is_open"],
            "open_hours": first["open_hours"],
            "delivers_to_user": first["city"] == user["city"],
        },
        "dishes": [
            {**brief(d, user), "blocked": problems(d, user["diet"], user["allergens"])}
            for d in dishes
        ],
        "untracked_allergens": untracked(user["allergens"]),
    }
