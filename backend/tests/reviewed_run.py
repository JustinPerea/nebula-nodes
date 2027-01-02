"""Explicitly accept one verified person's test offer. Never retry a refusal."""

from tests.conftest import PERSON


def http_person(headers=PERSON):
    """A verified HTTP client. A browser must instead send the click itself."""
    return {k: v for k, v in headers.items() if k.lower() != "origin"}


def assert_refresh_required(response):
    """A tab without a paid decision gets no offer to redeem as a script."""
    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert detail["code"] == "run_receipt_changed" and "Refresh the page" in detail["message"]
    assert "reviewId" not in detail


def reviewed_run(client, path, body):
    """Exercise both halves of admission for tests expecting a paid start."""
    offer = client.post(path, headers=http_person(), json=body)
    assert offer.status_code == 409, offer.text
    detail = offer.json()["detail"]
    assert detail["code"] == "run_cost_review_required" and detail["lines"], detail
    return client.post(path, headers=http_person(), json={
        **body, "runId": detail["runId"], "costReviewId": detail["reviewId"],
    })


def reviewed_node(api, target, **fields):
    nodes, edges = api.graph.to_execute_format()
    return reviewed_run(api.client, "/api/execute-node", {
        "targetNodeId": target, "nodes": nodes, "edges": edges, **fields,
    })


def reviewed_shot(api, target, **fields):
    nodes, edges = api.graph.to_execute_format()
    return reviewed_run(api.client, "/api/cinema/generate-shot", {
        "nodeId": target, "shotId": "a", "nodes": nodes, "edges": edges, **fields,
    })
