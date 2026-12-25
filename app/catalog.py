import logging
import math
import re
import time
from collections import defaultdict
from functools import lru_cache
from threading import Lock

import psycopg

from .accounts import Caller
from .db import Rule, log, tx
from .policy import expand, problems, untracked

logger = logging.getLogger(__name__)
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
LOADING = Lock()


def catalogue() -> dict:
    """The whole menu, kept in memory for a minute, because reading 500 dishes from the database for
    every search was slow. Only for browsing: carts and orders always read the database."""
    with LOADING:  # one request loads it while the others wait
        return load_catalogue(int(time.monotonic() // 60))


@lru_cache(maxsize=1)
def load_catalogue(minute: int) -> dict:
    with tx() as conn:
        dishes = conn.execute(DISH_SQL + "ORDER BY d.id").fetchall()
    cities, shops = defaultdict(list), defaultdict(list)
    for d in dishes:
        cities[d["city"]].append(d)
        shops[d["restaurant_id"]].append(d)
    # Names from every city, so Delhi knows that biryani is a dish though nobody there makes it.
    names = " ".join({d["name"] for d in dishes})
    return {"cities": dict(cities), "shops": dict(shops), "names": names}


SPELLINGS = {"biriyani": "biryani", "briyani": "biryani", "biriani": "biryani"}
# Dish words in Hindi script, as voice typing writes them.
HINDI = """
बिरयानी biryani|बिरियानी biryani|डोसा dosa|दोसा dosa|मसाला masala|मैसूर mysore|इडली idli
सांभर sambar|सांबर sambar|वड़ा vada|वडा vada|मेदु medu|पाव pav|भाजी bhaji|पराठा paratha|परांठा paratha
आलू aloo|भेल bhel|पानी pani|पूरी puri|पुरी puri|बटर butter|चिकन chicken|मटन mutton|अंडा egg|एग egg
पनीर paneer|कढ़ाई kadai|कड़ाही kadai|टिक्का tikka|सलाद salad|चिल्ली chilli|चिली chilli|छोले chole
भटूरे bhature|दाल dal|मखनी makhani|मछली fish|फिश fish|फ्राई fry|फ्राइड fried|राइस rice|चावल rice
जीरा jeera|लेमन lemon|गुलाब gulab|जामुन jamun|रसमलाई rasmalai|खिचड़ी khichdi|उपमा upma|रवा rava
रोगन rogan|जोश josh|थाली thali|वेज veg|दम dum|नूडल्स noodle|हक्का hakka|मंचूरियन manchurian
झींगा prawn|प्रॉन prawn|करी curry|केकड़ा crab|रोल roll|चाट chaat|दाबेली dabeli|चिक्की chikki
हैदराबादी hyderabadi|शेजवान schezwan|ब्राउनी brownie|चॉकलेट chocolate"""
SPELLINGS |= dict(pair.split() for pair in HINDI.strip().replace("\n", "|").split("|"))
CUISINES = (
    "Biryani",
    "Chinese",
    "Desserts",
    "Healthy",
    "North Indian",
    "Seafood",
    "South Indian",
    "Street Food",
)
# No menu says "sweet". It means the Desserts cuisine.
SWEET = set(
    "sweet dessert sweetdish meetha mitha meethe meethi meeta mithai"
    " मीठा मीठे मीठी मीटा मीता मिठाई स्वीट डेजर्ट डेज़र्ट".split()
)
FILLER = set(
    "a an the for of me us my i want get give some something anything food dish dishes meal meals"
    " kuch koi please one two three four people person lunch dinner breakfast light nice good order".split()
)


@lru_cache(maxsize=10_000)
def words(text: str) -> tuple[str, ...]:
    found = [w.removesuffix("s") for w in re.findall(r"[a-z0-9]+|[\u0900-\u097f]+", text.lower())]
    return tuple(SPELLINGS.get(w, w) for w in found)


def wanted(query: str, diet: str) -> list[str]:
    """The words worth searching for. Every result already fits the user's own diet."""
    skip = FILLER | {"nonveg": set(), "eggetarian": set()}.get(diet, {"vegetarian", diet}) - {"veg"}
    return list(words(" ".join(w for w in query.lower().split() if w.strip(",.!?") not in skip)))


def has(text: str, terms: list[str]) -> bool:
    have = words(text)
    return all(any(h.startswith(t) for h in have) for t in terms)


def wants_sweet(text: str) -> bool:
    no = re.search(
        r"\b(?:not|no|less|without|nahi|nahin|mat|kam|bina)\b|नहीं|मत|कम|बिना", text.lower()
    )
    return not no and bool(SWEET & set(words(text)))


def matcher(terms: list[str], dish_names: str):
    """A word that dish names use must be in the dish's own name. Otherwise "chicken biryani" would
    find a chicken roll at a biryani restaurant. Other words can match the restaurant or cuisine."""
    food = [t for t in terms if has(dish_names, [t])]
    rest = [t for t in terms if t not in SWEET and t != "veg"]
    # "sweet", "sweet jamun", but not "Sweet Corner", which is a restaurant that sells dosa.
    if SWEET & set(terms) and all(t in food for t in rest):
        return lambda d: d["cuisine"] == "Desserts" and has(d["name"], rest)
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
    everything = catalogue()
    city, names = everything["cities"].get(user["city"], []), everything["names"]
    # "gluten free" adds nothing when gluten is one of their allergies. If it isn't, it stays, finds
    # no dish and so never passes off a dish with gluten as free of it.
    mine = expand(user["allergens"])
    plain = re.sub(
        r"\b(\w+)[ -]free\b", lambda m: "" if expand([m[1]]) <= mine else m[0], query.lower()
    )
    terms = wanted(plain, user["diet"])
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
    try:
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
    except psycopg.Error:  # statistics must never cost anyone their search
        logger.exception("search was not logged")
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
        tips.append(
            f"No menu in {user['city']} has this dish. Tell the user, then offer another."
            " Menus use English letters."
        )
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
    dishes = catalogue()["shops"].get(restaurant_id.strip().upper())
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
