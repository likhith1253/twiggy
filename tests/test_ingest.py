import os

import psycopg
import pytest
from pydantic import ValidationError

from app.ingest import Dish, check, load, read

restaurants, dishes = read()


def test_dataset_passes_checks():
    assert (len(restaurants), len(dishes)) == (120, 3000)


@pytest.mark.parametrize(
    "change, message",
    [
        ({"restaurant_id": "R999", "id": "new"}, "without a restaurant"),
        ({"veg_type": "nonveg", "jain_friendly": True, "id": "new"}, "not veg"),
        ({}, "duplicate id"),
    ],
)
def test_bad_dish_is_rejected(change, message):
    with pytest.raises(ValueError, match=message):
        check(restaurants, [*dishes, dishes[0].model_copy(update=change)])


def test_unknown_allergen_is_rejected():
    with pytest.raises(ValidationError):
        Dish.model_validate({**dishes[0].model_dump(), "allergens": ["peanuts"]})


@pytest.mark.skipif("DATABASE_URL" not in os.environ, reason="needs Postgres")
def test_loading_twice_adds_nothing():
    url = os.environ["DATABASE_URL"]
    load(url)
    load(url)
    with psycopg.connect(url) as conn:
        assert conn.execute("SELECT count(*) FROM restaurants").fetchone() == (120,)
        assert conn.execute("SELECT count(*) FROM dishes").fetchone() == (3000,)
