"""Whole Genie turns over HTTP: a real server, the real MCP tools and database, a scripted model."""

import asyncio
import json
import re
import threading
import time
import uuid

import httpx
import pytest
import uvicorn
from fastapi import FastAPI
from starlette.routing import Route

from app import api, genie, llm, main, mcp_server, orders, voice
from app.db import Rule, tx

DOSA = "D0001"  # R001, Bengaluru, ₹343, veg, no allergens


@pytest.fixture(scope="module")
def server(database):
    app = FastAPI(lifespan=lambda _: mcp_server.mcp.run())
    app.include_router(api.router)
    app.include_router(genie.router)
    app.include_router(voice.router)
    app.router.routes.append(Route("/mcp", mcp_server.mcp))
    app.add_exception_handler(Rule, main.refuse)
    config = uvicorn.Config(app, port=0, log_level="warning")
    running = uvicorn.Server(config)
    thread = threading.Thread(target=running.run, daemon=True)
    thread.start()
    while not running.started:
        time.sleep(0.05)
    port = running.servers[0].sockets[0].getsockname()[1]
    patch = pytest.MonkeyPatch()
    patch.setenv("GENIE_MCP_URL", f"http://127.0.0.1:{port}/mcp")
    yield f"http://127.0.0.1:{port}"
    patch.undo()
    running.should_exit = True
    thread.join(10)


class User:
    """A logged-in person. say() returns the events, by type, of one chat message."""

    def __init__(self, base, **profile):
        body = {"name": "Asha", "password": "correct horse", "address": "12 MG Road", **profile}
        body["email"] = f"{uuid.uuid4()}@example.com"
        r = httpx.post(f"{base}/api/signup", json=body)
        # The cookie is Secure, and a script doesn't treat plain http://127.0.0.1 as safe.
        cookie = r.headers["set-cookie"].split(";")[0]
        self.http = httpx.Client(base_url=base, headers={"Cookie": cookie}, timeout=60)

    def say(self, message, **extra):
        r = self.http.post("/api/chat", json={"message": message, **extra})
        assert r.status_code == 200, r.text
        self.events = [json.loads(x[6:]) for x in r.text.split("\n\n") if x]
        return {e["type"]: e for e in self.events}

    @property
    def text(self):
        return "".join(e["delta"] for e in self.events if e["type"] == "text")

    def get(self, path):
        return self.http.get(f"/api/{path}").json()


@pytest.fixture
def user(server):
    return lambda **profile: User(server, **profile)


@pytest.fixture
def model(monkeypatch):
    """model(step, step, ...) scripts the model. A step is text, or a list of (tool, args).
    Returns the list of (messages, tool names) the model was given."""
    seen = []

    def script(*steps):
        steps = list(steps)

        async def stream(messages, tools=None):
            seen.append(
                (json.loads(json.dumps(messages)), [t["function"]["name"] for t in tools or []])
            )
            step = steps.pop(0) if len(steps) > 1 else steps[0]
            if isinstance(step, Exception):
                raise step
            text = step if isinstance(step, str) else ""
            calls = [
                {
                    "id": f"c{len(seen)}{i}",
                    "type": "function",
                    "function": {"name": name, "arguments": json.dumps(args)},
                }
                for i, (name, args) in enumerate([] if text else step)
            ]
            if text:
                yield {"type": "text", "delta": text}
            yield {
                "type": "final",
                "text": text,
                "tool_calls": calls,
                "usage": {"input": 1, "output": 1},
                "provider": "fake",
                "model": "fake",
            }

        monkeypatch.setattr(llm, "stream", stream)
        return seen

    return script


def add(quantity=1, **more):
    return [("add_to_cart", {"dish_id": DOSA, "quantity": quantity, **more})]


