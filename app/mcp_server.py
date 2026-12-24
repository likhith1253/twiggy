"""The eight MCP tools. Every rule lives in catalog and orders, so all assistants get the same ones."""

import json
import os
from functools import partial
from typing import Annotated, Any, Literal, NotRequired, TypedDict
from urllib.parse import urlsplit

from anyio.to_thread import run_sync
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError, UnexpectedToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp_types import ToolAnnotations
from pydantic import AfterValidator, Field, ValidationError
from starlette.applications import Starlette

from . import accounts, catalog, orders
from .accounts import Caller
from .catalog import CUISINES
from .db import Rule

# Render sets RENDER_EXTERNAL_URL itself, so a deploy works even without PUBLIC_URL.
PUBLIC_URL = (
    os.environ.get("PUBLIC_URL") or os.environ.get("RENDER_EXTERNAL_URL") or "http://localhost:8000"
).rstrip("/")

INSTRUCTIONS = """Order food on Twiggy for the user who connected you.
Usual path: search_restaurants, add_to_cart, preview_order, show the preview to the user, wait for \
their yes, place_order, track_order.
Twiggy already knows the user's diet, allergens, city and address, and checks them on every step. \
It also knows their usual budget: search returns it, and going over it is allowed only if they \
agree. \
Prices are in rupees. Errors start with a code and say what to do next."""

NEXT = {
    "OUT_OF_AREA": "Use search_restaurants to find dishes in the user's city.",
    "NOT_ALLOWED": "Tell the user. They can do this on Twiggy, or change your permission there.",
    "TOO_LATE": "Tell the user.",
}


# ---------- inputs and outputs ----------


def storable(text: str) -> str:
    text.encode()  # half of an emoji can't be sent to the database
    if "\0" in text:
        raise ValueError("must not contain null characters")
    return text


Text = Annotated[str, Field(max_length=200), AfterValidator(storable)]
RestaurantId = Annotated[Text, Field(description="Like R001, from search_restaurants")]
DishId = Annotated[Text, Field(description="Like D0001, from search_restaurants or get_menu")]
OrderId = Annotated[Text, Field(description="Starts with ord_, from place_order")]
Untracked = Annotated[
    list[str],
    Field(description="The user's allergens that menus don't label. Tell the user to check these"),
]


class Dish(TypedDict):
    dish_id: str
    name: str
    price: int
    veg_type: Literal["veg", "egg", "nonveg"]
    jain_friendly: bool
    spice_level: Annotated[int, Field(description="0 is mild, 5 is very hot")]
    allergens: list[str]
    rating: float
    eta_minutes: int


class MenuDish(Dish):
    blocked: Annotated[list[str], Field(description="Why this user can't have it. Empty means OK")]


class FoundRestaurant(TypedDict):
    restaurant_id: str
    name: str
    cuisine: str
    rating: float
    price_band: int
    open_hours: str
    dishes: Annotated[list[Dish], Field(description="Up to 3 best matches")]


class SearchResult(TypedDict):
    restaurants: list[FoundRestaurant]
    total_matches: Annotated[int, Field(description="Dishes that fit, including ones not shown")]
    budget: Annotated[int, Field(description="The user's usual budget in rupees for one order")]
    hidden_for_diet_or_allergens: int
    hidden_because_closed: int
    untracked_allergens: Untracked
    suggestions: NotRequired[list[str]]


class MenuRestaurant(TypedDict):
    restaurant_id: str
    name: str
    cuisine: str
    city: str
    rating: float
    is_open: bool
    open_hours: str
    delivers_to_user: bool


class Menu(TypedDict):
    restaurant: MenuRestaurant
    dishes: list[MenuDish]
    untracked_allergens: Untracked


class RestaurantRef(TypedDict):
    restaurant_id: str
    name: str


Item = TypedDict(
    "Item",
    {
        "dish_id": str,
        "name": str,
        "veg_type": NotRequired[
            Literal["veg", "egg", "nonveg"]
        ],  # orders from before 24 Dec lack it
        "quantity": int,
        "price": int,
        "line_total": int,
        "for": Annotated[str | None, Field(description="Group member, or null for the user")],
    },
)


