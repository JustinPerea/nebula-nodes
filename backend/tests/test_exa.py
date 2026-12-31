"""Exa's wire contract, error handling, pricing and connected graph. No live requests."""
import json
from pathlib import Path

import httpx
import pytest
import respx

from execution.engine import execute_graph, validate_graph
from execution.missing_credential import MissingCredentialError
from execution.person_line import api_status, person_line
from execution.sync_runner import get_handler_registry
from handlers import exa
from models.graph import GraphEdge, GraphNode, PortValueDict
from services import model_pricing, node_readiness
from services.node_registry import NodeRegistry

SEARCH_URL = "https://api.exa.ai/search"
CONTENTS_URL = "https://api.exa.ai/contents"
PAGE = "https://93.184.216.34/article"
KEYS = {"EXA_API_KEY": "demo-only"}
SAMPLE = {"title": "Observing comets", "url": PAGE, "publishedDate": "2026-06-03",
          "highlights": ["Use a dark site.", "Bring binoculars."]}


def _node(slug="search", **params):
    return GraphNode(id=slug, definitionId=f"exa-{slug}", params=params)


@pytest.mark.asyncio
async def test_search_and_contents_run_as_a_wired_graph():
    nodes = [
        GraphNode(id="input", definitionId="text-input", params={"value": "comet spotting"}),
        _node(query="stale query", num_results=2), _node("contents", max_characters=20),
    ]
    edges = [
        GraphEdge(id="a", source="input", sourceHandle="text", target="search", targetHandle="query"),
        GraphEdge(id="b", source="search", sourceHandle="url", target="contents", targetHandle="url"),
    ]
    assert not validate_graph(nodes, edges, KEYS)
    assert any("EXA_API_KEY" in err.message for err in validate_graph(nodes, edges, {}))
    emitted = []

    async def emit(event):
        emitted.append(event)

    with respx.mock as router:
        search = router.post(SEARCH_URL).respond(200, json={"results": [{**SAMPLE, "extra": "ignore"}]})
        page = router.post(CONTENTS_URL).respond(200, json={"results": [
            {"url": PAGE, "title": "Observing comets", "text": "Watch the sky at dawn and dusk."},
        ]})
        await execute_graph(nodes, edges, KEYS, get_handler_registry(emit), emit, run_id="exa-contract")
        assert len(router.calls) == 2
        assert json.loads(search.calls.last.request.content) == {
            "query": "comet spotting", "type": "auto", "numResults": 2, "contents": {"highlights": True},
        }
        assert json.loads(page.calls.last.request.content) == {"urls": [PAGE], "text": {"maxCharacters": 20}}
        for call in router.calls:
            assert call.request.headers["x-api-key"] == KEYS["EXA_API_KEY"]
            assert "authorization" not in call.request.headers
            assert KEYS["EXA_API_KEY"] not in call.request.content.decode()
    executed = {event.node_id: event.outputs for event in emitted if event.type == "executed"}
    assert json.loads(executed["search"]["results"]["value"]) == [SAMPLE]
    assert "Use a dark site." in executed["search"]["text"]["value"]
    assert executed["search"]["url"] == {"type": "Text", "value": PAGE}
    assert executed["contents"]["text"]["value"] == "Watch the sky at daw"
    assert executed["contents"]["title"]["value"] == SAMPLE["title"]
    assert all(KEYS["EXA_API_KEY"] not in str(event) for event in emitted)


@pytest.mark.asyncio
async def test_search_sends_only_supported_settings_and_bounds_returned_fields():
    node = _node(query="  nebulae  ", type="deep", endpoint="https://example.test", summary=True)
    with respx.mock as router:
        route = router.post(SEARCH_URL).respond(200, json={"results": [
            {**SAMPLE, "title": "t" * 600, "highlights": ["x" * 1500] * 5},
        ] * 9})
        out = await exa.handle_exa_search(node, {}, {"EXA_API_KEY": "  demo-only  "})
        request = route.calls.last.request
        assert request.headers["x-api-key"] == "demo-only"
        assert json.loads(request.content) == {
            "query": "nebulae", "type": "auto", "numResults": 5, "contents": {"highlights": True},
        }
    rows = json.loads(out["results"]["value"])
    assert len(rows) == 5
    assert len(rows[0]["title"]) == 512
    assert [len(item) for item in rows[0]["highlights"]] == [1000] * 3