def test_search_add_preview_yes(user, model):
    seen = model([("search_restaurants", {"query": "dosa"})], add(), "Added a dosa.")
    me = user()
    got = me.say("a mysore masala dosa under 400 please")
    assert got["preview"]["preview"]["total"] == 343 == got["cart"]["cart"]["total"]
    assert got["done"]["usage"] and me.get("orders") == []
    # The price limit came from the user's words, not from the model.
    start = next(e for e in me.events if e["type"] == "tool_start")
    assert start["args"]["max_price"] == 400
    # The model never hears of ordering, and never reads a restaurant's description.
    assert set(seen[0][1]) == genie.SHOWN and "place_order" not in seen[0][1]
    assert "description" not in str(seen[-1][0])
    assert (
        me.get("chat")["pending"]["confirmation_id"]
        == (got["preview"]["preview"]["confirmation_id"])
    )

    calls = len(seen)
    got = me.say("haan kar do")
    assert got["order"]["order"]["total"] == 343 and len(seen) == calls
    assert got["order"]["order"]["receipt"]["evidence"] == "human_tapped"
    assert len(me.get("orders")) == 1 and me.get("chat")["pending"] is None
    assert me.get("assistants") == []  # the token for the turn is gone


def test_place_order_from_the_model_goes_nowhere(user, model):
    model(add(), [("place_order", {"confirmation_id": "conf_x"})], "Done.")
    me = user()
    me.say("dosa please")
    assert "place_order" not in [e.get("name") for e in me.events]
    assert me.get("orders") == []


def test_the_server_refuses_orders_from_genies_token(user, model, server):
    me = user()
    with tx() as conn:
        row = conn.execute("SELECT * FROM users ORDER BY created_at DESC LIMIT 1").fetchone()
    caller = genie.accounts.Caller(row, None, "", "session", "auto", None)
    secret = genie.mint(caller)
    orders.add_to_cart(caller, DOSA)
    conf = orders.preview(caller)["confirmation_id"]

    async def attempt():
        url = f"{server}/mcp"
        async with genie.Client(url, auth=genie.BearerAuth(secret)) as client:
            return await client.call_tool("place_order", {"confirmation_id": conf})

    result = asyncio.run(attempt())
    assert result.is_error and "NOT_ALLOWED" in result.content[0].text
    assert me.get("orders") == []
    genie.forget(secret)


def test_yes_but_is_not_a_yes_and_changes_the_preview(user, model):
    model(add(), "Added.", add(2, mode="set"), "Now two.")
    me = user()
    me.say("dosa please")
    got = me.say("yes but make it two")
    assert "order" not in got and got["preview"]["preview"]["total"] == 686
    assert me.get("orders") == []
    me.say("yes")
    assert me.get("orders")[0]["total"] == 686


def test_no_clears_the_preview(user, model):
    model(add(), "Added.", "Hello.")
    me = user()
    me.say("dosa please")
    me.say("nahi")
    assert me.get("chat")["pending"] is None and me.get("cart")["total"] == 343
    me.say("yes")  # nothing is waiting, so this is only a word for the model
    assert me.get("orders") == []


def test_large_order_needs_two_yeses(user, model):
    model(add(6), "Added.")
    me = user()
    first = me.say("6 dosas")["preview"]["preview"]["confirmation_id"]
    got = me.say("yes", confirmation_id=first)
    assert "order" not in got and me.get("orders") == []
    second = got["preview"]["preview"]["confirmation_id"]
    # A late second tap on the first card is not the second yes.
    assert second != first and "order" not in me.say("yes", confirmation_id=first)
    assert me.get("orders") == []
    me.say("yes")
    me.say("yes")
    assert [o["total"] for o in me.get("orders")] == [2058]


def test_a_yes_never_confirms_a_changed_cart(user, model):
    model(add(), "Added.")
    me = user()
    me.say("dosa please")
    me.http.post("/api/cart", json={"dish_id": DOSA})
    got = me.say("yes")
    assert "order" not in got and got["preview"]["preview"]["total"] == 686


def test_a_question_and_a_preview_never_wait_together(user, model):
    model(add(), "Added a dosa. Want a dessert too?", "It is mild. Shall I find a dessert?", "Ok.")
    me = user()
    me.say("dosa please")
    assert "dessert" not in me.text and me.text.count("?") == 1
    assert "preview" not in me.say("is it spicy")
    me.say("yes")
    assert me.get("orders") == []


def test_preview_returns_after_a_plain_answer(user, model):
    model(add(), "Added.", "It is quite spicy.")
    me = user()
    me.say("dosa please")
    assert "preview" in me.say("is it spicy")
    me.say("yes")
    assert len(me.get("orders")) == 1


