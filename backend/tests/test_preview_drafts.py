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


def _paths():
    from pathlib import Path
    return json.loads((Path(__file__).resolve().parents[2] / "contracts/fixtures/preview-draft-paths.json").read_text())


def via(origin, choice, path):
    nodes, edges = graph(origin, choice, reroute=False)
    edges.pop()
    source, output = "draft", "draft_job_id"
    for i, (kind, port, out) in enumerate(path):
        target = f"w{i}"
        nodes.append(GraphNode(id=target, definitionId=kind))
        edges.append(GraphEdge(id=f"e{i}", source=source, sourceHandle=output, target=target, targetHandle=port))
        source, output = target, out
    edges.append(GraphEdge(id="end", source=source, sourceHandle=output, target="finish", targetHandle="draft_job_id"))
    return nodes, edges


@pytest.mark.asyncio
@pytest.mark.parametrize("origin,choice", _paths()["providers"])
@pytest.mark.parametrize("path", _paths()["paths"])
async def test_draft_identity_at_every_step(origin, choice, path):
    from execution.maker_routes import multi_route

    nodes, edges = via(origin, choice, _paths()["paths"][path])
    attempts = []

    def client(provider):
        async def record(node, inputs, *_args, **_kwargs):
            attempts.append((provider, node.id, inputs.get("draft_job_id")))
            return {"draft_job_id": {"type": "Text", "value": DRAFT}} if node.id == "draft" else {}
        return record

    handler = multi_route({name: client(name) for name in ("fal", "krea")})
    errors = engine.validate_graph(nodes, edges, dict(KEYS))
    if choice not in ("auto", origin):
        assert errors and "made this draft" in errors[0].person
        with pytest.raises(ValueError, match="made this draft"):
            await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: handler}, AsyncMock())
        assert not attempts
    else:
        assert not errors
        await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: handler}, AsyncMock())
        assert [(name, nid) for name, nid, _ in attempts] == [(origin, "draft"), (origin, "finish")]
        sent = attempts[-1][2]
        assert sent.value == DRAFT and sent.draftProvider == origin


@pytest.mark.asyncio
async def test_auto_never_guesses_the_provider_of_an_unmarked_draft():
    from execution.maker_routes import multi_route
    from tests.test_route_clients import node, ports

    nodes, edges = via("krea", "auto", [])
    edges[-1].source, edges[-1].source_handle = "prompt", "text"
    handler = AsyncMock()
    assert any("Choose the provider" in error.person for error in engine.validate_graph(nodes, edges, dict(KEYS)))
    with pytest.raises(ValueError, match="Choose the provider"):
        await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: handler}, AsyncMock())
    with pytest.raises(ValueError, match="Choose the provider"):
        await multi_route({"fal": handler})(node(PREVIEW), ports(draft_job_id=DRAFT), dict(KEYS))
    handler.assert_not_called()
    nodes[2].params["_provider"] = "fal"
    assert not engine.validate_graph(nodes, edges, dict(KEYS))


@pytest.mark.parametrize("mode,provider", [("first", "krea"), ("last", "fal"), ("index", "fal"), ("random", None)])
def test_a_selector_can_identify_a_single_draft_but_random_mixed_providers_must_stop(mode, provider):
    nodes, edges = via("krea", "auto", _paths()["paths"]["select"])
    nodes[-1].params.update(mode=mode, index=1)
    nodes.append(GraphNode(id="second", definitionId=PREVIEW, params={"_provider": "fal", "resolution": "480p"}))
    edges.extend([GraphEdge(id="more", source="prompt", sourceHandle="text", target="second", targetHandle="prompt"),
                  GraphEdge(id="other", source="second", sourceHandle="draft_job_id", target="w0", targetHandle="item8")])
    bound, errors = engine._bind_preview_drafts(nodes, edges, dict(KEYS))
    if provider:
        assert not errors and bound[2].params["_provider"] == provider
    else:
        assert errors and "provider" in errors[0].person


@pytest.mark.asyncio
async def test_nested_arrays_retain_draft_ids_on_each_selected_item():
    from execution.maker_routes import multi_route

    nodes, edges = via("krea", "auto", [
        ("array-builder", "item1", "array"), ("array-builder", "item1", "array"),
        ("router", "input", "out3"), ("array-selector", "array", "item"),
        ("array-selector", "array", "item"),
    ])
    calls = []

    async def record(node, inputs, *_args, **_kwargs):
        calls.append((node.id, inputs.get("draft_job_id")))
        return {"draft_job_id": {"type": "Text", "value": DRAFT}} if node.id == "draft" else {}

    assert not engine.validate_graph(nodes, edges, dict(KEYS))
    handler = multi_route({"fal": AsyncMock(side_effect=AssertionError), "krea": record})
    await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: handler}, AsyncMock())
    assert [nid for nid, _ in calls] == ["draft", "finish"]
    assert calls[-1][1].draftProvider == "krea"
