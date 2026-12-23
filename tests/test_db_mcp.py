import json
import threading
import time
import uuid
from functools import cache

import anyio
import httpx
import httpx2
import pytest
import uvicorn
from mcp.client import Client
from mcp.client.streamable_http import streamable_http_client

from app import catalog
from app.main import app

http = httpx.Client(verify=False)  # plain http here, and loading certificates is slow
DOSA = "D0001"  # R001, Bengaluru, ₹343, veg, no allergens
TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


@cache
def serve() -> str:
    """The real app on a free port, shared by every test file."""
    server = uvicorn.Server(uvicorn.Config(app, port=0, log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()
    until = time.time() + 20
    while not server.started:
        assert time.time() < until, "the server did not start"
        time.sleep(0.05)
    return f"http://127.0.0.1:{server.servers[0].sockets[0].getsockname()[1]}"


class Buyer:
    """An AI app, using the official client the way a grader would."""

    def __init__(self, token, path="/mcp", mode="auto"):
        self.token, self.path, self.mode = token, path, mode

    def session(self, work):
        async def run():
            headers = {"Authorization": f"Bearer {self.token}"}
            async with httpx2.AsyncClient(headers=headers, verify=False) as http:
                transport = streamable_http_client(serve() + self.path, http_client=http)
                async with Client(transport, mode=self.mode) as client:
                    return await work(client)

        return anyio.run(run)

    def call(self, tool, **args):
        return self.session(lambda client: client.call_tool(tool, args))

    def ok(self, tool, **args):
        r = self.call(tool, **args)
        assert not r.is_error, r.content[0].text
        assert json.loads(r.content[0].text) == r.structured_content
        return r.structured_content

    def refused(self, code, tool, **args):
        r = self.call(tool, **args)
        assert r.is_error, r.content[0].text
        assert r.content[0].text.startswith(f"{code}: ")
        return r.content[0].text

    def preview(self, dish=DOSA, quantity=1):
        self.ok("add_to_cart", dish_id=dish, quantity=quantity)
        return self.ok("preview_order")["confirmation_id"]


def grader(mode="auto", **profile) -> Buyer:
    body = {"diet": "nonveg", "allergens": [], "city": "Bengaluru", "budget": 500, **profile}
    r = http.post(serve() + "/api/eval/token", json=body)
    return Buyer(r.json()["token"], mode=mode)


def person() -> httpx.Client:
    """Someone logged in on the website."""
    http.cookies.clear()
    me = {"name": "Asha", "password": "correct horse", "address": "12 MG Road"}
    r = http.post(serve() + "/api/signup", json={**me, "email": f"{uuid.uuid4()}@example.com"})
    cookie = f"twiggy_session={r.cookies['twiggy_session']}"
    return httpx.Client(base_url=serve(), verify=False, headers={"Cookie": cookie})


@pytest.fixture(autouse=True)
def ready(database):
    pass


def test_tools_and_schemas():
    tools = grader().session(lambda c: c.list_tools()).tools
    assert {t.name for t in tools} == TOOLS and len(tools) == 8
    for t in tools:
        assert t.description and t.output_schema["type"] == "object"
        assert not {"price", "total", "address"} & set(t.input_schema["properties"])
    by_name = {t.name: t for t in tools}
    assert by_name["place_order"].input_schema["required"] == ["confirmation_id"]
    assert by_name["place_order"].annotations.destructive_hint
    assert by_name["get_menu"].annotations.read_only_hint
    assert not by_name["preview_order"].annotations.read_only_hint


@pytest.mark.parametrize("mode", ["auto", "legacy"])
def test_whole_order(mode):
    ai = grader(mode, diet="veg", allergens=["peanut"])
    found = ai.ok("search_restaurants", query="dosa", max_price=400)
    shop = found["restaurants"][0]
    menu = ai.ok("get_menu", restaurant_id=shop["restaurant_id"])
    assert {d["dish_id"] for d in shop["dishes"]} <= {d["dish_id"] for d in menu["dishes"]}
    dish = shop["dishes"][0]
    ai.ok("add_to_cart", dish_id=dish["dish_id"])
    cart = ai.ok("add_to_cart", dish_id=dish["dish_id"], quantity=2, mode="set")
    assert cart["total"] == 2 * dish["price"] == ai.ok("view_cart")["total"]
    preview = ai.ok("preview_order")
    placed = ai.ok("place_order", confirmation_id=preview["confirmation_id"])
    assert placed["status"] == "PLACED" and placed["order"]["total"] == preview["total"]
    order_id = placed["order"]["order_id"]
    assert ai.ok("track_order")["order_id"] == order_id
    assert ai.ok("cancel_order", order_id=order_id)["status"] == "CANCELLED"
    assert ai.ok("track_order", order_id=order_id)["status"] == "CANCELLED"


def test_cancel_too_late(at_speed):
    ai = grader()
    order = ai.ok("place_order", confirmation_id=ai.preview())["order"]
    at_speed(1e6)
    assert ai.ok("track_order")["status"] == "DELIVERED"
    ai.refused("TOO_LATE", "cancel_order", order_id=order["order_id"])


def test_users_are_isolated():
    a, b = grader(), grader()
    conf = a.preview()
    assert b.ok("view_cart")["items"] == []
    b.refused("BAD_CONFIRMATION", "place_order", confirmation_id=conf)
    order_id = a.ok("place_order", confirmation_id=conf)["order"]["order_id"]
    b.refused("NOT_FOUND", "track_order", order_id=order_id)
    b.refused("NOT_FOUND", "cancel_order", order_id=order_id)
    assert a.ok("track_order")["status"] != "CANCELLED"


HELLO = {
    "jsonrpc": "2.0",
    "id": 1,
    "method": "initialize",
    "params": {
        "protocolVersion": "2025-06-18",
        "capabilities": {},
        "clientInfo": {"name": "t", "version": "1"},
    },
}


def hello(path="/mcp", token=None, **headers):
    headers["Accept"] = "application/json, text/event-stream"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return http.post(serve() + path, json=HELLO, headers=headers)


def test_revoked_token():
    me = person()
    made = me.post("/api/assistants", json={"label": "Claude"}).json()
    assert Buyer(made["token"]).ok("view_cart")["total"] == 0
    me.delete(f"/api/assistants/{made['id']}")
    assert hello(token=made["token"]).status_code == 401


def test_mcp_never_mentions_oauth():
    """Cursor ignores a pasted token when the server advertises OAuth."""
    session = person().headers["Cookie"].split("=")[1]
    for token in (None, "wrong", session):
        r = hello(token=token)
        assert r.status_code == 401
        assert "resource_metadata" not in str(r.headers) and "scope" not in str(r.headers)
    for path in (
        "oauth-protected-resource",
        "oauth-protected-resource/mcp",
        "oauth-authorization-server",
        "oauth-authorization-server/mcp",
        "openid-configuration",
    ):
        assert http.get(f"{serve()}/.well-known/{path}").status_code == 404


def test_address_and_host():
    token = grader().token
    for path in ("/mcp", "/mcp/", "/mcp-oauth", "/mcp-oauth/"):
        assert hello(path, token).status_code == 200
    assert hello(token=token, Host="evil.example").status_code == 421
    assert hello(token=token, Origin="https://evil.example").status_code == 403


def test_crash_tells_nothing(monkeypatch):
    def crash(*args):
        raise RuntimeError("password=hunter2")

    monkeypatch.setattr(catalog, "menu", crash)
    assert "hunter2" not in grader().refused("SERVER_ERROR", "get_menu", restaurant_id="R001")


def test_approval_link():
    me = person()
    made = me.post("/api/assistants", json={"label": "Claude", "permission": "tap"}).json()
    ai = Buyer(made["token"])
    conf = ai.preview()
    asked = ai.ok("place_order", confirmation_id=conf)
    assert asked["status"] == "APPROVAL_REQUIRED" and "order" not in asked
    assert asked["approval_path"] == f"http://localhost:8000/approve/{conf}"
    assert me.post(f"/api/approvals/{conf}").json()["approved"]
    assert ai.ok("place_order", confirmation_id=conf)["status"] == "PLACED"


def test_other_names_for_inputs():
    ai = grader(diet="VEG", allergens=None, budget=None)
    assert ai.ok("add_to_cart", dish_id="D0001", qty=3)["items"][0]["quantity"] == 3
    found = ai.ok("search_restaurants", price=200, sort="price")
    prices = [d["price"] for r in found["restaurants"] for d in r["dishes"]]
    assert found["budget"] == 500 and max(prices) <= 200 and prices[0] == min(prices)