def test_an_old_preview_does_not_survive_an_error(user, model):
    model(add(), "Added.", llm.LLMError("busy"), "Hello.")
    me = user()
    me.say("dosa please")
    assert me.say("find me a dessert")["error"]["message"] == "busy"
    me.say("ok")
    assert me.get("orders") == []


def test_asks_one_question_then_acts(user, model):
    seen = model("Which one?", add(), "Added.")
    me = user()
    got = me.say("make it two")
    assert not seen and "tool_start" not in got and me.text.count("?") == 1
    me.say("something nice")  # vague again, but we already asked, so the model decides
    assert len(seen) == 1 and "don't ask another" in seen[0][0][0]["content"]


def test_checkout_of_a_cart_filled_elsewhere(user, model):
    model([("preview_order", {})])
    me = user()
    me.http.post("/api/cart", json={"dish_id": DOSA})
    assert me.say("checkout please")["preview"]["preview"]["total"] == 343
    me.say("ok order it")
    assert len(me.get("orders")) == 1


def test_allergy_is_saved_and_enforced(user, model):
    with tx() as conn:
        soy = conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
            " WHERE is_open AND city = 'Bengaluru' AND 'soy' = ANY(allergens) LIMIT 1"
        ).fetchone()["id"]
    model([("add_to_cart", {"dish_id": soy})], "That one has soy.")
    me = user(allergens=["egg"])
    got = me.say("chinese food, I am allergic to soy")
    assert not got["tool_end"]["ok"] and "NOT_SAFE" in got["tool_end"]["summary"]
    assert me.get("me")["allergens"] == ["egg", "soy"] and me.get("cart")["items"] == []


def test_the_model_cannot_empty_the_cart_unasked(user, model):
    with tx() as conn:
        other = conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
            " WHERE is_open AND city = 'Bengaluru' AND r.id <> 'R001' LIMIT 1"
        ).fetchone()["id"]
    switch = [("add_to_cart", {"dish_id": other, "replace_cart": True})]
    model(switch, "That empties your cart. Go ahead?", switch, "Switched.")
    me = user()
    me.http.post("/api/cart", json={"dish_id": DOSA})
    me.say("add a biryani")
    assert me.get("cart")["items"][0]["dish_id"] == DOSA
    me.say("yes")
    assert me.get("cart")["items"][0]["dish_id"] == other and me.get("orders") == []


def test_stops_after_the_step_limit(user, model):
    seen = model([("view_cart", {})])
    me = user()
    me.say("show my cart")
    assert len(seen) == genie.MAX_STEPS and "got stuck" in me.text


def test_bad_arguments_and_unknown_tools_are_reported_back(user, model):
    seen = model([("fly", {}), ("get_menu", {"restaurant_id": "R999"})], "Sorry.")
    user().say("menu please")
    results = [m["content"] for m in seen[-1][0] if m["role"] == "tool"]
    assert results[0].startswith("UNKNOWN_TOOL") and "NOT_FOUND" in results[1]


