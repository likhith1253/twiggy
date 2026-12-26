import json
import math
import os
from contextlib import suppress
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from functools import wraps

from psycopg.types.json import Jsonb

from .accounts import Caller
from .catalog import DISH_SQL, travel_minutes
from .db import Rule, digest, log, new_id, tx
from .policy import problems, untracked

QUOTE_MINUTES = 10
CONFIRM_AGAIN_ABOVE = 2000  # rupees
MAX_QUANTITY = 50
# Order time runs this many times faster than real time, so a demo shows the whole delivery.
SPEED = float(os.environ.get("ORDER_SPEED", "6"))
ACCEPT_AFTER, PREPARE_AFTER = 1, 9  # minutes of order time


def logged(fn):
    """Record every refusal. The refused work is rolled back, so this uses its own transaction."""

    @wraps(fn)
    def run(caller: Caller, *args, **kwargs):
        try:
            return fn(caller, *args, **kwargs)
        except Rule as r:
            with tx() as conn:
                log(conn, caller.id, caller.label, "refused", action=fn.__name__, code=r.code)
            raise

    return run


# ---------- cart ----------


def lock_cart(conn, caller: Caller) -> tuple[Caller, dict]:
    """Every cart change and order takes these locks first, so they can't overlap. The user is read
    again, because an allergy may have been saved while this request waited. Saving a profile and
    disconnecting an assistant need the same rows, so they happen fully before or fully after."""
    user = conn.execute(
        "SELECT * FROM users WHERE id = %s FOR NO KEY UPDATE", (caller.id,)
    ).fetchone()
    if caller.token_id:
        token = conn.execute(
            "SELECT revoked_at FROM tokens WHERE id = %s FOR SHARE", (caller.token_id,)
        ).fetchone()
        if not token or token["revoked_at"]:
            raise Rule("NOT_ALLOWED", "The user disconnected this assistant.")
    conn.execute("INSERT INTO carts (user_id) VALUES (%s) ON CONFLICT DO NOTHING", (caller.id,))
    cart = conn.execute(
        "SELECT * FROM carts WHERE user_id = %s FOR UPDATE", (caller.id,)
    ).fetchone()
    return replace(caller, user=user), cart


def lines(conn, caller: Caller) -> list[dict]:
    return conn.execute(
        DISH_SQL.replace(
            "SELECT",
            "SELECT c.quantity, c.member_id, m.name AS member,"
            " m.diet AS member_diet, m.allergens AS member_allergens,",
            1,
        )
        + "JOIN cart_items c ON c.dish_id = d.id LEFT JOIN group_members m ON m.id = c.member_id "
        "WHERE c.user_id = %s ORDER BY d.id, m.name NULLS FIRST",
        (caller.id,),
    ).fetchall()


def eater(line: dict, user: dict) -> tuple[str, list[str]]:
    """Each dish is checked against the person who will eat it."""
    if line.get("member_id"):
        return line["member_diet"], line["member_allergens"]
    return user["diet"], user["allergens"]


def check_dish(dish: dict, user: dict, diet: str, allergens: list[str]) -> None:
    if dish["city"] != user["city"]:
        raise Rule("OUT_OF_AREA", f"{dish['restaurant']} only delivers in {dish['city']}.")
    if not dish["is_open"]:
        raise Rule("RESTAURANT_CLOSED", f"{dish['restaurant']} is closed. Search for another one.")
    if why := problems(dish, diet, allergens):
        raise Rule(
            "NOT_SAFE",
            f"{dish['name']} is blocked for this person: {', '.join(why)}. Offer another dish.",
            reasons=why,
        )


def show(conn, caller: Caller) -> dict:
    items = lines(conn, caller)
    return {
        "restaurant": items
        and {"id": items[0]["restaurant_id"], "name": items[0]["restaurant"]}
        or None,
        "items": [
            {
                "dish_id": i["id"],
                "name": i["name"],
                "veg_type": i["veg_type"],
                "quantity": i["quantity"],
                "price": i["price"],
                "line_total": i["price"] * i["quantity"],
                "for": i["member"],
            }
            for i in items
        ],
        "total": sum(i["price"] * i["quantity"] for i in items),
    }


def view_cart(caller: Caller) -> dict:
    with tx() as conn:
        return show(conn, caller)


