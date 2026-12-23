import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest

from app import catalog, orders
from app.accounts import update_profile
from app.db import Rule, tx

DOSA = "D0001"  # R001, ₹343, veg, no allergens


def refused(code, fn, *args, **kwargs):
    with pytest.raises(Rule) as e:
        fn(*args, **kwargs)
    assert e.value.code == code


def one(sql, *args):
    with tx() as conn:
        return conn.execute(sql, args).fetchone()


def test_search_matches_independent_count(make):
    user = make(diet="veg", allergens=["peanut"])
    r = catalog.search(user, max_price=300, min_spice=3, max_eta_minutes=30, limit=20)
    ids = {d["id"] for s in r["restaurants"] for d in s["dishes"]}
    # Worked out separately from the JSON files.
    assert ids == {"D2114", "D2421", "D2707", "D1815", "D0618"}


def test_no_result_says_what_would_work(make):
    r = catalog.search(make(diet="veg"), max_price=1)
    assert r["restaurants"] == [] and "cheapest" in " ".join(r["suggestions"])


def test_descriptions_never_leave_the_database(make):
    user = make()
    assert "description" not in str(catalog.menu(user, "R007")) + str(catalog.search(user))


def test_make_it_two_and_remove(make):
    user = make()
    orders.add_to_cart(user, DOSA)
    assert orders.add_to_cart(user, DOSA)["items"][0]["quantity"] == 2
    assert orders.add_to_cart(user, DOSA, 5, mode="set")["total"] == 5 * 343
    assert orders.add_to_cart(user, DOSA, 0, mode="set")["items"] == []


def test_cart_refuses_unsafe_closed_far_and_mixed(make):
    with tx() as conn:
        peanut = conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id WHERE r.is_open"
            " AND city = 'Bengaluru' AND 'peanut' = ANY(allergens) AND r.id <> 'R001' LIMIT 1"
        ).fetchone()["id"]
        closed = conn.execute(
            "SELECT d.id, r.city FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
            " WHERE NOT r.is_open LIMIT 1"
        ).fetchone()
    refused("NOT_SAFE", orders.add_to_cart, make(allergens=["Peanuts"]), peanut)
    refused("RESTAURANT_CLOSED", orders.add_to_cart, make(city=closed["city"]), closed["id"])
    refused("OUT_OF_AREA", orders.add_to_cart, make(city="Mumbai"), DOSA)
    user = make()
    orders.add_to_cart(user, DOSA)
    refused("DIFFERENT_RESTAURANT", orders.add_to_cart, user, peanut)
    assert orders.view_cart(user)["items"][0]["dish_id"] == DOSA
    assert orders.add_to_cart(user, peanut, replace_cart=True)["removed"]


def test_order_happens_once_even_when_sent_in_parallel(make):
    user = make()
    orders.add_to_cart(user, DOSA)
    conf = orders.preview(user)["confirmation_id"]
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(lambda _: orders.place(user, conf), range(6)))
    assert len({r["order"]["order_id"] for r in results}) == 1
    assert one("SELECT count(*) AS n FROM orders WHERE user_id = %s", user.id)["n"] == 1
    assert orders.view_cart(user)["items"] == []


def test_two_previews_of_one_cart_make_one_order(make):
    user = make()
    orders.add_to_cart(user, DOSA)
    first, second = (orders.preview(user)["confirmation_id"] for _ in range(2))
    orders.place(user, first)
    refused("EMPTY_CART", orders.place, user, second)


def test_bad_confirmations(make):
    user, other = make(), make()
    orders.add_to_cart(user, DOSA)
    conf = orders.preview(user)["confirmation_id"]
    refused("BAD_CONFIRMATION", orders.place, user, "conf_guess")
    refused("BAD_CONFIRMATION", orders.place, other, conf)
    orders.add_to_cart(user, DOSA)
    refused("CHANGED", orders.place, user, conf)
    conf = orders.preview(user)["confirmation_id"]
    with tx() as conn:
        conn.execute("UPDATE quotes SET expires_at = now() WHERE id = %s", (conf,))
    refused("EXPIRED", orders.place, user, conf)


def test_rules_run_again_when_ordering(make):
    user = make()
    orders.add_to_cart(user, DOSA)
    conf = orders.preview(user)["confirmation_id"]
    try:
        with tx() as conn:
            conn.execute("UPDATE restaurants SET is_open = false WHERE id = 'R001'")
        refused("RESTAURANT_CLOSED", orders.place, user, conf)
    finally:
        with tx() as conn:
            conn.execute("UPDATE restaurants SET is_open = true WHERE id = 'R001'")


