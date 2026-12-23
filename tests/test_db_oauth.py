import base64
import hashlib
import secrets
from urllib.parse import parse_qs, urlsplit

import pytest
from test_db_mcp import TOOLS, Buyer, hello, http, person, serve

from app.db import tx
from app.oauth import RESOURCE

BACK = "https://chatgpt.com/connector/callback"


@pytest.fixture(autouse=True)
def ready(database):
    pass


def register(**extra):
    body = {
        "client_name": "ChatGPT",
        "redirect_uris": [BACK],
        "token_endpoint_auth_method": "none",
        **extra,
    }
    return http.post(serve() + "/oauth/register", json=body)


def query(url) -> dict:
    return {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}


class App:
    """A new OAuth client that goes through each step by hand."""

    def __init__(self):
        self.client_id = register().json()["client_id"]
        self.verifier = secrets.token_urlsafe(48)

    def authorize(self, **extra):
        challenge = hashlib.sha256(self.verifier.encode()).digest()
        params = {
            "client_id": self.client_id,
            "redirect_uri": BACK,
            "response_type": "code",
            "code_challenge": base64.urlsafe_b64encode(challenge).decode().rstrip("="),
            "code_challenge_method": "S256",
            "state": "s&1",
            "resource": RESOURCE,
            **extra,
        }
        return http.get(serve() + "/oauth/authorize", params=params)

    def request(self) -> str:
        r = self.authorize()
        page = urlsplit(r.headers["location"])
        assert r.status_code == 302 and page.path == "/connect"
        return query(r.headers["location"])["request"]

    def code(self, me, **decision) -> str:
        decision = {"permission": "auto", "allow": True, **decision}
        url = me.post(f"/api/oauth/requests/{self.request()}", json=decision).json()["redirect"]
        assert url.startswith(BACK + "?") and query(url)["state"] == "s&1"
        return query(url)["code"]

    def token(self, **form):
        form = {"client_id": self.client_id, **form}
        return http.post(serve() + "/oauth/token", data=form)

    def exchange(self, code, **extra):
        return self.token(
            **{
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": BACK,
                "code_verifier": self.verifier,
                "resource": RESOURCE,
                **extra,
            }
        )

    def refresh(self, refresh_token):
        return self.token(grant_type="refresh_token", refresh_token=refresh_token)


def works(tokens) -> bool:
    return hello("/mcp-oauth", tokens["access_token"]).status_code == 200


def test_discovery():
    r = hello("/mcp-oauth")
    url = r.headers["www-authenticate"].split('resource_metadata="')[1].split('"')[0]
    assert r.status_code == 401 and url.endswith("/.well-known/oauth-protected-resource/mcp-oauth")
    resource = http.get(serve() + urlsplit(url).path).json()
    assert resource["resource"] == RESOURCE
    issuer = resource["authorization_servers"][0]
    assert urlsplit(issuer).path == "/oauth"
    meta = http.get(serve() + "/.well-known/oauth-authorization-server/oauth").json()
    assert meta["issuer"] == issuer and meta["code_challenge_methods_supported"] == ["S256"]
    assert urlsplit(meta["token_endpoint"]).path == "/oauth/token"


def test_full_flow():
    app, me = App(), person()
    request = f"/api/oauth/requests/{app.request()}"
    assert http.get(serve() + request, headers={"Cookie": ""}).status_code == 401
    assert me.get(request).json() == {"client_name": "ChatGPT", "redirect_host": "chatgpt.com"}
    url = me.post(request, json={"permission": "auto", "allow": True}).json()["redirect"]
    assert me.post(request, json={"permission": "auto", "allow": True}).status_code == 404
    r = app.exchange(query(url)["code"])
    assert r.headers["cache-control"] == "no-store"
    ai = Buyer(r.json()["access_token"], "/mcp-oauth")
    assert {t.name for t in ai.session(lambda c: c.list_tools()).tools} == TOOLS
    assert ai.ok("place_order", confirmation_id=ai.preview())["status"] == "PLACED"
    assert me.get("/api/orders").json()[0]["receipt"]["assistant"] == "ChatGPT"
    (row,) = me.get("/api/assistants").json()
    me.delete(f"/api/assistants/{row['id']}")
    assert not works(r.json())
    assert app.refresh(r.json()["refresh_token"]).json()["error"] == "invalid_grant"


