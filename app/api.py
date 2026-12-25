import asyncio
import json
from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, BeforeValidator, Field, ValidationError

from . import accounts, catalog, orders, payments
from .accounts import Caller
from .db import digest, tx
from .limits import too_many

router = APIRouter(prefix="/api")
COOKIE = "twiggy_session"
Diet = Literal["veg", "jain", "eggetarian", "nonveg"]
Allergens = Annotated[list[Annotated[str, Field(max_length=40)]], Field(max_length=20)]
Budget = Annotated[int, Field(gt=0, le=100_000)]


def session(twiggy_session: Annotated[str | None, Cookie()] = None) -> Caller:
    """Only the person logged in on Twiggy. Assistant tokens are refused here."""
    caller = accounts.resolve(twiggy_session, kind="session")
    if not caller:
        raise HTTPException(401, "Log in first.")
    return caller


def anyone(
    twiggy_session: Annotated[str | None, Cookie()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> Caller:
    """The logged-in person, or an assistant with a bearer token."""
    if authorization:
        caller = accounts.resolve(authorization.removeprefix("Bearer ").strip(), kind="assistant")
        if not caller:
            raise HTTPException(401, "Unknown or revoked token.")
        return caller
    return session(twiggy_session)


Session = Annotated[Caller, Depends(session)]
Anyone = Annotated[Caller, Depends(anyone)]


def clean_diet(value):
    word = value.lower().replace("-", "").replace(" ", "") if isinstance(value, str) else value
    return {"vegetarian": "veg", "nonvegetarian": "nonveg", None: "nonveg"}.get(word, word)


class EvalUser(BaseModel):
    diet: Annotated[Diet, BeforeValidator(clean_diet)] = "nonveg"
    allergens: Annotated[Allergens, BeforeValidator(lambda v: v or [])] = []
    city: str = "Bengaluru"
    budget: Annotated[Budget, BeforeValidator(lambda v: 500 if v is None else v)] = 500


class Signup(EvalUser):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$", max_length=200)
    password: str = Field(min_length=8, max_length=200)
    address: str = Field(min_length=3, max_length=300)


class Login(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class Profile(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=80)
    diet: Diet | None = None
    allergens: Allergens | None = None
    city: str | None = None
    address: str | None = Field(None, min_length=3, max_length=300)
    budget: Budget | None = None


class NewToken(BaseModel):
    label: str = Field(min_length=1, max_length=60)
    permission: Literal["cart", "tap", "auto"] = "tap"
    auto_limit: Budget | None = None


class CartChange(BaseModel):
    dish_id: str
    quantity: int = 1
    mode: Literal["add", "set"] = "add"
    replace_cart: bool = False


class Confirmation(BaseModel):
    confirmation_id: str


def profile(user: dict) -> dict:
    keys = "name", "email", "diet", "allergens", "city", "address", "budget", "profile_done"
    return {k: user[k] for k in keys}


def start_session(response: Response, user: dict) -> dict:
    with tx() as conn:
        secret, _ = accounts.issue_token(
            conn, user["id"], label="Twiggy", kind="session", permission="auto", days=30
        )
    # Browsers treat localhost as secure, so this also works in development.
    response.set_cookie(
        COOKIE, secret, max_age=30 * 86400, httponly=True, secure=True, samesite="lax"
    )
    return profile(user)


@router.post("/eval/token")
def eval_token(body: EvalUser):
    """A fresh user for the graders. This token can order without a tap."""
    with tx() as conn:
        user = accounts.create_user(conn, name="Eval user", **body.model_dump())
        secret, _ = accounts.issue_token(conn, user["id"], label="Eval", permission="auto")
    return {"token": secret}


@router.post("/signup")
def signup(body: Signup, response: Response):
    fields = body.model_dump()
    # Slow on purpose, so it is done before a database connection is taken.
    fields["password_hash"] = accounts.hash_password(fields.pop("password"))
    with tx() as conn:
        user = accounts.create_user(conn, **fields)
    return start_session(response, user)


@router.post("/login")
async def login(body: Login, request: Request, response: Response):
    # Guessing one person's password from many addresses gets past the limit per address.
    if counter := request.scope.get("limits"):
        account = f"login:{digest(body.email.strip().lower())}"
        if await counter.add(account, 60) > 10:
            return too_many(60)
    user = await run_in_threadpool(accounts.login, body.email, body.password)
    return await run_in_threadpool(start_session, response, user)


@router.post("/logout")
def logout(caller: Session, response: Response):
    with tx() as conn:
        conn.execute("UPDATE tokens SET revoked_at = now() WHERE id = %s", (caller.token_id,))
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/me")
def me(caller: Session):
    return profile(caller.user)


@router.patch("/me")
def update_me(body: Profile, caller: Session):
    return profile(accounts.update_profile(caller, body.model_dump(exclude_none=True)))


@router.delete("/me")
def delete_me(caller: Session, response: Response):
    accounts.delete_user(caller)
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/assistants")
def assistants(caller: Session):
    with tx() as conn:
        return conn.execute(
            "SELECT id, label, permission, auto_limit, created_at FROM tokens"
            " WHERE user_id = %s AND kind = 'assistant' AND revoked_at IS NULL"
            " AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at DESC",
            (caller.id,),
        ).fetchall()


@router.post("/assistants")
def connect_assistant(body: NewToken, caller: Session):
    with tx() as conn:
        secret, row = accounts.issue_token(conn, caller.id, **body.model_dump())
    return {"id": row["id"], "label": row["label"], "token": secret}


@router.delete("/assistants/{token_id}")
def disconnect_assistant(token_id: str, caller: Session):
    with tx() as conn:
        conn.execute(
            "UPDATE tokens SET revoked_at = now()"
            " WHERE id::text = %s AND user_id = %s AND kind = 'assistant'",
            (token_id, caller.id),
        )
    return {"ok": True}


@router.get("/activity")
def activity(caller: Session):
    return orders.activity(caller)


@router.get("/search")
def search(
    caller: Anyone,
    query: Annotated[str, Query(max_length=200)] = "",
    cuisine: Annotated[str | None, Query(max_length=200)] = None,
    veg_only: bool = False,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    limit: int = 5,
):
    return catalog.search(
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
    )


@router.get("/restaurants/{restaurant_id}/menu")
def menu(restaurant_id: str, caller: Anyone):
    return catalog.menu(caller, restaurant_id)


@router.get("/cart")
def view_cart(caller: Anyone):
    return orders.view_cart(caller)


@router.post("/cart")
def change_cart(body: CartChange, caller: Anyone):
    return orders.add_to_cart(caller, **body.model_dump())


@router.delete("/cart/{dish_id}/{friend}")
def remove_friend_dish(dish_id: str, friend: str, caller: Session):
    return orders.remove_friend_dish(caller, dish_id, friend)


@router.post("/orders/preview")
def preview(caller: Anyone):
    return orders.preview(caller)


@router.post("/orders")
def place(body: Confirmation, caller: Anyone):
    return orders.place(caller, body.confirmation_id)


@router.get("/orders")
def history(caller: Anyone):
    return orders.history(caller)


@router.get("/orders/{order_id}")
def track(order_id: str, caller: Anyone):
    return orders.track(caller, order_id)


class Again(BaseModel):
    replace_cart: bool = False


@router.post("/orders/{order_id}/again")
def order_again(order_id: str, body: Again, caller: Session):
    return orders.again(caller, order_id, body.replace_cart)


@router.post("/orders/{order_id}/cancel")
def cancel(order_id: str, caller: Anyone):
    return orders.cancel(caller, order_id)


@router.get("/orders/{order_id}/live")
async def live(order_id: str, caller: Anyone):
    """Server-sent events: the current status first, then every change until the end."""
    first = await run_in_threadpool(orders.track, caller, order_id)

    async def stream():
        order, seen = first, None
        while True:
            state = (order["status"], order["minutes_left"], order["payment"])
            # An unchanged order still sends a comment, so a dead connection is noticed.
            yield f"data: {json.dumps(order)}\n\n" if state != seen else ": still here\n\n"
            seen = state
            if order["status"] in ("DELIVERED", "CANCELLED"):
                return
            await asyncio.sleep(5)  # ten seconds is one minute of the order
            if not await run_in_threadpool(accounts.active, caller):
                return
            order = await run_in_threadpool(orders.track, caller, order_id)

    return StreamingResponse(stream(), media_type="text/event-stream")


@router.post("/orders/{order_id}/pay")
def pay(order_id: str, caller: Session):
    return payments.start(caller, order_id)


class BankChoice(BaseModel):
    outcome: payments.Outcome


@router.post("/test-bank/{payment_id}")
def test_bank(payment_id: str, body: BankChoice, caller: Session):
    return payments.test_bank(caller, payment_id, body.outcome)


async def signed_body(request: Request, x_signature: Annotated[str, Header()] = "") -> bytes:
    body = await request.body()
    payments.verify(body, x_signature)
    return body


@router.post("/payments/webhook")
def bank_message(body: Annotated[bytes, Depends(signed_body)]):
    try:
        message = payments.BankMessage.model_validate_json(body)
    except ValidationError:
        raise HTTPException(400, "Not a payment message.") from None
    return {"status": payments.receive(message)}


@router.get("/approvals/{confirmation_id}")
def pending(confirmation_id: str, caller: Session):
    return orders.pending(caller, confirmation_id)


@router.post("/approvals/{confirmation_id}")
def approve(confirmation_id: str, caller: Session):
    return orders.approve(caller, confirmation_id)
