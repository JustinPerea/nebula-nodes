"""The offer on Accept survives a settings change, delay and a new tab."""
from __future__ import annotations

import time

import pytest

from services import run_clock, run_cost_review
from tests.conftest import PERSON
from tests.test_canvas_proposals import CLAUDE, KEY, _key, _propose, api, runs  # noqa: F401


def _tab(api):
    return {**PERSON, "X-Nebula-Tab": "canvas-tab", "X-Nebula-Params-Version": str(api.main.PARAMS_VERSION),
            "X-Nebula-Workspace-Revision": api.main._workspace_context()["workspaceRevision"]}


@pytest.fixture
def offered(api, monkeypatch, runs, tmp_path):
    from PIL import Image

    monkeypatch.setattr(api.main, "OUTPUT_ROOT", tmp_path)
    path = tmp_path / "green.png"
    Image.new("RGB", (8, 8), "green").save(path)
    available = {"KREA_API_TOKEN": "set"}
    monkeypatch.setattr(api.main, "load_settings", lambda: {"apiKeys": dict(available), "runCostConfirmUsd": 1})
    source = api.graph.add_node("text-input", {"value": "A green field"})
    frame = api.graph.add_node("image-input", api.main._normalize_image_input_params({"filePath": str(path)}))
    target = api.graph.add_node("kling-v4", {"duration": 3, "resolution": "1080p", "_provider": "auto"})
    api.graph.connect(source, "text", target, "prompt")
    api.graph.connect(frame, "image", target, "start_image")
    view = _propose(api, {"note": "Animate", "run": [target]}).json()["proposal"]
    assert view["cost"]["providers"] == ["krea"] and view["cost"]["estimate"]["high"] == pytest.approx(0.564)
    return view, available


def _read(api, view):
    return api.client.get(f"/api/canvas/proposals/{view['id']}", headers=CLAUDE).json()["proposal"]


def _press(view):
    return {"scope": "node", "passes": 1, "clock": run_cost_review.issue_clock(),
            "lines": view["cost"]["lines"]}


def _accept(api, view, press=None):
    return api.client.post(f"/api/canvas/proposals/{view['id']}/accept",
                           headers={**_tab(api), KEY: _key(api, view["id"])},
                           json={"runReceipt": press} if press else {})


def _start(api, accepted, press, second=None):
    nodes, edges = api.graph.to_execute_format()
    body = {"targetNodeId": accepted["runNodeIds"][0], "nodes": nodes, "edges": edges,
            "approvalId": accepted["approvalId"], "runId": "from-accept", "runReceipt": press}
    if second:
        body["costReviewId"] = second
    return api.client.post("/api/execute-node", headers=_tab(api), json=body)


def test_waiting_proposal_and_reload_show_the_latest_offer_before_accept(api, offered, runs):
    view, available = offered
    available["FAL_KEY"] = "set"
    reopened = api.main._proposal_sync_message()["proposals"][0]
    for current in (_read(api, view), reopened):
        assert current["cost"]["providers"] == ["fal"]
        assert current["cost"]["estimate"]["high"] == pytest.approx(0.705)
        assert "fal" in current["plan"] and "Krea" not in current["plan"]
        assert current["cost"]["lines"][0]["maximum"] == "0.705"
    press = _press(reopened)
    accepted = _accept(api, view, press).json()
    prepared = _start(api, accepted, press).json()
    assert not runs
    assert _start(api, accepted, press, prepared["costReviewId"]).status_code == 200
    assert runs == [["n1", "n2", "n3"]]


def test_stale_accept_replaces_a_missed_price_update_on_the_bar(api, offered, runs):
    view, available = offered
    old = _press(view)
    sent = len(api.browser)
    available["FAL_KEY"] = "set"  # No settings event reached this tab.
    assert _accept(api, view, old).status_code == 409 and not runs
    refreshed = [m["proposal"] for m in api.browser[sent:] if m["type"] == "proposalOpened"]
    assert len(refreshed) == 1 and refreshed[0]["id"] == view["id"]
    assert "fal" in refreshed[0]["plan"] and "$0.71" in refreshed[0]["plan"]
    assert _accept(api, refreshed[0], _press(refreshed[0])).status_code == 200


@pytest.mark.parametrize("change", ["price", "missing", "billing"])
def test_an_old_offer_never_applies_the_edits_and_stays_open_for_another_click(api, offered, runs, change):
    view, available = offered
    press = None if change == "missing" else _press(view)
    if change == "price":
        available["FAL_KEY"] = "set"
    if change == "billing":
        press["lines"][0]["billing"] = "free"
    response = _accept(api, view, press)
    assert response.status_code == 409 and not runs and not api.approvals.open_list()
    assert _read(api, view)["status"] == "open"
    if change == "price":
        assert "fal" in response.text and "$0.71" in response.text
    if change == "missing":
        assert "refresh the page" in response.text.lower()


