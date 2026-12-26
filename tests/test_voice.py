"""What the microphone heard, and what the voice may say. Both services are faked."""

import asyncio
import math
from array import array

import pytest

from app import genie, voice
from app.roman import speakable, spelled


def heard(*parts):
    keys = ("text", "no_speech_prob", "avg_logprob")
    return {"segments": [dict(zip(keys, p, strict=True)) for p in parts]}


@pytest.mark.parametrize(
    "parts, wanted",
    [
        ([("Yes, order it.", 0.01, -0.2)], ("Yes, order it.", True)),
        ([("Thank you for watching!", 0.08, -0.57)], ("", False)),
        ([(" .", 0.2, -0.2)], ("", False)),
        ([(" Bye.", 0.3, -0.9)], ("", False)),
        ([("Yes.", 0.5, -0.3)], ("Yes.", False)),
        # The "don't" was mumbled, so the rest must not count as a yes.
        ([("Don't", 0.2, -1.4), ("order it.", 0.01, -0.2)], ("order it.", False)),
        ([], ("", False)),
    ],
)
def test_noise_is_not_speech_and_mumbling_is_not_sure(parts, wanted):
    assert voice.understood(heard(*parts)) == wanted


def test_the_hint_can_never_be_a_yes():
    assert not any(genie.is_yes(part) for part in voice.HINT.replace("।", ".").split("."))


def test_a_hum_is_not_speech():
    def tone(seconds, pause=0, volume=6000):
        """220 Hz, silent for the last part of every second."""
        n = int(seconds * 24000)
        on = (1 - pause) * 24000
        wave = (volume * math.sin(i * 0.0576) * (i % 24000 < on) for i in range(n))
        return array("h", map(int, wave)).tobytes()

    assert voice.humming(tone(2))
    assert voice.humming(tone(1, pause=0.2) + tone(2) + b"x")  # a piece may end inside a sample
    assert not voice.humming(tone(1))  # a long "haan" is fine
    assert not voice.humming(tone(3, pause=0.15))
    assert not voice.humming(tone(3, volume=0))


def test_text_is_made_easy_to_read_aloud():
    text = speakable("**2 x Dosa** from R1: ₹1,272, about 19 min. Rated 4.5, spice 3/5. Shall I?")
    assert text == (
        "two Dosa from R1: one thousand two hundred seventy two rupees, about nineteen minutes."
        " Rated four point five, spice three out of five. Shall I?"
    )
    assert (
        speakable("Toh ₹92 lagenge, 31 minute mein")
        == "ninety two rupees lagenge, thirty one minute mein"
    )
    assert [spelled(n) for n in (0, 20, 100, 816, 2000)] == [
        "zero",
        "twenty",
        "one hundred",
        "eight hundred sixteen",
        "two thousand",
    ]


def test_a_voice_that_leaves_the_text_is_noticed():
    text = (
        "Sweet Corner 85 se 1 Mysore Masala Dosa: 272 rupees, lagbhag 19 minutes. Order kar doon?"
    )
    read = "Sweet Corner eighty five se ek Mysore Masala Dosa: two hundred seventy two rupees"
    assert voice.strays(read, text) == 0
    assert voice.strays("मुझे कुछ तीखा वेज खाना है", "मुझे कुछ तीखा वेज खाना है") == 0
    assert voice.strays("I'll place that order for you right away, ready soon", text) > 3


def test_the_next_voice_takes_over_only_before_any_sound(monkeypatch):
    async def read(model, text):
        if model == voice.VOICES[0]:
            raise OSError("down")
        yield b"ok"

    async def collect():
        return [p async for p in voice.sound("hello")]

    monkeypatch.setattr(voice, "read_aloud", read)
    voice.resting.clear()
    assert asyncio.run(collect()) == [b"ok"]

    async def half(model, text):
        yield b"ok"
        raise ValueError("the voice left the text")

    monkeypatch.setattr(voice, "read_aloud", half)
    voice.resting.clear()
    with pytest.raises(ValueError):
        asyncio.run(collect())
    voice.resting.clear()
