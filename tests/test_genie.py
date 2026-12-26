"""Genie's plain-code decisions and the provider fallback. No database and no real model."""

import asyncio
import functools
import json
import re
from pathlib import Path

import httpx
import pytest

from app import genie, llm


@pytest.mark.parametrize(
    "text",
    [
        "Um, yes, order it.",
        "yes",
        "Yes!",
        "yes please",
        "yeah go ahead",
        "ok",
        "ok order it",
        "okay place the order now",
        "Confirm",
        "I confirm",
        "sure, do it",
        "haan",
        "ha",
        "haan ji",
        "haan bhai kar do",
        "theek hai",
        "thik hai kar do na",
        "order kar do please",
        "mangwa do",
        "bilkul",
        "हाँ, कर दो",
        "ठीक है",
        "👍",
    ],
)
def test_clear_yes(text):
    assert genie.is_yes(text) and not genie.is_no(text)


@pytest.mark.parametrize(
    "text",
    [
        "yes but make it two",
        "yes?",
        "yes, and add a dessert",
        "yes no",
        "ok wait",
        "ok thanks",
        "haan do",  # "yes, two" as much as "yes, give"
        "haan lekin kam teekha",
        "order na karo",
        "theek nahi hai",
        "is it spicy",
        "haha",
        "thanks",
        "please",
        "good",
        "order two",
        "don't order it",
        "yes cancel",
        "",
    ],
)
def test_not_a_yes(text):
    assert not genie.is_yes(text)


@pytest.mark.parametrize(
    "text",
    ["no", "No thanks", "nahi", "nahi bhai", "mat karo", "order mat karo", "don't order it"]
    + ["cancel", "cancel it please", "rehne do", "not now", "नहीं", "order na karo"],
)
def test_clear_no(text):
    assert genie.is_no(text)


@pytest.mark.parametrize("text", ["no onion please", "not that one", "nahi, dosa chahiye", "yes"])
def test_not_a_no(text):
    assert not genie.is_no(text)


@pytest.mark.parametrize(
    "text, cart_is_empty, expected",
    [
        ("make it two", True, "ask_dish"),
        ("make it 2 please", True, "ask_dish"),
        ("isko do kar do", True, "ask_dish"),
        ("one more", True, "ask_dish"),
        ("make it two", False, None),
        ("something nice", True, "ask_mood"),
        ("Something nice!", False, "ask_mood"),
        ("I'm hungry", True, "ask_mood"),
        ("kuch acha mangwao", True, "ask_mood"),
        ("mujhe bhook lagi hai", True, "ask_mood"),
        ("मुझे भूख लगी है।", True, "ask_mood"),
        ("मुझे कुछ स्पाइसी खाना है।", True, None),
        ("get me a light jain lunch", True, None),
        ("something spicy", True, None),
        ("something under 200", True, None),
        ("kuch teekha 300 ke andar", True, None),
        ("the usual", True, None),
        ("a dessert under 150", True, None),
        ("chicken biryani for two", True, None),
        ("two masala dosas", True, None),
        ("order from Spice House 7, whatever they recommend", True, None),
        ("hi", True, None),
        ("where is my order", True, None),
    ],
)
def test_ask_or_act(text, cart_is_empty, expected):
    assert genie.question(text, cart_is_empty) == expected


@pytest.mark.parametrize(
    "text, expected",
    [
        (
            "order something spicy under 300 that arrives in 30 minutes",
            {"max_price": 300, "max_eta_minutes": 30, "min_spice": 3},
        ),
        ("something spicy, no peanuts", {"min_spice": 3}),
        ("swap it for something less spicy", {}),
        ("not too spicy please", {}),
        ("spicy mat banana", {}),
        ("below ₹1,200", {"max_price": 1200}),
        ("₹250 ke andar kuch", {"max_price": 250}),
        ("within 100 minutes", {"max_eta_minutes": 100}),
        ("order 10 paneer biryanis", {}),
        ("Spice House 7", {}),
    ],
)
def test_limits(text, expected):
    assert genie.limits(text) == expected


