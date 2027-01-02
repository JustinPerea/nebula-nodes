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


def _three_items(first, *, middle="krea", last="krea", seconds=45, index=1):
    """The reviewer's graphs. A connected first port can produce no value."""
    nodes, edges = via(middle, "auto", _paths()["paths"]["select"])
    nodes[1].params["duration"] = 3
    nodes[-1].params.update(mode="index", index=index)
    edges[1].target_handle = "item2"

    def add(source, output, target, port):
        edges.append(GraphEdge(id=f"wire{len(edges)}", source=source, sourceHandle=output,
                               target=target, targetHandle=port))

    if first == "board":
        nodes.extend([GraphNode(id="board", definitionId="nebula-moodboard", params={"moodboard": "direction"}),
                      GraphNode(id="image", definitionId="array-selector")])
        add("board", "representative_images", "image", "array")
        add("image", "item", "w0", "item1")
    else:
        nodes.append(GraphNode(id="first", definitionId=PREVIEW, params={
            "_provider": "krea", "resolution": first, "duration": 5 if first == "480p" else 3}))
        add("prompt", "text", "first", "prompt")
        add("first", "draft_job_id", "w0", "item1")
    nodes.append(GraphNode(id="last", definitionId=PREVIEW,
                           params={"_provider": last, "resolution": "480p", "duration": seconds}))
    add("prompt", "text", "last", "prompt")
    add("last", "draft_job_id", "w0", "item3")
    return nodes, edges


async def _run_items(nodes, edges, *, cache=None, emit=None):
    from execution.maker_routes import multi_route

    finishes = []
    issued = {}

    async def board(*_args, **_kwargs):
        return {"representative_images": {"type": "Array", "value": []}}

    def recorder(provider):
        async def run(node, inputs, *_args, **_kwargs):
            if "draft_job_id" in inputs:
                finishes.append((provider, inputs["draft_job_id"].value))
            elif node.params.get("resolution") == "480p":
                draft = f"job-{node.id}-{node.params['duration']}"
                if cache is not None:
                    draft += f"-{inputs['prompt'].value}"
                issued[draft] = node.params["duration"]
                return {"draft_job_id": {"type": "Text", "value": draft}}
            return {}
        return run

    handler = multi_route({name: recorder(name) for name in ("fal", "krea")})
    assert not engine.validate_graph(nodes, edges, dict(KEYS))
    await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: handler, "nebula-moodboard": board},
                               emit or AsyncMock(), cache=cache)
    return finishes, issued


@pytest.mark.asyncio
@pytest.mark.parametrize("first,middle,last", [
    ("1080p", "krea", "krea"), ("1080p", "fal", "fal"), ("1080p", "krea", "fal"),
    ("board", "krea", "krea"), ("480p", "krea", "krea"),
])
async def test_missing_array_values_do_not_move_a_longer_or_different_draft_into_the_priced_slot(first, middle, last):
    from main import _run_estimate

    nodes, edges = _three_items(first, middle=middle, last=last)
    before = [n.model_dump() for n in nodes]
    estimate = _run_estimate(nodes, edges, api_keys=dict(KEYS))
    finishes, issued = await _run_items(nodes, edges)
    assert finishes == [(middle, "job-draft-3")]
    rate = 0.1968 if middle == "krea" else 0.246
    assert estimate["nodes"]["finish"]["high"] == pytest.approx(issued[finishes[0][1]] * rate)
    assert [n.model_dump() for n in nodes] == before


@pytest.mark.asyncio
async def test_an_empty_selected_slot_never_becomes_the_next_draft_on_an_explicit_provider():
    nodes, edges = _three_items("board", index=0)
    next(n for n in nodes if n.id == "finish").params["_provider"] = "krea"
    emit = AsyncMock()
    finishes, _ = await _run_items(nodes, edges, emit=emit)
    assert not finishes
    errors = [event for (event,), _ in emit.await_args_list if event.type == "error"]
    assert len(errors) == 1 and errors[0].node_id == "finish" and "480p" in errors[0].person


