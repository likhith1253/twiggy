import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import timedelta
from threading import BoundedSemaphore

from .db import Rule, digest, log, tx
from .policy import DIETS

SCRYPT = {"n": 2**14, "r": 8, "p": 1}
# Hashing is slow on purpose. One at a time leaves a small server free to answer everyone else,
# and a short line means a login crowd can't hold every worker thread.
HASHING = BoundedSemaphore(1)
LINE = BoundedSemaphore(5)
CITY_ALIASES = {
    "bangalore": "bengaluru",
    "bombay": "mumbai",
    "new delhi": "delhi",
    "madras": "chennai",
    "poona": "pune",
}


@dataclass(frozen=True)
class Caller:
    """Who is asking, and what the token they used is allowed to do."""

    user: dict
    token_id: str
    label: str
    kind: str  # "session" is the person logged in on Twiggy, "assistant" is any AI
    permission: str  # "cart", "tap" or "auto"
    auto_limit: int | None

    @property
    def id(self):
        return self.user["id"]


def scrypt(password: str, salt: bytes) -> bytes:
    if not LINE.acquire(blocking=False):
        raise Rule("TRY_AGAIN", "Many people are logging in right now. Try again in a moment.")
    try:
        with HASHING:
            return hashlib.scrypt(password.encode(), salt=salt, **SCRYPT)
    finally:
        LINE.release()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${scrypt(password, salt).hex()}"


def check_password(password: str, stored: str) -> bool:
    salt, want = stored.split("$")
    return hmac.compare_digest(scrypt(password, bytes.fromhex(salt)), bytes.fromhex(want))


DUMMY_HASH = hash_password("no such user")


def city_name(city: str) -> str:
    name = city.strip().lower()
    return CITY_ALIASES.get(name, name)


def city_centre(conn, city: str) -> dict:
    row = conn.execute(
        "SELECT city, avg(lat) AS lat, avg(lng) AS lng FROM restaurants "
        "WHERE lower(city) = %s GROUP BY city",
        (city_name(city),),
    ).fetchone()
    if not row:
        raise Rule("UNKNOWN_CITY", f"We don't deliver in {city!r} yet.")
    return row


def create_user(
    conn,
    *,
    name,
    diet,
    allergens,
    city,
    budget,
    address=None,
    email=None,
    password_hash=None,
    google_sub=None,
) -> dict:
    if diet not in DIETS:
        raise Rule("BAD_DIET", f"diet must be one of {', '.join(DIETS)}")
    # The dataset has coordinates only for restaurants, so an address counts as its city centre.
    place = city_centre(conn, city)
    user = conn.execute(
        "INSERT INTO users (email, password_hash, name, diet, allergens, city, address, lat, lng,"
        " budget, google_sub, profile_done)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)"
        " ON CONFLICT DO NOTHING RETURNING *",
        (
            email and email.strip().lower(),
            password_hash,
            name,
            diet,
            allergens,
            place["city"],
            address or f"City centre, {place['city']}",
            place["lat"],
            place["lng"],
            budget,
            google_sub,
            google_sub is None,  # Google doesn't know what someone can eat
        ),
    ).fetchone()
    if not user:
        raise Rule("EMAIL_TAKEN", "That email already has an account. Log in instead.")
    log(conn, user["id"], "twiggy", "user_created", city=place["city"], diet=diet)
    return user


def update_profile(caller: Caller, changes: dict, new_allergens: tuple | list = ()) -> dict:
    """changes may hold name, diet, allergens, city, address, budget."""
    with tx() as conn:
        # Read under a lock, or two saves at once could undo each other and lose an allergy.
        saved = conn.execute(
            "SELECT * FROM users WHERE id = %s FOR NO KEY UPDATE", (caller.id,)
        ).fetchone()
        user = {**saved, **changes}
        user["allergens"] = [*user["allergens"], *new_allergens]
        if user["diet"] not in DIETS:
            raise Rule("BAD_DIET", f"diet must be one of {', '.join(DIETS)}")
        place = city_centre(conn, user["city"])
        if user["address"] == f"City centre, {saved['city']}":  # the default follows the city
            user["address"] = f"City centre, {place['city']}"
        return conn.execute(
            "UPDATE users SET name = %s, diet = %s, allergens = %s, city = %s, address = %s,"
            " lat = %s, lng = %s, budget = %s, profile_done = profile_done OR %s"
            " WHERE id = %s RETURNING *",
            (
                user["name"],
                user["diet"],
                user["allergens"],
                place["city"],
                user["address"],
                place["lat"],
                place["lng"],
                user["budget"],
                {"diet", "allergens"} <= changes.keys(),
                caller.id,
            ),
        ).fetchone()


def delete_user(caller: Caller) -> None:
    """Everything that belongs to them goes too: orders, payments, chat, assistants."""
    with tx() as conn:
        conn.execute("DELETE FROM users WHERE id = %s", (caller.id,))
        conn.execute("DELETE FROM events WHERE user_id = %s", (caller.id,))


def login(email: str, password: str) -> dict:
    with tx() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE email = %s", (email.strip().lower(),)
        ).fetchone()
    # Someone who uses Google has no password. Hash anyway, so timing doesn't reveal who exists.
    stored = user and user["password_hash"]
    ok = check_password(password, stored or DUMMY_HASH)
    if not (stored and ok):
        raise Rule("BAD_LOGIN", "Wrong email or password.")
    return user


def issue_token(
    conn, user_id, *, label, kind="assistant", permission="tap", auto_limit=None, days=None
) -> tuple[str, dict]:
    """Returns the secret, shown once, and the stored row."""
    secret = "twg_" + secrets.token_urlsafe(32)
    row = conn.execute(
        "INSERT INTO tokens (hash, user_id, label, kind, permission, auto_limit, expires_at) "
        "VALUES (%s, %s, %s, %s, %s, %s, now() + %s) RETURNING *",
        (
            digest(secret),
            user_id,
            label,
            kind,
            permission,
            auto_limit,
            days and timedelta(days=days),
        ),
    ).fetchone()
    return secret, row


def resolve(secret: str | None, kind: str | None = None) -> Caller | None:
    """The caller behind a token, or None if it is unknown, expired or revoked."""
    if not secret:
        return None
    with tx() as conn:
        user = conn.execute(
            "SELECT u.*, t.id AS token_id, t.label, t.kind, t.permission, t.auto_limit"
            " FROM tokens t JOIN users u ON u.id = t.user_id WHERE t.hash = %s"
            " AND t.revoked_at IS NULL AND (t.expires_at IS NULL OR t.expires_at > now())",
            (digest(secret),),
        ).fetchone()
    if not user or (kind and user["kind"] != kind):
        return None
    token = [user.pop(k) for k in ("token_id", "label", "kind", "permission", "auto_limit")]
    return Caller(user, *token)


def active(caller: Caller) -> bool:
    """Has this login or assistant been cut off since the request began?"""
    with tx() as conn:
        return bool(
            conn.execute(
                "SELECT 1 FROM tokens WHERE id = %s AND revoked_at IS NULL"
                " AND (expires_at IS NULL OR expires_at > now())",
                (caller.token_id,),
            ).fetchone()
        )