def test_no_key_gives_an_error_event(user, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    me = user()
    got = me.say("a dosa please")
    assert "can't chat" in got["error"]["message"] and me.events[-1]["type"] == "done"


def test_users_do_not_share_anything(user, model):
    model(add(), "Added.")
    one, two = user(), user()
    mine = one.say("dosa please")["preview"]["preview"]["confirmation_id"]
    assert two.get("chat") == {"messages": [], "pending": None}
    assert two.get("cart")["items"] == []
    got = two.say("yes", confirmation_id=mine)
    assert "order" not in got and one.get("orders") == two.get("orders") == []


def test_closing_the_tab_does_not_stop_the_turn(user, model, monkeypatch):
    model(add(), "Added.")
    fake = llm.stream

    async def slow(messages, tools=None):
        await asyncio.sleep(0.3)
        async for event in fake(messages, tools):
            yield event

    monkeypatch.setattr(llm, "stream", slow)
    me = user()
    with me.http.stream("POST", "/api/chat", json={"message": "dosa please"}):
        pass
    busy = me.http.post("/api/chat", json={"message": "hello?"})
    assert busy.status_code == 409 and busy.json()["code"] == "BUSY"
    assert me.http.delete("/api/chat").status_code == 409
    for _ in range(100):
        if me.get("chat")["pending"]:
            break
        time.sleep(0.1)
    assert me.get("chat")["pending"]["total"] == 343 and me.get("orders") == []


def test_history_can_be_read_and_cleared(user, model):
    model(add(), "Added.")
    me = user()
    me.say("dosa please")
    first, second = me.get("chat")["messages"]
    assert first == {"role": "user", "text": "dosa please", "tools": []}
    assert second["tools"] == [
        {"name": "add_to_cart", "ok": True, "summary": "1 in the cart, ₹343"}
    ]
    assert me.http.delete("/api/chat").json() == {"ok": True}
    assert me.get("chat") == {"messages": [], "pending": None}


def test_an_order_placed_outside_the_chat_is_not_waiting(user, model):
    model(add(), "Added.")
    me = user()
    conf = me.say("dosa please")["preview"]["preview"]["confirmation_id"]
    me.http.post("/api/orders", json={"confirmation_id": conf})
    assert me.get("chat")["pending"] is None
    me.say("yes")
    assert len(me.get("orders")) == 1


@pytest.mark.parametrize("dosas", [1, 6])
def test_yes_confirms_a_review_opened_from_the_cart(user, dosas):
    me = user()
    me.http.post("/api/cart", json={"dish_id": "D0001", "quantity": dosas})
    card = me.http.post("/api/orders/preview").json()
    got = me.say("haan kar do", confirmation_id=card["confirmation_id"])
    if dosas == 6:  # above 2,000 rupees, so once more
        assert "order" not in got
        got = me.say("yes", confirmation_id=got["preview"]["preview"]["confirmation_id"])
    assert got["order"]["order"]["total"] == card["total"]


def test_the_usual_budget_is_not_a_price_limit(user, model):
    search = [("search_restaurants", {"max_price": 500, "min_spice": 1})]
    model(search, "Which one?", search, "Which one?")
    me = user(budget=500)
    assert me.say("a spicy dosa")["tool_start"]["args"] == {"min_spice": 3}
    # Phones type this apostrophe.
    got = me.say("i don’t want spicy, a dosa under 500")
    assert got["tool_start"]["args"] == {"max_price": 500, "min_spice": 1}


def test_saying_added_without_adding_is_corrected(user, model):
    seen = model("Added the dosa for you.", [("add_to_cart", {"dish_id": DOSA})], "Added it.")
    me = user()
    got = me.say("get me a masala dosa")
    assert "did not change" in seen[1][0][-1]["content"]
    assert me.text.count("Added") == 1 and got["preview"]["preview"]["total"] == 343

    model("Added the dosa for you.")  # and it never calls the tool
    me = user()
    me.say("get me a masala dosa")
    assert "isn't in your cart" in me.text and me.get("cart")["items"] == []


def test_a_swap_that_never_happened_is_taken_back(user, model):
    """It once said "Dal Makhani utha li hain. Order kar doon?" with the old dish still in the cart."""
    for claim in (
        "Dal Makhani utha li hain, bilkul mild hai.",
        "Grabbed the Dal Makhani, it's mild.",
    ):
        model(claim, [("add_to_cart", {"dish_id": other_dish()})], "Done.")
        me = user()
        me.http.post("/api/cart", json={"dish_id": DOSA})
        got = me.say("swap it for something less spicy")
        assert got["rewind"]["count"] == len(claim) and got["preview"]

        model(claim)  # and it never calls the tool
        me = user()
        me.http.post("/api/cart", json={"dish_id": DOSA})
        got = me.say("swap it for something less spicy")
        assert "preview" not in got  # so a yes has nothing to order
        assert me.http.get("/api/chat").json()["messages"][-1]["text"].find("Dal Makhani") == -1


def test_a_failed_swap_never_shows_the_old_bill(user, model):
    """A small model once answered "…", and the old dish came back with "Should I order it?"."""
    for reply in ("…", "Nothing milder there right now."):
        me = user()
        model([("add_to_cart", {"dish_id": DOSA})], "Added.")
        assert me.say("a masala dosa")["preview"]
        model(reply)
        assert "preview" not in me.say("swap it for something less spicy")
        assert me.text.strip() not in ("", "…")


def test_a_filled_cart_gets_its_bill_when_the_models_run_out(user, model):
    busy = llm.LLMError("The AI is busy right now.")
    model([("add_to_cart", {"dish_id": DOSA})], busy)
    assert user().say("a masala dosa")["preview"]

    model(busy)
    assert "error" in user().say("a masala dosa")

    model([("add_to_cart", {"dish_id": other_dish()})], busy)  # the old dish was not removed yet
    me = user()
    me.http.post("/api/cart", json={"dish_id": DOSA})
    got = me.say("swap it for something less spicy")
    assert ("preview" in got) == (len(me.http.get("/api/cart").json()["items"]) == 1)


def test_taking_an_order_back_in_the_next_breath(user, model):
    def ordered():
        model([("add_to_cart", {"dish_id": DOSA})], "Added.")
        me = user()
        card = me.say("a masala dosa")["preview"]["preview"]["confirmation_id"]
        assert (
            me.say("haan, order kar do", confirmation_id=card)["order"]["order"]["status"]
            == "PLACED"
        )
        model("To cancel, press Cancel.")
        return me

    for words in ("अरे नहीं नहीं, रुको, मत करो", "cancel my order", "order cancel kar do"):
        assert ordered().say(words)["order"]["order"]["status"] == "CANCELLED", words
    assert (
        ordered().say("मत करो", spoken=True, sure=True)["order"]["order"]["status"] == "CANCELLED"
    )

    for words, how in (
        ("nahi", {}),  # maybe "no, nothing else"
        ("wait", {}),
        ("don't add onions", {}),
        ("mat karo", {"spoken": True, "sure": False}),  # maybe somebody else in the room
    ):
        me = ordered()
        assert "order" not in me.say(words, **how), words
        assert me.http.get("/api/orders").json()[0]["status"] != "CANCELLED"


def test_show_me_never_ends_with_added(user, model):
    model("Fruit Custard added. Enjoy!", "Gulab Jamun or Fruit Custard. Which one?")
    me = user()
    got = me.say("kuch meetha dikhao")
    assert got["rewind"]["count"] == len("Fruit Custard added. Enjoy!") and "preview" not in got
    assert me.http.get("/api/chat").json()["messages"][-1]["text"].startswith("Gulab Jamun or")


def test_talking_about_the_dish_in_the_cart_is_no_false_claim(user, model):
    for message, reply in (
        ("tell me about it", "I picked the Mysore Masala Dosa because it's quick."),
        ("why this one?", "Picked it because it's quick."),
    ):
        seen = model(reply)
        me = user()
        me.http.post("/api/cart", json={"dish_id": DOSA})
        seen.clear()
        me.say(message)
        assert len(seen) == 1 and reply in me.text


def test_naming_a_dish_and_stopping_gets_one_push(user, model):
    search = [("search_restaurants", {"query": "masala dosa"})]
    add = [("add_to_cart", {"dish_id": DOSA})]
    seen = model(search, "The masala dosa is a good one.", add, "Added it.")
    me = user()
    got = me.say("gluten free south indian food")
    assert "Add the best match" in seen[2][0][-1]["content"]
    assert got["preview"]["preview"]["total"] == 343
    assert "one.Added" not in me.text

    seen.clear()
    model(search, "The masala dosa is a good one.")  # it stops again: no endless loop
    user().say("gluten free south indian food")
    assert len(seen) == 3
    for only_asking in ("which dosa is best?", "show me a masala dosa"):
        seen.clear()
        model(search, "The masala dosa is a good one.")
        user().say(only_asking)
        assert len(seen) == 2


def other_dish():
    with tx() as conn:
        return conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
            " WHERE is_open AND city = 'Bengaluru' AND r.id <> 'R001' LIMIT 1"
        ).fetchone()["id"]


