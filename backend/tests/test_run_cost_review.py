"""The submitted run must match the person's one-use review of its open costs."""
from copy import deepcopy

import pytest

from tests.reviewed_run import http_person
from tests.test_canvas_proposals import api  # noqa: F401
from tests.test_pending_nodes import pend  # noqa: F401


@pytest.fixture
def review(pend, monkeypatch):
    from tests.test_route_clients import KEYS

    monkeypatch.setattr(pend.main, "load_settings", lambda: {"apiKeys": dict(KEYS), "runCostConfirmUsd": None})
    return pend


def body():
    return {
        "runId": "cost-review",
        "preserveGraphParams": True,  # History intentionally sends a different snapshot.
        "nodes": [
            {"id": "n1", "definitionId": "text-input", "params": {"value": "Fog"}},
            {"id": "n2", "definitionId": "krea-image-google-nano-banana-3", "params": {}},
        ],
        "edges": [{"id": "e1", "source": "n1", "sourceHandle": "text", "target": "n2", "targetHandle": "prompt"}],
    }


@pytest.mark.parametrize("path", ["/api/execute", "/api/execute-node"])
def test_unpriced_review_uses_submitted_graph_even_with_preference_off(review, path):
    # The open canvas has no paid node. The request (as from History) does.
    review.graph.add_node("text-input", {"value": "Harbor"})
    request = body()
    if path.endswith("-node"):
        request["targetNodeId"] = "n2"

    def send(payload):
        return review.client.post(path, headers=http_person(), json=payload)

    refused = send(request)
    assert refused.status_code == 409, refused.text
    detail = refused.json()["detail"]
    assert detail["code"] == "run_cost_review_required"
    assert "Nano Banana 3" in detail["message"] and "price" in detail["message"]
    assert [row["id"] for row in detail["items"]] == ["n2"]
    assert detail["subtotal"] is None and not review.ran
    # The same card, same price class, but a different prompt. Even a failed
    # use consumes the old confirmation. The next run needs its own decision.
    accepted = {**request, "costReviewId": detail["reviewId"]}
    changed = deepcopy(accepted)
    changed["nodes"][0]["params"]["value"] = "New prompt"
    assert send(changed).status_code == 409
    stale = send(accepted)
    assert stale.status_code == 409 and not review.ran
    assert "reviewId" not in stale.json()["detail"]
    accepted["costReviewId"] = send(request).json()["detail"]["reviewId"]
    ok = send(accepted)
    assert ok.status_code == 200, ok.text
    assert review.ran == [["n1", "n2"]]
    assert send({**accepted, "runId": "next-run"}).status_code == 409


def test_missing_price_table_still_checks_paid_cards_but_allows_local_run(review, monkeypatch):
    def unavailable():
        raise OSError("table unavailable")

    monkeypatch.setattr(review.main.model_pricing, "load_pricing", unavailable)
    request = body()
    req = review.client.post("/api/execute", headers=http_person(), json=request)
    assert req.status_code == 409 and not review.ran
    detail = req.json()["detail"]
    assert "price table" in detail["message"] and [item["id"] for item in detail["items"]] == ["n2"]
    local = review.client.post("/api/execute", headers=http_person(), json={"nodes": request["nodes"][:1], "edges": []})
    assert local.status_code == 200 and review.ran == [["n1"]]


def test_partial_price_is_a_subtotal_and_excludes_cards_outside_a_node_run(review):
    request = body()
    request["nodes"].append({"id": "n3", "definitionId": "kling-v4", "params": {"_provider": "fal"}})
    request["edges"].append({**request["edges"][0], "target": "n3", "id": "e2"})
    refused = review.client.post("/api/execute", headers=http_person(), json=request)
    assert refused.status_code == 409 and not review.ran
    detail = refused.json()["detail"]
    assert detail["subtotal"] == pytest.approx(1.175) and "subtotal" in detail["message"].lower()
    assert "could cost up to" not in detail["message"]
    node = {**request, "targetNodeId": "n3"}
    offered = review.client.post("/api/execute-node", headers=http_person(), json=node)
    assert offered.status_code == 409 and offered.json()["detail"]["items"] == []
    node["costReviewId"] = offered.json()["detail"]["reviewId"]
    one = review.client.post("/api/execute-node", headers=http_person(), json=node)
    assert one.status_code == 200 and review.ran == [["n1", "n3"]]


def test_unpriced_agent_run_needs_a_proposal_even_with_all_dollar_limits_off():
    from tests.test_agent_spend import refusal
    reason = refusal([{"id": "n4", "definitionId": "unpriced", "params": {}}], settings={"runCostConfirmUsd": None})
    assert reason and "no list price" in reason and reason.endswith("ASK.")


def test_verified_tab_can_confirm_the_live_graph_once_with_a_server_assigned_run_id(review):
    node = review.graph.add_node("krea-image-google-nano-banana-3", {})

    def send(**fields):
        return review.client.post("/api/graph/run", headers=http_person(), json=fields)

    refused = send()
    assert refused.status_code == 409 and not review.ran
    accepted = {"costReviewId": refused.json()["detail"]["reviewId"]}
    assert send(**accepted).status_code == 200
    assert review.ran == [[node]]
    assert send(**accepted).status_code == 409


def test_a_person_using_quick_still_reviews_the_exact_unpriced_request(review):
    request = {"definitionId": "krea-image-google-nano-banana-3", "inputs": {"prompt": "Fog"}}

    def send(**changes):
        return review.client.post("/api/quick", headers=http_person(), json={**request, **changes})

    refused = send()
    assert refused.status_code == 409 and not review.ran
    other = send(inputs={"prompt": "Mist"}, costReviewId=refused.json()["detail"]["reviewId"])
    assert other.status_code == 409 and not review.ran
    assert "reviewId" not in other.json()["detail"]
    fresh = send(inputs={"prompt": "Mist"})
    ok = send(inputs={"prompt": "Mist"}, costReviewId=fresh.json()["detail"]["reviewId"])
    assert ok.status_code == 200 and len(review.ran) == 1


def test_proposal_names_an_unconfirmed_rate_and_marks_the_amount_as_a_subtotal():
    from cli.formatter import _cost_line
    from services import canvas_proposals, model_pricing

    card = {"id": "fixture", "apiProvider": "fal", "displayName": "Cover"}
    entry = {"currency": "usd", "rows": [{"price": 0.17, "unconfirmed": True}]}
    estimate = model_pricing.estimate_run(
        [{"id": "i", "definitionId": "fixture"}], {"nodes": {"fixture": entry}}, {"fixture": card}, {})
    assert estimate["reasons"].get("i") == {"kind": "unconfirmed"}
    cost = canvas_proposals.summarize_cost(
        [{"ref": "i", "kind": "paid", "reason": estimate["reasons"]["i"]}], up_to=False, estimate=estimate)
    assert cost["estimate"]["open"] is True
    assert "listed subtotal $0.17" in _cost_line(cost)
