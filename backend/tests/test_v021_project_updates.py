"""What an update changed reaches the person, whichever way the project loads.

The first tests start a real backend process on files as v0.2.0 left them and
read the answer the browser reads at start (GET /api/projects/{id}), because the
project open at start is the one a person is most likely to be working on.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

import main as main_module
from services import person_session
from services.project_updates import ProjectUpdates
from tests.conftest import PERSON, PERSON_TOKEN
from tests.test_project_catalog_restore_fix2 import _create, _rev, app  # noqa: F401

BACKEND = Path(__file__).resolve().parents[1]


def _rf(node_id: str, definition_id: str, label: str, params: dict, outputs: dict | None = None) -> dict:
    return {"id": node_id, "type": "model-node", "position": {"x": 40, "y": 80},
            "data": {"definitionId": definition_id, "label": label, "params": params, "outputs": outputs or {},
                     "state": "idle"}}


NODES = [
    _rf("n1", "text-input", "Script", {"value": "Welcome aboard"}),
    _rf("n2", "openai-tts", "Narrator", {"voice": "alloy", "speed": 1.25, "response_format": "wav"},
        {"audio": {"type": "Audio", "value": "/api/outputs/a/speech.wav"}}),
    _rf("n3", "ltx-video-2", "Harbor", {"resolution": "1080p", "duration": "6"}),
    _rf("n4", "elevenlabs-stt", "Transcript", {}),
]
EDGES = [{"id": "e1", "source": "n1", "sourceHandle": "text", "target": "n2", "targetHandle": "text",
          "type": "typed-edge", "data": {"dataType": "Text"}}]


def _project(project_id: str, name: str, nodes: list, edges: list) -> dict:
    stamp = "2026-12-20T10:00:00+00:00"
    return {"id": project_id, "name": name, "createdAt": stamp, "updatedAt": stamp, "lastOpenedAt": stamp,
            "nodeCount": len(nodes), "edgeCount": len(edges), "thumbnail": None,
            "snapshot": {"nodes": nodes, "edges": edges, "runHistory": [], "viewport": None, "createSessionId": None},
            "_paramsVersion": 1, "_backendNodeIds": [node["id"] for node in nodes],
            "_backendEdgeIds": [edge["id"] for edge in edges]}


OPEN, OTHER = "a" * 32, "b" * 32

# The browser's requests at start, in its order (projectFlows.loadWorkspace).
START = """
import json, sys
from fastapi.testclient import TestClient
import main
from services import person_session
person_session._session.set(sys.argv[1])
client = TestClient(main.app)
headers = json.loads(sys.argv[2])
answers = []
for method, path, body in json.loads(sys.argv[3]):
    if body and body.get("workspaceRevision") == "now":
        body["workspaceRevision"] = client.get("/api/projects", headers=headers).json()["workspaceRevision"]
    # The page proves it is the person on writes only (lib/backend.ts wantsPersonHeader).
    answer = client.request(method, path, headers={} if method == "GET" else headers, json=body)
    answers.append([answer.status_code, answer.json()])
print("ANSWERS " + json.dumps(answers))
"""


class Nebula:
    """Nebula's data folder, and a backend process started on it for each ``start``."""

    def __init__(self, home: Path) -> None:
        self.state = home / "state"
        self.env = {"PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin", "HOME": str(home),
                    "NEBULA_SETTINGS_PATH": str(home / "settings.json"), "NEBULA_STATE_DIR": str(self.state),
                    "NEBULA_OUTPUT_ROOT": str(home / "out")}
        (self.state / "projects").mkdir(parents=True)

    def leave_open(self, nodes: list, edges: list, **projects: dict) -> None:
        """The files as v0.2.0 leaves them with project ``OPEN`` on the canvas."""
        (self.state / "projects" / "catalog.json").write_text(json.dumps({
            "version": 1, "workspaceRevision": "r" * 32, "activeProjectId": OPEN,
            "projects": {OPEN: _project(OPEN, "Harbor film", nodes, edges), **projects}, "trash": {}}))
        (self.state / "state.json").write_text(json.dumps({
            "nodes": [{"id": node["id"], "position": node["position"], **{
                key: node["data"][key] for key in ("definitionId", "label", "params", "outputs")}} for node in nodes],
            "edges": edges, "counter": 9, "paramsVersion": 1, "projectId": OPEN}))

    def start(self, *requests: tuple) -> list:
        run = subprocess.run([sys.executable, "-c", START, PERSON_TOKEN, json.dumps(PERSON), json.dumps(requests)],
                             cwd=BACKEND, env=self.env, capture_output=True, text=True, timeout=120)
        answered = [line for line in run.stdout.splitlines() if line.startswith("ANSWERS ")]
        assert answered, run.stdout[-2000:] + run.stderr[-4000:]
        answers = json.loads(answered[-1][len("ANSWERS "):])
        assert all(status == 200 for status, _ in answers), answers
        return [body for _, body in answers]


