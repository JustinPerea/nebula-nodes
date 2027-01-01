"""A Preview draft belongs to its provider, including through a Reroute."""
import json
import re
from unittest.mock import AsyncMock

import httpx
import pytest

from execution import engine
from models.graph import GraphEdge, GraphNode
from tests.test_kling4_nodes import DRAFT, P, PREVIEW
from tests.test_route_clients import FAL, KEYS, KREA, MP4, FakeHosts, quick, registry_handler  # noqa: F401


def graph(origin, choice="auto", *, reroute=True):
    nodes = [
        GraphNode(id="prompt", definitionId="text-input", params={"value": P}),
        GraphNode(id="draft", definitionId=PREVIEW, params={"_provider": origin, "resolution": "480p", "duration": 13}),
        GraphNode(id="finish", definitionId=PREVIEW, params={"_provider": choice, "duration": 5}),
    ]
    edges = [GraphEdge(id="p", source="prompt", sourceHandle="text", target="draft", targetHandle="prompt")]
    port = "draft_job_id"
    if reroute:
        nodes.append(GraphNode(id="wire", definitionId="reroute"))
        edges.append(GraphEdge(id="via", source="draft", sourceHandle=port, target="wire", targetHandle="input"))
    edges.append(GraphEdge(id="d", source="wire" if reroute else "draft", sourceHandle="output" if reroute else port,
                           target="finish", targetHandle=port))
    return nodes, edges


@pytest.mark.asyncio
@pytest.mark.parametrize("origin,choice", [("krea", "fal"), ("fal", "krea"), ("auto", "krea")])
@pytest.mark.parametrize("reroute", [True, False])
async def test_wrong_draft_provider_stops_before_even_making_the_draft(origin, choice, reroute):
    nodes, edges = graph(origin, choice, reroute=reroute)
    before = [n.model_dump() for n in nodes]
    errors = engine.validate_graph(nodes, edges, dict(KEYS))
    assert [(e.node_id, e.port_id) for e in errors] == [("finish", "draft_job_id")]
    assert all(word in errors[0].person for word in ["Krea", "fal.ai", "Auto"])
    handler = AsyncMock()
    with pytest.raises(ValueError, match="draft"):
        await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: handler}, AsyncMock())
    handler.assert_not_called()
    assert [n.model_dump() for n in nodes] == before


@pytest.mark.asyncio
@pytest.mark.parametrize("origin,rate", [("fal", 0.246), ("krea", 0.1968)])
@pytest.mark.parametrize("reroute", [True, False])
async def test_auto_follows_draft_on_the_wire_and_prices_its_full_length(monkeypatch, origin, rate, reroute):
    from main import _run_estimate

    nodes, edges = graph(origin, reroute=reroute)
    url = "https://gen.krea.ai/out/video.mp4"
    hosts = FakeHosts(monkeypatch, [
        ("POST", FAL + ".*", httpx.Response(200, json={"video": {"url": url}, "draft_id": DRAFT})),
        ("POST", KREA + "/generate/.*", httpx.Response(200, json={
            "status": "completed", "job_id": DRAFT, "result": {"urls": [url]}})),
        ("GET", re.escape(url), httpx.Response(200, content=MP4, headers={"content-type": "video/mp4"})),
    ])
    assert not engine.validate_graph(nodes, edges, dict(KEYS))
    await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: registry_handler(PREVIEW)}, AsyncMock())
    assert not hosts.sent("POST", (KREA if origin == "fal" else FAL) + ".*")
    requests = hosts.sent("POST", (FAL if origin == "fal" else KREA) + ".*")
    assert len(requests) == 2
    assert json.loads(requests[-1].content) == {"draft_id" if origin == "fal" else "draft_job_id": DRAFT}
    estimate = _run_estimate(nodes, edges, api_keys=dict(KEYS))
    assert estimate["nodes"]["finish"]["high"] == pytest.approx(13 * rate)
    assert nodes[2].params == {"_provider": "auto", "duration": 5}


@pytest.mark.asyncio
async def test_draft_output_keeps_provider_through_a_cached_or_restored_port(monkeypatch):
    from models.graph import PortValueDict
    from tests.test_route_clients import node, ports

    media = "https://gen.krea.ai/out/video.mp4"
    hosts = FakeHosts(monkeypatch, [
        ("POST", KREA + "/generate/.*", httpx.Response(200, json={
            "status": "completed", "job_id": DRAFT, "result": {"urls": [media]}})),
        ("GET", re.escape(media), httpx.Response(200, content=MP4, headers={"content-type": "video/mp4"})),
    ])
    handler = registry_handler(PREVIEW)
    result = await handler(node(PREVIEW, _provider="krea", resolution="480p"), ports(prompt=P), dict(KEYS))
    assert result["draft_job_id"]["draftProvider"] == "krea"
    saved = GraphNode(id="saved", definitionId=PREVIEW, outputs=result)
    assert saved.model_dump()["outputs"]["draft_job_id"]["draftProvider"] == "krea"
    assert PortValueDict(type="Text", value=P).model_dump() == {"type": "Text", "value": P}
    inputs = {"draft_job_id": saved.outputs["draft_job_id"]}
    with pytest.raises(ValueError, match="Krea made this draft"):
        await handler(node(PREVIEW, _provider="fal"), inputs, dict(KEYS))
    await handler(node(PREVIEW), inputs, dict(KEYS))
    assert len(hosts.sent("POST", KREA + "/generate/.*")) == 2
    assert not hosts.sent("POST", FAL + ".*")
