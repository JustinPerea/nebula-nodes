"""Every graph start, including older tabs before and after reconnect.

Use the real HTTP routes and a recording engine. An accidental admission
must fail the test without contacting a provider.
"""
from __future__ import annotations

import ast
from pathlib import Path
from types import SimpleNamespace

import pytest

from tests.conftest import PERSON
from tests.test_canvas_proposals import api  # noqa: F401
from tests.test_pending_nodes import pend  # noqa: F401
from tests.test_run_receipts import canvas, graph, receipt, send  # noqa: F401

STARTS = ("/api/execute", "/api/execute-node", "/api/cinema/generate-shot", "/api/graph/run", "/api/quick")


def test_every_route_to_the_engine_has_a_decision_and_a_missing_decision_test():
    """Follow helpers too, including the shot loop and synchronous CLI."""
    module = ast.parse((Path(__file__).parents[1] / "main.py").read_text())
    functions = {fn.name: fn for fn in module.body if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef))}
    calls = {name: {call.func.id for call in ast.walk(fn)
                    if isinstance(call, ast.Call) and isinstance(call.func, ast.Name)}
             for name, fn in functions.items()}
    starts = {"execute_graph"}
    while more := {name for name, targets in calls.items() if targets & starts} - starts:
        starts.update(more)
    routes = {dec.args[0].value: name for name, fn in functions.items() if name in starts
              for dec in fn.decorator_list if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute)
              and isinstance(dec.func.value, ast.Name) and dec.func.value.id == "app"
              and dec.args and isinstance(dec.args[0], ast.Constant)}
    assert set(routes) == set(STARTS)
    for name in routes.values():
        assert "_require_cost_review" in calls[name], name


def _tab(canvas, connected=True):
    return {**(PERSON if connected else {}), "X-Nebula-Tab": "canvas-tab",
            "X-Nebula-Params-Version": str(canvas.main.PARAMS_VERSION),
            "X-Nebula-Workspace-Revision": canvas.main._workspace_context()["workspaceRevision"]}


@pytest.mark.parametrize("path", STARTS)
@pytest.mark.parametrize("connected", [False, True])
def test_no_browser_start_can_fall_back_to_agent_spending(canvas, path, connected):
    if path == "/api/cinema/generate-shot":
        scene = {"base": {"model": "seedream-4-5"}, "shots": [{"id": "s1"}]}
        target = canvas.graph.add_node("cinema-scene", {"scene": scene})
        nodes, edges = canvas.graph.to_execute_format()
        body = {"nodes": nodes, "edges": edges, "nodeId": target, "shotId": "s1"}
    elif path == "/api/quick":
        body = {"definitionId": "seedream-4-5", "inputs": {"prompt": "A green field"}}
    else:
        body = graph(canvas)
        if path == "/api/execute-node":
            body["targetNodeId"] = "n2"
        if path == "/api/graph/run":
            body = {"targetNodeId": "n2"}
    response = canvas.client.post(path, json=body, headers=_tab(canvas, connected))
    assert response.status_code in (403, 409) and not canvas.ran and not canvas.priced
    assert "refresh the page" in response.text.lower()
    assert "reviewId" not in response.text


def test_free_tools_keep_working_in_a_disconnected_tab(canvas):
    canvas.graph.add_node("text-input", {"value": "My own text"})
    nodes, edges = canvas.graph.to_execute_format()
    response = canvas.client.post("/api/execute", headers=_tab(canvas, False), json={"nodes": nodes, "edges": edges})
    assert response.status_code == 200 and canvas.ran == [["n1"]]


@pytest.mark.parametrize("skew,correction,first,second,starts", [
    (90, 0, 303.5, 0, False), (0, -30, 306, 0, False), (0, -10, 290, 15, False),
    (3, 0, 0.1, 0.1, True), (-303, 0, 0.1, 0.1, True), (0, 0, 250, 45, True),
])
def test_only_elapsed_server_time_from_before_the_press_counts(canvas, monkeypatch, skew, correction,
                                                              first, second, starts):
    from services import run_clock

    elapsed = 0
    wall = 1_800_000_000
    monkeypatch.setattr(run_clock, "platform", "linux")
    monkeypatch.setattr(run_clock, "time", SimpleNamespace(
        time=lambda: wall + elapsed + adjustment, CLOCK_BOOTTIME=7, clock_gettime=lambda counter: elapsed))
    adjustment = 0
    with canvas.client.websocket_connect("/ws") as socket:
        sync = socket.receive_json()
    request = {**graph(canvas), "runReceipt": {**receipt(), "clock": sync.get("runClock"),
                                                "decidedAt": int((wall + skew) * 1000)}}
    elapsed = first
    adjustment = correction
    answer = send(canvas, request)
    if answer.status_code == 200:
        assert answer.json()["status"] == "reviewed" and not canvas.ran
        elapsed += second
        answer = send(canvas, {**request, "costReviewId": answer.json()["costReviewId"]})
    if starts:
        assert answer.status_code == 200 and canvas.ran == [["n1", "n2"]], answer.text
    else:
        assert answer.status_code == 409 and not canvas.ran and "five minutes" in answer.text, answer.text