LISTING = ("GET", "/api/projects", None)
LOAD = ("GET", f"/api/projects/{OPEN}", None)


def test_the_project_open_at_start_says_what_changed_until_it_is_closed(tmp_path):
    nebula = Nebula(tmp_path)
    nebula.leave_open(NODES, EDGES)

    listing, project = nebula.start(LISTING, LOAD)
    assert listing["activeProjectId"] == OPEN
    notice = project["updateNotice"]
    text = "\n".join(notice["lines"])
    assert "“Narrator”: OpenAI shuts down its text-to-speech models" in text
    assert "“Harbor”: fal removed LTX Video 2. It now runs LTX 2.3. It costs more: $0.08 a second instead of $0.06." in text
    # It never stored its model. The one it ran on is off, so it moved, and says so.
    assert "“Transcript”: now uses Scribe v3, because Scribe v1 is no longer available." in text

    # Not read yet: a restart keeps it. Closed: neither this start nor the next says it.
    _, again = nebula.start(LISTING, LOAD)
    assert again["updateNotice"] == notice
    dismiss = ("POST", f"/api/projects/{OPEN}/update-notice/dismiss", {"id": notice["id"]})
    closed, after, twice = nebula.start(dismiss, LOAD, dismiss)
    assert closed == {"dismissed": True} and "updateNotice" not in after and twice == {"dismissed": False}
    assert "updateNotice" not in nebula.start(LISTING, LOAD)[1]


def test_a_copy_of_each_project_from_before_the_update_is_kept_untouched(tmp_path):
    nebula = Nebula(tmp_path)
    quiet = _project("c" * 32, "Nothing to move", [NODES[0]], [])
    nebula.leave_open(NODES, EDGES, **{OTHER: _project(OTHER, "Other film", NODES, EDGES), "c" * 32: quiet})
    # An edit the catalog hasn't got: the canvas file is the newer of the two.
    state = json.loads((nebula.state / "state.json").read_text())
    state["nodes"][1]["params"]["voice"] = "verse"
    (nebula.state / "state.json").write_text(json.dumps(state))

    _, project = nebula.start(LISTING, LOAD)
    copies = nebula.state / "projects" / "before-update"
    assert sorted(path.name for path in copies.iterdir()) == [f"{OPEN}.nebula", f"{OTHER}.nebula"]
    assert project["updateNotice"]["copy"] == str(copies / f"{OPEN}.nebula")
    kept = json.loads((copies / f"{OPEN}.nebula").read_text())
    assert (kept["version"], kept["paramsVersion"], kept["name"]) == (3, 1, "Harbor film")
    assert [node["data"]["definitionId"] for node in kept["nodes"]] == [node["data"]["definitionId"] for node in NODES]
    assert kept["nodes"][1]["data"]["params"] == {"voice": "verse", "speed": 1.25, "response_format": "wav"}
    assert kept["edges"][0]["target"] == "n2"
    assert (copies / f"{OPEN}.nebula").stat().st_mode & 0o777 == 0o600
    other = json.loads((copies / f"{OTHER}.nebula").read_text())
    assert other["nodes"] == NODES and other["edges"] == EDGES

    # Opening the other one names its copy; nothing writes over either.
    before = {path.name: path.read_bytes() for path in copies.iterdir()}
    opened, = nebula.start(("POST", f"/api/projects/{OTHER}/open", {"workspaceRevision": "now"}))
    assert opened["project"]["updateNotice"]["copy"] == str(copies / f"{OTHER}.nebula")
    assert {path.name: path.read_bytes() for path in copies.iterdir()} == before


