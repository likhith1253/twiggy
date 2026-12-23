"""Food safety rules. Plain functions with no database, so every rule can be tested alone."""

import re
from difflib import get_close_matches
from functools import lru_cache

DIETS = ("veg", "jain", "eggetarian", "nonveg")
TAGS = {"dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"}

# What people say, and the menu tags it means. "fish" is not a menu tag, see untracked().
MEANS = {
    "dairy": "milk lactose cheese paneer butter ghee curd dahi yogurt yoghurt cream casein whey"
    " doodh malai buttermilk khoya mawa दूध दही घी पनीर मक्खन मलाई",
    "gluten": "wheat maida atta flour bread semolina rava suji sooji barley rye celiac coeliac गेहूं मैदा आटा सूजी",
    "peanut": "groundnut moongphali mungfali singdana peanutbutter मूंगफली",
    "tree_nut": "treenut cashew cashewnut kaju almond badam walnut akhrot pistachio pista"
    " hazelnut pecan macadamia almondmilk dryfruit काजू बादाम अखरोट पिस्ता",
    "egg": "anda eggwhite eggyolk mayonnaise mayo अंडा अंडे",
    "shellfish": "prawn shrimp crab lobster crustacean jhinga squid oyster clam mussel scallop झींगा",
    "soy": "soya soybean soyabean soymilk soyamilk tofu edamame सोया",
    "fish": "machli machhli salmon tuna मछली",
}
SYNONYMS = {word: {tag} for tag, words in MEANS.items() for word in [tag, *words.split()]}
SYNONYMS |= {"nut": {"peanut", "tree_nut"}, "seafood": {"shellfish", "fish"}}
FILLER = set(
    "allergy allergic allergen allergie free no none nil na nothing to any all and or of the"
    " product item food protein intolerance intolerant sensitivity sensitive disease"
    " sauce bean seed white yolk powder oil solid".split()
)


def lookup(phrase: str) -> set[str]:
    """The tags for one exact word or phrase, or nothing if we don't know it."""
    word = re.sub(r"[\s_-]+", "", phrase.strip().lower())
    forms = (word, word.removesuffix("s"), word.removesuffix("es"))
    return next((SYNONYMS[f] for f in forms if f in SYNONYMS), set())


def expand(allergens: list[str]) -> frozenset[str]:
    """Turn what people say ("Nuts", "milk products", "penuts") into menu tags. When unsure this
    blocks too much, never too little. Words we can't place are kept as they are."""
    return expand_text(",".join(allergens).lower())


@lru_cache(maxsize=2000)  # a search asks this once per dish, and typo matching is slow
def expand_text(allergens: str) -> frozenset[str]:
    out = set()
    for raw in re.split(r"[,;/&+\n]| and ", allergens):
        said = [
            w.removesuffix("s") for w in re.findall(r"[^\W_\u0900-\u097f]+|[\u0900-\u097f]+", raw)
        ]
        said = [w for w in said if w not in FILLER]
        if known := lookup(raw) or lookup(" ".join(said)):
            out |= known
            continue
        # "cashew nuts" means cashews, so the plain "nut" counts only when it stands alone.
        exact = [w for w in said if lookup(w) and w != "nut"] or [w for w in said if w == "nut"]
        rest = [w for w in said if w not in exact and w != "nut"]
        typos = [m for w in rest for m in get_close_matches(w, SYNONYMS, n=1, cutoff=0.8)]
        for word in exact + typos:
            out |= lookup(word)
        if not (exact or typos):
            out |= {" ".join(said)} if said else set()
        else:  # "peanut sesame": keep sesame too, so the user hears that menus don't label it
            out |= {w for w in rest if not get_close_matches(w, SYNONYMS, n=1, cutoff=0.8)}
    return frozenset(out)


def untracked(allergens: list[str]) -> list[str]:
    """Allergens the menu has no tag for, such as fish. We can only match dish names."""
    return sorted(expand(allergens) - TAGS)


def problems(dish: dict, diet: str, allergens: list[str]) -> list[str]:
    """Reasons this person must not be given this dish. Empty means no known problem."""
    found = []
    if diet == "jain" and not (dish["veg_type"] == "veg" and dish["jain_friendly"]):
        found.append("not marked Jain-friendly")
    elif diet == "veg" and dish["veg_type"] != "veg":
        found.append("not vegetarian")
    elif diet == "eggetarian" and dish["veg_type"] == "nonveg":
        found.append("contains meat or seafood")
    avoid = expand(allergens)
    found += [f"contains {a}" for a in sorted(avoid & set(dish["allergens"]))]
    name = dish["name"].lower()
    found += [f"name mentions {a}" for a in sorted(avoid - TAGS) if a in name]
    return found