def test_swapping_the_only_dish_replaces_it_across_restaurants(user, model):
    other = other_dish()
    model([("add_to_cart", {"dish_id": other})], "I've switched it.")
    me = user()
    me.http.post("/api/cart", json={"dish_id": DOSA})
    me.say("swap it for something less spicy")
    assert [i["dish_id"] for i in me.get("cart")["items"]] == [other]


def test_a_failed_change_never_shows_the_old_order_for_a_yes(user, model):
    model(
        [("add_to_cart", {"dish_id": DOSA})],
        "Here it is.",
        [("add_to_cart", {"dish_id": other_dish()})],
        "All set with the milder one.",
    )
    me = user()
    me.say("get me a masala dosa")
    got = me.say("make it something less spicy")
    assert "preview" not in got and "isn't in your cart" in me.text
    me.say("yes")
    assert me.get("orders") == []


@pytest.mark.parametrize("reply", ["yes?", "ok ❌", "yes, but make it two"])
def test_only_a_clear_yes_orders(user, model, reply):
    model([("add_to_cart", {"dish_id": DOSA})], "Here.", "Let me check.")
    me = user()
    shown = me.say("get me a masala dosa")["preview"]["preview"]["confirmation_id"]
    me.say(reply, confirmation_id=shown)
    assert me.get("orders") == []


