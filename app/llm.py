"""One streaming chat call to Groq, or to Gemini when Groq is busy. Both speak the OpenAI chat-completions format."""

import asyncio
import json
import logging
import os
import time
from collections.abc import AsyncIterator

import httpx

logger = logging.getLogger(__name__)
PROVIDERS = {  # each model has its own free daily quota, so five models last longer than two
    "gemini": {
        "url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "key": "GEMINI_API_KEY",
        "model": ("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    },
    "groq": {
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "key": "GROQ_API_KEY",
        "model": ("GROQ_MODEL", "openai/gpt-oss-120b"),
    },
    "gemini_flash": {
        "url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "key": "GEMINI_API_KEY",
        "model": ("GEMINI_FLASH_MODEL", "gemini-3-flash-preview"),
    },
    "groq_qwen": {
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "key": "GROQ_API_KEY",
        "model": ("GROQ_QWEN_MODEL", "qwen/qwen3.8-27b"),
    },
    "groq_small": {
        "url": "https://api.groq.com/openai/v1/chat/completions",
        "key": "GROQ_API_KEY",
        "model": ("GROQ_SMALL_MODEL", "openai/gpt-oss-20b"),
    },
}
TIMEOUT = httpx.Timeout(40, connect=8)
resting: dict[str, float] = {}  # providers over their limit, and when they can be asked again
LONGEST_WAIT = 20  # seconds we are willing to wait for a rate limit to pass
# Gemini 3 wants its signature back with each tool call. This is Google's documented value for
# calls that another model made.
NO_SIGNATURE = {"google": {"thought_signature": "skip_thought_signature_validator"}}


class LLMError(Exception):
    """No provider could answer. The message is safe to show to the user."""


class Unavailable(Exception):
    """This provider can't answer now, so the next one should try."""

    def __init__(self, reason: str, retry_after: float | None = None):
        super().__init__(reason)
        self.retry_after = retry_after


async def stream(messages: list[dict], tools: list[dict] | None = None) -> AsyncIterator[dict]:
    """Yields {"type": "text", "delta"} pieces, then one {"type": "final"} with the text, the tool
    calls, the token usage and who answered. A {"type": "rewind"} takes back the pieces so far."""
    order = "groq,gemini,groq_qwen,gemini_flash,groq_small"
    wanted = os.environ.get("LLM_PROVIDERS", order).split(",")
    names = [n.strip() for n in wanted if n.strip() in PROVIDERS]
    names = [n for n in names if os.environ.get(PROVIDERS[n]["key"])]
    if not names:
        logger.error("no AI key: set GEMINI_API_KEY or GROQ_API_KEY and restart")
        raise LLMError("Genie can't chat right now, but you can still order from the suggestions.")
    for last_try in (False, True):
        waits = []
        for name in names:
            sent = False
            if not last_try and (rest := resting.get(name, 0) - time.monotonic()) > 0:
                waits.append(rest)
                continue
            try:
                async for event in ask(name, messages, tools):
                    sent = sent or event["type"] == "text"
                    yield event
                return
            except (Unavailable, httpx.TransportError) as e:
                logger.warning("%s failed: %s", name, e or type(e).__name__)
                if sent:
                    yield {"type": "rewind"}  # half a sentence is out: the next model starts over
                if getattr(e, "retry_after", None) is not None:
                    waits.append(e.retry_after)
                    resting[name] = time.monotonic() + e.retry_after
        if last_try or not waits or min(waits) > LONGEST_WAIT:
            break
        await asyncio.sleep(min(waits))
    raise LLMError("The AI is busy right now. Please try again in a minute.")


async def ask(name: str, messages: list[dict], tools: list[dict] | None) -> AsyncIterator[dict]:
    provider = PROVIDERS[name]
    variable, default = provider["model"]
    model = os.environ.get(variable) or default
    body = {
        "model": model,
        "messages": adapt(messages, name),
        "stream": True,
        "stream_options": {"include_usage": True},
        "reasoning_effort": "low",
    }
    if tools:
        body["tools"] = tools
    headers = {"Authorization": f"Bearer {os.environ[provider['key']]}"}
    text, calls, usage, finished = "", [], {}, False
    async with (
        httpx.AsyncClient(timeout=TIMEOUT) as client,
        client.stream("POST", provider["url"], json=body, headers=headers) as response,
    ):
        if response.status_code != 200:
            # A 4xx also moves on: one retired model or bad key shouldn't stop the chat.
            detail = (await response.aread()).decode(errors="replace")[:300]
            raise Unavailable(f"{response.status_code} {detail}", retry_after(response))
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                finished = True
                break
            chunk = json.loads(data)
            if chunk.get("error"):
                raise Unavailable("error inside the stream")
            usage = chunk.get("usage") or (chunk.get("x_groq") or {}).get("usage") or usage
            for choice in chunk.get("choices") or []:
                finished = finished or bool(choice.get("finish_reason"))
                delta = choice.get("delta") or {}
                if delta.get("content"):
                    text += delta["content"]
                    yield {"type": "text", "delta": delta["content"]}
                for part in delta.get("tool_calls") or []:
                    collect(calls, part)
    if not finished:
        raise Unavailable("the stream was cut off")
    asked = usage.get("prompt_tokens", 0)
    yield {
        "type": "final",
        "text": text,
        "tool_calls": calls,
        "provider": name,
        "model": model,
        # Thinking may be counted only in the total, and it is billed as output.
        "usage": {
            "input": asked,
            "output": max(usage.get("completion_tokens", 0), usage.get("total_tokens", 0) - asked),
        },
    }


def collect(calls: list[dict], part: dict) -> None:
    """A tool call arrives in pieces: the id and name first, then its arguments bit by bit."""
    new_id = part.get("id")
    if not calls or (new_id and new_id not in [c["id"] for c in calls]):
        calls.append(
            {
                "id": new_id or "call_0",
                "type": "function",
                "function": {"name": "", "arguments": ""},
            }
        )
    call = calls[-1]
    function = part.get("function") or {}
    call["function"]["name"] = call["function"]["name"] or function.get("name") or ""
    call["function"]["arguments"] += function.get("arguments") or ""
    if part.get("extra_content"):
        call["extra_content"] = part["extra_content"]


def adapt(messages: list[dict], provider: str) -> list[dict]:
    """Gemini needs the signature on every tool call. Groq doesn't know that field."""
    out = []
    for m in messages:
        if m.get("tool_calls"):
            calls = [dict(c) for c in m["tool_calls"]]
            for call in calls:
                extra = call.pop("extra_content", None)
                if provider.startswith("gemini"):
                    call["extra_content"] = extra or NO_SIGNATURE
            m = {**m, "tool_calls": calls}
        out.append(m)
    return out


def retry_after(response: httpx.Response) -> float | None:
    try:
        return float(response.headers["retry-after"]) if response.status_code == 429 else None
    except (KeyError, ValueError):
        return None
