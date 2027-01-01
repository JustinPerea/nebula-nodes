"""A move off Seedance 1.5 depends on the end image the node will actually have."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from services.retired_nodes import migrate_graph, migrate_node
from tests.test_node_and_connect_atomic import ROUTE, connected_graph  # noqa: F401
from tests.test_v021_project_updates import LISTING, LOAD, OPEN, Nebula, _rf


SILENT = {"model": "1.5", "generate_audio": False}
END = {"id": "paste-edge", "source": "paste", "sourceHandle": "image", "target": "n1",
       "targetHandle": "end_image", "type": "typed-edge", "data": {"dataType": "Image"}}


@pytest.mark.parametrize("legacy", [False, True])
def test_startup_counts_a_pasted_end_image_only_in_the_open_project(tmp_path, legacy):
    nebula = Nebula(tmp_path)
    nebula.leave_open([_rf("n1", "seedance-v1-5", "Shot", SILENT),
                       _rf("n2", "seedance-v1-5", "Other shot", SILENT)], [])
    path = nebula.state / "projects" / "catalog.json"
    catalog = json.loads(path.read_text())
    project = catalog["projects"][OPEN]
    project["snapshot"]["nodes"].append(_rf("paste", "image-input", "Pasted image", {}))
    # The second wire was deleted from the live canvas after the last project save.
    project["snapshot"]["edges"] = [END, {**END, "id": "deleted", "target": "n2"}]
    project["_backendEdgeIds"] = ["deleted"]
    if legacy:
        # Before state.json recorded its owner, the open project owned it.
        canvas = nebula.state / "state.json"
        state = json.loads(canvas.read_text())
        del state["projectId"]
        canvas.write_text(json.dumps(state))
        project["snapshot"]["edges"] = [END]
        project["_backendEdgeIds"] = []
    path.write_text(json.dumps(catalog))

    _, opened = nebula.start(LISTING, LOAD)
    snapshot = opened["snapshot"]
    models = {n["id"]: n["data"]["params"].get("model") for n in snapshot["nodes"]}
    assert models["n1"] == "1.0" and models["n2"] == "1.0-fast"
    assert [edge["target"] for edge in snapshot["edges"]] == ["n1"]
    lines = opened["updateNotice"]["lines"]
    assert sum("disconnect the end image" in line for line in lines) == 1
    assert any("“Shot”" in line and "It costs more" in line for line in lines)
    [copy] = opened["updateNotice"]["copies"]
    assert json.loads(Path(copy).read_text())["edges"] == [END]
    # Neither a foreign id nor a half-wire was written into state.json.
    state = json.loads((nebula.state / "state.json").read_text())
    assert state["nodes"][0]["params"]["model"] == "1.0"
    assert all(e["source"] in {n["id"] for n in state["nodes"]} for e in state["edges"])


def test_create_and_connect_counts_the_port_being_connected(connected_graph):  # noqa: F811
    client, graph, *_ = connected_graph
    response = client.post(ROUTE, json={
        "definitionId": "seedance-v1-5", "params": SILENT,
        "connect": {"newNodeIs": "target", "source": "n1", "sourceHandle": "image", "targetHandle": "end_image"},
    })
    assert response.status_code == 200, response.text
    created = response.json()
    assert created["edge"]["targetHandle"] == "end_image"
    assert created["params"]["model"] == graph.nodes[created["id"]]["params"]["model"] == "1.0"


def test_a_source_that_becomes_a_note_no_longer_supplies_an_end_image():
    nodes, edges, lines = migrate_graph([
        {"id": "n1", "definitionId": "seedance-v1-5", "label": "Shot", "params": SILENT},
        {"id": "paste", "definitionId": "krea-image-openai-gpt-image", "params": {}},
    ], [END])
    assert not edges and nodes[1]["definitionId"] == "sticky-note"
    assert "Shot" in nodes[1]["params"]["content"]  # Its history keeps the old wire.
    assert migrate_node(nodes[0]["definitionId"], nodes[0]["params"])[1]["model"] == "1.0-fast"
    assert any("now uses Seedance 1.0 Pro Fast" in line for line in lines)
    assert all("disconnect the end image" not in line for line in lines)


MOVED = json.loads((Path(__file__).parent / "fixtures" / "moved_settings.json").read_text())


@pytest.mark.parametrize("source,port", [
    *((source, "image") for source in [*MOVED["retiredKrea"], *MOVED["otherNotes"], "sticky-note"]),
    *((source, port) for source in MOVED["foldedKrea"] for port in MOVED["droppedOutputs"]),
])
def test_a_lost_output_cannot_supply_the_last_frame(source, port):
    nodes, _, lines = migrate_graph([
        {"id": "n1", "definitionId": "seedance-v1-5", "params": SILENT},
        {"id": "paste", "definitionId": source, "params": {}},
    ], [{**END, "sourceHandle": port}])
    assert migrate_node(nodes[0]["definitionId"], nodes[0]["params"])[1]["model"] == "1.0-fast"
    assert all("disconnect the end image" not in line for line in lines)