@pytest.mark.asyncio
async def test_empty_search_has_no_first_link():
    with respx.mock as router:
        router.post(SEARCH_URL).respond(200, json={"results": []})
        out = await exa.handle_exa_search(_node(query="niche query", num_results=10), {}, KEYS)
    assert out["url"]["value"] == "" and out["results"]["value"] == "[]"
    assert "no results" in out["text"]["value"]


@pytest.mark.asyncio
@pytest.mark.parametrize("count", [None, 0, 11, 1.1, "5", True, float("nan"), float("inf")])
async def test_bad_result_limit_does_not_spend(count):
    with respx.mock as router:
        with pytest.raises(ValueError, match="Results"):
            await exa.handle_exa_search(_node(query="topic", num_results=count), {}, KEYS)
        assert not router.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("query", [None, "", "  ", "a" * 2001, ["a", "b"]])
async def test_invalid_connected_query_never_submits_saved_text(query):
    with respx.mock as router:
        with pytest.raises(ValueError, match="query"):
            await exa.handle_exa_search(_node(query="old"), {"query": PortValueDict(type="Text", value=query)}, KEYS)
        assert not router.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("url", ["", "http://93.184.216.34/a", "https://127.0.0.1/a", "file:///tmp/page",
                                  "https://[::1]/a", "https://user@93.184.216.34/", "https://93.184.216.34:8080/a",
                                  "https://example.test/a\nhttps://example.test/b"])
async def test_contents_accepts_one_public_page_only(url):
    with respx.mock as router:
        with pytest.raises(ValueError, match="public HTTPS"):
            await exa.handle_exa_contents(_node("contents", url=url), {}, KEYS)
        assert not router.calls


@pytest.mark.asyncio
@pytest.mark.parametrize("limit", [0, 20001, 5.5, False])
async def test_contents_caps_text_before_request(limit):
    with respx.mock as router:
        with pytest.raises(ValueError, match="Character limit"):
            await exa.handle_exa_contents(_node("contents", url=PAGE, max_characters=limit), {}, KEYS)
        assert not router.calls


@pytest.mark.asyncio
async def test_contents_unavailable_page_is_actionable():
    with respx.mock as router:
        route = router.post(CONTENTS_URL).respond(200, json={"results": [], "statuses": [{"status": "error"}]})
        with pytest.raises(RuntimeError, match="different page"):
            await exa.handle_exa_contents(_node("contents", url=PAGE), {}, KEYS)
        assert json.loads(route.calls.last.request.content) == {"urls": [PAGE], "text": {"maxCharacters": 10000}}


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [301, 307, 400, 401, 402, 403, 422, 429, 500])
async def test_exa_refusals_keep_status_without_body_or_redirect(status):
    with respx.mock as router:
        router.post(SEARCH_URL).respond(status, headers={"Location": "https://example.test/elsewhere"},
                                        text="private response demo-only")
        with pytest.raises(RuntimeError) as caught:
            await exa.handle_exa_search(_node(query="topic"), {}, KEYS)
        assert len(router.calls) == 1
    assert api_status(caught.value) == status
    assert person_line(caught.value)
    assert "private" not in str(caught.value)
    assert "demo-only" not in str(caught.value)


@pytest.mark.asyncio
async def test_network_malformed_and_large_responses_are_controlled(monkeypatch):
    with respx.mock as router:
        route = router.post(SEARCH_URL)
        for response in (httpx.ReadTimeout("internal detail"), httpx.Response(200, text="internal detail"),
                         httpx.Response(200, json={"results": "internal detail"}),
                         httpx.Response(200, json={"results": [{"url": "file:///tmp/page"}]})):
            route.mock(side_effect=response if isinstance(response, Exception) else None,
                       return_value=response if isinstance(response, httpx.Response) else None)
            with pytest.raises(RuntimeError) as caught:
                await exa.handle_exa_search(_node(query="topic"), {}, KEYS)
            assert "internal detail" not in str(caught.value)
            assert person_line(caught.value)
        monkeypatch.setattr(exa, "MAX_RESPONSE_BYTES", 32)
        route.respond(200, text="x" * 33)
        with pytest.raises(RuntimeError, match="too large"):
            await exa.handle_exa_search(_node(query="topic"), {}, KEYS)


@pytest.mark.asyncio
async def test_missing_and_malformed_keys_never_start_a_request():
    with respx.mock as router:
        for handler, node in [(exa.handle_exa_search, _node(query="topic")),
                              (exa.handle_exa_contents, _node("contents", url=PAGE))]:
            with pytest.raises(MissingCredentialError) as caught:
                await handler(node, {}, {})
            assert "Exa" in person_line(caught.value)
            with pytest.raises(ValueError, match="Exa API key"):
                await handler(node, {}, {"EXA_API_KEY": "bad\ninput"})
        assert not router.calls


