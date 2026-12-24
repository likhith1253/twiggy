"""Load data/*.json into Postgres. Safe to run again: existing rows are updated."""

import os
from pathlib import Path
from typing import Literal

import psycopg
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter

ROOT = Path(__file__).parent.parent
Allergen = Literal["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"]


class Row(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Restaurant(Row):
    id: str
    name: str
    city: str
    cuisine: str
    description: str
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    rating: float = Field(ge=0, le=5)
    open_hours: str
    is_open: bool
    price_band: int = Field(ge=1, le=3)


class Dish(Row):
    id: str
    restaurant_id: str
    name: str
    veg_type: Literal["veg", "egg", "nonveg"]
    jain_friendly: bool
    spice_level: int = Field(ge=0, le=5)
    allergens: list[Allergen]
    price: int = Field(gt=0)
    prep_minutes: int = Field(gt=0)
    rating: float = Field(ge=0, le=5)


def read(folder: Path = ROOT / "data") -> tuple[list[Restaurant], list[Dish]]:
    restaurants = TypeAdapter(list[Restaurant]).validate_json(
        (folder / "restaurants.json").read_bytes()
    )
    dishes = TypeAdapter(list[Dish]).validate_json((folder / "dishes.json").read_bytes())
    check(restaurants, dishes)
    return restaurants, dishes


def check(restaurants: list[Restaurant], dishes: list[Dish]) -> None:
    """Checks that need more than one row."""
    ids = {r.id for r in restaurants}
    if len(ids) != len(restaurants) or len({d.id for d in dishes}) != len(dishes):
        raise ValueError("duplicate id")
    if orphans := [d.id for d in dishes if d.restaurant_id not in ids]:
        raise ValueError(f"dishes without a restaurant: {orphans[:5]}")
    if wrong := [d.id for d in dishes if d.jain_friendly and d.veg_type != "veg"]:
        raise ValueError(f"jain dishes that are not veg: {wrong[:5]}")


def upsert(cur: psycopg.Cursor, table: str, rows: list[Row]) -> None:
    # Table and column names come from the models above, never from user input.
    cols = list(type(rows[0]).model_fields)
    cur.executemany(
        f"INSERT INTO {table} ({', '.join(cols)}) VALUES ({', '.join(f'%({c})s' for c in cols)}) "
        f"ON CONFLICT (id) DO UPDATE SET {', '.join(f'{c} = EXCLUDED.{c}' for c in cols[1:])}",
        [r.model_dump() for r in rows],
    )


def load(url: str) -> None:
    restaurants, dishes = read()
    with psycopg.connect(url) as conn, conn.cursor() as cur:
        cur.execute((Path(__file__).parent / "schema.sql").read_text())
        cur.execute((Path(__file__).parent / "views.sql").read_text())
        conn.commit()  # these lock whole tables, so the running app must not wait for the rest
        # One transaction: either the whole menu loads or none of it.
        upsert(cur, "restaurants", restaurants)
        upsert(cur, "dishes", dishes)
        # Previews nobody ordered and old logins are of no use any more.
        cur.execute(
            "DELETE FROM quotes q WHERE expires_at < now() - interval '1 day'"
            " AND NOT EXISTS (SELECT FROM orders WHERE quote_id = q.id)"
            " AND NOT EXISTS (SELECT FROM quotes s JOIN orders o ON o.quote_id = s.id"
            " WHERE s.confirms = q.id)"
        )
        cur.execute("DELETE FROM oauth_grants WHERE expires_at < now()")
        cur.execute(
            "DELETE FROM tokens WHERE least(expires_at, revoked_at) < now() - interval '30 days'"
        )
        cur.execute("DELETE FROM events WHERE kind = 'search' AND at < now() - interval '90 days'")
    print(f"loaded {len(restaurants)} restaurants and {len(dishes)} dishes")


if __name__ == "__main__":
    load(os.environ["DATABASE_URL"])
