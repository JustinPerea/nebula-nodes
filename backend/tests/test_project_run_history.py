"""Two copies of a project's History must survive ordinary graph saves."""
from __future__ import annotations

import pytest

from services.project_store import ProjectStore
from tests.test_projects import create, node, workspace  # noqa: F401
from tests.test_proposal_terms import _accept, _press, _start, _tab, api, offered, runs  # noqa: F401


def _run(run_id, started, status="complete", **extra):
    return {"id": run_id, "startedAt": started, "trigger": "graph", "status": status,
            "snapshot": {"nodes": [{"id": "n42", "definitionId": "text-input", "params": {"value": run_id}, "outputs": {}}],
                         "edges": []}, **extra}


@pytest.fixture
def tabs(workspace, person):
    client, _, store, _ = workspace
    opened = create(client, "Two windows")
    revision = opened["workspaceRevision"]
    project_id = opened["project"]["id"]
    url = f"/api/projects/{project_id}"

    def save(tab, records, changes=None, *, expected=200):
        body = {"workspaceRevision": revision, "snapshot": {
            "nodes": [node(value=tab)], "edges": [], "runHistory": records}}
        if changes is not None:
            body["runHistoryChanges"] = changes
        reply = client.put(url, json=body, headers={**person.headers, "X-Nebula-Tab": tab})
        assert reply.status_code == expected, reply.text
        if expected == 200:
            return reply.json()["project"]["snapshot"]["runHistory"]

    def reopen():
        return ProjectStore(store.root).read()["projects"][project_id]["snapshot"]

    return save, reopen


def test_a_prompt_edit_preserves_the_other_tabs_run_and_the_v021_recipe(tabs):
    save, reopen = tabs
    old = _run("legacy", 1, paramsVersion=2, behaviourVersion=1)  # v0.2.1 predates charges.
    fresh = _run("new", 2, charges=[{"id": "n1", "provider": "bfl", "maximum": "0.03"}],
                 resultOutputs={"n1": {"image": {"type": "Image", "value": "green.png"}}})
    save("tab-a", [old])
    save("tab-a", [fresh, old], {"added": ["new"]})
    assert save("tab-b", [old], {}) == [fresh, old]
    save("tab-b", [])  # An older tab has no list of edits at all.
    saved = reopen()
    assert saved["nodes"][0]["data"]["params"]["value"] == "tab-b"
    assert saved["runHistory"] == [fresh, old]


@pytest.mark.parametrize("handoff", [False, True])
def test_both_tabs_can_run_and_finish_in_any_save_order(tabs, workspace, handoff):
    save, reopen = tabs
    client, _, store, _ = workspace
    running = _run("first", 10, "running", statusNote="Reconnecting")
    complete = _run("first", 10, resultOutputs={"n42": {"text": {"value": "saved"}}})
    other = _run("second", 20)
    save("tab-a", [running], {"added": ["first"]})
    if handoff:
        reply = client.post("/api/projects", json={"name": "Next", "workspaceRevision": store.read()["workspaceRevision"]},
                            headers={"X-Nebula-Agent": "Codex"})
        assert reply.status_code == 200
    save("tab-b", [other], {"added": ["second"]})
    save("tab-a", [complete], {"updated": ["first"]})
    save("tab-b", [other, running], {"updated": ["first"]})
    assert reopen()["runHistory"] == [other, complete]


def test_delete_and_clear_only_remove_the_chosen_runs_even_after_a_stale_retry(tabs):
    save, reopen = tabs
    one, two, three = [_run(str(i), i) for i in (1, 2, 3)]
    save("tab-a", [two, one])
    save("tab-b", [three, two, one], {"added": ["3"]})
    assert save("tab-a", [two], {"removed": ["1"]}) == [three, two]
    assert save("tab-b", [three, two, one], {"updated": ["1"]}) == [three, two]
    assert save("tab-b", [three, two, one]) == [three, two]
    save("tab-a", [], {"removed": ["2", "3"]})
    save("tab-b", [three, two, one], {"added": ["3"]})  # The reply to an earlier write was lost.
    assert reopen()["runHistory"] == []
    later = _run("new", 4)
    assert save("tab-b", [later, three, two, one], {"added": ["new"]}) == [later]


def test_a_run_accepted_from_a_proposal_survives_a_second_tabs_save(api, offered, runs):
    view, _ = offered
    press = _press(view)
    accepted = _accept(api, view, press).json()
    preparation = _start(api, accepted, press).json()
    assert _start(api, accepted, press, preparation["costReviewId"]).status_code == 200
    assert runs == [["n1", "n2", "n3"]]
    graph = api.main._graph_canvas_export(api.graph)
    nodes, edges = api.graph.to_execute_format()
    record = _run("from-accept", 42, trigger="node", targetNodeId=accepted["runNodeIds"][0],
                  charges=press["lines"], snapshot={"nodes": nodes, "edges": edges})
    context = api.main._workspace_context()
    url = f"/api/projects/{context['activeProjectId']}"
    for tab, history in (("tab-a", [record]), ("tab-b", [])):
        response = api.client.put(url, headers={**_tab(api), "X-Nebula-Tab": tab},
                                  json={"workspaceRevision": context["workspaceRevision"],
                                        "snapshot": {**graph, "runHistory": history}})
        assert response.status_code == 200, response.text
    assert api.client.get(url).json()["snapshot"]["runHistory"] == [record]


def test_history_budget_is_shared_across_tabs_and_keeps_active_runs(tabs):
    save, reopen = tabs
    active = _run("busy", 0, "running")
    first = [_run(str(i), i) for i in range(99, 0, -1)]
    save("tab-a", [*first, active])
    last = _run("new", 100)
    save("tab-b", [last])
    assert reopen()["runHistory"] == [last, *first[:-1], active]


def test_merged_history_must_fit_the_project_before_either_copy_is_replaced(tabs, monkeypatch):
    import main

    save, reopen = tabs
    monkeypatch.setattr(main, "MAX_PROJECT_BYTES", 3000)
    first, second = [_run(str(i), i, resultOutputs={"n42": {"text": {"value": "x" * 1600}}}) for i in (1, 2)]
    save("tab-a", [first])
    save("tab-b", [second], expected=413)
    assert reopen()["runHistory"] == [first]


@pytest.mark.parametrize("changes", [{"removed": "one"}, {"removed": ["one"]}, {"added": ["missing"]}])
def test_history_edits_must_agree_with_the_snapshot(tabs, changes):
    save, reopen = tabs
    save("tab-a", [_run("one", 1)], changes, expected=400)
    assert reopen()["runHistory"] == []