def test_every_allergy_in_a_list_is_saved(user, model):
    model("Okay.")
    me = user()
    me.say("I'm allergic to peanuts, soy and milk. Get me a masala dosa")
    assert len(me.get("me")["allergens"]) == 3


def test_a_price_with_a_comma_limits_the_search(user, model):
    model([("search_restaurants", {"query": "dosa"})], "Here.")
    got = user().say("a dosa under ₹1,500")
    assert got["tool_start"]["args"]["max_price"] == 1500


def test_a_yes_to_another_question_does_not_order_the_old_card(user, model):
    model([("add_to_cart", {"dish_id": DOSA})], "Here.", "Shall I empty your cart?", "Okay.")
    me = user()
    shown = me.say("get me a masala dosa")["preview"]["preview"]["confirmation_id"]
    me.say("something milder", confirmation_id=shown)
    me.say("yes", confirmation_id=shown)
    assert me.get("orders") == []


def peanut_dish():
    with tx() as conn:
        return conn.execute(
            "SELECT d.id FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id"
            " WHERE is_open AND city = 'Bengaluru' AND 'peanut' = ANY(allergens) LIMIT 1"
        ).fetchone()["id"]


def test_a_friends_allergy_lasts_until_the_order(user, model):
    risky = [("add_to_cart", {"dish_id": peanut_dish()})]
    model("Chicken or veg?", "Any spice?", risky, "Sorry, that one lists peanut.", risky, "Here.")
    me = user(diet="nonveg")
    me.say("biryani for my friend who is allergic to peanuts")
    me.say("chicken is fine")
    assert "LEFT_OUT" in me.say("show me something else")["tool_end"]["summary"]
    assert me.get("cart")["items"] == [] and me.get("me")["allergens"] == []
    me.http.delete("/api/chat")  # a new chat starts without it
    me.say("kung pao chicken")
    assert len(me.get("cart")["items"]) == 1


def test_the_preview_says_when_it_is_over_the_price_they_asked_for(user, model):
    model([("add_to_cart", {"dish_id": DOSA, "quantity": 2})], "Here.")
    got = user(budget=2000).say("masala dosa for two under 400")
    assert "₹286 over the ₹400 you asked for" in " ".join(got["preview"]["preview"]["notes"])


def test_a_double_tap_starts_one_turn(user, model, monkeypatch):
    model("Hello.")
    count = genie.count_chat
    monkeypatch.setattr(genie, "count_chat", lambda caller: (time.sleep(0.5), count(caller)))
    me, codes = user(), []

    def tap():
        r = httpx.post(
            f"{me.http.base_url}/api/chat", json={"message": "hi"}, headers=me.http.headers
        )
        codes.append(r.status_code)

    taps = [threading.Thread(target=tap) for _ in range(3)]
    [t.start() for t in taps]
    [t.join() for t in taps]
    assert sorted(codes) == [200, 409, 409]


def test_adding_something_else_keeps_the_first_dish(user, model):
    model([("add_to_cart", {"dish_id": other_dish()})], "That would empty your cart. Okay?")
    me = user()
    me.http.post("/api/cart", json={"dish_id": DOSA})
    me.say("add something else too")
    assert [i["dish_id"] for i in me.get("cart")["items"]] == [DOSA]


def test_a_dish_nobody_cooks_here_is_never_offered(user, model):
    model("No biryani here. How about a veg pulao?", "No biryani here. How about a Masala Dosa?")
    me = user()
    me.say("veg biryani please")
    assert "pulao" not in me.text and "Masala Dosa?" in me.text


