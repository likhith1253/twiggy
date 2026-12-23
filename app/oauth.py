"""Sign in with Twiggy, for assistants such as ChatGPT that can't use a pasted token."""

import json
import secrets
from datetime import timedelta
from functools import wraps
from typing import Annotated, Literal
from urllib.parse import urlsplit

from anyio.to_thread import run_sync
from fastapi import APIRouter, Depends
from mcp.server.auth.provider import (
    AuthorizationCode,
    AuthorizationParams,
    AuthorizeError,
    OAuthAuthorizationServerProvider,
    RefreshToken,
    RegistrationError,
    TokenError,
    construct_redirect_uri,
)
from mcp.server.auth.routes import create_auth_routes, create_protected_resource_routes
from mcp.server.auth.settings import AuthSettings, ClientRegistrationOptions
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from psycopg.types.json import Jsonb
from pydantic import AnyHttpUrl, BaseModel, Field
from starlette.routing import Route

from .accounts import Caller, issue_token
from .api import Budget, session
from .db import Rule, digest, log, tx
from .mcp_server import PUBLIC_URL, Endpoint

ISSUER, RESOURCE = f"{PUBLIC_URL}/oauth", f"{PUBLIC_URL}/mcp-oauth"
REQUEST_LIFE, CODE_LIFE = timedelta(minutes=15), timedelta(minutes=5)
# Access and refresh tokens live equally long, so a connection that still works is always
# on the user's list of assistants. Every request checks the database, so revoking is instant.
DAYS = 30


def threaded(fn):
    """The SDK awaits these methods, but our database calls block."""

    @wraps(fn)
    async def run(*args):
        try:
            return await run_sync(fn, *args)
        except Rule as r:
            # The SDK's own errors are frozen and break inside "with tx()", so we raise them here.
            raise TokenError("invalid_grant", r.message) from None

    return run


def save(conn, kind, client_id, life, data, user_id=None, token_id=None) -> str:
    secret = secrets.token_urlsafe(32)
    conn.execute(
        "INSERT INTO oauth_grants (hash, kind, client_id, user_id, token_id, data, expires_at)"
        " VALUES (%s, %s, %s, %s, %s, %s, now() + %s)",
        (digest(secret), kind, client_id, user_id, token_id, Jsonb(data), life),
    )
    return secret


def load(kind: str, client_id: str, secret: str) -> dict | None:
    with tx() as conn:
        grant = conn.execute(
            "SELECT *, extract(epoch FROM expires_at)::int AS ends FROM oauth_grants"
            " WHERE hash = %s AND kind = %s AND client_id = %s AND expires_at > now()",
            (digest(secret), kind, client_id),
        ).fetchone()
        if grant and grant["data"].get("used"):
            # Someone has a copy. We can't tell who is the thief, so cut the connection.
            conn.execute(
                "UPDATE tokens SET revoked_at = now() WHERE id = %s AND revoked_at IS NULL",
                (grant["token_id"],),
            )
            return None
    return grant


def use(conn, secret: str) -> dict:
    """Mark a code or refresh token as used. Of two parallel calls, only one gets through."""
    grant = conn.execute(
        """UPDATE oauth_grants SET data = data || '{"used": true}'"""
        " WHERE hash = %s AND expires_at > now() AND NOT data ? 'used' RETURNING *",
        (digest(secret),),
    ).fetchone()
    if not grant:
        raise Rule("USED", "Already used or expired.")
    return grant


def answer(conn, access: str, client_id: str, user_id, token_id) -> OAuthToken:
    refresh = save(conn, "refresh", client_id, timedelta(days=DAYS), {}, user_id, token_id)
    return OAuthToken(access_token=access, expires_in=DAYS * 86400, refresh_token=refresh)


