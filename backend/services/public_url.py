"""Fetch provider-supplied media only from public https hosts.

Provider responses can carry URLs that a model, a shared workspace or an agent
chose. Output downloads use Commons’ IP-pinned transport at each redirect.
The legacy in-memory input helper checks DNS before each hop.
"""
from __future__ import annotations

import asyncio
import ipaddress
import socket
from typing import BinaryIO, Literal
from urllib.parse import urljoin, urlsplit

import httpx

from commons import net
from execution.person_line import as_person_line, with_person_line

MAX_REDIRECTS = 5
DeliveryAuth = tuple[Literal["replicate", "openrouter", "google-files", "gcs", "elevenlabs"], str]


def replicate_delivery_host(url: str) -> bool:
    try:
        parts = urlsplit(url)
        host = parts.hostname or ""
        return (parts.scheme == "https" and parts.username is None and parts.port in (None, 443)
                and (host == "replicate.delivery" or host.endswith(".replicate.delivery")))
    except ValueError:
        return False


def _delivery_headers(url: str, auth: DeliveryAuth | None) -> dict[str, str]:
    """Accept provider credentials only at their documented file service."""
    if not auth:
        return {}
    provider, key = auth
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.username is not None or parts.port not in (None, 443):
        return {}
    host, path = parts.hostname, parts.path
    if provider == "replicate" and replicate_delivery_host(url):
        return {"Authorization": f"Bearer {key}"}
    if provider == "openrouter" and host == "openrouter.ai" and path.startswith("/api/v1/videos/"):
        return {"Authorization": f"Bearer {key}"}
    if provider == "google-files" and host == "generativelanguage.googleapis.com" and "/files/" in path:
        return {"x-goog-api-key": key}
    if provider == "gcs" and host == "storage.googleapis.com" and path.startswith("/storage/v1/b/"):
        return {"Authorization": key}
    if provider == "elevenlabs" and host == "api.elevenlabs.io" and path.startswith("/v1/dubbing/"):
        return {"xi-api-key": key}
    return {}


async def download_public_media(url: str, stream: BinaryIO, *, max_bytes: int,
                                auth: DeliveryAuth | None = None) -> str:
    """Stream a bounded output. A redirect starts an independent, anonymous request."""
    try:
        async with asyncio.timeout(300):
            result = await net.safe_fetch(url, https_only=True, max_bytes=max_bytes, sink=stream, timeout=120,
                                          first_headers=_delivery_headers(url, auth))
    except net.FetchTooLarge:
        raise as_person_line(RuntimeError(
            f"The media file exceeds the {max_bytes // 1_000_000} MB download limit. Choose a smaller file.")) from None
    except (net.FetchBlocked, ValueError, httpx.InvalidURL):
        raise as_person_line(RuntimeError(
            "Nebula can only download media from public HTTPS links. Upload the file or use a public link.")) from None
    except net.FetchStatus as exc:
        # no API status: an expired delivery link can return 403 even when the account key is valid.
        raise with_person_line(RuntimeError(f"Media download failed (HTTP {exc.status}). The link may have expired."),
                               "Couldn’t download the result. The link may have expired. Check the link or run the node again.") from None
    except (net.FetchError, httpx.HTTPError, TimeoutError):
        raise as_person_line(RuntimeError(
            "Couldn’t download the media. Check the link and try again.")) from None
    return result.content_type


async def resolve_host(hostname: str, port: int) -> set[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    try:
        records = await asyncio.to_thread(socket.getaddrinfo, hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise RuntimeError("Could not resolve the media host") from exc
    try:
        return {ipaddress.ip_address(str(record[4][0]).split("%", 1)[0]) for record in records}
    except ValueError as exc:
        raise RuntimeError("Media host resolved to an invalid address") from exc


async def require_public_https(url: str, label: str) -> str:
    unsafe = RuntimeError(f"{label} returned a media URL Nebula will not fetch")
    if (not isinstance(url, str) or len(url) > 8192 or "\\" in url
            or any(ord(char) < 33 for char in url)):
        raise unsafe
    try:
        parsed = urlsplit(url)
        port = parsed.port
    except ValueError:
        raise unsafe from None
    hostname = (parsed.hostname or "").rstrip(".").lower()
    if (parsed.scheme != "https" or not hostname or "%" in hostname or parsed.username is not None or parsed.password is not None
            or port not in (None, 443) or hostname == "localhost" or hostname.endswith(".localhost")):
        raise unsafe
    try:
        literal = net.parse_literal_host(hostname)
    except net.FetchBlocked:
        raise unsafe from None
    addresses = {literal} if literal is not None else await resolve_host(hostname, 443)
    if not addresses or any(net.ip_blocked(address) for address in addresses):
        raise unsafe
    return url


async def fetch_public_media(url: str, *, label: str, max_bytes: int, timeout: float = 300.0) -> tuple[bytes, str]:
    """GET a public https URL without credentials; return (bytes, content type)."""
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
        for _hop in range(MAX_REDIRECTS + 1):
            await require_public_https(url, label)
            async with client.stream("GET", url) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise RuntimeError(f"{label} media redirect had no target")
                    url = urljoin(url, location)
                    continue
                response.raise_for_status()
                chunks, size = [], 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if size > max_bytes:
                        raise RuntimeError(f"{label} media is larger than {max_bytes // 1_000_000} MB")
                    chunks.append(chunk)
                return b"".join(chunks), response.headers.get("content-type", "")
    raise RuntimeError(f"{label} media redirected too many times")