class Cart(TypedDict):
    restaurant: RestaurantRef | None
    items: list[Item]
    total: int


class ChangedCart(Cart):
    removed: Annotated[list[str], Field(description="Dishes removed by replace_cart")]


class Preview(Cart):
    confirmation_id: Annotated[str, Field(description="Pass to place_order after the user's yes")]
    expires_at: str
    address: str
    prep_minutes: int
    ride_minutes: int
    eta_minutes: int
    checks: list[str]
    untracked_allergens: Untracked
    over_budget_by: int
    notes: Annotated[list[str], Field(description="Tell the user all of these")]
    next_step: str


class Order(TypedDict):
    order_id: str
    status: Literal["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]
    minutes_left: int
    ride_minutes: int
    can_cancel: bool
    restaurant: RestaurantRef
    items: list[Item]
    total: int
    payment: Annotated[
        Literal["on_delivery", "paid", "refunded"],
        Field(description="The user can pay online on Twiggy, or on delivery"),
    ]
    address: str
    placed_at: str


class Placed(TypedDict):
    status: Annotated[
        Literal["PLACED", "CONFIRM_AGAIN", "APPROVAL_REQUIRED"],
        Field(description="Only PLACED means food was ordered"),
    ]
    order_id: NotRequired[str]
    order: NotRequired[Order]
    confirmation_id: NotRequired[str]
    approval_path: NotRequired[Annotated[str, Field(description="Link to give the user")]]
    message: NotRequired[str]


def named(row: dict, key: str) -> dict:
    """Call an id by the name the next tool's input uses."""
    return {key: row["id"], **{k: v for k, v in row.items() if k != "id"}}


def clean(result: dict) -> dict:
    if result.get("restaurant"):
        result["restaurant"] = named(result["restaurant"], "restaurant_id")
    result.pop("receipt", None)  # for the user's own page, an assistant has no use for it
    return result


# ---------- tools ----------
# Plain functions: the SDK runs them on a worker thread, so the database never blocks the server.


def me() -> Caller:
    return get_access_token().caller


def search_restaurants(
    query: Annotated[
        Text,
        Field(description="Words from a dish, restaurant or cuisine name, like 'paneer biryani'"),
    ] = "",
    cuisine: Annotated[Text | None, Field(description=f"One of: {', '.join(CUISINES)}")] = None,
    veg_only: bool = False,
    max_price: Annotated[int | None, Field(description="Rupees for one dish")] = None,
    min_rating: Annotated[float | None, Field(description="Restaurant rating, 0 to 5")] = None,
    max_eta_minutes: Annotated[int | None, Field(description="Delivered within")] = None,
    min_spice: Annotated[
        int | None, Field(ge=0, le=5, description="0 to 5. Use 3 for 'spicy'")
    ] = None,
    max_spice: Annotated[
        int | None, Field(ge=0, le=5, description="0 to 5. Use 1 for 'mild'")
    ] = None,
    limit: Annotated[int, Field(description="How many restaurants, 1 to 20")] = 5,
    sort: Annotated[
        Literal["rating", "price", "eta"],
        Field(description="'price' for the cheapest first, 'eta' for the fastest"),
    ] = "rating",
    city: Annotated[
        Text | None, Field(description="Not needed. Only the user's own city can be searched")
    ] = None,
) -> SearchResult:
    """Find food. Start here. Returns open restaurants in the user's city with dishes that fit \
their diet and allergens. Turn what the user said into filters: put price, time and spice in \
their own fields, not in query. If nothing matches, suggestions says what would. \
Next: add_to_cart, or get_menu to see everything a restaurant has."""
    caller = me()
    if city and accounts.city_name(city) != caller.user["city"].lower():
        raise Rule("OUT_OF_AREA", f"This user's address is in {caller.user['city']}.")
    found = catalog.search(
        caller,
        query,
        cuisine,
        veg_only,
        max_price,
        min_rating,
        max_eta_minutes,
        min_spice,
        max_spice,
        limit,
        sort,
    )
    found["restaurants"] = [
        named({**r, "dishes": [named(d, "dish_id") for d in r["dishes"]]}, "restaurant_id")
        for r in found["restaurants"]
    ]
    return found


def get_menu(restaurant_id: RestaurantId) -> Menu:
    """Every dish of one restaurant. A dish with reasons in blocked can't be ordered for this \
user, so never offer it. Next: add_to_cart."""
    menu = clean(catalog.menu(me(), restaurant_id))
    menu["dishes"] = [named(d, "dish_id") for d in menu["dishes"]]
    return menu


def add_to_cart(
    dish_id: DishId,
    quantity: Annotated[int, Field(description="1 to 50. 0 with mode 'set' removes it")] = 1,
    mode: Annotated[
        Literal["add", "set"],
        Field(description="'add' puts in more, 'set' makes the quantity exact"),
    ] = "add",
    replace_cart: Annotated[
        bool, Field(description="Empty a cart from another restaurant first. Ask the user before")
    ] = False,
) -> ChangedCart:
    """Add a dish to the cart, or change how many. Nothing is ordered yet. A cart holds one \
restaurant. If the user gave a total limit, check it against total. Next: preview_order."""
    return clean(orders.add_to_cart(me(), dish_id, quantity, mode, replace_cart))


def view_cart() -> Cart:
    """What is in the cart now, with the total. Next: preview_order, or add_to_cart to change it."""
    return clean(orders.view_cart(me()))


def preview_order() -> Preview:
    """Check the cart and freeze the price for 10 minutes. Nothing is ordered yet. Show the user \
the items, total, address and notes, and wait for their yes. Next: place_order with the \
confirmation_id. Preview again after any change to the cart."""
    return clean(orders.preview(me()))


def place_order(
    confirmation_id: Annotated[Text, Field(description="Starts with conf_, from preview_order")],
) -> Placed:
    """Order the previewed cart. Call this only after the user said yes to that preview. \
Check status: PLACED is done. CONFIRM_AGAIN means ask the user once more, then call this with the \
new confirmation_id. APPROVAL_REQUIRED means give the user the approval_path link, then call this \
again with the same confirmation_id once they approved. Calling twice never orders twice."""
    result = orders.place(me(), confirmation_id)
    if "order" in result:
        result = {**result, "order_id": result["order"]["order_id"]}
        result["order"] = clean(result["order"])
    if "approval_path" in result:
        result["approval_path"] = PUBLIC_URL + result["approval_path"]
    return result


def track_order(
    order_id: Annotated[OrderId | None, Field(description="Leave out for the latest order")] = None,
) -> Order:
    """Where an order is, how many minutes are left, and whether it can still be cancelled."""
    return clean(orders.track(me(), order_id.strip() if order_id else None))


def cancel_order(order_id: OrderId) -> Order:
    """Cancel an order. Only when the user asks for it, and only until the kitchen starts \
preparing."""
    return clean(orders.cancel(me(), order_id.strip()))


READ = ToolAnnotations(read_only_hint=True, open_world_hint=False)
CHANGE = ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False)
# These two spend or refund money, so apps should ask before running them.
FINAL = ToolAnnotations(
    read_only_hint=False, destructive_hint=True, idempotent_hint=True, open_world_hint=False
)
TOOLS = [
    (search_restaurants, "Search restaurants", READ),
    (get_menu, "Get menu", READ),
    (add_to_cart, "Add to cart", CHANGE),
    (view_cart, "View cart", READ),
    (preview_order, "Preview order", CHANGE),
    (place_order, "Place order", FINAL),
    (track_order, "Track order", READ),
    (cancel_order, "Cancel order", FINAL),
]


