"""Paying online for an order that is already placed. The bank is a test one: no real money moves.

An order never waits for a payment. Someone who doesn't pay online pays on delivery, so money can't
be taken for an order that doesn't exist.
"""

import hashlib
import hmac
import os
import secrets
import time
from typing import Literal

from pydantic import BaseModel

from . import orders
from .accounts import Caller
from .db import Rule, log, new_id, tx

# Without a set secret nobody can sign a bank message, so they are all refused.
SECRET = (os.environ.get("PAYMENT_WEBHOOK_SECRET") or secrets.token_hex(32)).encode()
SIGNATURE_SECONDS = 300
Outcome = Literal["success", "failure", "lost_reply"]


class BankMessage(BaseModel):
    payment_id: str
    status: Literal["paid", "failed"]
    amount: int


def start(caller: Caller, order_id: str) -> dict:
    """The open payment for this order, or a new one. Repeated clicks get the same payment."""
    with tx() as conn:
        orders.find(conn, caller, order_id, lock=True)
        order = orders.find(conn, caller, order_id)  # again, now that nobody else can change it
        if order["payment"] == "paid":
            raise Rule("ALREADY_PAID", "This order is already paid.")
        if (state := orders.status(order)) in ("DELIVERED", "CANCELLED"):
            raise Rule("PAY_CLOSED", f"The order is {state}, so there is nothing to pay online.")
        payment = conn.execute(
            "SELECT id, amount FROM payments WHERE order_id = %s AND status = 'created'",
            (order["id"],),
        ).fetchone()
        if not payment:
            payment = conn.execute(
                "INSERT INTO payments (id, order_id, amount) VALUES (%s, %s, %s)"
                " RETURNING id, amount",
                (new_id("pay"), order["id"], order["total"]),
            ).fetchone()
            log(conn, caller.id, caller.label, "payment_started", payment=payment["id"])
        return {"payment_id": payment["id"], "amount": payment["amount"]}


def test_bank(caller: Caller, payment_id: str, outcome: Outcome) -> dict:
    """Plays the bank, so every way a payment can end can be tried."""
    with tx() as conn:
        payment = conn.execute(
            "SELECT p.order_id, p.amount FROM payments p JOIN orders o ON o.id = p.order_id"
            " WHERE p.id = %s AND o.user_id = %s",
            (payment_id, caller.id),
        ).fetchone()
    if not payment:
        raise Rule("NOT_FOUND", "No such payment.")
    result = "failed" if outcome == "failure" else "paid"
    receive(BankMessage(payment_id=payment_id, status=result, amount=payment["amount"]))
    if outcome == "lost_reply":
        raise Rule("BANK_SILENT", "The bank didn't answer. Check the order before paying again.")
    return orders.track(caller, payment["order_id"])


def signature(body: bytes, at: int) -> str:
    return hmac.new(SECRET, f"{at}.".encode() + body, hashlib.sha256).hexdigest()


def verify(body: bytes, header: str) -> None:
    """header is "t=<unix time>,v1=<signature>". Old messages are refused, so a copied one can't
    be sent again later."""
    parts = dict(p.strip().partition("=")[::2] for p in header.split(","))
    at = parts.get("t", "")
    fresh = (
        len(at) < 12
        and at.isascii()
        and at.isdigit()
        and abs(time.time() - int(at)) <= SIGNATURE_SECONDS
    )
    if not fresh or not hmac.compare_digest(
        signature(body, int(at)).encode(), parts.get("v1", "").encode()
    ):
        raise Rule("BAD_SIGNATURE", "This message isn't signed by the bank.")


def receive(message: BankMessage) -> str:
    """Record what the bank says and return the payment's status. Banks repeat messages and send
    them late or out of order, so only the first change counts."""
    with tx() as conn:
        found = conn.execute(
            "SELECT order_id FROM payments WHERE id = %s", (message.payment_id,)
        ).fetchone()
        if not found:
            raise Rule("NOT_FOUND", "No such payment.")
        # The order is locked first, as when cancelling. Everything is read after that.
        order = conn.execute(
            "SELECT * FROM orders WHERE id = %s FOR UPDATE", (found["order_id"],)
        ).fetchone()
        payments = conn.execute(
            "SELECT * FROM payments WHERE order_id = %s", (order["id"],)
        ).fetchall()
        payment = next(p for p in payments if p["id"] == message.payment_id)
        status = payment["status"]
        right_amount = message.amount == payment["amount"]
        if not right_amount:
            log(conn, order["user_id"], "bank", "payment_refused", payment=payment["id"])
        elif message.status == "failed" and status == "created":
            status = "failed"
        elif message.status == "paid" and status in ("created", "failed"):
            # Too late to be useful: the order is over, or another attempt already paid for it.
            # A delivered order was paid for at the door.
            over = orders.status(order) in ("DELIVERED", "CANCELLED")
            paid = any(p["status"] == "paid" for p in payments)
            status = "refunded" if over or paid else "paid"
        if status != payment["status"]:
            conn.execute(
                "UPDATE payments SET status = %s, updated_at = now() WHERE id = %s",
                (status, payment["id"]),
            )
            log(conn, order["user_id"], "bank", f"payment_{status}", payment=payment["id"])
    if not right_amount:
        raise Rule("WRONG_AMOUNT", "The amount doesn't match the order.")
    return status