def test_user_says_no():
    app, me = App(), person()
    r = me.post(f"/api/oauth/requests/{app.request()}", json={"allow": False})
    assert query(r.json()["redirect"]) == {"error": "access_denied", "state": "s&1"}


@pytest.mark.parametrize(
    "wrong, error",
    [
        ({"code_verifier": "x" * 50}, "invalid_grant"),
        ({"redirect_uri": "https://evil.example/"}, "invalid_request"),
        ({"code": "guess"}, "invalid_grant"),
    ],
)
def test_wrong_exchange(wrong, error):
    app = App()
    r = app.exchange(**{"code": app.code(person()), **wrong})
    assert r.status_code == 400 and r.json()["error"] == error


def test_code_of_another_client():
    app, thief = App(), App()
    code = app.code(person())
    thief.verifier = app.verifier
    assert thief.exchange(code).json()["error"] == "invalid_grant"
    assert app.exchange(code).status_code == 200


def test_code_reuse_cuts_the_connection():
    app = App()
    code = app.code(person())
    tokens = app.exchange(code).json()
    assert works(tokens)
    assert app.exchange(code).json()["error"] == "invalid_grant"
    assert not works(tokens)


def test_wrong_authorize():
    app = App()
    r = app.authorize(redirect_uri="https://chatgpt.com/connector/callback2")
    assert r.status_code == 400 and "location" not in r.headers
    r = app.authorize(resource="https://other.example/mcp")
    assert query(r.headers["location"])["error"] == "invalid_target"
    r = app.authorize(state="s" * 5000)
    assert query(r.headers["location"])["error"] == "invalid_request"
    r = app.authorize(code_challenge_method="plain")
    assert query(r.headers["location"])["error"] == "invalid_request"


def test_refresh_rotates_and_reuse_cuts_the_connection():
    app, me = App(), person()
    first = app.exchange(app.code(me)).json()
    second = app.refresh(first["refresh_token"]).json()
    assert works(second) and not works(first)
    assert len(me.get("/api/assistants").json()) == 1
    assert app.refresh(first["refresh_token"]).json()["error"] == "invalid_grant"
    assert not works(second)
    assert app.refresh(second["refresh_token"]).json()["error"] == "invalid_grant"


def test_refresh_does_not_reset_the_daily_limit():
    app = App()
    tokens = app.exchange(app.code(person(), auto_limit=500)).json()
    ai = Buyer(tokens["access_token"], "/mcp-oauth")
    assert ai.ok("place_order", confirmation_id=ai.preview())["status"] == "PLACED"
    ai.token = app.refresh(tokens["refresh_token"]).json()["access_token"]
    assert ai.ok("place_order", confirmation_id=ai.preview())["status"] == "APPROVAL_REQUIRED"


def test_cart_only_permission():
    app = App()
    tokens = app.exchange(app.code(person(), permission="cart")).json()
    ai = Buyer(tokens["access_token"], "/mcp-oauth")
    ai.refused("NOT_ALLOWED", "place_order", confirmation_id=ai.preview())


def test_expired_request_and_code():
    app, me = App(), person()
    request, code = app.request(), app.code(me)
    with tx() as conn:
        conn.execute(
            "UPDATE oauth_grants SET expires_at = now() WHERE client_id = %s", (app.client_id,)
        )
    assert me.get(f"/api/oauth/requests/{request}").status_code == 404
    assert app.exchange(code).json()["error"] == "invalid_grant"


@pytest.mark.parametrize(
    "bad",
    [
        {"redirect_uris": ["javascript:alert(1)"]},
        {"redirect_uris": ["http://evil.example/cb"]},
        {"client_name": "a\0b"},
        {"client_name": "x" * 6000},
    ],
)
def test_bad_registration(bad):
    assert register(**bad).status_code == 400
