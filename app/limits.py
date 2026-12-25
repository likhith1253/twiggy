"""How often one address may call the routes that cost us something."""

import logging
import os
import re
import time
from ipaddress import ip_network

from redis.asyncio import Redis
from redis.exceptions import RedisError
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)
# Method, path, how many requests, in how many seconds. The first match counts.
LIMITS = [
    ("POST", r"/api/login", 20, 60),  # slows down password guessing
    ("POST", r"/api/signup", 20, 60),
    ("GET", r"/api/auth/google(/callback)?", 60, 60),
    ("POST", r"/api/eval/token", 120, 60),
    ("POST", r"/api/(chat|listen|speak)", 30, 60),  # each one uses our AI quota
    ("POST", r"/api/chat/language", 10, 60),
    ("POST", r"/api/orders/[^/]+/pay", 30, 60),
    ("POST", r"/api/test-bank/[^/]+", 30, 60),
    ("POST", r"/oauth/register", 20, 60),
    ("*", r"/oauth/authorize", 60, 60),
    ("POST", r"/api/groups(/[\w-]+/join)?", 30, 60),
    ("*", r"/(api|mcp|mcp-oauth|oauth)(/.*)?", 1200, 60),
]


class Counter:
    """Counts in Redis, so several servers share one count. If Redis is missing or down, each
    server counts for itself: a broken counter must not stop people from ordering."""

    def __init__(self, url: str | None):
        self.redis = url and Redis.from_url(
            url, socket_timeout=0.5, socket_connect_timeout=0.5, max_connections=50
        )
        self.local: dict[str, int] = {}
        self.window = 0
        self.skip_until = 0.0

    async def add(self, key: str, seconds: int) -> int:
        """How many times this key came up in the current window, with this one."""
        window = int(time.time() // seconds)
        if self.redis and time.monotonic() > self.skip_until:
            try:
                name = f"limit:{key}:{window}"
                async with self.redis.pipeline() as pipe:
                    count, _ = await pipe.incr(name).expire(name, seconds).execute()
                return count
            except (RedisError, OSError) as e:
                logger.warning("redis failed, counting here: %s", type(e).__name__)
                self.skip_until = time.monotonic() + 30
        if window != self.window:  # all windows are one minute, so old counts can go
            self.local, self.window = {}, window
        self.local[key] = self.local.get(key, 0) + 1
        return self.local[key]


def address(scope) -> str:
    """The visitor's IP. On Render, Cloudflare sets this header and visitors can't fake it, unlike
    X-Forwarded-For."""
    if os.environ.get("RENDER"):
        headers = dict(scope["headers"])
        if real := headers.get(b"cf-connecting-ip"):
            return network(real.decode("latin-1"))
    return network((scope.get("client") or ["unknown"])[0])


def network(ip: str) -> str:
    """One home gets billions of IPv6 addresses, so those count as one."""
    try:
        return str(ip_network(f"{ip}/64", strict=False)) if ":" in ip else ip
    except ValueError:
        return ip


def too_many(seconds: int) -> JSONResponse:
    wait = seconds - int(time.time() % seconds)
    message = f"Too many requests. Try again in {wait} seconds."
    return JSONResponse({"code": "TOO_MANY", "message": message}, 429, {"Retry-After": str(wait)})


class RateLimit:
    def __init__(self, app):
        self.app = app
        self.counter = Counter(os.environ.get("REDIS_URL"))
        self.on = os.environ.get("RATE_LIMITS", "on") != "off"  # off for load tests

    async def __call__(self, scope, receive, send):
        if self.on and scope["type"] == "http":
            path = scope["path"].rstrip("/")
            for method, pattern, most, seconds in LIMITS:
                if method in ("*", scope["method"]) and re.fullmatch(pattern, path):
                    count = await self.counter.add(f"{address(scope)}:{pattern}", seconds)
                    if count > most:
                        return await too_many(seconds)(scope, receive, send)
                    break
            scope["limits"] = self.counter  # for routes that also count something else
        await self.app(scope, receive, send)
