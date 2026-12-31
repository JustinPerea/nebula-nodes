"""Pin request bodies independently of the transport and graph tests."""
import ipaddress
import json
from pathlib import Path

import pytest
import respx

from execution.sync_runner import get_handler_registry
from models.graph import GraphNode
from services import public_url

FIXTURES = Path(__file__).resolve().parents[2] / "contracts/fixtures/handlers/exa"


@pytest.mark.asyncio
@pytest.mark.parametrize("operation", ["search", "contents"])
async def test_exa_request_body_matches_fixture(monkeypatch, operation):
    async def resolve(host, port):
        assert (host, port) == ("example.com", 443)
        return {ipaddress.ip_address("93.184.216.34")}

    monkeypatch.setattr(public_url, "resolve_host", resolve)
    page = "https://example.com/comets"
    params = {"query": "comet observation guide"} if operation == "search" else {"url": page}
    node_id = f"exa-{operation}"
    node = GraphNode(id="n", definitionId=node_id, params=params)
    expected = json.loads((FIXTURES / f"{node_id}-request.json").read_text())
    expected.pop("_comment")
    with respx.mock as router:
        route = router.post(f"https://api.exa.ai/{operation}").respond(
            200, json={"results": [{"title": "Comets", "url": page, "text": "A guide"}]})
        result = await get_handler_registry()[node_id](node, {}, {"EXA_API_KEY": "demo-only"})
        assert len(router.calls) == 1 and result["url"]["value"] == page
        assert json.loads(route.calls.last.request.content) == expected
