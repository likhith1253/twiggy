"""Writes Hindi in English letters, the way people type it on WhatsApp. For showing, and for spotting
a yes. The original text is what Genie understands."""

import re
import unicodedata

CONSONANTS = dict(
    zip(
        "कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह",
        "k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h".split(),
        strict=True,
    )
)
NUKTA = {"क": "q", "ख": "kh", "ग": "g", "ज": "z", "ड": "d", "ढ": "dh", "फ": "f"}
VOWELS = dict(zip("अआइईउऊऋएऐओऔऑऍ", "a aa i ee u oo ri e ai o au o e".split(), strict=True))
SIGNS = dict(zip("ािीुूृेैोौॉॅ", "a i ee u oo ri e ai o au o e".split(), strict=True))
# English and food words that people spell the usual way.
USUAL = dict(
    pair.split("=")
    for pair in (
        "में=mein हैं=hain नहीं=nahi नही=nahi यह=yeh ये=yeh वह=woh वो=woh आलू=aloo चाय=chai"
        " बिरयानी=biryani वेज=veg नॉनवेज=nonveg चिकन=chicken बर्गर=burger पिज़्ज़ा=pizza पिज्जा=pizza"
        " दोसा=dosa ऑर्डर=order आर्डर=order ओडर=order ओर्डर=order ऑडर=order आडर=order अर्डर=order कार्ट=cart ओके=ok यस=yes नो=no प्लीज़=please प्लीज=please"
        " कैंसिल=cancel कैंसल=cancel आइसक्रीम=icecream केक=cake सूप=soup राइस=rice नूडल्स=noodles"
        " फ्राइड=fried रोल=roll स्पाइसी=spicy मिनट=minute मिनिट=minute बजट=budget अंडर=under"
        " एलर्जी=allergy पीनट=peanut चॉकलेट=chocolate कॉफी=coffee कॉफ़ी=coffee सैंडविच=sandwich"
        " कन्फर्म=confirm कंफर्म=confirm बिल्कुल=bilkul छह=chhe कुछ=kuch चाहिए=chahiye चाहिये=chahiye मंगवा=mangwa मंगवाओ=mangwao मूंगफली=moongfali काजू=kaju बिना=bina रुपये=rupaye रुपए=rupaye"
    ).split()
)
USUAL = {unicodedata.normalize("NFD", k): v for k, v in USUAL.items()}

HUNDREDS = {"डेढ़": 150, "ढाई": 250} | {
    word: n * 100
    for n, words in enumerate(
        ["एक", "दो", "तीन", "चार", "पांच पाँच", "छह छः छे", "सात", "आठ", "नौ"], start=1
    )
    for word in words.split()
}
HUNDREDS = {unicodedata.normalize("NFC", k): v for k, v in HUNDREDS.items()}
TENS = dict(zip("दस बीस तीस चालीस पचास साठ सत्तर अस्सी नब्बे".split(), range(10, 100, 10), strict=True))
# सो is how सौ is often heard.
PRICE = re.compile(
    rf"(?<![\u0900-\u097f])({'|'.join(HUNDREDS)}) ?(?:सौ|सो)(?: ({'|'.join(TENS)}))?(?![\u0900-\u097f])"
)


def digits(text: str) -> str:
    """ "तीन सौ पचास" becomes 350. Read as words, "तीन सौ के अंदर" was once taken for three plates."""
    return PRICE.sub(
        lambda m: str(HUNDREDS[m[1]] + TENS.get(m[2], 0)), unicodedata.normalize("NFC", text)
    )


def roman(text: str) -> str:
    text = unicodedata.normalize("NFD", text).replace("।", ".")
    text = text.translate({0x966 + n: str(n) for n in range(10)})
    return re.sub(r"[\u0900-\u097f]+", lambda m: USUAL.get(m[0]) or word(m[0]), text)


def word(letters: str) -> str:
    """Each sound is [consonants, vowel]. A vowel of None is the unwritten "a", which is often silent."""
    sounds: list[list] = []
    for c in letters:
        if c in CONSONANTS:
            sounds.append([CONSONANTS[c], None, c])
        elif c in VOWELS:
            sounds.append(["", VOWELS[c], c])
        elif not sounds:
            continue
        elif c == "़":
            sounds[-1][0] = NUKTA.get(sounds[-1][2], sounds[-1][0])
        elif c in SIGNS:
            sounds[-1][1] = SIGNS[c]
        elif c == "्":
            sounds[-1][1] = ""
        elif c in "ंँ":
            sounds[-1][1] = (sounds[-1][1] or "a") + "n"
        elif c == "ः":
            sounds[-1][1] = (sounds[-1][1] or "a") + "h"
    last = len(sounds) - 1
    for i in range(last, -1, -1):
        if sounds[i][1] is None:
            silent = i == last or (sounds[i - 1][1] != "" and sounds[i + 1][1])
            sounds[i][1] = "" if silent and i > 0 else "a"
    out = "".join(consonant + vowel for consonant, vowel, _ in sounds)
    return re.sub(r"ee$", "i", re.sub(r"an$", "aan", out) if letters[-2:-1] == "ा" else out)


ONES = (
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen"
    " sixteen seventeen eighteen nineteen"
).split()
ROUND = "twenty thirty forty fifty sixty seventy eighty ninety".split()


def spelled(n: int) -> str:
    """272 is "two hundred seventy two"."""
    if n < 20:
        return ONES[n]
    if n < 100:
        return ROUND[n // 10 - 2] + (f" {ONES[n % 10]}" if n % 10 else "")
    size, name = (1000, "thousand") if n >= 1000 else (100, "hundred")
    return f"{spelled(n // size)} {name}" + (f" {spelled(n % size)}" if n % size else "")


def speakable(text: str) -> str:
    """For the voice. Numbers become English words, or a Hindi voice says "ikattis" for 31."""
    text = re.sub(r"^\s*Toh ", "", text.replace("**", ""))  # as a first word the voice hums it
    text = re.sub(r"₹ ?([\d,]*\d)", r"\1 rupees", text)
    text = re.sub(r"\b(\d+) x ", r"\1 ", text)
    text = re.sub(r"\b(\d)/(\d)\b", r"\1 out of \2", text)
    text = re.sub(r"(?<=\d),(?=\d{2})", "", text)
    text = re.sub(r"(?<=\d)\.(\d)\b", lambda m: f" point {ONES[int(m[1])]}", text)
    text = re.sub(r"(?<![\w-])\d{1,6}(?![\d])", lambda m: spelled(int(m[0])), text)
    return re.sub(r"\bmin\b", "minutes", text)