@pytest.mark.asyncio
async def test_the_daily_ledger_and_cached_engine_follow_the_same_slot_after_an_empty_board():
    from services import agent_spend, model_pricing
    from services.cache import ExecutionCache
    from services.node_registry import NodeRegistry

    ledger = agent_spend.SpendLedger(None)
    cache = ExecutionCache()
    settings = {"apiKeys": dict(KEYS), "runCostConfirmUsd": 1, "agentSpend": {"dailyTotalUsd": 5}}
    definitions = NodeRegistry().get_all()
    for run in range(6):
        nodes, edges = _three_items("board", seconds=4)
        nodes[0].params["value"] = f"Boat {run}"
        decision = agent_spend.decide(
            [n.model_dump(by_alias=True) for n in nodes], [(e.source, e.target, e.target_handle) for e in edges],
            settings=settings, definitions=definitions, pricing=model_pricing.load_pricing(), how_to_ask="Ask.",
            budgets=[agent_spend.daily_budget(ledger.spent_daily(), agent_spend.caps_from_settings(settings))],
            links=[(e.source, e.source_handle, e.target, e.target_handle) for e in edges])
        if run == 5:
            assert decision.wait and decision.wait.over
            break
        assert not decision.refusal
        finishes, issued = await _run_items(nodes, edges, cache=cache)
        assert len(finishes) == 1
        finish_seconds = issued[finishes[0][1]]
        cost = sum(issued.values()) * 0.0528 + finish_seconds * 0.1968
        assert decision.charge[PREVIEW] == pytest.approx(cost)
        ledger.record("outside:cli" if run % 2 else "outside:mcp", "Canvas", decision.charge)
        assert ledger.spent_daily().total == pytest.approx((run + 1) * 0.96)


@pytest.mark.asyncio
async def test_selecting_the_full_video_itself_stops_before_making_any_drafts():
    nodes, edges = _three_items("1080p", index=0)
    record = AsyncMock()
    assert any("480p" in e.person for e in engine.validate_graph(nodes, edges, dict(KEYS)))
    with pytest.raises(ValueError, match="480p"):
        await engine.execute_graph(nodes, edges, dict(KEYS), {PREVIEW: record}, AsyncMock())
    record.assert_not_called()


@pytest.mark.asyncio
async def test_an_array_without_drafts_still_compacts_missing_outputs_and_unwired_gaps():
    from models.events import ExecutedEvent

    nodes = [GraphNode(id="board", definitionId="nebula-moodboard", params={"moodboard": "direction"}),
             GraphNode(id="empty", definitionId="array-selector"),
             GraphNode(id="text", definitionId="text-input", params={"value": "first"}),
             GraphNode(id="array", definitionId="array-builder")]
    edges = [GraphEdge(id="a", source="board", sourceHandle="representative_images", target="empty", targetHandle="array"),
             GraphEdge(id="b", source="empty", sourceHandle="item", target="array", targetHandle="item1"),
             GraphEdge(id="c", source="text", sourceHandle="text", target="array", targetHandle="item8")]
    board = AsyncMock(return_value={"representative_images": {"type": "Array", "value": []}})
    emit = AsyncMock()
    await engine.execute_graph(nodes, edges, {}, {"nebula-moodboard": board}, emit)
    arrays = [event.outputs["array"]["value"] for (event,), _ in emit.await_args_list
              if isinstance(event, ExecutedEvent) and event.node_id == "array"]
    assert arrays == [["first"]]


def test_random_drafts_with_different_lengths_stay_unpriced_for_agents():
    from services import agent_spend, model_pricing
    from services.node_registry import NodeRegistry

    nodes, edges = _three_items("480p")
    next(n for n in nodes if n.id == "w1").params["mode"] = "random"
    decision = agent_spend.decide(
        [n.model_dump(by_alias=True) for n in nodes], [(e.source, e.target, e.target_handle) for e in edges],
        settings={"apiKeys": dict(KEYS), "runCostConfirmUsd": None}, definitions=NodeRegistry().get_all(),
        pricing=model_pricing.load_pricing(), how_to_ask="Ask.",
        links=[(e.source, e.source_handle, e.target, e.target_handle) for e in edges])
    assert "finish" not in decision.per_node and decision.refusal and "no list price" in decision.refusal