@pytest.mark.parametrize("changed", ["provider", "redated", "expired", "after preparation"])
def test_a_delayed_accept_response_cannot_replace_the_original_offer(api, offered, runs, monkeypatch, changed):
    view, available = offered
    now = run_clock.elapsed()
    monkeypatch.setattr(run_clock, "elapsed", lambda: now)
    press = _press(view)
    accepted = _accept(api, view, press).json()
    second = _start(api, accepted, press).json()["costReviewId"] if changed == "after preparation" else None
    now += 303.5 if changed == "expired" else 2
    if changed in ("provider", "after preparation"):
        available["FAL_KEY"] = "set"
    if changed == "provider":
        # Even a new receipt written to match the new provider cannot take
        # the original approval with it.
        press["lines"][0].update(provider="fal", routeId="fal", maximum="0.705")
    if changed in ("redated", "expired"):
        press["clock"] = run_cost_review.issue_clock()
    refused = _start(api, accepted, press, second)
    assert refused.status_code == 409 and not runs
    if changed in ("provider", "after preparation"):
        assert "fal" in refused.text and "$0.71" in refused.text
    assert _read(api, view)["runStatus"] == "canceled"
    assert _read(api, view)["runNodeIds"] == []


def test_new_nodes_keep_their_quote_when_the_server_assigns_ids(api, runs, monkeypatch):
    monkeypatch.setattr(api.main, "load_settings", lambda: {"apiKeys": {"KREA_API_TOKEN": "set"}})
    source = api.graph.add_node("text-input", {"value": "A green field"})
    view = _propose(api, {"note": "Animate", "nodes": [
        {"ref": "+clip", "definitionId": "kling-v4", "params": {"duration": 3, "resolution": "1080p"}}],
        "edges": [{"source": source, "sourceHandle": "text", "target": "+clip", "targetHandle": "prompt"}],
        "run": ["+clip"]}).json()["proposal"]
    press = _press(view)
    assert press["lines"][0]["id"] == "+clip"
    api.graph.add_node("text-input", {"value": "Another edit"})
    accepted = _accept(api, view, press).json()
    press["lines"][0]["id"] = accepted["idMap"]["+clip"]
    prepared = _start(api, accepted, press).json()
    assert _start(api, accepted, press, prepared["costReviewId"]).status_code == 200
    assert runs == [["n1", "n3"]]


def test_krea_accept_cannot_be_spent_on_a_matching_new_fal_receipt(api, offered, runs):
    """Exercise the original two requests even against a wall-clock client."""
    view, available = offered
    with api.client.websocket_connect("/ws") as socket:
        clock = socket.receive_json().get("runClock")
    shown = {"scope": "node", "passes": 1, "clock": clock, "decidedAt": int(time.time() * 1000),
             "lines": [{"id": "n3", "provider": "krea", "billing": "paid", "mode": "fallback",
                        "routeId": "krea", "runs": 1, "maximum": "0.564"}]}
    accepted = _accept(api, view, shown).json()
    available["FAL_KEY"] = "set"
    changed = {**shown, "lines": [{**shown["lines"][0], "provider": "fal", "routeId": "fal", "maximum": "0.705"}]}
    answer = _start(api, accepted, changed)
    if answer.status_code == 200 and answer.json().get("costReviewId"):
        answer = _start(api, accepted, changed, answer.json()["costReviewId"])
    assert not runs and answer.status_code == 409
    assert "fal" in answer.text and "$0.71" in answer.text


def test_expiry_without_a_start_request_marks_a_held_paid_run_as_not_started(api, offered, runs, monkeypatch):
    monkeypatch.setattr(run_clock, "elapsed", api.clock)
    view, _ = offered
    _accept(api, view, _press(view)).raise_for_status()
    api.clock.now += 301
    assert _read(api, view)["runStatus"] == "canceled" and not runs


def test_reordering_references_at_the_same_port_changes_what_the_offer_would_send(api, runs, monkeypatch):
    monkeypatch.setattr(api.main, "load_settings", lambda: {"apiKeys": {"BFL_API_KEY": "set"}})
    first = api.graph.add_node("image-input", {})
    second = api.graph.add_node("image-input", {})
    target = api.graph.add_node("flux-3-1-image", {})
    api.graph.connect(first, "image", target, "images")
    api.graph.connect(second, "image", target, "images")
    view = _propose(api, {"note": "Edit the first image", "run": [target]}).json()["proposal"]
    press = _press(view)
    api.graph.edges.reverse()
    response = _accept(api, view, press)
    assert response.status_code == 409 and "changed" in response.text and not runs
    assert _read(api, view)["status"] == "invalidated"


def test_a_cached_provider_in_the_run_still_has_an_upper_limit(api, runs, monkeypatch):
    monkeypatch.setattr(api.main, "load_settings", lambda: {"apiKeys": {"BFL_API_KEY": "set", "FAL_KEY": "set"}})
    image = api.graph.add_node("flux-3-1-image", {})
    target = api.graph.add_node("kling-v4", {"duration": 3, "resolution": "1080p"})
    api.graph.connect(image, "image", target, "start_image")
    api.graph.nodes[image]["outputs"] = {"image": {"type": "Image", "value": "/api/outputs/green.png"}}
    view = _propose(api, {"note": "Animate", "run": [target]}).json()["proposal"]
    assert view["cost"]["estimate"]["high"] == pytest.approx(0.735)
    assert [row["provider"] for row in view["cost"]["lines"]] == ["bfl", "fal"]
    press = _press(view)
    accepted = _accept(api, view, press).json()
    prepared = _start(api, accepted, press).json()
    assert _start(api, accepted, press, prepared["costReviewId"]).status_code == 200
    assert runs == [[image, target]]
