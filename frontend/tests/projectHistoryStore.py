"""Commit one serialized project PUT or reopen the catalog for the store tests.

The frontend job has Python but no FastAPI. Use the same History merge and
catalog transaction as the endpoint, with a fresh reader for each request.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from services.project_history import merge_history  # noqa: E402
from services.project_store import ProjectStore, make_project  # noqa: E402

store = ProjectStore(Path(sys.argv[1]) / "projects")
request = sys.stdin.read()
if request:
    body = json.loads(request)
    with store.transaction() as catalog:
        if not catalog["activeProjectId"]:
            project = make_project("History")
            catalog["activeProjectId"] = project["id"]
            catalog["projects"][project["id"]] = project
            catalog["workspaceRevision"] = body["workspaceRevision"]
        project = catalog["projects"][catalog["activeProjectId"]]
        assert body["workspaceRevision"] == catalog["workspaceRevision"]
        previous = project["snapshot"]["runHistory"]
        project["snapshot"] = body["snapshot"]
        merge_history(project, previous, body.get("runHistoryChanges"), {body["workspaceRevision"]})
        store.commit(catalog)

catalog = ProjectStore(store.root).read()
print(json.dumps(catalog["projects"][catalog["activeProjectId"]]["snapshot"]["runHistory"]))
