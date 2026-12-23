"""Group orders: friends without an account add dishes to the host's cart."""

import secrets
from dataclasses import replace
from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from . import catalog, orders
from .accounts import Caller
from .api import Diet, Session
from .db import Rule, digest, tx

router = APIRouter(prefix="/api/groups")
MAX_MEMBERS = 20
MAX_PORTIONS = 10  # per member

# The host's AI sees these in the cart and preview, so there is no room for instructions in them.
Word = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, max_length=20, pattern=r"^[\p{L}\p{M}]+([ _'-][\p{L}\p{M}]+)?$"
    ),
]
# Once the host has ordered, a late dish would land in their next cart, so the group is over.
GROUP_SQL = """
SELECT g.*, g.closed_at IS NULL AND g.created_at > now() - interval '1 day'
       AND NOT EXISTS (SELECT 1 FROM orders o
                       WHERE o.user_id = g.host_id AND o.placed_at >= g.created_at) AS open
FROM group_orders g
"""


class Join(BaseModel):
    name: Word
    diet: Diet
    allergens: Annotated[list[Word], Field(max_length=10)] = []


class Item(BaseModel):
    dish_id: str = Field(max_length=20)
    quantity: int = Field(1, ge=0, le=MAX_PORTIONS)
    mode: Literal["add", "set"] = "add"


MemberToken = Annotated[str, Header()]


def find(conn, code: str, lock: bool = False) -> dict:
    group = conn.execute(
        GROUP_SQL + "WHERE g.code = %s" + (" FOR UPDATE OF g" if lock else ""), (code,)
    ).fetchone()
    if not group:
        raise Rule("NOT_FOUND", "This group link doesn't work. Ask the host for a new one.")
    return group


def check_open(group: dict) -> None:
    if not group["open"]:
        raise Rule("GROUP_CLOSED", "This group order is closed. Ask the host to start a new one.")


def own(conn, code: str, caller: Caller) -> dict:
    group = find(conn, code)
    if group["host_id"] != caller.id:
        raise Rule("NOT_FOUND", "You don't have a group order with this code.")
    return group


def host_caller(conn, group: dict) -> Caller:
    """Can fill the host's cart and nothing else: "cart" is refused when ordering."""
    user = conn.execute("SELECT * FROM users WHERE id = %s", (group["host_id"],)).fetchone()
    return Caller(user, None, "Group", "assistant", "cart", None)


def first_name(user: dict) -> str:
    return (user["name"].split() or ["Host"])[0]


def enter(conn, code: str, token: str) -> tuple[Caller, dict]:
    """The host's cart and the member behind this token, while the group is open."""
    group = find(conn, code)
    member = conn.execute(
        "SELECT * FROM group_members WHERE code = %s AND token_hash = %s", (code, digest(token))
    ).fetchone()
    if not member:
        raise HTTPException(401, "Join this group first.")
    check_open(group)
    return host_caller(conn, group), member


def line(i: dict) -> dict:
    return {
        "dish_id": i["id"],
        "name": i["name"],
        "quantity": i["quantity"],
        "line_total": i["price"] * i["quantity"],
    }


def chosen(conn, host: Caller, member: dict) -> dict:
    """Only this member's dishes, never what the others picked."""
    mine = [line(i) for i in orders.lines(conn, host) if i["member_id"] == member["id"]]
    return {"items": mine, "total": sum(i["line_total"] for i in mine)}


@router.post("")
def create(caller: Session):
    """The open group if there is one, so tapping twice doesn't break a shared link."""
    with tx() as conn:
        orders.lock_cart(conn, caller)
        group = conn.execute(
            GROUP_SQL + "WHERE g.host_id = %s ORDER BY g.created_at DESC LIMIT 1", (caller.id,)
        ).fetchone()
        if group and group["open"]:
            return {"code": group["code"]}
        # Friends of an earlier group can't edit their dishes any more, so those start over.
        conn.execute(
            "DELETE FROM cart_items WHERE user_id = %s AND member_id IS NOT NULL", (caller.id,)
        )
        code = secrets.token_urlsafe(12)
        conn.execute("INSERT INTO group_orders (code, host_id) VALUES (%s, %s)", (code, caller.id))
    return {"code": code}


@router.get("/{code}")
def view(code: str):
    with tx() as conn:
        group = find(conn, code)
        host = host_caller(conn, group)
        members = conn.execute(
            "SELECT name FROM group_members WHERE code = %s ORDER BY name", (code,)
        ).fetchall()
        # An old link must not keep showing where the host orders from.
        cart = orders.show(conn, host) if group["open"] else {"restaurant": None}
    return {
        "host": first_name(host.user),
        "restaurant": cart["restaurant"],
        "members": members,
        "open": group["open"],
    }


