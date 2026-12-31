"""Provider media is fetched only from public https hosts; active outputs are served sandboxed."""
from __future__ import annotations

import ipaddress

import httpx
import pytest
from fastapi.testclient import TestClient

from services import public_url

PUBLIC = {ipaddress.ip_address("93.184.216.34")}


@pytest.fixture
def dns(monkeypatch):
    table = {"media.example.test": PUBLIC, "internal.example.test": {ipaddress.ip_address("10.0.0.7")}}

    async def resolve(hostname, _port):
        return table[hostname]

    monkeypatch.setattr(public_url, "resolve_host", resolve)
    return table


@pytest.mark.asyncio
@pytest.mark.parametrize("url", [
    "http://media.example.test/a.png", "https://localhost/a.png", "https://127.0.0.1/a.png",
    "https://169.254.169.254/latest/meta-data", "https://[::1]/a.png", "https://user:pw@media.example.test/a.png",
    "https://media.example.test:8443/a.png", "https://internal.example.test/a.png", "https://api.localhost/a.png",
    "https://224.0.0.1/a.png", "https://[ff02::1]/a.png", "https://media.example.test/a\nb",
])
async def test_non_public_or_non_https_media_urls_are_refused(dns, url):
    with pytest.raises(RuntimeError, match="will not fetch"):
        await public_url.require_public_https(url, "Krea")


@pytest.mark.asyncio
async def test_redirects_are_checked_hop_by_hop(dns):
    requests = []

    def resolver(host, _port):
        return next(iter(dns[host]))

    def handler(request):
        requests.append(request)
        return httpx.Response(
            302, headers={"location": "https://internal.example.test/secret"})

    with pytest.raises(RuntimeError, match="will not fetch"):
        await public_url.fetch_public_media(
            "https://media.example.test/a.png",
            label="Krea",
            max_bytes=1000,
            _resolver=resolver,
            _transport=httpx.MockTransport(handler),
        )
    assert len(requests) == 1
    assert requests[0].url.host == "93.184.216.34"


@pytest.mark.asyncio
async def test_public_media_is_fetched_without_credentials_and_size_capped(dns):
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(200, content=b"x" * 10, headers={"content-type": "image/png"})

    kwargs = {
        "_resolver": lambda host, port: next(iter(dns[host])),
        "_transport": httpx.MockTransport(handler),
    }
    assert await public_url.fetch_public_media(
        "https://media.example.test/a.png", label="Krea", max_bytes=100, **kwargs,
    ) == (b"x" * 10, "image/png")
    assert requests[0].url.host == "93.184.216.34"
    assert requests[0].headers["host"] == "media.example.test"
    assert requests[0].extensions["sni_hostname"] == "media.example.test"
    assert "authorization" not in requests[0].headers
    with pytest.raises(RuntimeError, match="larger than"):
        await public_url.fetch_public_media(
            "https://media.example.test/a.png", label="Krea", max_bytes=5, **kwargs)


@pytest.mark.asyncio
async def test_fetch_uses_one_validated_ip_even_if_dns_would_rebind():
    resolutions = iter([
        ipaddress.ip_address("93.184.216.34"),
        ipaddress.ip_address("127.0.0.1"),
    ])
    requests = []

    def handler(request):
        requests.append(request)
        return httpx.Response(200, content=b"safe")

    result = await public_url.fetch_public_media(
        "https://rebind.example.test/a.png",
        label="Krea",
        max_bytes=100,
        _resolver=lambda _host, _port: next(resolutions),
        _transport=httpx.MockTransport(handler),
    )

    assert result == (b"safe", "")
    assert [request.url.host for request in requests] == ["93.184.216.34"]
    assert requests[0].headers["host"] == "rebind.example.test"
    assert next(resolutions) == ipaddress.ip_address("127.0.0.1")


def test_svg_and_html_outputs_are_served_sandboxed(monkeypatch, tmp_path):
    import main
    monkeypatch.setattr(main, "OUTPUT_ROOT", tmp_path)
    monkeypatch.setattr(main, "DEFAULT_OUTPUT_ROOT", tmp_path)
    (tmp_path / "evil.svg").write_text("<svg xmlns='http://www.w3.org/2000/svg'><script>fetch('/api/settings')</script></svg>")
    (tmp_path / "page.html").write_text("<script>alert(1)</script>")
    (tmp_path / "ok.png").write_bytes(b"\x89PNG\r\n\x1a\n")
    client = TestClient(main.app)
    for name in ("evil.svg", "page.html", "a.XHT", "a.xsl", "a.xslt", "a.mhtml", "a.unknown", "a.pdf"):
        (tmp_path / name).touch()
        response = client.get(f"/api/outputs/{name}")
        assert response.status_code == 200
        assert "sandbox" in response.headers["content-security-policy"]
        assert "default-src 'none'" in response.headers["content-security-policy"]
        assert response.headers["content-disposition"] == "attachment"
        assert response.headers["x-content-type-options"] == "nosniff"
    image = client.get("/api/outputs/ok.png")
    assert "sandbox" in image.headers["content-security-policy"]
    assert "content-disposition" not in image.headers
    assert image.headers["x-content-type-options"] == "nosniff"