@logged
def add_to_cart(
    caller: Caller,
    dish_id: str,
    quantity: int = 1,
    mode: str = "add",
    replace_cart: bool = False,
    member: dict | None = None,
) -> dict:
    """mode "add" increases the quantity, "set" makes it exact and 0 removes the dish."""
    if mode not in ("add", "set"):
        raise Rule("BAD_MODE", 'mode must be "add" or "set".')
    if not (0 if mode == "set" else 1) <= quantity <= MAX_QUANTITY:
        raise Rule("BAD_QUANTITY", f"quantity must be between 1 and {MAX_QUANTITY}.")
    member_id = member and member["id"]
    with tx() as conn:
        caller, cart = lock_cart(conn, caller)
        user = caller.user
        dish = conn.execute(DISH_SQL + "WHERE d.id = %s", (dish_id.strip().upper(),)).fetchone()
        if not dish:
            raise Rule("NOT_FOUND", f"No dish {dish_id!r}. Use an id from search or the menu.")
        key = (caller.id, dish["id"], member_id)
        removed = []
        if quantity == 0:
            conn.execute(
                "DELETE FROM cart_items WHERE user_id = %s AND dish_id = %s"
                " AND member_id IS NOT DISTINCT FROM %s",
                key,
            )
        else:
            diet, allergens = (
                (member["diet"], member["allergens"])
                if member
                else (user["diet"], user["allergens"])
            )
            check_dish(dish, user, diet, allergens)
            if cart["restaurant_id"] not in (None, dish["restaurant_id"]):
                removed = show(conn, caller)["items"]
                if removed and not replace_cart:
                    raise Rule(
                        "DIFFERENT_RESTAURANT",
                        "The cart has dishes from another restaurant. Ask the user, then call"
                        " again with replace_cart=true to empty it first.",
                        would_remove=[i["name"] for i in removed],
                    )
                conn.execute("DELETE FROM cart_items WHERE user_id = %s", (caller.id,))
            row = conn.execute(
                "INSERT INTO cart_items (user_id, dish_id, member_id, quantity)"
                " VALUES (%s, %s, %s, %s) ON CONFLICT (user_id, dish_id, member_id) DO UPDATE"
                " SET quantity = EXCLUDED.quantity + CASE WHEN %s THEN cart_items.quantity"
                " ELSE 0 END WHERE EXCLUDED.quantity + CASE WHEN %s THEN cart_items.quantity"
                " ELSE 0 END <= %s RETURNING quantity",
                (*key, quantity, mode == "add", mode == "add", MAX_QUANTITY),
            ).fetchone()
            if not row:
                raise Rule("BAD_QUANTITY", f"The cart can hold {MAX_QUANTITY} of one dish.")
            log(conn, caller.id, caller.label, "cart_changed", dish=dish["id"], **row)
        conn.execute(
            "UPDATE carts SET restaurant_id = (SELECT d.restaurant_id FROM cart_items c"
            " JOIN dishes d ON d.id = c.dish_id WHERE c.user_id = %s LIMIT 1) WHERE user_id = %s",
            (caller.id, caller.id),
        )
        return {**show(conn, caller), "removed": [i["name"] for i in removed]}


def remove_friend_dish(caller: Caller, dish_id: str, name: str) -> dict:
    """The host takes a friend's dish out of a group cart."""
    with tx() as conn:
        caller, _ = lock_cart(conn, caller)
        conn.execute(
            "DELETE FROM cart_items c USING group_members m WHERE m.id = c.member_id"
            " AND c.user_id = %s AND c.dish_id = %s AND m.name = %s",
            (caller.id, dish_id, name),
        )
        return show(conn, caller)


# ---------- quote ----------


def snapshot(conn, caller: Caller) -> dict:
    """Everything the user is agreeing to, after checking every rule against live data."""
    user, items = caller.user, lines(conn, caller)
    if not items:
        raise Rule("EMPTY_CART", "The cart is empty. Add a dish first.")
    if not user["profile_done"]:
        raise Rule(
            "PROFILE_NEEDED",
            "The user must save their diet and allergies on their Twiggy profile page first.",
        )
    for i in items:
        check_dish(i, user, *eater(i, user))
    cart = show(conn, caller)
    first = items[0]
    ride = math.ceil(travel_minutes(first["lat"], first["lng"], user["lat"], user["lng"]))
    people = [(user["diet"], user["allergens"])] + [
        (i["member_diet"], i["member_allergens"]) for i in items if i["member_id"]
    ]
    address = user["address"]
    if user["city"].lower() not in address.lower():  # a street name can exist in two cities
        address = f"{address}, {user['city']}"
    return {
        **cart,
        "address": address,
        "prep_minutes": max(i["prep_minutes"] for i in items),
        "ride_minutes": ride,
        "eta_minutes": max(i["prep_minutes"] for i in items) + ride,
        "checks": ["restaurant open", "delivers to your city", "diet", "allergens"],
        "untracked_allergens": sorted({u for _, a in people for u in untracked(a)}),
        "over_budget_by": max(0, cart["total"] - user["budget"]),
    }