def test_large_order_asks_again(make):
    user = make()
    orders.add_to_cart(user, DOSA, 6)
    conf = orders.preview(user)["confirmation_id"]
    again = orders.place(user, conf)
    assert again["status"] == "CONFIRM_AGAIN"
    assert orders.place(user, conf)["confirmation_id"] == again["confirmation_id"]
    assert orders.place(user, again["confirmation_id"])["status"] == "PLACED"


def test_permissions(make):
    cart = make(permission="cart")
    orders.add_to_cart(cart, DOSA)
    refused("NOT_ALLOWED", orders.place, cart, orders.preview(cart)["confirmation_id"])

    tap = make(permission="tap")
    orders.add_to_cart(tap, DOSA)
    conf = orders.preview(tap)["confirmation_id"]
    assert orders.place(tap, conf)["status"] == "APPROVAL_REQUIRED"
    refused("NOT_ALLOWED", orders.approve, tap, conf)
    orders.approve(tap, conf, evidence="client_prompted")
    assert orders.place(tap, conf)["status"] == "APPROVAL_REQUIRED"


def test_daily_limit_cannot_be_split(make):
    user = make(permission="auto", auto_limit=500)
    seen = []
    for _ in range(2):
        orders.add_to_cart(user, DOSA)
        seen.append(orders.place(user, orders.preview(user)["confirmation_id"])["status"])
    assert seen == ["PLACED", "APPROVAL_REQUIRED"]


def test_status_moves_forward_and_cancel_closes(make, at_speed):
    at_speed(10)
    user = make()
    orders.add_to_cart(user, DOSA)
    order_id = orders.place(user, orders.preview(user)["confirmation_id"])["order"]["order_id"]
    row = one("SELECT * FROM orders WHERE id = %s", order_id)
    now = datetime.now(UTC)
    states = [orders.status(row, now + timedelta(seconds=s)) for s in range(0, 900, 2)]
    assert list(dict.fromkeys(states)) == [name for name, _ in orders.timeline(row)]
    assert orders.cancel(user, order_id)["status"] == "CANCELLED"
    assert orders.cancel(user, order_id)["status"] == "CANCELLED"
    at_speed(1e6)
    orders.add_to_cart(user, DOSA)
    late = orders.place(user, orders.preview(user)["confirmation_id"])["order"]["order_id"]
    refused("TOO_LATE", orders.cancel, user, late)


def wait_for_lock(user_id, start, meanwhile):
    """Run start() while someone else holds the cart, do meanwhile(), then let it go on."""
    with ThreadPoolExecutor() as pool:
        with tx() as conn:
            conn.execute("SELECT 1 FROM carts WHERE user_id = %s FOR UPDATE", (user_id,))
            conn.execute("SELECT 1 FROM users WHERE id = %s FOR NO KEY UPDATE", (user_id,))
            waiting = pool.submit(start)
            time.sleep(0.5)
            meanwhile(conn)
        return waiting.result(timeout=10)


def test_an_allergy_saved_while_the_order_waits_counts(make):
    me = make()
    orders.add_to_cart(me, "D0003")  # tree nuts and gluten
    conf = orders.preview(me)["confirmation_id"]
    save = "UPDATE users SET allergens = %s WHERE id = %s"
    with pytest.raises(Rule) as r:
        wait_for_lock(
            me.id, lambda: orders.place(me, conf), lambda c: c.execute(save, (["nuts"], me.id))
        )
    assert r.value.code == "NOT_SAFE"


def test_two_profile_saves_keep_both_changes(make):
    for _ in range(10):
        me = make()
        with ThreadPoolExecutor() as pool:
            pool.submit(update_profile, me, {"budget": 600})
            pool.submit(update_profile, me, {}, new_allergens=["peanut"])
        with tx() as conn:
            user = conn.execute("SELECT * FROM users WHERE id = %s", (me.id,)).fetchone()
        assert (user["budget"], user["allergens"]) == (600, ["peanut"])


def test_a_cancelled_order_does_not_look_placed(make):
    me = make()
    orders.add_to_cart(me, "D0001")
    conf = orders.preview(me)["confirmation_id"]
    orders.cancel(me, orders.place(me, conf)["order"]["order_id"])
    with pytest.raises(Rule) as r:
        orders.place(me, conf)
    assert r.value.code == "CANCELLED"


def test_no_more_than_fifty_of_one_dish(make):
    me = make()
    orders.add_to_cart(me, "D0001", 30)
    with pytest.raises(Rule) as r:
        orders.add_to_cart(me, "D0001", 30)
    assert r.value.code == "BAD_QUANTITY"
