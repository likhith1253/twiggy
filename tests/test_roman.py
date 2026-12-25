import pytest

from app import genie
from app.roman import digits, roman


@pytest.mark.parametrize(
    "hindi, wanted",
    [
        ("हाँ, ऑर्डर कर दो।", "haan, order kar do."),
        ("भाई, दो मसाला डोसा मंगवा दो, थोड़ा जल्दी", "bhai, do masala dosa mangwa do, thoda jaldi"),
        (
            "मुझे 300 रुपए के अंदर कुछ तीखा veg खाना चाहिए",
            "mujhe 300 rupaye ke andar kuch teekha veg khana chahiye",
        ),
        ("पनीर नहीं चाहिए", "paneer nahi chahiye"),
        ("३० मिनट में", "30 minute mein"),
        ("मुझे मूंगफली से एलर्जी है", "mujhe moongfali se allergy hai"),
        ("one masala dosa", "one masala dosa"),
        ("हां जी", "haan ji"),
    ],
)
def test_hindi_reads_like_a_whatsapp_message(hindi, wanted):
    assert roman(hindi) == wanted


@pytest.mark.parametrize(
    "said, wanted",
    [
        ("मुझे तीन सो रुपे के अंदर कुछ तीखा वेज खाना है।", 300),
        ("तीन सौ पचास के अंदर", 350),
        ("ढाई सौ से कम", 250),
        ("डेढ़ सौ रुपये तक", 150),
        ("पाँच सौ रुपए के अंदर", 500),
    ],
)
def test_prices_said_in_words_become_the_limit(said, wanted):
    assert genie.limits(digits(said))["max_price"] == wanted


def test_a_count_is_not_a_price():
    assert digits("तीन समोसे और दो डोसा") == "तीन समोसे और दो डोसा"