@pytest.mark.parametrize(
    "text, mine, avoid",
    [
        ("chinese food, I am allergic to soy", ["soy"], []),
        ("I'm allergic to soy, milk and tree nuts, but I want cheese", None, []),
        ("allergic to mushrooms", ["mushrooms"], []),
        ("mujhe peanut se allergy hai", ["peanut"], []),
        ("I have a tree nut allergy", ["tree nut"], []),
        ("don't give me dairy please", [], ["dairy"]),
        ("I'm not allergic to nuts", [], []),
        ("what about my allergies", [], []),
        ("my friend is allergic to eggs", [], ["eggs"]),
        ("something spicy, no peanuts, I am vegetarian", [], ["peanuts"]),
        ("jain food, gluten free", [], ["gluten"]),
        ("dinner without dairy under 350", [], ["dairy"]),
        ("no, nuts are fine", [], []),
        ("no paneer", [], []),
        ("feel free to choose", [], []),
        ("I have a peanut allergy, so no nuts please", ["peanut"], ["nuts"]),
        ("I have an allergy to peanuts", ["peanuts"], []),
        ("I'm allergic to peanuts. Dinner for my wife and me", ["peanuts"], []),
        ("my wife and I are allergic to eggs", ["eggs"], []),
        ("my brother is allergic to egg", [], ["egg"]),
        ("allergy: peanuts", ["peanuts"], []),
        ("peanut allergy here, not too spicy", ["peanut"], []),
        ("I love paneer and have a sesame allergy", ["sesame"], []),
        ("milk and soy allergy", ["milk", "soy"], []),
        ("i can't eat gluten, celiac", ["gluten", "celiac"], []),
        ("not spicy peanut allergy", ["peanut"], []),
        ("मुझे दूध से एलर्जी है", ["दूध"], []),
        ("no allergies", [], []),
        ("mujhe koi allergy nahi hai", [], []),
    ],
)
def test_allergies(text, mine, avoid):
    if mine is None:
        mine = ["soy", "milk", "tree nuts"]
    assert genie.allergies(text) == (mine, avoid)


def test_foods_to_leave_out_never_reach_the_model():
    dish = {
        "dish_id": "D1",
        "name": "Chikki",
        "price": 90,
        "veg_type": "veg",
        "jain_friendly": True,
        "spice_level": 0,
        "eta_minutes": 20,
        "rating": 4.0,
        "allergens": ["peanut"],
    }
    menu = {"dishes": [dish, {**dish, "dish_id": "D2", "allergens": []}]}
    assert [d[:2] for d in genie.shorten(menu, ["peanuts"])["dishes"]] == ["D2"]


# ---------- providers ----------


async def collect(**kwargs):
    return [e async for e in llm.stream([{"role": "user", "content": "hi"}], **kwargs)]


def sse(*chunks):
    return "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"


def piece(**delta):
    return {"choices": [{"delta": delta}]}


@pytest.fixture
def providers(monkeypatch):
    """providers({"gemini": reply, "groq": reply}) fakes both and returns the requests they got."""
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GROQ_API_KEY", "test")
    monkeypatch.setenv("LLM_PROVIDERS", "gemini,groq")
    llm.resting.clear()

    def setup(replies):
        seen = []

        def handle(request):
            name = "groq" if "groq" in request.url.host else "gemini"
            seen.append((name, json.loads(request.content)))
            reply = replies[name]
            if isinstance(reply, list):
                reply = reply.pop(0)
            if isinstance(reply, Exception):
                raise reply
            return reply

        fake = functools.partial(httpx.AsyncClient, transport=httpx.MockTransport(handle))
        monkeypatch.setattr(llm.httpx, "AsyncClient", fake)
        return seen

    return setup


GOOD = sse(piece(content="Hel"), piece(content="lo"), {"usage": {"prompt_tokens": 7}})


