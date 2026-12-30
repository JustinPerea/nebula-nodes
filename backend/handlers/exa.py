"""Bounded Exa Search and Contents calls. Only fixed endpoints receive the person's key."""
from __future__ import annotations

import asyncio
import json
from typing import Any, Literal
from urllib.parse import urlsplit

import httpx

from execution.missing_credential import MissingCredentialError
from execution.person_line import as_person_line, with_api_status, with_person_line
from models.graph import GraphNode, PortValueDict
from services.http_errors import HTTP_ERRORS
from services.node_route import key_text
from services.public_url import require_public_https

_ENDPOINTS = {
    "search": "https://api.exa.ai/search",
    "contents": "https://api.exa.ai/contents",
}
MAX_RESPONSE_BYTES = 2 * 1024**2
_BAD_RESPONSE = "Exa sent an unreadable response. Try again or check Exa’s service status."


def _text_input(node: GraphNode, inputs: dict[str, PortValueDict], name: str) -> str:
    # A connected port wins, including an empty value. Never submit a stale saved query.
    value = inputs[name].value if name in inputs else node.params.get(name)
    return value.strip() if isinstance(value, str) else ""


def _number(value: object, low: int, high: int, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not low <= value <= high or int(value) != value:
        raise as_person_line(ValueError(f"Set “{label}” to a whole number from {low} to {high}."))
    return int(value)


def _credential(keys: dict[str, str]) -> str:
    key = key_text(keys.get("EXA_API_KEY"))
    if not key:
        raise MissingCredentialError("EXA_API_KEY is required")
    if not key.isascii() or not key.isprintable() or " " in key:
        raise as_person_line(ValueError("Check your Exa API key in Settings > Providers and remove any spaces."))
    return key


def _status_error(status: int) -> RuntimeError:
    if status in (401, 403):
        line = "Exa didn’t accept your API key. Check the key in Settings > Providers."
    elif status == 402:
        line = "Check your Exa credit balance before running the node again."
    elif status == 429:
        line = "Exa is limiting requests. Wait a moment and try again."
    elif status in (400, 422):
        line = "Exa couldn’t use this input. Check the text or page link and try again."
    else:
        line = "Exa couldn’t complete the request. Check Exa’s service status and try again."
    return with_api_status(with_person_line(RuntimeError(f"Exa request returned HTTP {status}."), line), status)


async def _post(
    operation: Literal["search", "contents"], payload: dict[str, Any], key: str,
) -> list[dict[str, Any]]:
    # No forwarding redirects or provider messages, which may contain input or account data.
    headers = {"x-api-key": key, "Accept": "application/json", "Accept-Encoding": "identity"}
    data = bytearray()
    try:
        async with asyncio.timeout(60), httpx.AsyncClient(
            timeout=httpx.Timeout(45, connect=10), follow_redirects=False, trust_env=False,
        ) as client:
            async with client.stream("POST", _ENDPOINTS[operation], headers=headers, json=payload) as response:
                if response.status_code != 200:
                    raise _status_error(response.status_code)
                if response.headers.get("content-encoding", "identity").lower() != "identity":
                    raise as_person_line(RuntimeError(_BAD_RESPONSE))
                async for chunk in response.aiter_bytes():
                    if len(data) + len(chunk) > MAX_RESPONSE_BYTES:
                        raise as_person_line(RuntimeError(
                            "The Exa response is too large. Request fewer results or fewer characters."))
                    data.extend(chunk)
    except (*HTTP_ERRORS, TimeoutError):
        raise as_person_line(RuntimeError(
            "Couldn’t reach Exa. Check your connection and try again.")) from None

    try:
        body = json.loads(data)
    except (ValueError, RecursionError):
        raise as_person_line(RuntimeError(_BAD_RESPONSE)) from None
    rows = body.get("results") if isinstance(body, dict) else None
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise as_person_line(RuntimeError(_BAD_RESPONSE))
    return rows


def _text(value: object, limit: int) -> str:
    return value.strip()[:limit] if isinstance(value, str) else ""


def _link(value: object) -> str:
    if not isinstance(value, str) or len(value) > 8192 or "\\" in value or any(ord(c) < 33 for c in value):
        return ""
    try:
        parts = urlsplit(value)
        if (parts.scheme in {"http", "https"} and parts.hostname and parts.username is None
                and parts.password is None and parts.port in {None, 80, 443}):
            return value
    except ValueError:
        pass
    return ""


def _outputs(**values: str) -> dict[str, Any]:
    return {name: {"type": "Text", "value": value} for name, value in values.items()}


async def handle_exa_search(
    node: GraphNode, inputs: dict[str, PortValueDict], api_keys: dict[str, str],
) -> dict[str, Any]:
    query = _text_input(node, inputs, "query")
    if not query or len(query) > 2000:
        raise as_person_line(ValueError("Enter or connect a search query of 1 to 2,000 characters."))
    count = _number(node.params.get("num_results", 5), 1, 10, "Results")
    rows = await _post("search", {
        "query": query, "type": "auto", "numResults": count, "contents": {"highlights": True},
    }, _credential(api_keys))

    results = []
    blocks = []
    for row in rows[:count]:
        link = _link(row.get("url"))
        if not link:
            continue
        title = _text(row.get("title"), 512)
        date = _text(row.get("publishedDate"), 64)
        highlights = row.get("highlights")
        excerpts = [_text(item, 1000) for item in highlights[:3] if isinstance(item, str)] if isinstance(highlights, list) else []
        results.append({"title": title, "url": link, "publishedDate": date, "highlights": excerpts})
        blocks.append("\n".join(filter(None, (title, link, date, *excerpts))))
    if rows and not results:
        raise as_person_line(RuntimeError(_BAD_RESPONSE))
    return _outputs(
        text="\n\n".join(blocks) or "Exa found no results.",
        url=results[0]["url"] if results else "",
        results=json.dumps(results, ensure_ascii=False),
    )


async def handle_exa_contents(
    node: GraphNode, inputs: dict[str, PortValueDict], api_keys: dict[str, str],
) -> dict[str, Any]:
    key = _credential(api_keys)
    url = _link(_text_input(node, inputs, "url"))
    limit = _number(node.params.get("max_characters", 10000), 1, 20000, "Character limit")
    try:
        await asyncio.wait_for(require_public_https(url, "Exa"), timeout=5)
    except (RuntimeError, TimeoutError, ValueError):
        raise as_person_line(ValueError("Enter or connect one public HTTPS page link.")) from None

    rows = await _post("contents", {"urls": [url], "text": {"maxCharacters": limit}}, key)
    text = _text(rows[0].get("text"), limit) if rows else ""
    if not text:
        raise as_person_line(RuntimeError(
            "Exa couldn’t extract text from this page. Check the link or choose a different page."))
    return _outputs(text=text, title=_text(rows[0].get("title"), 512), url=url)