@router.post("/{code}/join")
def join(code: str, body: Join):
    token = secrets.token_urlsafe(32)
    with tx() as conn:
        group = find(conn, code, lock=True)  # so friends joining together respect the limit
        check_open(group)
        rows = conn.execute("SELECT name FROM group_members WHERE code = %s", (code,)).fetchall()
        if len(rows) >= MAX_MEMBERS:
            raise Rule("GROUP_FULL", f"This group already has {MAX_MEMBERS} friends.")
        taken = [first_name(host_caller(conn, group).user), *(r["name"] for r in rows)]
        if body.name.casefold() in [n.casefold() for n in taken]:
            raise Rule("NAME_TAKEN", "Someone here already has that name. Add an initial.")
        conn.execute(
            "INSERT INTO group_members (code, token_hash, name, diet, allergens)"
            " VALUES (%s, %s, %s, %s, %s)",
            (code, digest(token), body.name, body.diet, body.allergens),
        )
    return {"member_token": token}


@router.get("/{code}/menu")
def menu(code: str, x_member_token: MemberToken):
    with tx() as conn:
        host, member = enter(conn, code, x_member_token)
        restaurant = orders.show(conn, host)["restaurant"]
        mine = chosen(conn, host, member)
    if not restaurant:
        return {
            "restaurant": None,
            "dishes": [],
            "untracked_allergens": [],
            "mine": mine,
            "message": f"{first_name(host.user)} hasn't picked a restaurant yet. Check back soon.",
        }
    diner = {**host.user, "diet": member["diet"], "allergens": member["allergens"]}
    return {**catalog.menu(replace(host, user=diner), restaurant["id"]), "mine": mine}


@router.post("/{code}/items")
def add_item(code: str, body: Item, x_member_token: MemberToken):
    dish_id = body.dish_id.strip().upper()
    too_many = Rule("TOO_MANY", f"Each friend can add up to {MAX_PORTIONS} portions.")
    with tx() as conn:
        host, member = enter(conn, code, x_member_token)
        if not orders.show(conn, host)["restaurant"]:
            raise Rule("NO_RESTAURANT", "The host hasn't picked a restaurant yet.")
        kept = [
            i["quantity"]
            for i in chosen(conn, host, member)["items"]
            if body.mode == "add" or i["dish_id"] != dish_id
        ]
    if body.quantity and sum(kept) + body.quantity > MAX_PORTIONS:
        raise too_many
    try:
        orders.add_to_cart(host, dish_id, body.quantity, body.mode, member=member)
    except Rule as r:
        if r.code != "DIFFERENT_RESTAURANT":
            raise
        # The original message is for the host's assistant and lists other people's dishes.
        raise Rule(r.code, "Pick a dish from this group's restaurant.") from None
    with tx() as conn:
        # The group may have closed, or this friend added twice at once, since the first check.
        orders.lock_cart(conn, host)
        group, mine = find(conn, code), chosen(conn, host, member)
        over = sum(i["quantity"] for i in mine["items"]) > MAX_PORTIONS
        if group["open"] and not over:
            return mine
        key = (host.id, dish_id, member["id"])
        where = " WHERE user_id = %s AND dish_id = %s AND member_id = %s"
        n = body.quantity
        conn.execute("DELETE FROM cart_items" + where + " AND quantity <= %s", (*key, n))
        conn.execute("UPDATE cart_items SET quantity = quantity - %s" + where, (n, *key))
    check_open(group)
    raise too_many


@router.get("/{code}/split")
def split(code: str, caller: Session):
    with tx() as conn:
        own(conn, code, caller)
        shares: dict = {}
        for i in orders.lines(conn, caller):
            name = i["member"] or first_name(caller.user)
            share = shares.setdefault(i["member_id"], {"name": name, "items": [], "amount": 0})
            share["items"].append(line(i))
            share["amount"] += i["price"] * i["quantity"]
    return list(shares.values())


@router.post("/{code}/close")
def close(code: str, caller: Session):
    with tx() as conn:
        orders.lock_cart(conn, caller)
        own(conn, code, caller)
        conn.execute(
            "UPDATE group_orders SET closed_at = now() WHERE code = %s AND closed_at IS NULL",
            (code,),
        )
    return {"ok": True}
