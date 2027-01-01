"""The decision about edits and the later choice to start a run are separate."""
from argparse import Namespace
from io import StringIO

import pytest

from cli.commands.proposals import run_proposal
from cli.formatter import format_proposal_outcome
from tests.conftest import PERSON
from tests.test_canvas_proposals import CLAUDE, FakeClient, _accept_cheap_image, api, runs  # noqa: F401
from tests.test_mcp_channel import ChannelState, drain, ev, resp
from tests.reviewed_run import reviewed_run


def _view(api, result):
    response = api.client.get(f"/api/canvas/proposals/{result['proposalId']}", headers=CLAUDE)
    assert response.status_code == 200, response.text
    return response.json()["proposal"]


def test_a_declined_cost_question_keeps_the_edit_and_tells_the_proposer_nothing_started(api, runs):
    _, target, result = _accept_cheap_image(api)
    release = f"/api/canvas/approvals/{result['approvalId']}"
    assert api.client.delete(release, headers=PERSON).json() == {"status": "released"}
    assert api.client.delete(release, headers=PERSON).json() == {"status": "not_found"}
    view = _view(api, result)
    assert view["status"] == "accepted" and not runs
    assert view["idMap"]["+img"] == target and target in api.graph.nodes
    assert view["runNodeIds"] == [] and view["runStatus"] == "canceled"
    assert "didn’t start" in view["runReason"] and "didn’t start" in format_proposal_outcome(view)
    events = api.journal.read(after=0, limit=100)["events"]
    canceled = [event for event in events if event["kind"] == "proposal.run_canceled"]
    assert len(canceled) == 1 and canceled[0]["data"]["proposalId"] == result["proposalId"]
    assert not any(event["kind"] == "run.started" for event in events)


def test_the_normal_release_after_a_start_cannot_cancel_that_start(api, runs):
    _, target, result = _accept_cheap_image(api)
    assert _view(api, result)["runStatus"] == "pending"
    nodes, edges = api.graph.to_execute_format()
    response = reviewed_run(api.client, "/api/execute-node", {"targetNodeId": target, "nodes": nodes, "edges": edges,
                                                             "approvalId": result["approvalId"]})
    assert response.status_code == 200 and runs, response.text
    api.client.delete(f"/api/canvas/approvals/{result['approvalId']}", headers=PERSON)
    view = _view(api, result)
    assert view["runNodeIds"] == [target] and view["runStatus"] == "started"
    assert "started" in format_proposal_outcome(view)
    assert not any(e["kind"] == "proposal.run_canceled" for e in api.journal.read(after=0, limit=100)["events"])


def test_the_proposing_channel_hears_about_a_cancellation_after_get_proposal_returned():
    state = ChannelState(now=0.0)
    state.tool_finished("propose_change", {}, {"proposal": {"id": "prop_a"}}, now=1.0)
    state.tool_started("get_proposal", {"proposal_id": "prop_a", "wait_seconds": 120}, now=2.0)
    state.tool_finished("get_proposal", {"proposal_id": "prop_a"}, {"proposal": {"status": "accepted"}}, now=50.0)
    state.observe(resp(ev(1, "proposal.accepted", data={"proposalId": "prop_a", "runNodeIds": ["n2"]}),
                       ev(2, "proposal.run_canceled", data={"proposalId": "prop_a"}),
                       ev(3, "proposal.run_canceled", data={"proposalId": "prop_other"})), now=51.0)
    pushes = drain(state, 51.0, 200.0)
    assert len(pushes) == 1
    content = pushes[0][1].content
    assert "prop_a" in content and "didn’t start" in content and "prop_other" not in content


def test_a_pending_view_cannot_hide_a_cancellation_that_arrived_while_it_was_in_flight():
    state = ChannelState(now=0.0)
    state.tool_finished("propose_change", {}, {"proposal": {"id": "prop_a"}}, now=1.0)
    state.tool_started("get_proposal", {"proposal_id": "prop_a"}, now=2.0)
    state.observe(resp(ev(1, "proposal.accepted", data={"proposalId": "prop_a"}),
                       ev(2, "proposal.run_canceled", data={"proposalId": "prop_a"})), now=5.0)
    result = {"proposal": {"status": "accepted", "runStatus": "pending"}}
    state.tool_finished("get_proposal", {"proposal_id": "prop_a"}, result, now=10.0)
    pushes = drain(state, 10.0, 150.0)
    assert len(pushes) == 1 and "didn’t start" in pushes[0][1].content
    assert "will run" not in format_proposal_outcome({**result["proposal"], "runNodeIds": ["n2"]})


