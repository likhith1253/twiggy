import pytest

from app.policy import problems, untracked

FISH_FRY = {"name": "Fish Fry", "veg_type": "nonveg", "jain_friendly": False, "allergens": []}
EGG_RICE = {**FISH_FRY, "name": "Egg Fried Rice", "veg_type": "egg", "allergens": ["egg", "soy"]}
CHIKKI = {
    "name": "Peanut Chikki",
    "veg_type": "veg",
    "jain_friendly": True,
    "allergens": ["peanut"],
}
DAL = {"name": "Dal Makhani", "veg_type": "veg", "jain_friendly": False, "allergens": ["dairy"]}


@pytest.mark.parametrize(
    "dish, diet, allergens, allowed",
    [
        (EGG_RICE, "eggetarian", [], True),
        (EGG_RICE, "veg", [], False),
        (FISH_FRY, "eggetarian", [], False),
        (CHIKKI, "jain", [], True),
        (DAL, "jain", [], False),
        (DAL, "veg", ["Milk"], False),
        (CHIKKI, "veg", ["nuts"], False),
        (CHIKKI, "veg", ["tree nuts"], True),
        (EGG_RICE, "nonveg", ["Eggs"], False),
        (FISH_FRY, "nonveg", ["fish"], False),
        (FISH_FRY, "nonveg", ["seafood"], False),
        (FISH_FRY, "nonveg", ["shellfish"], True),
    ],
)
def test_who_can_eat_what(dish, diet, allergens, allowed):
    assert (problems(dish, diet, allergens) == []) is allowed


def test_untracked_allergens_are_reported():
    assert untracked(["fish", "milk", "Mustard"]) == ["fish", "mustard"]
