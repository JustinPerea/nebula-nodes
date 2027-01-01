"""Paid starts use the graph, provider and ceiling the person saw at Run.

The fake engine in pend records starts. No provider client runs here.
"""
from __future__ import annotations

from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from tests.reviewed_run import http_person
from tests.conftest import PERSON
from tests.test_canvas_proposals import api  # noqa: F401
from tests.test_pending_nodes import pend  # noqa: F401


@pytest.fixture
def canvas(pend, monkeypatch):
    pend.available = {"FAL_KEY": "set"}
    monkeypatch.setattr(pend.main, "load_settings", lambda: {
        "apiKeys": dict(pend.available), "runCostConfirmUsd": 1,
    })
    return pend


def graph(canvas, model="seedream-4-5", **params):
    source = canvas.graph.add_node("text-input", {"value": "A green field"})
    target = canvas.graph.add_node(model, params)
    canvas.graph.connect(source, "text", target, "prompt")
    nodes, edges = canvas.graph.to_execute_format()
    return deepcopy({"nodes": nodes, "edges": edges, "runId": "one-decision"})


def receipt(maximum="0.04", provider="fal", *, age=0, billing="paid", mode="fallback", route=None):
    from services import run_cost_review

    before = run_cost_review.time.monotonic() - age / 1000
    with patch.object(run_cost_review, "time", SimpleNamespace(monotonic=lambda: before)):
        clock = run_cost_review.issue_clock()
    return {"clock": clock, "scope": "graph", "passes": 1,
            "lines": [{"id": "n2", "provider": provider, "billing": billing, "mode": mode,
                       "routeId": route, "runs": 1, "maximum": maximum}]}


def send(canvas, request, path="/api/execute"):
    return canvas.client.post(path, headers=http_person(), json=request)


def prepare(canvas, request, path="/api/execute"):
    response = send(canvas, request, path)
    assert response.status_code == 200, response.text
    answer = response.json()
    assert answer["status"] == "reviewed" and not canvas.ran, answer
    return {**request, "costReviewId": answer["costReviewId"]}


def assert_stopped(canvas, response, why):
    assert response.status_code == 409 and not canvas.ran, response.text
    detail = response.json()["detail"]
    assert why in detail["message"].lower(), detail
    assert detail["code"] == "run_receipt_changed" and "reviewId" not in detail


@pytest.mark.parametrize("path", ["/api/execute", "/api/execute-node"])
def test_an_edit_while_the_first_answer_is_in_flight_stays_saved(canvas, monkeypatch, path):
    request = graph(canvas)
    if path.endswith("-node"):
        request["targetNodeId"] = "n2"
    # An unavailable table makes the first response a cost question.
    monkeypatch.setattr(canvas.main.model_pricing, "load_pricing", lambda: {})
    offered = send(canvas, request, path)
    assert offered.status_code == 409 and not canvas.ran, offered.text
    approved = {**request, "costReviewId": offered.json()["detail"]["reviewId"]}
    canvas.graph.update_params("n1", {"value": "A blue ocean from the second tab"})
    refused = send(canvas, approved, path)
    assert_stopped(canvas, refused, "canvas")
    assert canvas.graph.nodes["n1"]["params"]["value"] == "A blue ocean from the second tab"


def test_live_edits_before_the_first_post_and_during_the_run_never_revert(canvas, monkeypatch):
    request = {**graph(canvas), "runReceipt": receipt()}
    canvas.graph.update_params("n1", {"value": "Ocean"})
    assert_stopped(canvas, send(canvas, request), "canvas")
    request["nodes"][0]["params"]["value"] = "Ocean"
    accepted = prepare(canvas, request)
    original = canvas.main.execute_graph

    async def edit_during_run(**kwargs):
        canvas.graph.update_params("n1", {"value": "Saved during the run"})
        await original(**kwargs)

    monkeypatch.setattr(canvas.main, "execute_graph", edit_during_run)
    result = send(canvas, accepted)
    assert result.status_code == 200 and canvas.ran == [["n1", "n2"]], result.text
    assert canvas.graph.nodes["n1"]["params"]["value"] == "Saved during the run"


def test_finishing_a_run_cannot_write_an_old_prompt_over_a_saved_edit(canvas, monkeypatch):
    request = graph(canvas)
    original = canvas.main.execute_graph

    async def edit_during_run(**kwargs):
        canvas.graph.update_params("n1", {"value": "Ocean"})
        await original(**kwargs)

    monkeypatch.setattr(canvas.main, "execute_graph", edit_during_run)
    result = send(canvas, request)
    if result.status_code == 409:
        result = send(canvas, {**request, "costReviewId": result.json()["detail"]["reviewId"]})
    assert result.status_code == 200 and canvas.ran, result.text
    assert canvas.graph.nodes["n1"]["params"]["value"] == "Ocean"


