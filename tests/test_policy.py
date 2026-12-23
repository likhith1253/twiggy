import pytest

from app.policy import expand, problems, untracked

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


@pytest.mark.parametrize(
    "tag, said",
    [
        ("dairy", "dairy products|milk products|Milk allergy|Milk Protein|butter|ghee|curd|yogurt"),
        ("dairy", "cream|casein|diary|dairy-free|no dairy|MILK|Lactose"),
        ("gluten", "glutten|maida|atta|bread|semolina|celiac|wheat flour|gluten intolerance"),
        ("peanut", "penuts|peanut butter|peanut allergy|moongphali|ground-nut|pea nut|PEANUTS"),
        ("tree_nut", "cashew nuts|kaju|badam|hazelnut|pecan|Tree Nuts|tree-nuts|tree nut allergy"),
        ("egg", "egg white|eggs allergy|anda|Eggs"),
        ("shellfish", "shellfishes|jhinga|squid|Shell Fish|prawns|crabs|Crustaceans"),
        ("soy", "soya bean|soy sauce|tofu|soybeans"),
        ("dairy", "दूध|khoya"),
        ("peanut", "मूंगफली|singdana"),
    ],
)
def test_everyday_words_for_allergens(tag, said):
    for word in said.split("|"):
        assert expand([word]) == {tag}, word


def test_words_that_are_not_allergens():
    assert expand(["none", "", "No allergies"]) == set()
    assert expand(["milk, penuts and sesame"]) == {"dairy", "peanut", "sesame"}
    assert expand(["nut free"]) == {"peanut", "tree_nut"}
    assert expand(["sesame", "Mustard seeds", "chicken"]) == {"sesame", "mustard", "chicken"}
    assert expand(["peanut sesame"]) == {"peanut", "sesame"}