def fingerprint(snap: dict) -> str:
    return digest(json.dumps(snap, sort_keys=True))


def save_quote(conn, caller: Caller, snap: dict, confirms: str | None = None) -> dict:
    return conn.execute(
        "INSERT INTO quotes (id, user_id, snapshot, total, expires_at, confirms)"
        " VALUES (%s, %s, %s, %s, now() + %s, %s) RETURNING *",
        (
            new_id("conf"),
            caller.id,
            Jsonb(snap),
            snap["total"],
            timedelta(minutes=QUOTE_MINUTES),
            confirms,
        ),
    ).fetchone()


@logged
def preview(caller: Caller) -> dict:
    with tx() as conn:
        caller, _ = lock_cart(conn, caller)
        snap = snapshot(conn, caller)
        quote = save_quote(conn, caller, snap)
        log(conn, caller.id, caller.label, "previewed", total=snap["total"])
        again = conn.execute(
            "SELECT 1 FROM orders WHERE user_id = %s AND cancelled_at IS NULL"
            " AND placed_at > now() - interval '10 minutes' AND snapshot->'items' = %s LIMIT 1",
            (caller.id, Jsonb(snap["items"])),
        ).fetchone()
    notes = []
    if again:
        notes.append("You ordered exactly this a few minutes ago. This would be a second order.")
    if snap["over_budget_by"]:
        notes.append(f"This is ₹{snap['over_budget_by']} over the usual budget.")
    if snap["untracked_allergens"]:
        names = ", ".join(snap["untracked_allergens"])
        notes.append(f"Restaurants don't label {names}, so we only matched dish names.")
    if snap["total"] > CONFIRM_AGAIN_ABOVE:
        notes.append(f"Orders above ₹{CONFIRM_AGAIN_ABOVE} need a second yes.")
    return {
        **snap,
        "confirmation_id": quote["id"],
        "expires_at": quote["expires_at"].isoformat(),
        "notes": notes,
        "next_step": "Show the user the items, total and address. Order only after they say yes.",
    }


def needs_tap(conn, caller: Caller, total: int) -> str | None:
    """Why the person has to approve this order themselves, or None."""
    if caller.permission == "tap":
        return "This assistant needs the user's approval for every order."
    if caller.auto_limit is not None:
        # Counted per day, so a large order can't be split into small ones.
        spent = conn.execute(
            "SELECT coalesce(sum(total), 0) AS s FROM orders WHERE token_id = %s"
            " AND cancelled_at IS NULL AND placed_at > now() - interval '1 day'",
            (caller.token_id,),
        ).fetchone()["s"]
        if spent + total > caller.auto_limit:
            return (
                f"The user lets this assistant spend ₹{caller.auto_limit} a day without asking."
                f" It has used ₹{spent}, and this order is ₹{total}."
            )
    return None


