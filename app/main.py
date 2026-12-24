import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg import DataError
from starlette.routing import Route

from . import genie, groups, insights, mcp_server, oauth
from .api import router
from .db import Rule
from .limits import RateLimit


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
        yield
        awake.cancel()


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
app.include_router(router)
app.include_router(oauth.router)
app.include_router(genie.router)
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
        "CHAT_LIMIT": 429,
        "TRY_AGAIN": 503,
    }.get(rule.code, 409)
    return JSONResponse({"code": rule.code, "message": rule.message, **rule.data}, code)


@app.exception_handler(DataError)
@app.exception_handler(UnicodeEncodeError)
def unreadable(request: Request, error: Exception):
    # Null characters, half an emoji, or a number too large to store.
    return JSONResponse({"code": "BAD_INPUT", "message": "That text can't be read."}, 422)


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
    def page(path: str):
        if path.split("/")[0] in ("api", "mcp", "mcp-oauth", "oauth", ".well-known"):
            return JSONResponse({"code": "NOT_FOUND", "message": "No such address."}, 404)
        return FileResponse(web / "index.html")
