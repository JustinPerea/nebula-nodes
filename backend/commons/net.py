"""SSRF-safe fetching for URL intake (§3.2)."""
from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
from dataclasses import dataclass
from typing import BinaryIO, Callable
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx

MAX_REDIRECTS = 3
DNS_TIMEOUT = 10.0
ALLOWED_PORTS = {80, 443}
USER_AGENT = "NebulaCommons/1 (+local reference intake)"
_DELIVERY_HEADERS = {
    "authorization", "x-goog-api-key", "xi-api-key", "x-hf-authorization",
}

_BLOCKED_V4 = [ipaddress.ip_network(n) for n in (
    "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
    "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15",
    "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4", "255.255.255.255/32")]
_BLOCKED_V6 = [ipaddress.ip_network(n) for n in (
    "::/96", "::ffff:0:0/96", "64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001::/23",
    "2001:db8::/32", "2002::/16", "fc00::/7", "fe80::/10", "fec0::/10", "ff00::/8")]
_NUMERIC_HOST = re.compile(r"^(0x[0-9a-f]+|[0-9]+)(\.(0x[0-9a-f]+|[0-9]+)){0,3}$", re.IGNORECASE)


class FetchBlocked(Exception):
    pass


class BlockedAddress(FetchBlocked):
    """The host is, or resolves to, an address off the public internet."""


class FetchError(Exception):
    pass


class FetchStatus(FetchError):
    def __init__(self, status: int, detail: str = ""):
        super().__init__(f"HTTP {status}")
        self.status = status
        self.detail = detail


class FetchTooLarge(FetchError):
    def __init__(self, message: str, *, declared: int | None = None):
        super().__init__(message)
        self.declared = declared


@dataclass
class Fetched:
    url: str
    final_url: str
    content_type: str
    data: bytes
    status: int = 200
    content_length: int | None = None
    content_encoding: str = ""


def ip_blocked(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address):
        return any(ip in n for n in _BLOCKED_V6) or not ip.is_global
    return any(ip in n for n in _BLOCKED_V4) or not ip.is_global or ip.is_multicast