@logged
def place(caller: Caller, confirmation_id: str) -> dict:
    """status is PLACED, CONFIRM_AGAIN (new id) or APPROVAL_REQUIRED (user must tap)."""
    if caller.permission == "cart":
        raise Rule("NOT_ALLOWED", "The user lets this assistant fill the cart but not order.")
    with tx() as conn:
        caller, _ = lock_cart(conn, caller)
        quote = conn.execute(
            "SELECT *, expires_at <= now() AS expired FROM quotes"
            " WHERE id = %s AND user_id = %s FOR UPDATE",
            (confirmation_id.strip(), caller.id),
        ).fetchone()
        if not quote:
            raise Rule("BAD_CONFIRMATION", "Unknown confirmation id. Call preview_order first.")
        done = conn.execute(ORDER_SQL + "WHERE o.quote_id = %s", (quote["id"],)).fetchone()
        if done and done["cancelled_at"]:
            raise Rule("CANCELLED", "That order was cancelled. Call preview_order to order again.")
        if done:  # a retry must never buy dinner twice
            return {"status": "PLACED", "order": describe(done)}
        if quote["expired"]:
            raise Rule("EXPIRED", "That confirmation expired. Call preview_order again.")
        snap = snapshot(conn, caller)
        if fingerprint(snap) != fingerprint(quote["snapshot"]):
            raise Rule(
                "CHANGED",
                "The cart, price or address changed since the preview. Call preview_order again"
                " and show the user the new total.",
            )
        if snap["total"] > CONFIRM_AGAIN_ABOVE and not quote["confirms"]:
            second = conn.execute(
                "SELECT * FROM quotes WHERE confirms = %s", (quote["id"],)
            ).fetchone() or save_quote(conn, caller, snap, confirms=quote["id"])
            log(conn, caller.id, caller.label, "asked_again", total=snap["total"])
            return {
                "status": "CONFIRM_AGAIN",
                "confirmation_id": second["id"],
                "message": f"No order yet. The total is ₹{snap['total']}. Ask the user again and"
                " call place_order with this new confirmation_id if they say yes.",
            }
        if caller.kind == "session":
            evidence = "human_tapped"
        else:
            evidence = quote["evidence"] or "agent_asserted"
            # A yes reported by the AI app is recorded, but only a real tap counts as one.
            if evidence != "human_tapped" and (why := needs_tap(conn, caller, snap["total"])):
                log(conn, caller.id, caller.label, "approval_asked", quote=quote["id"])
                return {
                    "status": "APPROVAL_REQUIRED",
                    "confirmation_id": quote["id"],
                    "approval_path": f"/approve/{quote['id']}",
                    "message": f"No order yet. {why} Give them the approval link, then call"
                    " place_order again with the same confirmation_id.",
                }
        receipt = {
            "kind": caller.kind,  # an assistant may call itself anything, even "Twiggy"
            "assistant": caller.label,
            "permission": caller.permission,
            "auto_limit": caller.auto_limit,
            "evidence": evidence,
            "checks": snap["checks"],
            "snapshot_hash": fingerprint(snap),
        }
        order = conn.execute(
            "INSERT INTO orders (id, user_id, quote_id, restaurant_id, token_id, snapshot,"
            " receipt, total) VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *",
            (
                new_id("ord"),
                caller.id,
                quote["id"],
                snap["restaurant"]["id"],
                caller.token_id,
                Jsonb(snap),
                Jsonb(receipt),
                snap["total"],
            ),
        ).fetchone()
        conn.execute("DELETE FROM cart_items WHERE user_id = %s", (caller.id,))
        conn.execute("UPDATE carts SET restaurant_id = NULL WHERE user_id = %s", (caller.id,))
        log(
            conn,
            caller.id,
            caller.label,
            "ordered",
            order=order["id"],
            restaurant=snap["restaurant"]["id"],
            city=caller.user["city"],
            total=snap["total"],
            evidence=evidence,
        )
        return {"status": "PLACED", "order": describe(order)}


def approve(caller: Caller, confirmation_id: str, evidence: str = "human_tapped") -> dict:
    """Record the user's own yes. Assistants may only report "client_prompted"."""
    if caller.kind != "session" and evidence != "client_prompted":
        raise Rule("NOT_ALLOWED", "Only the logged-in user can approve an order.")
    with tx() as conn:
        quote = (
            conn.execute(
                "UPDATE quotes SET approved_at = now(), evidence = %s"
                " WHERE id = %s AND user_id = %s AND expires_at > now()"
                " AND evidence IS DISTINCT FROM 'human_tapped' RETURNING *",
                (evidence, confirmation_id, caller.id),
            ).fetchone()
            or conn.execute(
                "SELECT * FROM quotes WHERE id = %s AND user_id = %s AND approved_at IS NOT NULL",
                (confirmation_id, caller.id),
            ).fetchone()
        )
        if not quote:
            raise Rule("BAD_CONFIRMATION", "This order can't be approved any more. Preview again.")
        log(conn, caller.id, caller.label, "approved", evidence=evidence, total=quote["total"])
        return {"approved": True, **quote["snapshot"]}


def pending(caller: Caller, confirmation_id: str) -> dict:
    """The exact order the approval page shows."""
    with tx() as conn:
        quote = conn.execute(
            "SELECT snapshot, approved_at, expires_at, expires_at <= now() AS expired,"
            " EXISTS (SELECT 1 FROM orders WHERE quote_id = quotes.id) AS ordered"
            " FROM quotes WHERE id = %s AND user_id = %s",
            (confirmation_id, caller.id),
        ).fetchone()
        asked = conn.execute(
            "SELECT source FROM events WHERE kind = 'approval_asked' AND user_id = %s"
            " AND data->>'quote' = %s ORDER BY id DESC LIMIT 1",
            (caller.id, confirmation_id),
        ).fetchone()
    if not quote:
        raise Rule("NOT_FOUND", "No such order to approve.")
    return {
        **quote["snapshot"],
        "asked_by": asked and asked["source"],
        "approved": quote["approved_at"] is not None,
        "expired": quote["expired"],
        "ordered": quote["ordered"],
        "expires_at": quote["expires_at"].isoformat(),
    }