def test_a_channel_that_read_the_cancellation_needs_no_second_notice():
    state = ChannelState(now=0.0)
    state.tool_finished("propose_change", {}, {"proposal": {"id": "prop_a"}}, now=1.0)
    result = {"proposal": {"status": "accepted", "runStatus": "canceled", "runReason": "The run didn’t start."}}
    state.tool_finished("get_proposal", {"proposal_id": "prop_a"}, result, now=3.0)
    state.observe(resp(ev(1, "proposal.run_canceled", data={"proposalId": "prop_a"})), now=6.0)
    assert not drain(state, 6.0, 150.0)
    assert "didn’t start" in format_proposal_outcome(result["proposal"])


@pytest.mark.parametrize("status,expected", [
    ("pending", "The run for n2 is pending."),
    ("started", "The canvas started n2."),
    ("canceled", "The run didn’t start."),
])
def test_the_cli_reports_the_run_outcome_without_waiting(status, expected):
    view = {"id": "p_1", "status": "accepted", "runStatus": status, "idMap": {"+img": "n2"},
            "runNodeIds": [] if status == "canceled" else ["n2"], "run": ["+img"], "plan": "Adds and runs an image"}
    args = Namespace(id_or_action="p_1", proposal_id=None, agent_name=None, wait=False, json=False)
    out = StringIO()
    assert run_proposal(FakeClient([view]), args, out=out) == 0
    printed = out.getvalue()
    assert expected in printed and "+img → n2" in printed
    assert "runs     +img" not in printed and "Adds and runs" not in printed


def test_a_canceled_proposal_keeps_requested_targets_but_no_longer_predicts_a_run(api, runs):
    _, _, result = _accept_cheap_image(api)
    api.client.delete(f"/api/canvas/approvals/{result['approvalId']}", headers=PERSON)
    view = _view(api, result)
    assert view["run"] == ["+img"] and not runs
    assert view["plan"] == view["runReason"] == "The run didn’t start."


@pytest.mark.parametrize("why", ["edit", "expiry", "sweep", "claim"])
def test_a_definitive_refusal_finishes_the_pending_run_once(api, runs, monkeypatch, why):
    from fastapi import HTTPException
    from services.run_approvals import APPROVAL_TTL_SECONDS

    source, target, result = _accept_cheap_image(api)
    nodes, edges = api.graph.to_execute_format()
    body = {"nodes": nodes, "edges": edges, "targetNodeId": target, "approvalId": result["approvalId"]}
    if why == "edit":
        api.graph.update_params(source, {"value": "A later edit"})
    elif why == "claim":
        def refuse(**_kwargs):
            raise HTTPException(status_code=409, detail="A different start is still settling.")
        monkeypatch.setattr(api.main, "_claim_fresh_paid_worldlabs_starts", refuse)
    else:
        monkeypatch.setattr(api.approvals, "_clock", lambda: api.clock.now + APPROVAL_TTL_SECONDS + 1)
    if why != "sweep":
        if why == "claim":
            answer = reviewed_run(api.client, "/api/execute-node", body)
        else:
            answer = api.client.post("/api/execute-node", json=body, headers=PERSON)
        assert answer.status_code == 409 and not runs
        api.client.delete(f"/api/canvas/approvals/{result['approvalId']}", headers=PERSON)
    for _ in range(2):
        view = _view(api, result)
        assert view["status"] == "accepted" and view["runStatus"] == "canceled"
        assert view["runNodeIds"] == [] and "didn’t start" in format_proposal_outcome(view)
    canceled = [event for event in api.journal.read(after=0, limit=100)["events"]
                if event["kind"] == "proposal.run_canceled"]
    assert len(canceled) == 1 and canceled[0]["data"]["proposalId"] == result["proposalId"]