class Provider(OAuthAuthorizationServerProvider):
    @threaded
    def get_client(self, client_id):
        with tx() as conn:
            row = conn.execute(
                "SELECT data FROM oauth_clients WHERE client_id = %s",
                (client_id.replace("\0", ""),),
            ).fetchone()
        return row and OAuthClientInformationFull.model_validate(row["data"])

    @threaded
    def register_client(self, client_info):
        for uri in client_info.redirect_uris:
            # Our own page sends the browser here, so javascript: and friends must not pass.
            local = uri.scheme == "http" and uri.host in ("localhost", "127.0.0.1", "[::1]")
            if not (uri.scheme == "https" or local) or uri.fragment or uri.username or uri.password:
                raise RegistrationError("invalid_redirect_uri", "Use https, or http on localhost.")
        text = client_info.model_dump_json()
        if len(text) > 5000 or r"\u0000" in text:
            raise RegistrationError("invalid_client_metadata", "Too long, or has null characters.")
        with tx() as conn:
            conn.execute(
                "INSERT INTO oauth_clients (client_id, data) VALUES (%s, %s)",
                (client_info.client_id, Jsonb(json.loads(text))),
            )

    @threaded
    def authorize(self, client, params: AuthorizationParams):
        if (params.resource or RESOURCE).rstrip("/") != RESOURCE:
            raise AuthorizeError("invalid_target", f"This server only signs in to {RESOURCE}")
        data = params.model_dump(mode="json")
        if len(json.dumps(data)) > 4000:
            raise AuthorizeError("invalid_request", "Too long.")
        with tx() as conn:
            conn.execute("DELETE FROM oauth_grants WHERE expires_at < now()")
            secret = save(conn, "request", client.client_id, REQUEST_LIFE, data)
        return f"{PUBLIC_URL}/connect?request={secret}"

    @threaded
    def load_authorization_code(self, client, authorization_code):
        if grant := load("code", client.client_id, authorization_code):
            return AuthorizationCode(
                **{k: v for k, v in grant["data"].items() if k != "scopes"},
                code=authorization_code,
                scopes=[],
                client_id=client.client_id,
                expires_at=grant["ends"],
            )

    @threaded
    def exchange_authorization_code(self, client, authorization_code):
        with tx() as conn:
            grant = use(conn, authorization_code.code)
            access, token = issue_token(
                conn,
                grant["user_id"],
                label=client_name(client),
                permission=grant["data"]["permission"],
                auto_limit=grant["data"]["auto_limit"],
                days=DAYS,
            )
            conn.execute(
                "UPDATE oauth_grants SET token_id = %s WHERE hash = %s",
                (token["id"], grant["hash"]),
            )
            return answer(conn, access, client.client_id, grant["user_id"], token["id"])

    @threaded
    def load_refresh_token(self, client, refresh_token):
        if grant := load("refresh", client.client_id, refresh_token):
            return RefreshToken(
                token=refresh_token,
                client_id=client.client_id,
                scopes=[],
                expires_at=grant["ends"],
            )

    @threaded
    def exchange_refresh_token(self, client, refresh_token, scopes):
        access = "twg_" + secrets.token_urlsafe(32)
        with tx() as conn:
            grant = use(conn, refresh_token.token)
            # The same row gets a new secret. A new row would reset the daily spending limit.
            token = conn.execute(
                "UPDATE tokens SET hash = %s, expires_at = now() + %s"
                " WHERE id = %s AND revoked_at IS NULL RETURNING id",
                (digest(access), timedelta(days=DAYS), grant["token_id"]),
            ).fetchone()
            if not token:
                raise Rule("REVOKED", "The user disconnected this assistant.")
            return answer(conn, access, client.client_id, grant["user_id"], token["id"])


# ---------- the page where the user decides ----------


def client_name(client: OAuthClientInformationFull) -> str:
    """The name is chosen by the client, so keep it short and on one line."""
    name = " ".join("".join(c for c in client.client_name or "" if c.isprintable()).split())
    return name[:60] or "Unnamed app"


def pending(conn, request_id: str, sql: str) -> tuple[dict, OAuthClientInformationFull]:
    row = conn.execute(
        f"{sql} WHERE hash = %s AND kind = 'request' AND expires_at > now()"
        + (" RETURNING *" if sql.startswith("DELETE") else ""),
        (digest(request_id),),
    ).fetchone()
    if not row:
        raise Rule("NOT_FOUND", "This request expired or was already used. Connect again.")
    client = conn.execute(
        "SELECT data FROM oauth_clients WHERE client_id = %s", (row["client_id"],)
    ).fetchone()
    return row, OAuthClientInformationFull.model_validate(client["data"])


class Decision(BaseModel):
    allow: bool
    permission: Literal["cart", "tap", "auto"] = "tap"
    auto_limit: Budget | None = Field(None, description="Rupees per day")


router = APIRouter(prefix="/api/oauth")
Session = Annotated[Caller, Depends(session)]


@router.get("/requests/{request_id}")
def show_request(request_id: str, caller: Session):
    with tx() as conn:
        row, client = pending(conn, request_id, "SELECT * FROM oauth_grants")
    return {
        "client_name": client_name(client),
        "redirect_host": urlsplit(row["data"]["redirect_uri"]).netloc,
    }


@router.post("/requests/{request_id}")
def decide(request_id: str, body: Decision, caller: Session):
    with tx() as conn:
        row, client = pending(conn, request_id, "DELETE FROM oauth_grants")
        back, state = row["data"]["redirect_uri"], row["data"]["state"]
        if not body.allow:
            return {"redirect": construct_redirect_uri(back, error="access_denied", state=state)}
        data = {**row["data"], "permission": body.permission, "auto_limit": body.auto_limit}
        code = save(conn, "code", row["client_id"], CODE_LIFE, data, caller.id)
        log(conn, caller.id, client_name(client), "connected", permission=body.permission)
    return {"redirect": construct_redirect_uri(back, code=code, state=state)}


# ---------- addresses ----------


def place(route: Route) -> Route:
    """The SDK expects to own the whole site. Ours lives under /oauth."""
    well_known = route.path.startswith("/.well-known")
    path = f"{route.path}/oauth" if well_known else f"/oauth{route.path}"
    return Route(path, route.endpoint, methods=route.methods)


routes = [
    *map(
        place,
        create_auth_routes(
            Provider(),
            AnyHttpUrl(ISSUER),
            client_registration_options=ClientRegistrationOptions(enabled=True),
        ),
    ),
    *create_protected_resource_routes(AnyHttpUrl(RESOURCE), [AnyHttpUrl(ISSUER)]),
]

mcp = Endpoint(
    "/mcp-oauth",
    AuthSettings(
        issuer_url=ISSUER,
        resource_server_url=RESOURCE,
        # Tokens carry no audience: /mcp and /mcp-oauth are one service with one set of rules.
        validate_token_resource=False,
    ),
)