def test_a_node_only_the_browser_had_made_is_in_the_copy(tmp_path):
    """The canvas file never held it, so the canvas has nothing to tell; the copy
    still comes before the first write."""
    nebula = Nebula(tmp_path)
    nebula.leave_open(NODES[:1], [])
    path = nebula.state / "projects" / "catalog.json"
    catalog = json.loads(path.read_text())
    catalog["projects"][OPEN]["snapshot"]["nodes"] = NODES[:2]  # _backendNodeIds stays ["n1"]
    path.write_text(json.dumps(catalog))

    nebula.start(LISTING, LOAD)
    kept = json.loads((nebula.state / "projects" / "before-update" / f"{OPEN}.nebula").read_text())
    assert kept["nodes"][1]["data"]["params"] == NODES[1]["data"]["params"]


@pytest.fixture
def updates(monkeypatch, tmp_path):
    kept = ProjectUpdates(tmp_path / "updates")
    monkeypatch.setattr(main_module, "project_updates", kept)
    return kept


def test_an_agent_that_opens_a_project_first_leaves_the_message_for_the_person(app, updates):  # noqa: F811
    client, store, *_ = app
    first = _create(client, "Harbor")
    _create(client, "Another")
    catalog = json.loads(store.path.read_text())
    catalog["projects"][first]["snapshot"].update({"nodes": NODES, "edges": EDGES})
    catalog["projects"][first].pop("_paramsVersion", None)
    store.path.write_text(json.dumps(catalog))

    agent = {"X-Nebula-Agent": "Codex"}
    opened = client.post(f"/api/projects/{first}/open", headers=agent, json={"workspaceRevision": _rev(client)}).json()
    assert opened["warnings"] and "updateNotice" not in opened["project"]
    read = client.get(f"/api/projects/{first}?view=agent", headers=agent).json()
    assert read["updateNotice"] == {"lines": opened["warnings"]}
    refused = client.post(f"/api/projects/{first}/update-notice/dismiss", headers=agent,
                          json={"id": updates.waiting(first)["id"]})
    assert refused.status_code == 403
    # The person's tab follows the agent's switch by loading the project.
    notice = client.get(f"/api/projects/{first}").json()["updateNotice"]
    assert notice["lines"] == opened["warnings"] and Path(notice["copy"]).is_file()


def test_a_loaded_graph_file_says_what_changed_on_the_canvas(app, updates):  # noqa: F811
    client, *_ = app
    project = _create(client, "Harbor")
    imported = client.post("/api/graph/import", headers=PERSON, json={"paramsVersion": 1, "edges": [], "nodes": [
        {"id": node["id"], "position": node["position"], **{key: node["data"][key] for key in (
            "definitionId", "label", "params", "outputs")}} for node in NODES]}).json()
    assert imported["updateNotice"]["lines"] == imported["warnings"]
    assert any("Transcript" in line for line in imported["warnings"])
    assert client.get(f"/api/projects/{project}").json()["updateNotice"]["lines"] == imported["warnings"]


def test_the_message_follows_a_canvas_into_its_project_and_goes_with_it(tmp_path):
    kept = ProjectUpdates(tmp_path)
    snapshot = {"nodes": NODES, "edges": []}
    kept.keep_copy(None, None, snapshot, 1)
    kept.note(None, ["one"])
    kept.adopt(None, "p1")
    assert kept.waiting(None) is None and ProjectUpdates(tmp_path).waiting("p1")["lines"] == ["one"]
    copied = kept.copy_of("p1")
    kept.note("p1", ["one", "two"])
    assert kept.waiting("p1")["lines"] == ["one", "two"]
    kept.forget(["p1"])
    assert kept.waiting("p1") is None and not copied.exists()