def test_made_up_dish_is_never_shown(user, model):
    seen = model(
        [("search_restaurants", {"query": "gulab jamun", "cuisine": "nonveg"})],
        "Nothing fits. I found **Gulab Jamun** (₹7). It has no nuts. Want it?",
        "No dessert fits. Shall I look for a drink?",
    )
    me = user()
    me.say("a dessert please")
    assert me.text == "Nothing fits.No dessert fits. Shall I look for a drink?"
    assert "₹7" not in str(seen[-1][0])
    start = next(e for e in me.events if e["type"] == "tool_start")
    assert "cuisine" not in start["args"]


# ---------- voice and the two reply languages ----------


def test_a_no_really_closes_the_order(user, model):
    """ "theek hai" after "nahi" used to order the card that was just declined."""
    model(add(), "Added it.")
    u = user()
    shown = u.say("masala dosa")["preview"]["preview"]["confirmation_id"]
    u.say("nahi", confirmation_id=shown)
    u.say("theek hai", confirmation_id=shown)
    assert u.get("orders") == []


@pytest.mark.parametrize(
    "words, sure, orders_placed",
    [
        ("हाँ, ऑर्डर कर दो।", True, 1),
        ("Yes, place the order.", True, 1),
        ("हाँ।", True, 1),
        ("हाँ, ओडर कर दो।", True, 1),  # how Whisper wrote a real recording
        ("Haan, order kar do.", False, 0),  # not every word was clear
        ("theek hai", True, 0),  # may be meant for someone else in the room
        ("Okay.", True, 0),
        ("जी", True, 0),
        ("हाँ लेकिन दो कर दो", True, 0),
    ],
)
def test_only_a_clear_spoken_yes_orders(user, model, words, sure, orders_placed):
    model(add(), "Added it.")
    u = user()
    shown = u.say("masala dosa")["preview"]["preview"]["confirmation_id"]
    u.say(words, spoken=True, sure=sure, confirmation_id=shown)
    assert len(u.get("orders")) == orders_placed


def test_an_unclear_yes_shows_the_same_bill_again(user, model):
    model(add(), "Added it.")
    u = user()
    shown = u.say("masala dosa")["preview"]["preview"]["confirmation_id"]
    events = u.say("theek hai", spoken=True, sure=True, confirmation_id=shown)
    assert events["preview"]["preview"]["confirmation_id"] == shown
    assert "order kar do" in u.text
    u.say("haan, order kar do", spoken=True, sure=True, confirmation_id=shown)
    assert len(u.get("orders")) == 1


def test_a_spoken_yes_needs_the_card_on_this_screen(user, model):
    model(add(), "Added it.")
    u = user()
    u.say("masala dosa")
    u.say("yes, place the order", spoken=True, sure=True)
    assert u.get("orders") == []


def test_two_spoken_yeses_for_a_large_order(user, model):
    model(add(7), "Added.")
    u = user()
    shown = u.say("7 masala dosa")["preview"]["preview"]["confirmation_id"]
    second = u.say("yes", spoken=True, sure=True, confirmation_id=shown)["preview"]["preview"]
    unclear = u.say("okay", spoken=True, sure=True, confirmation_id=second["confirmation_id"])
    assert unclear["preview"]["preview"]["confirmation_id"] == second["confirmation_id"]
    assert u.get("orders") == []
    u.say("yes", spoken=True, sure=True, confirmation_id=second["confirmation_id"])
    assert len(u.get("orders")) == 1


def test_the_switch_decides_the_text_and_the_speech_decides_the_voice(user, model):
    seen = model(add(), "Added it.")
    u = user()
    done = u.say("मसाला डोसा चाहिए", reply="en", spoken=True, sure=True)["done"]
    assert "Reply in English only" in seen[0][0][0]["content"]
    assert "Should I order it?" in u.text and "Order kar doon?" in done["aloud"]
    done = u.say("make it two please", reply="hi", spoken=True, sure=True)["done"]
    assert "WhatsApp" in seen[-1][0][0]["content"]
    assert u.get("chat")["messages"][0]["text"] == "masala dosa chahiye"


def test_an_english_sentence_after_hindi_gets_english(user, model):
    model(add(), "Added it.")
    u = user()
    u.say("मसाला डोसा चाहिए", spoken=True, sure=True)
    model(add(), "Added one more.")
    done = u.say("can you make it two please", spoken=True, sure=True)["done"]
    assert not done["hindi"] and "Should I order it?" in done["aloud"]