def test_history_can_deliberately_replay_an_old_snapshot_without_replacing_live_params(canvas):
    request = {**graph(canvas), "runReceipt": {**receipt(), "scope": "history"}, "preserveGraphParams": True}
    canvas.graph.update_params("n1", {"value": "Ocean"})
    result = send(canvas, prepare(canvas, request))
    assert result.status_code == 200 and canvas.ran, result.text
    assert canvas.graph.nodes["n1"]["params"]["value"] == "Ocean"


@pytest.mark.parametrize("resolution,shown", [("1080p", "0.94"), ("4k", "2.195")])
def test_auto_cannot_change_recipients_below_or_above_the_preference(canvas, resolution, shown):
    request = graph(canvas, "kling-v4", duration=5, resolution=resolution)
    canvas.available["KREA_API_TOKEN"] = "set"
    request["runReceipt"] = receipt(shown, "krea", route="krea")
    assert_stopped(canvas, send(canvas, request), "provider")


def test_identical_prices_still_require_the_same_provider(canvas):
    request = graph(canvas)
    canvas.available["BYTEPLUS_API_KEY"] = "set"  # Seedream now selects its direct route.
    assert_stopped(canvas, send(canvas, {**request, "runReceipt": receipt()}), "provider")


@pytest.mark.parametrize("maximum,billing,why", [
    ("0.03", "paid", "price"), ("0.039999", "paid", "price"), ("0.04", "plan", "billing"),
])
def test_even_one_cent_or_a_change_in_billing_stops_before_the_first_start(canvas, maximum, billing, why):
    request = {**graph(canvas), "runReceipt": receipt(maximum, billing=billing)}
    assert_stopped(canvas, send(canvas, request), why)


def test_even_the_cheapest_paid_run_needs_a_one_use_receipt(canvas):
    request = graph(canvas)
    offered = send(canvas, request)
    assert offered.status_code == 409 and not canvas.ran, offered.text
    detail = offered.json()["detail"]
    assert detail["lines"] == receipt()["lines"]
    assert send(canvas, {**request, "costReviewId": detail["reviewId"]}).status_code == 200
    assert canvas.ran == [["n1", "n2"]]


@pytest.mark.parametrize("known", [True, False])
def test_the_first_request_delayed_over_five_minutes_cannot_restart_the_clock(canvas, monkeypatch, known):
    if not known:
        monkeypatch.setattr(canvas.main.model_pricing, "load_pricing", lambda: {})
    request = {**graph(canvas), "runReceipt": receipt("0.04" if known else "unknown", age=303_500)}
    assert_stopped(canvas, send(canvas, request), "five minutes")


def test_a_new_timestamp_on_the_second_post_cannot_extend_the_same_decision(canvas):
    request = {**graph(canvas), "runReceipt": receipt(age=295_000)}
    approved = prepare(canvas, request)
    approved["runReceipt"] = receipt()
    assert_stopped(canvas, send(canvas, approved), "decision")


@pytest.mark.parametrize("change", ["prompt", "wire", "provider", "count", "history"])
def test_a_prepared_run_is_checked_again_at_admission(canvas, change):
    request = {**graph(canvas), "runReceipt": receipt()}
    approved = prepare(canvas, request)
    if change == "prompt":
        canvas.graph.update_params("n1", {"value": "Ocean"})
    elif change == "wire":
        canvas.graph.edges.clear()
    elif change == "provider":
        canvas.available["BYTEPLUS_API_KEY"] = "set"
    elif change == "count":
        approved["runReceipt"]["lines"][0]["runs"] = 10
    else:
        approved["preserveGraphParams"] = True
    assert send(canvas, approved).status_code == 409 and not canvas.ran
    # A failed use consumes the receipt as well.
    assert send(canvas, approved).status_code == 409 and not canvas.ran


