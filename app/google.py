"""Continue with Google: OAuth 2 authorization code flow with PKCE, and OpenID Connect to learn who
it is. Only on when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set."""

import base64
import hashlib
import json
import logging
import os
import secrets
import time
from typing import Annotated
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Cookie
from fastapi.responses import RedirectResponse

from . import accounts
from .api import start_session
from .db import Rule, tx
from .mcp_server import PUBLIC_URL

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth")
CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID")
CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET")
CALLBACK = f"{PUBLIC_URL}/api/auth/google/callback"
COOKIE, COOKIE_PATH = "twiggy_google", "/api/auth/google"


class Refused(Exception):
    pass


@router.get("/options")
def options():
    return {"google": bool(CLIENT_ID and CLIENT_SECRET)}


@router.get("/google")
def begin():
    if not options()["google"]:
        return RedirectResponse("/?login=google_failed", 303)
    # state stops another site from starting this login, nonce ties Google's answer to it, and the
    # verifier makes a stolen code useless.
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
    query = {
        "client_id": CLIENT_ID,
        "redirect_uri": CALLBACK,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "nonce": nonce,
        "code_challenge": challenge.rstrip(b"=").decode(),
        "code_challenge_method": "S256",
        "prompt": "select_account",
    }
    go = RedirectResponse(
        "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(query), status_code=303
    )
    go.set_cookie(
        COOKIE,
        f"{state}.{nonce}.{verifier}",
        max_age=600,
        path=COOKIE_PATH,
        httponly=True,
        secure=True,
        samesite="lax",
    )
    return go


def exchange(code: str, verifier: str) -> str:
    """Swap the one-time code for the user's ID token."""
    r = httpx.post(
        "https://oauth2.googleapis.com/token",
        data={
            "client_id": CLIENT_ID,
            "client_secret": CLIENT_SECRET,
            "code": code,
            "code_verifier": verifier,
            "grant_type": "authorization_code",
            "redirect_uri": CALLBACK,
        },
        timeout=10,
    )
    r.raise_for_status()
    return r.json()["id_token"]


def read_claims(id_token: str, nonce: str) -> dict:
    """The token comes straight from Google over HTTPS, so its signature needs no second check
    (OpenID Connect Core, 3.1.3.7). What it says still does."""
    part = id_token.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
    checks = {
        "issuer": claims["iss"] in ("https://accounts.google.com", "accounts.google.com"),
        "audience": claims["aud"] == CLIENT_ID,
        "expiry": claims["exp"] > time.time(),
        "nonce": secrets.compare_digest(str(claims.get("nonce")).encode(), nonce.encode()),
        "email": claims.get("email_verified") is True,
    }
    if bad := [name for name, ok in checks.items() if not ok]:
        raise Refused(", ".join(bad))
    return claims


def user_for(claims: dict) -> dict:
    """The person with this Google account, or a new one. An email that already has an account is
    never linked: we don't verify emails at sign-up, so someone else may have taken it first."""

    def known():
        with tx() as conn:
            return conn.execute(
                "SELECT * FROM users WHERE google_sub = %s", (claims["sub"],)
            ).fetchone()

    if user := known():
        return user
    try:
        with tx() as conn:
            return accounts.create_user(
                conn,
                name=(claims.get("name") or claims["email"].split("@")[0])[:80],
                email=claims["email"],
                google_sub=claims["sub"],
                diet="veg",
                allergens=[],
                city="Bengaluru",
                budget=500,
            )
    except Rule as rule:
        # Two quick clicks both get here, and the first one made the account.
        if rule.code == "EMAIL_TAKEN" and (user := known()):
            return user
        raise


@router.get("/google/callback")
def finish(
    code: str = "",
    state: str = "",
    error: str = "",
    twiggy_google: Annotated[str, Cookie()] = "",
):
    """Google sends the browser back here. Every way out is a fixed page of our own."""
    try:
        if error:  # they pressed Cancel
            to, user = "/", None
        else:
            want, nonce, verifier = twiggy_google.split(".")
            if not secrets.compare_digest(want.encode(), state.encode()):
                raise Refused("state")
            user = user_for(read_claims(exchange(code, verifier), nonce))
            to = "/" if user["profile_done"] else "/profile"
    except Rule as rule:
        to, user = f"/?login={rule.code.lower()}", None
    except (Refused, httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as e:
        logger.warning("google login refused: %s", e if isinstance(e, Refused) else type(e))
        to, user = "/?login=google_failed", None
    go = RedirectResponse(to, 303)
    go.delete_cookie(COOKIE, path=COOKIE_PATH)
    if user:
        start_session(go, user)
    return go
