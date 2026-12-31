"""A project saved before v0.2.1 still opens, and says what changed.

test_v021_model_refresh.py covers the rules; these go through the doors a saved
canvas comes in by: opening a project, importing a file, and starting Nebula on
a canvas that was open. What is being added now is refused instead.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

import main as main_module
from services.cli_graph import CLIGraph
from tests.conftest import PERSON
from tests.test_canvas_proposals import _propose, api  # noqa: F401 - a fixture
from tests.test_project_catalog_restore_fix2 import _create, _rev, app  # noqa: F401

ROOT = Path(__file__).resolve().parents[2]
SPEECH = "/api/outputs/2026-12-01/speech.mp3"


def _saved(node_id: str, definition_id: str, params: dict, label: str, outputs: dict | None = None) -> dict:
    return {"id": node_id, "type": "model-node", "position": {"x": 0, "y": 0},
            "data": {"definitionId": definition_id, "label": label, "params": params, "outputs": outputs or {},
                     "state": "idle"}}


def _edge(edge_id: str, source: str, source_handle: str, target: str, target_handle: str) -> dict:
    return {"id": edge_id, "source": source, "sourceHandle": source_handle, "target": target,
            "targetHandle": target_handle, "data": {"dataType": "Text"}}


NODES = [
    _saved("n1", "text-input", {"value": "Welcome aboard"}, "Script"),
    _saved("n2", "openai-tts", {"model": "gpt-4o-mini-tts", "voice": "alloy", "instructions": "Warm and slow"}, "Narrator",
           {"audio": {"type": "Audio", "value": SPEECH}}),
    _saved("n3", "gpt-image-1-5", {"prompt": "a harbor", "quality": "low"}, "Poster"),
    _saved("n4", "seedance-v1-5", {"model": "1.5"}, "Opening shot"),
    _saved("n5", "claude-chat", {}, "Writer"),
]
EDGES = [
    _edge("e1", "n1", "text", "n2", "text"),
    _edge("e2", "n1", "text", "n3", "prompt"),
]


def _check_nodes(nodes: dict[str, dict]) -> None:
    """``nodes``: id -> {definitionId, params}, however the door returned them."""
    note = nodes["n2"]
    assert note["definitionId"] == "sticky-note"
    for kept in ("Warm and slow", SPEECH, "ElevenLabs TTS or Gemini TTS"):
        assert kept in note["params"]["content"]
    assert nodes["n3"]["definitionId"] == "gpt-image-2-5-generate"
    assert nodes["n3"]["params"]["model"].startswith("gpt-image-2.5-")
    assert nodes["n4"]["params"]["model"] == "1.0"
    # Never saved a model, so it stays on the one it ran on, not the new default.
    assert nodes["n5"]["params"]["model"] == "claude-opus-5-5"


def _check_words(warnings: list[str]) -> None:
    text = "\n".join(warnings)
    assert len(warnings) == 3
    assert "OpenAI shuts down its text-to-speech models on January 6, 2027" in text
    for label in ("Narrator", "Poster", "Opening shot"):
        assert label in text
    assert "Writer" not in text


def test_a_saved_project_opens_and_says_what_changed_once(app):
    client, store, *_ = app
    first = _create(client, "Harbor")
    _create(client, "Another")  # so opening the first one reads it from the catalog
    catalog = json.loads(store.path.read_text())
    catalog["projects"][first]["snapshot"] = {**(catalog["projects"][first].get("snapshot") or {}),
                                              "nodes": NODES, "edges": EDGES}
    catalog["projects"][first].pop("_paramsVersion", None)
    store.path.write_text(json.dumps(catalog))

    def reopen() -> dict:
        opened = client.post(f"/api/projects/{first}/open", headers=PERSON, json={"workspaceRevision": _rev(client)})
        assert opened.status_code == 200, opened.text
        return opened.json()

    body = reopen()
    snapshot = body["project"]["snapshot"]
    _check_nodes({node["id"]: node["data"] for node in snapshot["nodes"]})
    assert [(edge["source"], edge["target"]) for edge in snapshot["edges"]] == [("n1", "n3")]
    _check_words(body["warnings"])
    assert reopen()["warnings"] == []


def test_a_graph_file_with_retired_nodes_imports_and_says_what_changed(app):
    client, *_ = app
    imported = client.post("/api/graph/import", headers=PERSON, json={
        "nodes": [{"id": node["id"], "position": node["position"],
                   **{key: node["data"][key] for key in ("definitionId", "label", "params", "outputs")}}
                  for node in NODES],
        "edges": [{key: edge[key] for key in ("source", "sourceHandle", "target", "targetHandle")} for edge in EDGES],
    })
    assert imported.status_code == 200, imported.text
    _check_words(imported.json()["warnings"])
    by_type = {node["definitionId"]: node for node in main_module.cli_graph.nodes.values()}
    assert by_type["gpt-image-2-5-generate"]["params"]["model"].startswith("gpt-image-2.5-")
    assert "openai-tts" not in by_type


def test_the_canvas_nebula_starts_on_says_what_changed_at_the_next_open(app, monkeypatch, tmp_path):
    """The live canvas is migrated when Nebula starts, before anyone can be told."""
    path = tmp_path / "old-state.json"
    path.write_text(json.dumps({"nodes": [
        {"id": node["id"], **{key: node["data"][key] for key in ("definitionId", "label", "params", "outputs")}}
        for node in NODES], "edges": [{key: value for key, value in edge.items() if key != "data"} for edge in EDGES],
        "counter": 5}))
    graph = CLIGraph()
    graph.load(path)
    _check_nodes(graph.nodes)
    _check_words(graph.migration_notes_on_load)

    client, *_ = app
    project = _create(client, "Harbor")
    monkeypatch.setattr(main_module, "_boot_canvas_notes", {project: list(graph.migration_notes_on_load)})

    def reopen(headers: dict) -> list[str]:
        opened = client.post(f"/api/projects/{project}/open", headers=headers, json={"workspaceRevision": _rev(client)})
        assert opened.status_code == 200, opened.text
        return opened.json()["warnings"]

    # An agent that opens it first doesn't use the message up.
    assert reopen({"X-Nebula-Agent": "Codex"}) == []
    _check_words(reopen(PERSON))
    assert reopen(PERSON) == []


@pytest.mark.parametrize("definition_id", ["openai-tts", "worldlabs-environment", "luma-ray2-t2v"])
def test_a_retired_node_cant_be_added(app, definition_id):
    client, _store, graph, _path = app
    before = dict(graph.nodes)
    for path, body in (
        ("/api/graph/node", {"definitionId": definition_id, "params": {}}),
        ("/api/graph/cluster", {"nodes": [{"tempId": "a", "definitionId": definition_id, "params": {}}], "edges": []}),
        ("/api/quick", {"definitionId": definition_id, "params": {}}),
    ):
        refused = client.post(path, headers=PERSON, json=body)
        assert refused.status_code == 400, (path, refused.text)
        assert "retired" in refused.json()["detail"], path
    assert graph.nodes == before


def test_a_proposal_cant_add_a_retired_node(api):
    refused = _propose(api, {"note": "Add a voice", "nodes": [
        {"ref": "+a", "definitionId": "openai-tts", "position": {"x": 0, "y": 0}}]})
    assert refused.status_code == 400, refused.text
    assert "ElevenLabs" in refused.json()["detail"]


def test_the_canvas_and_the_backend_name_the_world_labs_nodes_the_same():
    source = (ROOT / "frontend/src/lib/worldLabsWaiting.ts").read_text(encoding="utf-8")
    block = re.search(r"WORLD_LABS_NODE_TYPE_NAMES[^=]*=\s*\{(.*?)\n\};", source, re.S)
    assert block
    assert dict(re.findall(r"'([^']+)':\s*'([^']+)'", block.group(1))) == main_module.WORLD_LABS_NODE_TYPE_NAMES