def parse_literal_host(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    text = host.strip("[]")
    try:
        return ipaddress.ip_address(text)
    except ValueError:
        pass
    if _NUMERIC_HOST.fullmatch(text):
        raise FetchBlocked(f"non-canonical IP literal: {host!r}")
    return None


def resolve_pinned(host: str, port: int) -> ipaddress.IPv4Address | ipaddress.IPv6Address:
    literal = parse_literal_host(host)
    if literal is not None:
        if ip_blocked(literal):
            raise BlockedAddress(f"blocked address {literal}")
        return literal
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise FetchError(f"cannot resolve {host}: {exc}") from exc
    ips = [ipaddress.ip_address(info[4][0].split("%")[0]) for info in infos]
    if not ips:
        raise FetchError(f"no addresses for {host}")
    for ip in ips:
        if ip_blocked(ip):
            raise BlockedAddress(f"{host} resolves to blocked address {ip}")
    return ips[0]


async def safe_fetch(url: str, *, max_bytes: int, accept: str = "*/*", range_bytes: int | None = None,
                     resolver=None, transport: httpx.AsyncBaseTransport | None = None,
                     https_only: bool = False, sink: BinaryIO | None = None, timeout: float = 20.0,
                     first_headers: dict[str, str] | None = None,
                     allow_decoded_sink: bool = False,
                     chunk_validator: Callable[[bytes], None] | None = None) -> Fetched:
    """Pin each connection to the checked address. A sink receives bounded
    chunks instead of accumulating a second copy of a large result in memory."""
    resolver = resolver or resolve_pinned
    if first_headers and (
        not https_only
        or {name.lower() for name in first_headers} - _DELIVERY_HEADERS
    ):
        raise FetchBlocked("invalid delivery credentials")
    current = url
    for _hop in range(MAX_REDIRECTS + 1):
        if len(current) > 8192 or "\\" in current or any(ord(c) < 33 for c in current):
            raise FetchBlocked("invalid URL")
        try:
            parts = urlsplit(current)
            explicit_port = parts.port
        except ValueError as exc:
            raise FetchBlocked("invalid URL") from exc
        if https_only and (parts.scheme != "https" or explicit_port not in (None, 443)):
            raise FetchBlocked("public media requires HTTPS on port 443")
        if parts.scheme not in ("http", "https"):
            raise FetchBlocked(f"scheme not allowed: {parts.scheme!r}")
        if parts.username is not None or parts.password is not None:
            raise FetchBlocked("credentials in URL are not allowed")
        host = parts.hostname
        if not host or "%" in host or host.rstrip(".") == "localhost" or host.rstrip(".").endswith(".localhost"):
            raise FetchBlocked("invalid host")
        port = explicit_port if explicit_port is not None else (443 if parts.scheme == "https" else 80)
        if port not in ALLOWED_PORTS:
            raise FetchBlocked(f"port not allowed: {port}")
        parse_literal_host(host)  # rejects octal/decimal forms before any DNS
        try:
            # getaddrinfo in a thread can't be cancelled and httpx's timeout doesn't cover it; bound the wait.
            ip = await asyncio.wait_for(asyncio.to_thread(resolver, host, port), DNS_TIMEOUT)
        except TimeoutError as exc:
            raise FetchError(f"DNS lookup for {host} timed out") from exc
        if ip_blocked(ip):
            raise BlockedAddress(f"blocked address {ip}")
        ip_host = f"[{ip}]" if ip.version == 6 else str(ip)
        target = urlunsplit((parts.scheme, f"{ip_host}:{port}", parts.path or "/", parts.query, ""))
        host = host.encode("idna").decode("ascii")
        host_header = f"[{host}]" if ":" in host else host
        if explicit_port is not None:
            host_header += f":{explicit_port}"
        headers = {"Host": host_header, "User-Agent": USER_AGENT, "Accept": accept}
        # Only the original, explicitly authorized HTTPS origin may receive
        # these headers. Rebuild the request at every hop, even on the same host.
        if _hop == 0 and first_headers:
            headers.update(first_headers)
        if sink is not None:
            headers["Accept-Encoding"] = "identity"
        if range_bytes:
            headers["Range"] = f"bytes=0-{range_bytes - 1}"
        extensions = {"sni_hostname": host} if parts.scheme == "https" else {}
        async with httpx.AsyncClient(transport=transport, trust_env=False, follow_redirects=False,
                                     timeout=httpx.Timeout(timeout)) as client:
            request = client.build_request("GET", target, headers=headers, extensions=extensions)
            response = await client.send(request, stream=True)
            try:
                if response.status_code in (301, 302, 303, 307, 308):
                    location = response.headers.get("location")
                    if not location:
                        raise FetchError("redirect without Location")
                    current = urljoin(current, location)
                    continue
                if not 200 <= response.status_code < 300:
                    excerpt = bytearray()
                    if response.is_stream_consumed:
                        excerpt.extend(response.content[:1024])
                    else:
                        async for chunk in response.aiter_raw():
                            excerpt.extend(chunk[:1024 - len(excerpt)])
                            if len(excerpt) >= 1024:
                                break
                    raise FetchStatus(
                        response.status_code,
                        excerpt.decode("utf-8", errors="replace"),
                    )
                if (
                    sink is not None
                    and not allow_decoded_sink
                    and response.headers.get("content-encoding", "identity").lower() != "identity"
                ):
                    raise FetchError("unexpected encoding for a media download")
                raw_declared = response.headers.get("content-length")
                try:
                    declared = int(raw_declared) if raw_declared is not None else None
                except ValueError as exc:
                    raise FetchError("invalid content length") from exc
                if declared is not None and declared < 0:
                    raise FetchError("invalid content length")
                if declared is not None and declared > max_bytes and not range_bytes:
                    raise FetchTooLarge(
                        f"response exceeds the {max_bytes}-byte cap",
                        declared=declared,
                    )
                buf = bytearray()
                size = 0
                async for chunk in response.aiter_bytes():
                    size += len(chunk)
                    if chunk_validator is not None:
                        chunk_validator(chunk)
                    if size > max_bytes:
                        if range_bytes:
                            buf.extend(chunk[:max_bytes - len(buf)])
                            break
                        raise FetchTooLarge(f"response exceeds the {max_bytes}-byte cap")
                    if sink is not None:
                        sink.write(chunk)
                    else:
                        buf.extend(chunk)
                return Fetched(
                    url,
                    current,
                    response.headers.get("content-type", ""),
                    bytes(buf),
                    response.status_code,
                    declared,
                    response.headers.get("content-encoding", "").strip().lower(),
                )
            finally:
                await response.aclose()
    raise FetchBlocked("too many redirects")