# ---------- after ordering ----------

ORDER_SQL = """SELECT o.*, coalesce(
    (SELECT p.status FROM payments p WHERE p.order_id = o.id AND p.status IN ('paid', 'refunded')
     ORDER BY p.status LIMIT 1), 'on_delivery') AS payment
FROM orders o """  # "paid" sorts before "refunded": a second payment that went back doesn't matter


def timeline(order: dict) -> list[tuple[str, float]]:
    """When each status starts, in minutes of order time. The order of this list is the only
    order statuses can happen in."""
    ready = max(order["snapshot"]["prep_minutes"], PREPARE_AFTER + 1)
    return [
        ("PLACED", 0),
        ("ACCEPTED", ACCEPT_AFTER),
        ("PREPARING", PREPARE_AFTER),
        ("OUT_FOR_DELIVERY", ready),
        ("DELIVERED", ready + max(1, order["snapshot"]["ride_minutes"])),
    ]


def status(order: dict, now: datetime | None = None) -> str:
    if order["cancelled_at"]:
        return "CANCELLED"
    elapsed = ((now or datetime.now(UTC)) - order["placed_at"]).total_seconds() / 60
    return [name for name, start in timeline(order) if start <= max(0, elapsed * SPEED)][-1]


def describe(order: dict, now: datetime | None = None) -> dict:
    now, state = now or datetime.now(UTC), status(order, now)
    elapsed = (now - order["placed_at"]).total_seconds() / 60 * SPEED
    left = 0 if state in ("DELIVERED", "CANCELLED") else timeline(order)[-1][1] - elapsed
    snap = order["snapshot"]
    return {
        "order_id": order["id"],
        "status": state,
        "minutes_left": max(0, round(left)),
        "can_cancel": state in ("PLACED", "ACCEPTED"),
        "restaurant": snap["restaurant"],
        "items": snap["items"],
        "total": order["total"],
        "payment": order.get("payment", "on_delivery"),  # a new order has no payments yet
        "ride_minutes": max(1, snap["ride_minutes"]),
        "address": snap["address"],
        "placed_at": order["placed_at"].isoformat(),
        "receipt": order["receipt"],
    }


def find(conn, caller: Caller, order_id: str | None, lock: bool = False) -> dict:
    """The given order, or the latest one."""
    order = conn.execute(
        ORDER_SQL + "WHERE o.user_id = %s AND (%s::text IS NULL OR o.id = %s)"
        " ORDER BY o.placed_at DESC LIMIT 1" + (" FOR UPDATE OF o" if lock else ""),
        (caller.id, order_id, order_id),
    ).fetchone()
    if not order:
        raise Rule("NOT_FOUND", "No such order. Leave out the id to track the latest one.")
    return order


@logged
def track(caller: Caller, order_id: str | None = None) -> dict:
    with tx() as conn:
        return describe(find(conn, caller, order_id))


def history(caller: Caller, limit: int = 50) -> list[dict]:
    with tx() as conn:
        rows = conn.execute(
            ORDER_SQL + "WHERE o.user_id = %s ORDER BY o.placed_at DESC LIMIT %s",
            (caller.id, limit),
        ).fetchall()
    return [describe(r) for r in rows]


