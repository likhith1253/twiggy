import json
import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app import orders, payments
from app.db import Rule, tx
from app.main import app
from app.payments import BankMessage, receive, signature, start
from app.payments import test_bank as bank


@pytest.fixture
def order(make):
    """order() returns a logged-in person and their new order."""

    def new():
        me = make(kind="session")
        with tx() as conn:
            dish = conn.execute(
                "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
                " WHERE r.is_open AND r.city = 'Bengaluru' ORDER BY d.price LIMIT 1"
            ).fetchone()["id"]
        orders.add_to_cart(me, dish)
        placed = orders.place(me, orders.preview(me)["confirmation_id"])
        return me, placed["order"]

    return new


def outcome(fn, *args):
    try:
        return fn(*args)
    except Rule as r:
        return r.code


def at_once(times, fn, *args):
    with ThreadPoolExecutor(times) as pool:
        return [f.result() for f in [pool.submit(outcome, fn, *args) for _ in range(times)]]


def rows(order):
    with tx() as conn:
        found = conn.execute(
            "SELECT status FROM payments WHERE order_id = %s ORDER BY created_at",
            (order["order_id"],),
        ).fetchall()
    return [r["status"] for r in found]


def paid(payment, status="paid", amount=None):
    amount = payment["amount"] if amount is None else amount
    return receive(BankMessage(payment_id=payment["payment_id"], status=status, amount=amount))


def test_many_clicks_make_one_payment(order):
    me, placed = order()
    assert placed["payment"] == "on_delivery"
    started = at_once(8, start, me, placed["order_id"])
    assert len({p["payment_id"] for p in started}) == 1
    assert started[0]["amount"] == placed["total"]
    done = at_once(8, bank, me, started[0]["payment_id"], "success")
    assert {o["payment"] for o in done} == {"paid"}
    assert rows(placed) == ["paid"]
    assert outcome(start, me, placed["order_id"]) == "ALREADY_PAID"


def test_declined_then_paid(order):
    me, placed = order()
    first = start(me, placed["order_id"])
    assert bank(me, first["payment_id"], "failure")["payment"] == "on_delivery"
    second = start(me, placed["order_id"])
    assert second["payment_id"] != first["payment_id"]
    assert paid(second) == "paid"
    assert paid(second, "failed") == "paid"  # a late "failed" doesn't undo it
    assert paid(first) == "refunded"  # the bank changed its mind about the first one
    assert orders.track(me, placed["order_id"])["payment"] == "paid"


def test_lost_reply_is_still_paid(order):
    me, placed = order()
    payment = start(me, placed["order_id"])
    assert outcome(bank, me, payment["payment_id"], "lost_reply") == "BANK_SILENT"
    assert orders.track(me, placed["order_id"])["payment"] == "paid"


def test_cancelling_refunds(order):
    me, placed = order()
    payment = start(me, placed["order_id"])
    paid(payment)
    assert orders.cancel(me, placed["order_id"])["payment"] == "refunded"
    assert paid(payment) == "refunded"
    assert outcome(start, me, placed["order_id"]) == "PAY_CLOSED"


def test_paying_while_cancelling_never_keeps_the_money(order):
    for _ in range(6):
        me, placed = order()
        payment = start(me, placed["order_id"])
        with ThreadPoolExecutor(2) as pool:
            jobs = [
                pool.submit(paid, payment),
                pool.submit(orders.cancel, me, placed["order_id"]),
            ]
            [j.result() for j in jobs]
        assert rows(placed) == ["refunded"]


def test_paid_after_delivery_goes_back(order, at_speed):
    me, placed = order()
    payment = start(me, placed["order_id"])
    at_speed(1_000_000)
    assert paid(payment) == "refunded"
    assert outcome(start, me, placed["order_id"]) == "PAY_CLOSED"


def test_wrong_amount(order):
    me, placed = order()
    payment = start(me, placed["order_id"])
    assert outcome(paid, payment, "paid", 1) == "WRONG_AMOUNT"
    assert rows(placed) == ["created"]
    with tx() as conn:
        kinds = conn.execute("SELECT kind FROM events WHERE user_id = %s", (me.id,)).fetchall()
    assert "payment_refused" in [k["kind"] for k in kinds]


def test_only_the_owner(order):
    me, placed = order()
    someone, _ = order()
    payment = start(me, placed["order_id"])
    assert outcome(start, someone, placed["order_id"]) == "NOT_FOUND"
    assert outcome(bank, someone, payment["payment_id"], "success") == "NOT_FOUND"


def test_webhook_needs_a_fresh_signature(order):
    me, placed = order()
    payment = start(me, placed["order_id"])
    http = TestClient(app)
    message = {"payment_id": payment["payment_id"], "status": "paid", "amount": payment["amount"]}
    body, now = json.dumps(message).encode(), int(time.time())

    def send(header, body=body):
        headers = {"X-Signature": header} if header is not None else {}
        return http.post("/api/payments/webhook", content=body, headers=headers).status_code

    good = f"t={now},v1={signature(body, now)}"
    old = now - payments.SIGNATURE_SECONDS - 5
    for bad in (
        None,
        "",
        "t=,v1=",
        "t=" + "9" * 5000,
        f"t={now},v1=00",
        f"t={old},v1={signature(body, old)}",
    ):
        assert send(bad) == 401
    assert send(good, body.replace(b"paid", b"PAID")) == 401
    assert rows(placed) == ["created"]
    assert send(good) == send(good) == 200
    assert rows(placed) == ["paid"]
    assert send(f"t={now},v1={signature(b'{}', now)}", b"{}") == 400


def test_assistants_cannot_pay(order, make):
    http = TestClient(app)
    token = http.post("/api/eval/token", json={}).json()["token"]
    http.cookies.clear()
    r = http.post("/api/orders/any/pay", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401