def test_no_key_is_a_clear_error(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(llm.LLMError, match="can't chat"):
        asyncio.run(collect())


@pytest.mark.parametrize(
    "failure",
    [
        httpx.Response(429),
        httpx.Response(503),
        httpx.ReadTimeout("slow"),
        httpx.Response(200, text='data: {"choices": []}\n\n'),  # cut off before anything came
    ],
)
def test_falls_back_before_any_text(providers, failure):
    seen = providers({"gemini": failure, "groq": httpx.Response(200, text=GOOD)})
    events = asyncio.run(collect())
    assert [s[0] for s in seen] == ["gemini", "groq"]
    assert [e["delta"] for e in events[:-1]] == ["Hel", "lo"]
    assert events[-1]["provider"] == "groq" and events[-1]["usage"]["input"] == 7


def test_starts_over_when_the_first_model_breaks_off(providers):
    cut = httpx.Response(200, text=f"data: {json.dumps(piece(content='Hel'))}\n\n")
    providers({"gemini": cut, "groq": httpx.Response(200, text=GOOD)})
    kinds = [e.get("delta", e["type"]) for e in asyncio.run(collect())]
    assert kinds == ["Hel", "rewind", "Hel", "lo", "final"]


def test_waits_once_for_a_short_rate_limit(providers):
    busy = httpx.Response(429, headers={"retry-after": "0.01"})
    seen = providers({"gemini": httpx.Response(500), "groq": [busy, busy]})
    with pytest.raises(llm.LLMError, match="busy"):
        asyncio.run(collect())
    assert len(seen) == 4


def test_a_provider_over_its_limit_is_left_alone(providers):
    busy = httpx.Response(429, headers={"retry-after": "30"})
    good = [httpx.Response(200, text=GOOD), httpx.Response(200, text=GOOD)]
    seen = providers({"gemini": busy, "groq": good})
    asyncio.run(collect())
    asyncio.run(collect())
    assert [name for name, _ in seen] == ["gemini", "groq", "groq"]


def test_tool_calls_are_put_together_and_signatures_go_only_to_gemini(providers):
    signed = {"google": {"thought_signature": "abc"}}

    def call(**parts):
        return piece(tool_calls=[parts])

    text = sse(
        call(index=0, id="a", function={"name": "view", "arguments": '{"x"'}, extra_content=signed),
        call(index=0, function={"arguments": ": 1}"}),
        call(index=1, id="b", function={"name": "menu", "arguments": "{}"}),
    )
    providers({"gemini": httpx.Response(200, text=text)})
    calls = asyncio.run(collect())[-1]["tool_calls"]
    assert [c["function"]["name"] for c in calls] == ["view", "menu"]
    assert json.loads(calls[0]["function"]["arguments"]) == {"x": 1}

    message = [{"role": "assistant", "content": None, "tool_calls": calls}]
    for_gemini, for_groq = (llm.adapt(message, p)[0]["tool_calls"] for p in ("gemini", "groq"))
    assert for_gemini[0]["extra_content"] == signed
    assert for_gemini[1]["extra_content"] == llm.NO_SIGNATURE
    assert not any("extra_content" in c for c in for_groq)
    assert llm.adapt(message, "gemini_flash")[0]["tool_calls"] == for_gemini


def test_every_model_gets_a_turn_with_only_two_keys(providers, monkeypatch):
    monkeypatch.delenv("LLM_PROVIDERS")
    busy = httpx.Response(429)
    seen = providers({"gemini": busy, "groq": busy})
    with pytest.raises(llm.LLMError, match="busy"):
        asyncio.run(collect())
    assert len({body["model"] for _, body in seen}) == len(llm.PROVIDERS)


@pytest.mark.parametrize("text", ["yes 👎", "ok ❌", "haan 🚫", "ha ha", "ok？", "हाँ ❌", "yes?"])
def test_a_doubtful_yes_is_not_a_yes(text):
    assert not genie.is_yes(text)


def test_an_allergy_without_a_food_is_asked_about():
    assert genie.unclear_allergy("I have an allergy, get me dinner")
    assert not genie.unclear_allergy("I don't have any allergies")
    assert not genie.unclear_allergy("what about my allergies")


def test_the_screen_gets_only_dishes_that_fit():
    dish = {
        "dish_id": "D1",
        "name": "Egg Roll",
        "price": 90,
        "veg_type": "egg",
        "jain_friendly": False,
        "spice_level": 2,
        "rating": 4.1,
        "eta_minutes": 20,
        "allergens": ["egg"],
    }
    plain = {**dish, "dish_id": "D2", "name": "Dosa", "allergens": []}
    blocked = {**plain, "dish_id": "D3", "blocked": ["not vegetarian"]}
    shop = {"restaurant_id": "R1", "name": "Roll Corner"}
    menu = {"restaurant": shop, "dishes": [dish, plain, blocked]}
    search = {"restaurants": [{**shop, "dishes": [dish, plain, blocked]}]}
    for data in (menu, search):
        shown = genie.for_screen(data, ["egg"])["dishes"]
        assert [(d["id"], d["restaurant"]) for d in shown] == [("D2", "Roll Corner")]


def test_never_calls_a_dish_safe():
    text = "I picked the Chettinad Chicken. It is safe for your allergy. Want more?"
    assert genie.only_facts(text, lambda s: True) == "I picked the Chettinad Chicken."


def test_only_dishes_from_the_menu():
    known, elsewhere = "masala dosa veg thali show me jeera rice", {"mutton biryani", "fish fry"}
    for fine in ("Masala Dosa it is.", "How about a veg thali or jeera rice?", "Nothing fits."):
        assert not genie.made_up(fine, known, elsewhere), fine
    for wrong in ("How about a veg pulao?", "Try the Mutton Biryani.", "There is fish fry too."):
        assert genie.made_up(wrong, known, elsewhere), wrong


def test_only_known_prices():
    messages = [
        {"role": "system", "content": "Usual budget: ₹500."},
        {"role": "user", "content": "lunch under 300"},
        {"role": "tool", "content": "D1 Dosa, ₹1,240"},
    ]
    known = genie.known_prices(messages)
    for fine in (
        "Dosa, ₹1,240",
        "two for ₹2480",
        "your ₹300",
        "Rs. 500",
        "up to ₹350?",
        "₹28 more",
    ):
        assert genie.prices(fine) <= known, fine
    for made_up in ("Gulab Jamun (₹152)", "Thali, Rs 351", "for about ₹99"):
        assert not genie.prices(made_up) <= known, made_up


def test_limits_in_hindi_script():
    assert genie.limits("300 के अंदर कुछ तीखा") == {"max_price": 300, "min_spice": 3}
    assert genie.limits("कम तीखा डोसा") == {}


def test_a_model_thinking_aloud_is_not_shown():
    text = "Mas Mas\nWe need proper response.Masala Dosa add ho gaya. Lagbhag 19 min."
    assert genie.only_facts(text, lambda s: True) == "Masala Dosa add ho gaya. Lagbhag 19 min."
    assert (
        genie.only_facts("We need your address first.", lambda s: True)
        == "We need your address first."
    )


def test_replies_have_no_signs_nobody_says():
    assert (
        genie.human("Rated ≥ 4, ETA ~19 min.", False)
        == "Rated at least 4, ready in about 19 minutes."
    )
    assert genie.human("Budget ≤ ₹300 — theek hai", True) == "Budget zyada se zyada ₹300, theek hai"


def test_scores_in_brackets_are_dropped_but_words_stay():
    assert (
        genie.human("Dabeli, ₹92, spice 2/5, from Urban Co", False) == "Dabeli, ₹92, from Urban Co"
    )
    text = "Pav Bhaji (Large) is spicy (4/5) and has milk (dairy)."
    assert genie.human(text, False) == "Pav Bhaji (Large) is spicy and has milk (dairy)."


def test_names_are_said_the_way_people_say_them():
    assert genie.spoken_name("Royal Darbar 61") == "Royal Darbar"
    assert genie.spoken_name("Pav Bhaji (Large)") == "large Pav Bhaji"
    assert genie.spoken_name("Kadai Paneer (Combo)") == "Kadai Paneer combo"


def test_every_note_on_a_bill_is_told_in_both_languages():
    source = (Path(genie.__file__).parent / "orders.py").read_text(encoding="utf8")
    notes = re.findall(r'notes\.append\(f?"([^"]+)"\)', source)
    assert len(notes) == 4
    for note in notes:
        note = re.sub(r"\{[^}]+\}", "50", note)
        assert genie.told(note, False) != note and genie.told(note, True) != note


@pytest.mark.parametrize(
    "rating, eta, wanted",
    [
        (3.9, 46, "no good reason to pay more"),
        (4.4, 36, "no good reason to pay more"),
        (3.9, 20, "unless you're in a hurry"),
        (4.8, 46, "People like the ₹186 one more"),
    ],
)
def test_a_worse_rating_is_never_a_reason_to_pay_more(rating, eta, wanted):
    dish = {
        "price": 148,
        "rating": 4.4,
        "eta": 36,
        "spice_level": 0,
        "restaurant": "Green Cafe 103",
    }
    said = genie.comparison(dish, {**dish, "price": 186, "rating": rating, "eta": eta})
    assert wanted in said["verdict"][0] and said["spicier"] == ("", "")
    assert all(words.format(**said) for words in genie.SAY["compare"])


@pytest.mark.parametrize(
    "text, wanted",
    [
        ("Kuch meetha dikhao, ₹250 ke andar", True),
        ("कुछ मीठा दिखाओ", True),
        ("show me paneer dishes", True),
        ("show me a dosa and add it", False),
        ("biryani dikhao aur order kar do", False),
        ("masala dosa chahiye", False),
        ("dal makhani dikhao", True),
        ("show me something else", False),
    ],
)
def test_asking_to_see_is_not_asking_to_add(text, wanted):
    assert genie.only_show(text) is wanted


def test_genie_never_asks_two_questions_at_once():
    for lines in genie.SAY.values():
        for line in lines:
            assert line.count("?") <= 1, line