# ---------- server ----------

# Other names assistants use for our inputs.
ALIASES = {
    "search_restaurants": {
        "veg": "veg_only",
        "price": "max_price",
        "rating": "min_rating",
        "eta": "max_eta_minutes",
        "max_eta": "max_eta_minutes",
    },
    "add_to_cart": {"qty": "quantity", "count": "quantity", "id": "dish_id"},
    "get_menu": {"id": "restaurant_id"},
    "place_order": {"id": "confirmation_id"},
    "track_order": {"id": "order_id"},
    "cancel_order": {"id": "order_id"},
}


class Assistant(AccessToken):
    caller: Any


class Tokens:
    """Turns a bearer token into the Caller behind it. A login cookie's token is refused."""

    async def verify_token(self, token: str) -> Assistant | None:
        caller = await run_sync(partial(accounts.resolve, token, kind="assistant"))
        return caller and Assistant(
            token=token, client_id=str(caller.token_id), scopes=[], caller=caller
        )


class TwiggyServer(MCPServer):
    async def call_tool(self, name, arguments, context=None):
        if tool := self._tool_manager.get_tool(name):
            other = ALIASES.get(name, {})
            arguments = {other.get(k, k): v for k, v in arguments.items()}
            # An input we silently ignored would look like it had worked.
            known = tool.parameters.get("properties", {})
            if name == "add_to_cart":
                arguments.pop("restaurant_id", None)  # the dish already decides the restaurant
            if unknown := sorted(set(arguments) - set(known)):
                raise ToolError(
                    f"BAD_INPUT: No input called {', '.join(unknown)[:200]}. Use"
                    f" {', '.join(known) or 'no inputs'}. Diet and allergens come from the user's profile."
                )
        try:
            return await super().call_tool(name, arguments, context)
        except ToolError as e:
            cause = e.__cause__
            if isinstance(cause, Rule):
                parts = [f"{cause.code}: {cause.message}", NEXT.get(cause.code)]
                parts.append(cause.data and json.dumps(cause.data))
                raise ToolError(" ".join(p for p in parts if p)) from None
            if isinstance(cause, ValidationError):
                wrong = "; ".join(
                    f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in cause.errors()
                )
                raise ToolError(f"BAD_INPUT: {wrong}. Fix this and call {name} again.") from None
            if isinstance(e, UnexpectedToolError):
                raise UnexpectedToolError(
                    "SERVER_ERROR: Something went wrong on our side. Call view_cart or track_order"
                    " to see what happened before trying again."
                ) from cause
            raise