def test_a_wall_time_without_a_server_clock_is_an_old_tab(canvas):
    decision = {**receipt(), "clock": None}
    response = canvas.client.post("/api/execute", headers=_tab(canvas), json={**graph(canvas), "runReceipt": decision})
    assert response.status_code == 409 and not canvas.ran and "refresh the page" in response.text.lower()


@pytest.mark.parametrize("marker", ["Origin", "Sec-Fetch-Site"])
def test_an_older_browser_without_the_tab_header_cannot_be_an_agent(canvas, marker):
    headers = {marker: "http://localhost" if marker == "Origin" else "same-origin",
               "X-Nebula-Params-Version": str(canvas.main.PARAMS_VERSION)}
    answer = canvas.client.post("/api/execute", headers=headers, json=graph(canvas))
    assert answer.status_code == 409 and "refresh the page" in answer.text.lower() and not canvas.ran


def test_a_returning_tab_gets_a_fresh_sample_before_the_next_run(canvas, monkeypatch):
    from services import run_clock
    from tests.conftest import PERSON_HELLO

    elapsed = 0
    monkeypatch.setattr(run_clock, "elapsed", lambda: elapsed)
    with canvas.client.websocket_connect("/ws") as socket:
        original = socket.receive_json().get("runClock")
        assert original
        socket.send_json(PERSON_HELLO)
        while socket.receive_json()["type"] != "agentPresenceReplay":
            pass
        elapsed = 500
        socket.send_json({"type": "runClock"})
        replacement = socket.receive_json()["runClock"]
    assert replacement and replacement != original
    request = {**graph(canvas), "runReceipt": {**receipt(), "clock": replacement}}
    prepared = send(canvas, request)
    assert prepared.status_code == 200 and not canvas.ran
    assert send(canvas, {**request, "costReviewId": prepared.json()["costReviewId"]}).status_code == 200
    assert canvas.ran == [["n1", "n2"]]


def test_two_consecutive_clicks_survive_a_slow_202_card_run_and_an_edit_outside_the_next_run(canvas, monkeypatch):
    """Only preparation is delayed. Both paid runs still need distinct receipts."""
    from services import run_clock

    elapsed = 0
    monkeypatch.setattr(run_clock, "elapsed", lambda: elapsed)
    graph(canvas)
    extra = [canvas.graph.add_node("text-input", {"value": f"Extra {i}"}) for i in range(200)]
    nodes, edges = canvas.graph.to_execute_format()
    with canvas.client.websocket_connect("/ws") as socket:
        before = socket.receive_json().get("runClock")
    assert before, "The tab needs its clock before the large run."
    decision = {**receipt(), "clock": before}
    body = {"runId": "slow", "nodes": nodes, "edges": edges, "runReceipt": decision}
    first = send(canvas, body)
    assert first.status_code == 200 and not canvas.ran
    elapsed = 65.002
    accepted = send(canvas, {**body, "costReviewId": first.json()["costReviewId"]})
    assert accepted.status_code == 200 and len(canvas.ran) == 1 and len(canvas.ran[0]) == 202
    with canvas.client.websocket_connect("/ws") as socket:
        after = socket.receive_json().get("runClock")
    assert after != before
    body.update(runId="next", targetNodeId="n2", runReceipt={**decision, "scope": "node", "clock": after})
    second = send(canvas, body, "/api/execute-node")
    assert second.status_code == 200 and first.json()["costReviewId"] != second.json()["costReviewId"]
    canvas.graph.update_params(extra[0], {"value": "Outside this selection"})
    assert send(canvas, {**body, "costReviewId": second.json()["costReviewId"]}, "/api/execute-node").status_code == 200
    assert len(canvas.ran) == 2 and canvas.ran[-1] == ["n1", "n2"]
    assert canvas.graph.nodes[extra[0]]["params"]["value"] == "Outside this selection"


@pytest.mark.parametrize("connected", [False, True])
@pytest.mark.parametrize("bad", [{}, {"clock": "", "scope": "node", "passes": 1, "lines": [{"id": "n2"}]}])
def test_an_unreadable_decision_also_tells_the_tab_to_refresh(canvas, bad, connected):
    answer = canvas.client.post("/api/execute", headers=_tab(canvas, connected),
                                json={**graph(canvas), "runReceipt": bad})
    assert answer.status_code == 409 and not canvas.ran and not canvas.priced
    assert "refresh the page" in answer.text.lower()