def test_hindi_letters_from_the_model_are_shown_in_english_letters(user, model):
    model("यह तीखा है।")
    u = user()
    u.say("मसाला डोसा कैसा है")
    assert not re.search(r"[\u0900-\u097f]", u.text) and "teekha" in u.text


def test_old_replies_change_language_and_numbers_never_do(user, model):
    model("The dosa takes 20 minutes.", json.dumps(["Dosa mein 25 minute lagenge."]))
    u = user()
    u.say("how long does a masala dosa take here")
    switch = lambda to: u.http.post("/api/chat/language", json={"reply": to}).json()[-1]["text"]
    assert switch("hi") == "The dosa takes 20 minutes."
    model(json.dumps(["Dosa mein 20 minute lagenge."]))
    assert switch("hi") == "Dosa mein 20 minute lagenge."
    assert u.get("chat?reply=hi")["messages"][1]["text"] == "Dosa mein 20 minute lagenge."
    assert switch("en") == "The dosa takes 20 minutes."


def test_only_the_last_reply_is_read_and_only_to_its_owner(user, model, monkeypatch):
    read = []

    async def sound(text):
        read.append(text)
        yield b"ab"
        yield b"cd"

    monkeypatch.setattr(voice, "sound", sound)
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    model(add(), "Added it.")
    u, other = user(), user()
    old = u.say("something")["done"]["id"]
    new = u.say("masala dosa")["done"]["id"]
    speak = lambda who, reply: who.http.post("/api/speak", json={"reply": reply})
    assert speak(u, new).content == b"abcd"
    assert "three hundred forty three rupees" in read[0] and "₹" not in read[0]
    assert speak(u, old).status_code == 404 and speak(other, new).status_code == 404


def test_something_sweet_never_shows_pav_bhaji(user, model):
    model([("search_restaurants", {"max_price": 200, "limit": 10})], "Which one do you want?")
    shown = user().say("Something sweet.")["tool_end"]["dishes"]
    sweets = ("Chocolate Brownie", "Fruit Custard", "Gulab Jamun", "Peanut Chikki", "Rasmalai")
    assert shown and all(d["name"].startswith(sweets) for d in shown)


def test_a_reply_that_breaks_off_is_said_again_once(user, monkeypatch):
    async def stream(messages, tools=None):
        yield {"type": "text", "delta": "The first one. Th"}
        yield {"type": "rewind"}
        yield {"type": "text", "delta": "Take the cheaper one."}
        yield {
            "type": "final",
            "text": "Take the cheaper one.",
            "tool_calls": [],
            "usage": {},
            "provider": "fake",
            "model": "fake",
        }

    monkeypatch.setattr(llm, "stream", stream)
    u = user()
    assert u.say("which fruit custard is better")["rewind"]["count"] == len("The first one.")
    assert u.get("chat")["messages"][-1]["text"] == "Take the cheaper one."


@pytest.mark.parametrize(
    "message, wanted",
    [
        (
            (
                "There are two fruit custards. One is priced at Rs.148 and the other one is priced at"
                " Rs.186. What is the difference between them?"
            ),
            "I'd take the cheaper one, there's no good reason to pay more.",
        ),
        ("148 aur 186 wale fruit custard mein kya farak hai?", "Main toh sasta wala loonga"),
    ],
)
def test_two_prices_are_compared_from_the_menu_without_a_model(user, model, message, wanted):
    seen = model("The dearer one has extra toppings.")
    u = user()
    u.say(message)
    assert wanted in u.text and "4.4" in u.text and "3.9" in u.text and not seen


def test_other_questions_still_go_to_the_model(user, model):
    seen = model("Let me see.")
    u = user()
    u.say("which is better for 2 people, 300 or 400 budget")
    u.say("difference between the fruit custard of 188 and 186")
    assert len(seen) == 2


def test_dikhao_shows_and_adds_nothing(user, model):
    seen = model([("search_restaurants", {})], add(), "Rasmalai is lovely. Which one do you want?")
    u = user()
    events = u.say("kuch meetha dikhao")
    assert events["tool_end"]["dishes"] and u.get("cart")["items"] == []
    assert "add_to_cart" not in seen[0][1] and "preview" not in events