@pytest.mark.parametrize("field,value", [("seed", 970), ("variations", 1), ("shotId", "s2"), ("seed", 101)])
def test_cinema_receipt_includes_explicit_seed_shot_and_count(canvas, monkeypatch, field, value):
    monkeypatch.setattr(canvas.main.model_pricing, "load_pricing", lambda: {})
    seeds = []

    async def record(**kwargs):
        seeds.append(kwargs["seed"])
        return None, {"shot_s1": {"type": "Image", "value": "/fixture.png"}}

    monkeypatch.setattr(canvas.main, "_execute_single_shot_pass", record)
    scene = {"base": {"model": "seedream-4-5"}, "shots": [{"id": "s1"}, {"id": "s2"}]}
    target = canvas.graph.add_node("cinema-scene", {"scene": scene})
    nodes, edges = canvas.graph.to_execute_format()
    path = "/api/cinema/generate-shot"
    request = {"runId": "variations", "nodeId": target, "shotId": "s1", "seed": 101,
               "nodes": nodes, "edges": edges, "variations": 2}
    offered = send(canvas, request, path)
    assert offered.status_code == 409 and not seeds, offered.text
    start = send(canvas, {**request, field: value, "costReviewId": offered.json()["detail"]["reviewId"]}, path)
    if value == 101:
        assert start.status_code == 200 and seeds == [101, 102], start.text
    else:
        assert start.status_code == 409 and not seeds, start.text


@pytest.mark.parametrize("resolution,amount", [("1080p", "0.94"), ("4k", "2.195")])
def test_a_route_change_after_preparation_cannot_receive_the_file(canvas, resolution, amount):
    canvas.available = {"KREA_API_TOKEN": "set"}
    request = graph(canvas, "kling-v4", duration=5, resolution=resolution)
    source = canvas.graph.add_node("image-input", {"filePath": "/api/outputs/frame.png"})
    canvas.graph.connect(source, "image", "n2", "start_image")
    request["nodes"], request["edges"] = canvas.graph.to_execute_format()
    request["runReceipt"] = receipt(amount, "krea", route="krea")
    approved = prepare(canvas, request)
    canvas.available["FAL_KEY"] = "set"
    assert_stopped(canvas, send(canvas, approved), "provider")


def test_the_receipt_includes_time_before_the_first_post_and_time_between_posts(canvas, monkeypatch):
    from services import run_cost_review

    elapsed = 0
    monkeypatch.setattr(run_cost_review, "time", SimpleNamespace(monotonic=lambda: elapsed))
    decision = receipt(age=290_000)
    approved = prepare(canvas, {**graph(canvas), "runReceipt": decision})
    elapsed = 11
    assert_stopped(canvas, send(canvas, approved), "five minutes")


def test_an_increase_on_one_card_cannot_be_paid_for_with_savings_on_another(canvas):
    request = graph(canvas)
    other = canvas.graph.add_node("seedream-4-5", {})
    canvas.graph.connect("n1", "text", other, "prompt")
    request["nodes"], request["edges"] = canvas.graph.to_execute_format()
    decision = receipt("0.05")
    decision["lines"].append({**decision["lines"][0], "id": other, "maximum": "0.03"})
    # Both totals are $0.08. The second card now costs a cent more.
    assert_stopped(canvas, send(canvas, {**request, "runReceipt": decision}), "price")


def test_a_price_drop_for_the_same_provider_still_runs_once(canvas):
    request = {**graph(canvas), "runReceipt": receipt("0.05")}
    approved = prepare(canvas, request)
    assert send(canvas, approved).status_code == 200 and canvas.ran == [["n1", "n2"]]
    assert send(canvas, approved).status_code == 409 and canvas.ran == [["n1", "n2"]]


def test_a_preparation_cannot_become_an_agent_start_if_the_tab_needs_to_reconnect(canvas):
    request = {**graph(canvas), "runReceipt": receipt()}
    response = canvas.client.post("/api/execute", json=request)
    assert response.status_code == 403 and not canvas.ran, response.text
    assert response.json().get("code") == "person_required"


@pytest.mark.parametrize("priced", [True, False])
def test_an_older_tab_cannot_redeem_its_original_click_after_a_long_delay(canvas, monkeypatch, priced):
    # The previous tab automatically resends a matching 409 offer with
    # no timestamp. It must refresh instead, even below the preference.
    if not priced:
        monkeypatch.setattr(canvas.main.model_pricing, "load_pricing", lambda: {})
    raw = graph(canvas)
    headers = {**PERSON, "X-Nebula-Tab": "older-window",
               "X-Nebula-Workspace-Revision": canvas.main._workspace_context()["workspaceRevision"]}
    answer = canvas.client.post("/api/execute", headers=headers, json=raw)
    assert_stopped(canvas, answer, "refresh")
    raw["runReceipt"] = receipt("0.04" if priced else "unknown")
    response = canvas.client.post("/api/execute", headers=headers, json=raw)
    assert response.status_code == 200 and response.json()["status"] == "reviewed" and not canvas.ran
