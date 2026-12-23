"""Food safety rules. Plain functions with no database, so every rule can be tested alone."""

import re

DIETS = ("veg", "jain", "eggetarian", "nonveg")
TAGS = {"dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"}

SYNONYMS = {
    "milk": ["dairy"],
    "lactose": ["dairy"],
    "cheese": ["dairy"],
    "paneer": ["dairy"],
    "wheat": ["gluten"],
    "groundnut": ["peanut"],
    "nut": ["peanut", "tree_nut"],
    "treenut": ["tree_nut"],
    "cashew": ["tree_nut"],
    "almond": ["tree_nut"],
    "walnut": ["tree_nut"],
    "pistachio": ["tree_nut"],
    "prawn": ["shellfish"],
    "shrimp": ["shellfish"],
    "crab": ["shellfish"],
    "lobster": ["shellfish"],
    "crustacean": ["shellfish"],
    "seafood": ["shellfish", "fish"],
    "soya": ["soy"],
    "soybean": ["soy"],
}


def expand(allergens: list[str]) -> set[str]:
    """Turn what people say ("Nuts", "milk") into dataset tags. Unknown words are kept."""
    out = set()
    for raw in allergens:
        word = re.sub(r"[\s_-]+", "_", raw.strip().lower())
        if not word:
            continue
        for form in (word, word.replace("_", ""), word.removesuffix("s")):
            form = form.removesuffix("s") if form not in TAGS else form
            if form in TAGS or form in SYNONYMS:
                out.update(SYNONYMS.get(form, [form]))
                break
        else:
            out.add(word.removesuffix("s"))
    return out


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
    found += [f"name mentions {a}" for a in sorted(avoid - TAGS) if a.replace("_", " ") in name]
    return found
