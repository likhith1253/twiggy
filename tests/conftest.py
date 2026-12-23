import os

os.environ["RATE_LIMITS"] = "off"  # hundreds of test users share one address

import pytest

from app import accounts, orders
from app.db import tx
from app.ingest import load

if "DATABASE_URL" not in os.environ:
    collect_ignore_glob = ["test_db_*.py"]


@pytest.fixture(scope="session")
def database():
    load(os.environ["DATABASE_URL"])


@pytest.fixture
def make(database):
    """make(diet="veg", permission="auto") returns a new user's Caller."""

    def new(permission="auto", auto_limit=None, kind="assistant", **user):
        user = {"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 500, **user}
        with tx() as conn:
            row = accounts.create_user(conn, name="Test", **user)
            secret, _ = accounts.issue_token(
                conn,
                row["id"],
                label="test",
                kind=kind,
                permission=permission,
                auto_limit=auto_limit,
            )
        return accounts.resolve(secret)

    return new


@pytest.fixture
def at_speed(monkeypatch):
    return lambda speed: monkeypatch.setattr(orders, "SPEED", speed)
