"""Make routes in provider contract fixtures stand in for pinned public destinations."""
from __future__ import annotations

import ipaddress

import httpx

from commons import net

_CLIENT = httpx.AsyncClient


def mock_delivery_routes(monkeypatch):
    # Existing contract fixtures dispatch on the named origin. Substitute
    # DNS and map the pinned test address back to its logical host only in
    # the mock transport. test_provider_destinations inspects the actual IP.
    public = ipaddress.ip_address("93.184.216.34")

    def resolve(host, _port):
        if host == "internal.example.test":
            return ipaddress.ip_address("10.0.0.7")
        return net.parse_literal_host(host) or public

    monkeypatch.setattr(net, "resolve_pinned", resolve)
    original = _CLIENT.build_request

    def build(client, *args, **kwargs):
        request = original(client, *args, **kwargs)
        if request.url.host == str(public) and "sni_hostname" in request.extensions:
            hostname = request.extensions["sni_hostname"]
            assert request.headers["host"] == hostname
            request.url = request.url.copy_with(host=hostname)
        return request

    monkeypatch.setattr(_CLIENT, "build_request", build)
