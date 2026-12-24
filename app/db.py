import hashlib
import os
import secrets
from contextlib import contextmanager
from functools import cache

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool


class Rule(Exception):
    """A request we refuse on purpose. The message tells the caller what to do next."""

    def __init__(self, code: str, message: str, **data):
        super().__init__(message)
        self.code, self.message, self.data = code, message, data


@cache
def pool() -> ConnectionPool:
    return ConnectionPool(
        os.environ["DATABASE_URL"],
        min_size=2,
        max_size=int(os.environ.get("DB_CONNECTIONS", "8")),
        timeout=10,  # then the visitor gets a clear "try again" instead of waiting half a minute
        kwargs={
            "row_factory": dict_row,
            "connect_timeout": 5,
            "tcp_user_timeout": 10_000,  # give up on a database that stopped answering
            "prepare_threshold": None,  # or a deploy that adds a column breaks the running server
        },
        check=ConnectionPool.check_connection,  # Neon drops connections when it sleeps
        open=True,
    )


@contextmanager
def tx():
    """One transaction: commits at the end of the block, undoes everything on an error."""
    with pool().connection() as conn:
        yield conn


def log(conn, user_id, source: str, kind: str, **data) -> None:
    conn.execute(
        "INSERT INTO events (user_id, source, kind, data) VALUES (%s, %s, %s, %s)",
        (user_id, source, kind, Jsonb(data)),
    )


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_urlsafe(18)}"
