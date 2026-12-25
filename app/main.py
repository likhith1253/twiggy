import asyncio
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg import DataError, OperationalError
from starlette.exceptions import HTTPException as AnyHTTPException
from starlette.routing import Route

from . import genie, google, groups, insights, mcp_server, oauth, voice
from .api import router
from .db import Rule, pool, tx
from .limits import RateLimit

logger = logging.getLogger("twiggy.requests")
logger.setLevel(logging.INFO)
logger.addHandler(logging.StreamHandler())


async def stay_awake():
    """Render's free plan stops an app that gets no visitors for 15 minutes."""
    url = os.environ.get("RENDER_EXTERNAL_URL")
    async with httpx.AsyncClient(timeout=30) as client:
        while url:
            await asyncio.sleep(600)
            try:
                await client.get(f"{url}/health")
            except httpx.HTTPError:
                pass  # try again in ten minutes


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with mcp_server.mcp.run(), oauth.mcp.run():
        awake = asyncio.create_task(stay_awake())
        pool()  # starts connecting now, so the first visitor after a deploy doesn't wait for it
        yield
        awake.cancel()


class RequestLog:
    """One line per request, with an id that is also in the reply, so a report can be traced."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request_id, start, status = uuid.uuid4().hex[:12], time.perf_counter(), 500

        async def tagged(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = [*message["headers"], (b"x-request-id", request_id.encode())]
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, tagged)
        finally:
            # The route's pattern, not the address: addresses can hold group codes.
            path = getattr(scope.get("route"), "path", "/" + scope["path"].split("/")[1])
            ms = (time.perf_counter() - start) * 1000
            logger.info("%s %s %s %s %.0fms", request_id, scope["method"], path, status, ms)


class SmallBodies:
    """Nothing we accept is large, and one huge upload could use up the server's memory."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        size = dict(scope.get("headers", [])).get(b"content-length", b"0")
        if scope["type"] == "http" and size.isdigit() and int(size) > 1_000_000:
            reply = JSONResponse({"code": "TOO_LARGE", "message": "That is too much data."}, 413)
            return await reply(scope, receive, send)
        read = 0

        async def counted():
            nonlocal read
            message = await receive()
            read += len(message.get("body", b""))
            if read > 1_000_000:  # a chunked upload doesn't say its size first
                raise HTTPException(413, "That is too much data.")
            return message

        async def guarded(message):
            # FastAPI's /docs page loads its scripts from another site.
            if message["type"] == "http.response.start" and scope["path"] != "/docs":
                message = {**message, "headers": [*message["headers"], *HEADERS]}
            await send(message)

        await self.app(scope, counted, guarded)


# Browsers then refuse to frame our pages, or to run scripts that we didn't serve.
HEADERS = [
    (
        b"content-security-policy",
        (
            b"default-src 'self'; img-src 'self' data:; font-src 'self' data:;"
            b" style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
        ),
    ),
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"same-origin"),
    (b"strict-transport-security", b"max-age=31536000"),
]
app = FastAPI(title="Twiggy Commerce API", lifespan=lifespan)
app.add_middleware(SmallBodies)
app.add_middleware(RateLimit)
app.add_middleware(RequestLog)  # added last, so it sees every request first
app.include_router(router)
app.include_router(oauth.router)
app.include_router(google.router)
app.include_router(genie.router)
app.include_router(voice.router)
app.include_router(groups.router)
app.include_router(insights.router)
app.router.routes += oauth.routes
for mcp in (mcp_server.mcp, oauth.mcp):
    app.router.routes += [Route(mcp.path, mcp), Route(mcp.path + "/", mcp)]


@app.exception_handler(Rule)
def refuse(request: Request, rule: Rule):
    code = {
        "NOT_FOUND": 404,
        "BAD_LOGIN": 401,
        "NOT_ALLOWED": 403,
        "BAD_SIGNATURE": 401,
        "BANK_SILENT": 504,
        "CHAT_LIMIT": 429,
        "VOICE_LIMIT": 429,
        "NO_VOICE": 503,
        "TOO_LONG": 413,
        "TRY_AGAIN": 503,
    }.get(rule.code, 409)
    return JSONResponse(
        {"code": rule.code, "message": rule.message, **rule.data},
        code,
        headers={"Retry-After": "5"} if rule.code == "TRY_AGAIN" else None,
    )


@app.exception_handler(DataError)
@app.exception_handler(UnicodeEncodeError)
def unreadable(request: Request, error: Exception):
    # Null characters, half an emoji, or a number too large to store.
    return JSONResponse({"code": "BAD_INPUT", "message": "That text can't be read."}, 422)


@app.exception_handler(OperationalError)  # also when no connection is free in time
def database_down(request: Request, error: Exception):
    logger.error("database: %s", error)
    message = "Twiggy is very busy right now. Try again in a moment."
    return JSONResponse({"code": "TRY_AGAIN", "message": message}, 503, {"Retry-After": "5"})


# Every error has a code and a message, whoever raised it.
@app.exception_handler(AnyHTTPException)
def http_error(request: Request, error: AnyHTTPException):
    code = {401: "NOT_LOGGED_IN", 404: "NOT_FOUND", 413: "TOO_LARGE"}.get(
        error.status_code, "HTTP_ERROR"
    )
    body = {"code": code, "message": str(error.detail)}
    return JSONResponse(body, error.status_code, error.headers)


@app.exception_handler(RequestValidationError)
def bad_input(request: Request, error: RequestValidationError):
    wrong = [{k: e[k] for k in ("loc", "msg", "type")} for e in error.errors()]
    message = "; ".join(f"{'.'.join(map(str, e['loc'][1:]))}: {e['msg']}" for e in wrong)
    body = {"code": "BAD_INPUT", "message": message, "detail": jsonable_encoder(wrong)}
    return JSONResponse(body, 422)


@app.exception_handler(Exception)
def crash(request: Request, error: Exception):
    body = {"code": "SERVER_ERROR", "message": "Something went wrong on our side. Try again."}
    return JSONResponse(body, 500)


@app.get("/ready")
def ready():
    """Can we serve orders? Unlike /health, this asks the database."""
    with tx() as conn:
        conn.execute("SELECT 1")
    return {"status": "ok"}


@app.api_route("/health", methods=["GET", "HEAD"])
async def health():
    # No database call here, so keep-alive pings don't stop Neon from sleeping.
    # async, so it answers even when every worker thread is busy and Render doesn't restart us.
    return {"status": "ok"}


# The built web app is served by the same service. Keep this last: it matches everything.
web = Path(__file__).parent.parent / "web" / "dist"
if web.is_dir():
    app.mount("/assets", StaticFiles(directory=web / "assets"), name="assets")

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def page(path: str):
        if path.split("/")[0] in ("api", "mcp", "mcp-oauth", "oauth", ".well-known"):
            return JSONResponse({"code": "NOT_FOUND", "message": "No such address."}, 404)
        if path == "manifest.webmanifest":  # lets phones install the site as an app
            return FileResponse(web / path, media_type="application/manifest+json")
        if path in ("icon-512.png", "icon-192.png"):
            return FileResponse(web / path)
        return FileResponse(web / "index.html")