@pytest.mark.parametrize("slug,price", [("search", 0.007), ("contents", 0.001)])
def test_registry_has_a_bounded_keyed_billing_route(slug, price):
    definitions = NodeRegistry().get_all()
    node_id = f"exa-{slug}"
    definition = definitions[node_id]
    assert node_readiness.node_access(definition, {}, False, definitions) is None
    assert node_readiness.node_access(definition, KEYS, False, definitions) == "key"
    assert definition["apiEndpoint"] == "/" + slug
    assert definition["envKeyName"] == "EXA_API_KEY"
    assert model_pricing.route_provider(definition, KEYS) == "exa"
    entry = model_pricing.load_pricing()["nodes"][node_id]
    estimate = model_pricing.estimate_node(entry, definition, {}, "exa")
    assert estimate["low"] == estimate["high"] == price
    assert entry["sources"][0]["url"] == "https://exa.ai/docs/reference/pricing"
    assert entry["checked"] == "2026-12-30"
    assert (Path(__file__).parents[2] / definition["docUrl"]).is_file()


def test_wiring_a_page_read_adds_its_price_to_the_agent_limit():
    from services import agent_spend

    items = [
        {"id": "s", "definitionId": "exa-search", "params": {"query": "comets", "num_results": 10}},
        {"id": "c", "definitionId": "exa-contents", "params": {"max_characters": 20000}},
    ]

    def decision(limit):
        return agent_spend.decide(
            items, [("s", "c", "url")], settings={"apiKeys": KEYS, "runCostConfirmUsd": limit},
            pricing=model_pricing.load_pricing(), definitions=NodeRegistry().get_all(),
            spent=agent_spend.Spent(), how_to_ask="Ask before running.",
        )

    allowed = decision(0.01)
    assert allowed.charge == {"exa-search": 0.007, "exa-contents": 0.001}
    assert allowed.refusal is None
    assert decision(0.008).refusal is not None


@pytest.mark.asyncio
@pytest.mark.parametrize("outcome", ["cached", "upstream", "local"])
async def test_agent_settlement_and_mixed_first_link(monkeypatch, outcome):
    """The app counts handler entry conservatively. Check provider calls separately."""
    from unittest.mock import Mock

    import main
    from services.cache import ExecutionCache

    nodes = [_node(query="meteor showers"), _node("contents")]
    edges = [GraphEdge(id="wire", source="search", sourceHandle="url", target="contents", targetHandle="url")]
    events = []
    cache = ExecutionCache()
    refunds = Mock()
    monkeypatch.setattr(main.agent_spend_ledger, "refund", refunds)
    run_id = "exa-settlement-" + outcome

    async def emit(event):
        events.append(event)

    async def run(identifier):
        await execute_graph(nodes, edges, KEYS, get_handler_registry(emit), emit, cache=cache, run_id=identifier)

    with respx.mock(assert_all_called=False) as router:
        rows = [SAMPLE]
        if outcome == "local":
            rows = [{**SAMPLE, "url": "http://example.test/first"}, SAMPLE]
        search = router.post(SEARCH_URL).respond(503 if outcome == "upstream" else 200, json={"results": rows})
        page = router.post(CONTENTS_URL).respond(200, json={"results": [{"text": "Page"}]})
        if outcome == "cached":
            await run("exa-warmup")
            assert len(search.calls) == len(page.calls) == 1
            events.clear()
        main._place_hold(run_id, "test-agent", {"search": ("exa-search", 0.007), "contents": ("exa-contents", 0.001)})
        try:
            await run(run_id)
        finally:
            main._settle_hold(run_id)

        if outcome == "cached":
            assert len(search.calls) == len(page.calls) == 1
            refunds.assert_called_once_with("test-agent", {"exa-search": 0.007, "exa-contents": 0.001}, {}, at=None)
        elif outcome == "upstream":
            assert len(search.calls) == 1 and not page.calls
            refunds.assert_called_once_with("test-agent", {"exa-contents": 0.001}, {}, at=None)
        else:
            assert len(search.calls) == 1 and not page.calls
            outputs = next(event.outputs for event in events if event.type == "executed" and event.node_id == "search")
            assert outputs["url"]["value"] == rows[0]["url"]
            assert json.loads(outputs["results"]["value"])[1]["url"] == PAGE
            assert any(event.type == "error" and event.node_id == "contents" for event in events)
            refunds.assert_not_called()
    assert run_id not in main._spend_holds