@logged
def again(caller: Caller, order_id: str, replace_cart: bool = False) -> dict:
    """Puts an old order back in the cart at today's prices. Dishes this person can't have now are
    left out and named, because a menu, a diet or an allergy may have changed since."""
    with tx() as conn:
        caller, _ = lock_cart(conn, caller)
        user, old = caller.user, find(conn, caller, order_id)["snapshot"]["items"]
        if (now := show(conn, caller)["items"]) and not replace_cart:
            raise Rule(
                "CART_NOT_EMPTY",
                "Your cart already has dishes in it.",
                would_remove=[i["name"] for i in now],
            )
        wanted: dict[str, int] = {}
        for i in old:  # friends may have picked the same dish
            wanted[i["dish_id"]] = min(MAX_QUANTITY, wanted.get(i["dish_id"], 0) + i["quantity"])
        found = conn.execute(DISH_SQL + "WHERE d.id = ANY(%s)", (list(wanted),)).fetchall()
        fine = []
        for dish in found:
            with suppress(Rule):
                check_dish(dish, user, user["diet"], user["allergens"])
                fine.append(dish)
        names = {d["id"] for d in fine}
        left_out = sorted({i["name"] for i in old if i["dish_id"] not in names})
        if not fine:
            raise Rule(
                "NOTHING_LEFT",
                "None of these dishes can be ordered now. The restaurant may be closed, or your"
                " diet, allergies or city changed.",
            )
        conn.execute("DELETE FROM cart_items WHERE user_id = %s", (caller.id,))
        for dish in fine:
            conn.execute(
                "INSERT INTO cart_items (user_id, dish_id, quantity) VALUES (%s, %s, %s)",
                (caller.id, dish["id"], wanted[dish["id"]]),
            )
        conn.execute(
            "UPDATE carts SET restaurant_id = %s WHERE user_id = %s",
            (fine[0]["restaurant_id"], caller.id),
        )
        return {**show(conn, caller), "left_out": left_out}


# What an assistant tried, in the user's words. The other refusals are everyday slips, like an
# expired price, and would only hide the ones that matter.
REFUSED = {
    "NOT_SAFE": "Tried to add a dish that breaks a diet or an allergy",
    "NOT_ALLOWED": "Tried something you don't let it do",
    "BAD_CONFIRMATION": "Tried to order with a code we never gave",
    "OUT_OF_AREA": "Tried to order from another city",
    "DIFFERENT_RESTAURANT": "Would have emptied your cart, so it was told to ask you",
    "TOO_LATE": "Tried to cancel after cooking started",
    "CHANGED": "Tried to order after the price or the cart had changed",
}
DID = {
    "cart_changed": "Put {quantity} × {dish} in your cart",
    "previewed": "Checked the price, ₹{total}",
    "asked_again": "Was told to ask you twice, ₹{total}",
    "approval_asked": "Asked for your tap",
    "ordered": "Ordered for ₹{total}",
    "cancelled": "Cancelled an order",
    "search": "Searched for food",
}


def activity(caller: Caller, limit: int = 30) -> list[dict]:
    """What the user's assistants did and what was stopped, newest first."""
    with tx() as conn:
        rows = conn.execute(
            "SELECT e.at, e.source, e.kind, e.data, d.name AS dish FROM events e"
            " LEFT JOIN dishes d ON d.id = e.data->>'dish'"
            " WHERE e.user_id = %s AND (e.kind = ANY(%s) OR e.kind = 'refused'"
            " AND e.data->>'code' = ANY(%s))"
            " AND e.source IN (SELECT label FROM tokens WHERE user_id = %s AND kind = 'assistant')"
            " ORDER BY e.id DESC LIMIT %s",
            (caller.id, list(DID), list(REFUSED), caller.id, limit),
        ).fetchall()
    return [
        {
            "at": r["at"].isoformat(),
            "assistant": r["source"],
            "stopped": r["kind"] == "refused",
            "text": REFUSED[r["data"]["code"]]
            if r["kind"] == "refused"
            else DID[r["kind"]].format(**{**r["data"], "dish": r["dish"] or "a dish"}),
        }
        for r in rows
    ]


@logged
def cancel(caller: Caller, order_id: str | None) -> dict:
    if caller.permission == "cart":
        raise Rule("NOT_ALLOWED", "The user lets this assistant fill the cart but not cancel.")
    with tx() as conn:
        order = find(conn, caller, order_id, lock=True)
        if caller.kind != "session" and order["token_id"] != caller.token_id:
            raise Rule(
                "NOT_ALLOWED",
                "This assistant didn't place that order. The user can cancel it on Twiggy.",
            )
        state = status(order)
        if state == "CANCELLED":
            return describe(order)
        if state not in ("PLACED", "ACCEPTED"):
            raise Rule("TOO_LATE", f"The order is already {state}, so it can't be cancelled.")
        conn.execute("UPDATE orders SET cancelled_at = now() WHERE id = %s", (order["id"],))
        conn.execute(
            "UPDATE payments SET status = 'refunded', updated_at = now()"
            " WHERE order_id = %s AND status = 'paid'",
            (order["id"],),
        )
        log(conn, caller.id, caller.label, "cancelled", order=order["id"])
        return describe(find(conn, caller, order["id"]))