def build(path: str, auth: AuthSettings) -> Starlette:
    """A fresh server: one can only be started once."""
    server = TwiggyServer(
        "Twiggy",
        title="Twiggy food ordering",
        instructions=INSTRUCTIONS,
        version="1.0.0",
        website_url=PUBLIC_URL,
        auth=auth,
        token_verifier=Tokens(),
        subscriptions=False,
        log_level=None,
    )
    for fn, title, annotations in TOOLS:
        server.add_tool(fn, title=title, annotations=annotations)
    local = ["localhost", "127.0.0.1", "testserver"]
    return server.streamable_http_app(
        streamable_http_path=path,
        stateless_http=True,
        json_response=True,
        transport_security=TransportSecuritySettings(
            allowed_hosts=[urlsplit(PUBLIC_URL).netloc, *local, *(f"{h}:*" for h in local)],
            allowed_origins=[PUBLIC_URL, *(f"http://{h}:*" for h in local)],
        ),
    )


class Endpoint:
    """An MCP server at one exact address, so /mcp and /mcp/ both answer without a redirect."""

    def __init__(self, path: str, auth: AuthSettings):
        self.path, self.auth = path, auth

    def run(self):
        self.app = build(self.path, self.auth)
        return self.app.router.lifespan_context(self.app)

    async def __call__(self, scope, receive, send):
        await self.app({**scope, "path": self.path, "root_path": ""}, receive, send)


# No resource_server_url: Cursor ignores a pasted token when a server mentions OAuth.
mcp = Endpoint("/mcp", AuthSettings(issuer_url=PUBLIC_URL, resource_server_url=None))
