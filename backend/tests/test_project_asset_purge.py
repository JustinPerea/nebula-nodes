"""A project deleted for good takes its moodboards, characters and styles with
it (services/project_asset_purge.py): Delete forever, both Empties and the
30-day expiry; crash safety; only stores beside the catalog; an id the
catalog merely doesn't know is never deleted (the re-home moves it to Global);
the re-home never moves a purge's files to Global; the listing says what goes."""
from __future__ import annotations

import asyncio
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import main as main_module
from services import project_asset_purge as purge
from services.cli_graph import CLIGraph
from services.execution_runs import ExecutionRunRegistry
from services.moodboard_store import MoodboardStore
from services.project_store import ProjectStore
from services.provider_recovery import ProviderRecoveryStore
from services.provider_start_guard import ProviderStartGuard

PENDING = purge.PENDING_KEY


@pytest.fixture(autouse=True)
def _fresh_start(monkeypatch):
    """Each test is a fresh start: the once-per-start log lines are due again."""
    from services import asset_project_rehome

    for module, name in ((purge, "_WAITING_LOGGED"), (purge, "_OTHER_CATALOG_LOGGED"),
                         (purge, "_UNRESOLVED_LOGGED"), (asset_project_rehome, "_UNPAIRED_LOGGED")):
        monkeypatch.setattr(module, name, set())


@pytest.fixture
def ws(tmp_path, monkeypatch):
    roots = {"moodboard": tmp_path / "moodboards", "character": tmp_path / "characters", "style": tmp_path / "presets"}
    monkeypatch.setenv("NEBULA_MOODBOARD_ROOT", str(roots["moodboard"]))
    monkeypatch.setenv("NEBULA_CHARACTER_ROOT", str(roots["character"]))
    monkeypatch.setenv("NEBULA_PRESET_ROOT", str(roots["style"]))
    graph = CLIGraph(persist_path=tmp_path / "state.json")
    store = ProjectStore(tmp_path / "projects")
    monkeypatch.setattr(main_module, "cli_graph", graph)
    monkeypatch.setattr(main_module, "project_store", store)
    monkeypatch.setattr(main_module, "provider_recovery_store", ProviderRecoveryStore(None))
    monkeypatch.setattr(main_module, "provider_start_guard", ProviderStartGuard(tmp_path / "paid-starts.json"))
    monkeypatch.setattr(main_module, "execution_runs", ExecutionRunRegistry())
    monkeypatch.setattr(main_module, "_graph_recovery_bootstrap_error", None)
    broadcast = AsyncMock()
    monkeypatch.setattr(main_module.manager, "broadcast_raw", broadcast)
    return TestClient(main_module.app), store, roots, broadcast


def _create(client, name, revision=None):
    body = {"name": name, **({"workspaceRevision": revision} if revision else {})}
    response = client.post("/api/projects", json=body)
    assert response.status_code == 200, response.text
    return response.json()


def _trash(client, project_id, revision):
    response = client.request("DELETE", f"/api/projects/{project_id}", json={"workspaceRevision": revision})
    assert response.status_code == 200, response.text
    return response.json()


def _board(project_id, name="Board"):
    return MoodboardStore().create(name=name, images=[], projectId=project_id)


def _raw(root: Path, folder: str, asset_id: str, project_id: str | None = "same", name: str | None = None) -> Path:
    """An asset file as its store writes it (only the fields this reads)."""
    path = root / folder / f"{asset_id}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"id": asset_id, "name": name or asset_id,
                                "projectId": folder if project_id == "same" else project_id}))
    return path


def _raw_trashed(root: Path, asset_id: str, project_id: str | None, name: str | None = None) -> Path:
    trash = root / ".trash"
    trash.mkdir(parents=True, exist_ok=True)
    (trash / f"{asset_id}.json").write_text(json.dumps({"id": asset_id, "name": name or asset_id,
                                                        "projectId": project_id}))
    record = trash / f"{asset_id}.trash.json"
    record.write_text(json.dumps({"id": asset_id, "name": name or asset_id, "projectId": project_id,
                                  "scopeDir": project_id or "_global"}))
    return record


def _notes(boards: Path, board_id: str) -> Path:
    path = boards / ".notes" / f"{board_id}.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"boardId": board_id, "notes": []}))
    return path


def _two_projects(client):
    a = _create(client, "A")
    b = _create(client, "B", a["workspaceRevision"])
    return a["project"]["id"], b["project"]["id"], b["workspaceRevision"]


def _gone(client, kind, asset_id):
    """Deleted for good answers as never existed: 404, no in_trash."""
    response = client.get(f"/api/{'moodboards' if kind == 'moodboard' else 'characters'}/{asset_id}")
    return response.status_code == 404 and response.json().get("code") is None


def _stores(roots):
    from services.character_store import _char_lock
    from services.moodboard_store import BOARD_SIDE_FOLDERS, _board_lock

    return [purge.AssetStore("moodboard", roots["moodboard"], BOARD_SIDE_FOLDERS, _board_lock),
            purge.AssetStore("character", roots["character"], (), _char_lock),
            purge.AssetStore("style", roots["style"])]


# -- every purge path --------------------------------------------------------------


def test_delete_forever_takes_the_projects_assets_and_nothing_else(ws, person):
    client, store, roots, broadcast = ws
    doomed, other, revision = _two_projects(client)
    mine = _board(doomed, "Mine")
    trashed = _board(doomed, "Trashed")
    MoodboardStore().delete(trashed["id"])
    keep_project = _board(other, "Other project's")
    keep_global = _board(None, "Global")
    notes = _notes(roots["moodboard"], mine["id"])
    character = _raw(roots["character"], doomed, "chr1", name="Mara")
    character_binned = _raw_trashed(roots["character"], "chr2", doomed)
    character_kept = _raw(roots["character"], other, "chr3")
    style = _raw(roots["style"], doomed, "sty1")
    style_global = _raw(roots["style"], "_global", "sty2", project_id=None)
    _trash(client, doomed, revision)
    # In Recently deleted they are all still there (restoring brings them back).
    assert client.get(f"/api/moodboards/{mine['id']}").status_code == 200

    response = client.request("DELETE", f"/api/projects/trash/{doomed}", headers=person.headers)
    assert response.status_code == 200, response.text
    assert _gone(client, "moodboard", mine["id"]) and _gone(client, "moodboard", trashed["id"])
    assert _gone(client, "character", "chr1") and _gone(client, "character", "chr2")
    assert not notes.exists() and not character.exists() and not character_binned.exists() and not style.exists()
    for kind in ("moodboard", "character", "style"):
        assert not (roots[kind] / doomed).exists()
    assert all(item["id"] not in (trashed["id"], "chr2") for item in client.get("/api/trash").json()["items"])
    for kept in (keep_project, keep_global):
        assert client.get(f"/api/moodboards/{kept['id']}").status_code == 200
    assert character_kept.is_file() and style_global.is_file()
    assert PENDING not in store.read()
    # Each one's gone event goes out before projectsChanged.
    sent = [call.args[0] for call in broadcast.await_args_list]
    gone = {(m["kind"], m["id"]): i for i, m in enumerate(sent)
            if m.get("type") == "storedAssetChanged" and m.get("deleted")}
    changed = [i for i, m in enumerate(sent) if m.get("type") == "projectsChanged" and m.get("change") == "purged"]
    expected = {("moodboard", mine["id"]), ("moodboard", trashed["id"]), ("character", "chr1"),
                ("character", "chr2"), ("style", "sty1")}
    assert expected <= set(gone) and changed and max(gone[key] for key in expected) < changed[-1]


@pytest.mark.parametrize("route", ["projects", "trash"])
def test_empty_takes_the_assets_of_what_it_deleted_only(ws, person, route):
    client, store, roots, _ = ws
    a = _create(client, "A")
    b = _create(client, "B", a["workspaceRevision"])
    c = _create(client, "C", b["workspaceRevision"])
    ida, idb = a["project"]["id"], b["project"]["id"]
    in_a, in_b = _board(ida), _board(idb)
    char_a, char_b = _raw(roots["character"], ida, "ca"), _raw(roots["character"], idb, "cb")
    style_a, style_b = _raw(roots["style"], ida, "sa"), _raw(roots["style"], idb, "sb")
    _trash(client, ida, c["workspaceRevision"])
    _trash(client, idb, c["workspaceRevision"])
    # The person's list showed only A: B (trashed after it loaded) stays, with everything.
    if route == "projects":
        response = client.post("/api/projects/trash/empty", json={"ids": [ida]}, headers=person.headers)
    else:
        response = client.post("/api/trash/empty", json={"items": [{"kind": "project", "id": ida}]},
                               headers=person.headers)
    assert response.status_code == 200, response.text
    assert _gone(client, "moodboard", in_a["id"]) and not char_a.exists() and not style_a.exists()
    assert client.get(f"/api/moodboards/{in_b['id']}").status_code == 200
    assert char_b.is_file() and style_b.is_file()


def test_the_30_day_expiry_takes_the_assets(ws):
    client, store, roots, _ = ws
    old, keep, revision = _two_projects(client)
    board = _board(old)
    character, style = _raw(roots["character"], old, "c1"), _raw(roots["style"], old, "s1")
    _trash(client, old, revision)
    with store.transaction() as catalog:
        catalog["trash"][old]["deletedAt"] = (datetime.now(timezone.utc) - timedelta(days=31)).isoformat()
        store.commit(catalog)
    assert client.get(f"/api/moodboards/{board['id']}").status_code == 200
    assert client.get("/api/trash").status_code == 200  # any listing applies the expiry
    assert _gone(client, "moodboard", board["id"]) and not character.exists() and not style.exists()
    assert old not in store.read()["trash"]


def test_agents_still_cant_delete_for_good(ws):
    client, store, roots, _ = ws
    doomed, other, revision = _two_projects(client)
    board = _board(doomed)
    character = _raw(roots["character"], doomed, "c1")
    _trash(client, doomed, revision)
    for method, path in (("DELETE", f"/api/projects/trash/{doomed}"), ("POST", "/api/projects/trash/empty"),
                         ("DELETE", f"/api/trash/project/{doomed}"), ("POST", "/api/trash/empty")):
        assert client.request(method, path, headers={"X-Nebula-Agent": "Claude"}).status_code == 403
    assert client.get(f"/api/moodboards/{board['id']}").status_code == 200 and character.is_file()


def test_the_listing_says_what_goes_with_each_trashed_project(ws):
    client, store, roots, _ = ws
    doomed, other, revision = _two_projects(client)
    _board(doomed, "Tide")
    _board(doomed, "rivers")
    MoodboardStore().delete(_board(doomed, "Salt")["id"])  # trashed boards go too
    _raw(roots["character"], doomed, "c1", name="Mara")
    _raw(roots["character"], doomed, "c2", project_id=None, name="Not provably its")
    _board(other, "Elsewhere")
    deleted = _trash(client, doomed, revision)
    expected = {"moodboards": ["rivers", "Salt", "Tide"], "characters": ["Mara"], "styles": []}
    assert deleted["trashedProject"]["goesWith"] == expected
    listed = client.get("/api/projects").json()["trash"]
    assert [entry["goesWith"] for entry in listed] == [expected]
    item = next(item for item in client.get("/api/trash").json()["items"] if item["kind"] == "project")
    assert item["goesWith"] == expected


# -- what still names a deleted character ---------------------------------------------


def test_a_node_elsewhere_naming_a_purged_character_fails_clearly(ws, person):
    """A Character node in another project may point at a character filed in
    the purged one. It goes anyway (deleted for good means gone); the node's
    run says it can't be found, as for any character deleted for good."""
    from handlers.character_node import handle_character_node
    from models.graph import GraphNode

    client, store, roots, _ = ws
    doomed, other, revision = _two_projects(client)
    _raw(roots["character"], doomed, "chr1", name="Mara")
    _trash(client, doomed, revision)
    assert client.request("DELETE", f"/api/projects/trash/{doomed}", headers=person.headers).status_code == 200
    node = GraphNode(id="n1", definitionId="character", params={"character": "chr1"})
    with pytest.raises(ValueError) as refused:
        asyncio.run(handle_character_node(node, {}, {}))
    assert "not found; it may have been deleted for good" in str(refused.value)
    assert "in Recently deleted" not in str(refused.value)


# -- crash safety ----------------------------------------------------------------


def test_a_failed_commit_changes_nothing(ws, person, monkeypatch):
    client, store, roots, _ = ws
    doomed, other, revision = _two_projects(client)
    board = _board(doomed)
    character = _raw(roots["character"], doomed, "c1")
    _trash(client, doomed, revision)

    def broken(_temporary):
        raise OSError("disk full")
    real_commit = store.commit_prepared
    monkeypatch.setattr(store, "commit_prepared", broken)
    try:
        refused = client.request("DELETE", f"/api/projects/trash/{doomed}", headers=person.headers)
    except Exception:  # noqa: BLE001 - raised through the test client, or answered as an error
        refused = None
    assert refused is None or refused.status_code >= 500
    monkeypatch.setattr(store, "commit_prepared", real_commit)
    # The project is still in Recently deleted, with everything filed under it.
    assert doomed in store.read()["trash"]
    assert (roots["moodboard"] / doomed / f"{board['id']}.json").is_file() and character.is_file()


def test_a_purge_stopped_part_way_finishes_on_the_next_start(ws, person, monkeypatch, tmp_path):
    client, store, roots, _ = ws
    doomed, other, revision = _two_projects(client)
    first, second = _board(doomed, "First"), _board(doomed, "Second")
    character = _raw(roots["character"], doomed, "c1")
    _trash(client, doomed, revision)
    real_unlink = Path.unlink
    calls = {"n": 0}

    def flaky(self, *args, **kwargs):
        if self.parent.name == doomed and self.suffix == ".json":
            calls["n"] += 1
            if calls["n"] == 2:
                raise OSError("the disk went away")
        return real_unlink(self, *args, **kwargs)

    monkeypatch.setattr(Path, "unlink", flaky)
    response = client.request("DELETE", f"/api/projects/trash/{doomed}", headers=person.headers)
    monkeypatch.setattr(Path, "unlink", real_unlink)
    # The project went (its commit is the purge); one board and the character
    # are left, and the catalog says they are still to go.
    assert response.status_code == 200, response.text
    catalog = store.read()
    assert doomed not in catalog["trash"] and doomed not in catalog["projects"]
    assert catalog[PENDING] == [doomed]
    left = [b for b in (first, second) if (roots["moodboard"] / doomed / f"{b['id']}.json").exists()]
    assert len(left) == 1 and character.is_file()
    # A restart (the start-up step) finishes it.
    monkeypatch.delenv("NEBULA_NO_ASSET_REHOME", raising=False)
    asyncio.run(main_module._project_asset_purge_startup())
    assert not (roots["moodboard"] / doomed).exists() and not character.exists()
    assert PENDING not in store.read()
    assert _gone(client, "moodboard", left[0]["id"])


def _failing(*_args, **_kwargs):
    raise OSError("busy")


def test_a_purge_stopped_part_way_finishes_on_the_next_purge(ws, person, monkeypatch):
    client, store, roots, _ = ws
    a = _create(client, "A")
    b = _create(client, "B", a["workspaceRevision"])
    c = _create(client, "C", b["workspaceRevision"])
    ida, idb = a["project"]["id"], b["project"]["id"]
    in_a, in_b = _board(ida), _board(idb)
    style_a = _raw(roots["style"], ida, "sa")
    _trash(client, ida, c["workspaceRevision"])
    _trash(client, idb, c["workspaceRevision"])
    real_delete = purge.delete_store_assets
    monkeypatch.setattr(purge, "delete_store_assets", _failing)
    assert client.request("DELETE", f"/api/projects/trash/{ida}", headers=person.headers).status_code == 200
    monkeypatch.setattr(purge, "delete_store_assets", real_delete)
    assert store.read()[PENDING] == [ida] and style_a.is_file()
    assert client.request("DELETE", f"/api/projects/trash/{idb}", headers=person.headers).status_code == 200
    assert _gone(client, "moodboard", in_a["id"]) and _gone(client, "moodboard", in_b["id"]) and not style_a.exists()
    assert PENDING not in store.read()


def test_the_copy_from_before_an_update_goes_even_while_other_files_wait(ws, person, monkeypatch, tmp_path):
    from services.project_updates import ProjectUpdates

    pid = "a" * 32
    updates = ProjectUpdates(tmp_path / "updates")
    monkeypatch.setattr(main_module, "project_updates", updates)
    catalog = {"projects": {}, "trash": {}, PENDING: [pid]}
    monkeypatch.setattr(main_module.project_store, "commit", lambda _catalog: None)
    copy = updates._next_copy(pid)
    copy.parent.mkdir(parents=True)
    copy.write_text("{}")
    # Another store can't finish: the project stays listed, the copy goes now.
    monkeypatch.setattr(purge, "finish", lambda *_a, **_k: ([], {}))
    main_module._purge_noted_assets(catalog)
    assert not copy.exists() and purge.pending(catalog) == [pid]

    # A copy that can't be deleted keeps the project listed, for the next try.
    copy.write_text("{}")
    monkeypatch.setattr(purge, "finish", lambda *_a, **_k: ([pid], {}))
    with monkeypatch.context() as patch:
        patch.setattr(type(copy), "unlink", lambda *_a, **_k: (_ for _ in ()).throw(PermissionError("locked")))
        main_module._purge_noted_assets(catalog)
    assert copy.exists() and purge.pending(catalog) == [pid]
    main_module._purge_noted_assets(catalog)
    assert not copy.exists() and purge.pending(catalog) == []


def test_the_rehome_never_moves_a_pending_purge_to_global(ws, person, monkeypatch, tmp_path):
    from services.asset_project_rehome import AssetRoot, rehome_legacy_assets

    client, store, roots, _ = ws
    doomed, other, revision = _two_projects(client)
    board = _board(doomed)
    character = _raw(roots["character"], doomed, "c1")
    _trash(client, doomed, revision)
    real_delete = purge.delete_store_assets
    monkeypatch.setattr(purge, "delete_store_assets", _failing)
    client.request("DELETE", f"/api/projects/trash/{doomed}", headers=person.headers)
    monkeypatch.setattr(purge, "delete_store_assets", real_delete)
    report = rehome_legacy_assets(store.read, tmp_path / "state", roots=[
        AssetRoot("moodboard", roots["moodboard"], True), AssetRoot("character", roots["character"], True)])
    assert report["status"] == "nothing to do"
    assert (roots["moodboard"] / doomed / f"{board['id']}.json").is_file() and character.is_file()
    assert not (roots["moodboard"] / "_global" / f"{board['id']}.json").exists()


# -- guards (unit) -----------------------------------------------------------------


@pytest.mark.parametrize("kind", ["moodboard", "character", "style"])
def test_never_deletes_what_a_project_the_catalog_still_has_holds(tmp_path, kind):
    roots = {k: tmp_path / k for k in ("moodboard", "character", "style")}
    store = next(s for s in _stores(roots) if s.kind == kind)
    pid = "a" * 32
    asset = _raw(roots[kind], pid, "x1")
    with pytest.raises(ValueError):
        purge.delete_store_assets(store, pid, keep={pid})
    assert asset.is_file()
    # finish() drops a listed id the catalog has again, without deleting.
    catalog = {"projects": {pid: {}}, "trash": {}, PENDING: [pid]}
    done, removed = purge.finish(catalog, state_dir=tmp_path, stores=_stores(roots))
    assert done == [pid] and not any(removed.values()) and asset.is_file()


def test_side_files_stay_while_another_copy_of_the_board_lives(tmp_path):
    roots = {k: tmp_path / k for k in ("moodboard", "character", "style")}
    boards = roots["moodboard"]
    pid = "b" * 32
    _raw(boards, pid, "shared")
    _raw(boards, "_global", "shared", project_id=None)  # a re-home collision left a copy
    _raw(boards, pid, "alone")
    shared_notes, alone_notes = _notes(boards, "shared"), _notes(boards, "alone")
    removed = purge.delete_store_assets(_stores(roots)[0], pid, keep=set())
    assert sorted(item["id"] for item in removed) == ["alone", "shared"]
    assert shared_notes.exists() and not alone_notes.exists()
    assert (boards / "_global" / "shared.json").is_file()


@pytest.mark.parametrize("kind", ["moodboard", "character", "style"])
def test_an_asset_that_names_another_project_is_left(tmp_path, kind):
    roots = {k: tmp_path / k for k in ("moodboard", "character", "style")}
    store = next(s for s in _stores(roots) if s.kind == kind)
    pid = "c" * 32
    stray = _raw(roots[kind], pid, "stray", project_id=None)
    (roots[kind] / pid / "broken.json").write_text("{not json")
    mine = _raw(roots[kind], pid, "mine")
    assert [item["id"] for item in purge.delete_store_assets(store, pid, keep=set())] == ["mine"]
    assert stray.is_file() and (roots[kind] / pid / "broken.json").is_file() and not mine.exists()


@pytest.mark.parametrize("kind", ["moodboard", "character", "style"])
def test_only_the_projects_own_trashed_assets_go(tmp_path, kind):
    roots = {k: tmp_path / k for k in ("moodboard", "character", "style")}
    store = next(s for s in _stores(roots) if s.kind == kind)
    pid, other = "d" * 32, "e" * 32
    for asset_id, project_id in (("mine", pid), ("theirs", other), ("global", None)):
        _raw_trashed(roots[kind], asset_id, project_id)
    assert [item["id"] for item in purge.delete_store_assets(store, pid, keep={other})] == ["mine"]
    trash = roots[kind] / ".trash"
    assert not (trash / "mine.json").exists() and not (trash / "mine.trash.json").exists()
    for kept in ("theirs", "global"):
        assert (trash / f"{kept}.json").is_file() and (trash / f"{kept}.trash.json").is_file()


def test_names_lists_only_what_would_go(tmp_path):
    roots = {k: tmp_path / k for k in ("moodboard", "character", "style")}
    pid = "f" * 32
    _raw(roots["moodboard"], pid, "b1", name="Tide")
    _raw_trashed(roots["moodboard"], "b2", pid, name="Rivers")
    _raw(roots["moodboard"], pid, "b3", project_id=None, name="Stray")
    _raw(roots["style"], pid, "s1", name="Dusk")
    _raw_trashed(roots["character"], "c9", "0" * 32, name="Elsewhere")
    assert purge.names(pid, state_dir=tmp_path, stores=_stores(roots)) == {"moodboards": ["Rivers", "Tide"], "characters": [], "styles": ["Dusk"]}
    assert purge.names("not-an-id", state_dir=tmp_path, stores=_stores(roots)) == {"moodboards": [], "characters": [], "styles": []}


# -- which stores are the catalog's ------------------------------------------------


def test_the_desktop_layout_counts_as_paired(tmp_path):
    data = tmp_path / "Nebula"
    assert purge.roots_paired(data / "state", data / "characters", explicit=True)
    assert purge.roots_paired(tmp_path / ".nebula", tmp_path / ".nebula" / "presets")
    assert not purge.roots_paired(tmp_path / "x", tmp_path / ".nebula" / "moodboards")
    assert not purge.roots_paired(data / "other", data / "moodboards", explicit=True)
    # Side by side counts only for a root set explicitly (the desktop app's).
    assert not purge.roots_paired(data / "state", data / "characters")


def _clear_root_env(monkeypatch):
    for env in purge.ROOT_ENV.values():
        monkeypatch.delenv(env, raising=False)


def test_a_catalog_at_nebula_state_with_default_roots_deletes_nothing(tmp_path, monkeypatch):
    """A half-isolated backend whose NEBULA_STATE_DIR is ``~/.nebula/state``
    (a copied catalog) and whose stores are the person's defaults: the
    desktop allowance doesn't apply, so nothing in the real stores goes."""
    home = tmp_path / "home"
    monkeypatch.setenv("HOME", str(home))
    _clear_root_env(monkeypatch)
    stores = purge.default_stores()
    assert [store.root for store in stores] == [home / ".nebula" / k for k in ("moodboards", "characters", "presets")]
    assert not any(store.explicit for store in stores)
    pid = "e1" * 16
    real = [_raw(store.root, pid, f"{store.kind}-real") for store in stores]
    binned = _raw_trashed(stores[0].root, "b-binned", pid)
    state = home / ".nebula" / "state"
    assert purge.paired_stores(state)[0] == []
    assert purge.names(pid, state_dir=state) == {"moodboards": [], "characters": [], "styles": []}
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=state)
    assert done == [] and not any(removed.values())
    assert all(path.is_file() for path in real) and binned.is_file()


def test_the_desktop_layout_with_its_roots_set_still_purges(tmp_path, monkeypatch):
    data = tmp_path / "Nebula"
    for kind, folder in (("moodboard", "moodboards"), ("character", "characters"), ("style", "presets")):
        monkeypatch.setenv(purge.ROOT_ENV[kind], str(data / folder))
    stores = purge.default_stores()
    assert all(store.explicit for store in stores)
    pid = "e2" * 16
    files = [_raw(store.root, pid, f"{store.kind}-x") for store in stores]
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=data / "state")
    assert done == [pid] and sorted(len(items) for items in removed.values()) == [1, 1, 1]
    assert not any(path.exists() for path in files)


def test_a_store_folder_linked_on_its_own_keeps_its_files_and_the_id_listed(tmp_path, monkeypatch, caplog):
    """``~/.nebula/moodboards`` as a link to another disk is followed to its
    real folder, which isn't beside the catalog: nothing in it goes, the id
    stays listed, the re-home doesn't move the files to Global, and the
    count is logged once per start."""
    from services.asset_project_rehome import AssetRoot, rehome_legacy_assets

    state = tmp_path / ".nebula"
    elsewhere = tmp_path / "other-disk" / "boards"
    elsewhere.mkdir(parents=True)
    state.mkdir()
    (state / "moodboards").symlink_to(elsewhere, target_is_directory=True)
    roots = {"moodboard": state / "moodboards", "character": state / "characters", "style": state / "presets"}
    pid = "e3" * 16
    board = _raw(elsewhere, pid, "b1", name="Linked")
    binned = _raw_trashed(elsewhere, "b2", pid)
    assert not purge.roots_paired(state, roots["moodboard"])
    assert purge.names(pid, state_dir=state, stores=_stores(roots))["moodboards"] == []
    catalog = {"projects": {}, "trash": {}, PENDING: [pid]}
    with caplog.at_level("WARNING", logger="services.project_asset_purge"):
        for _start_and_listing in range(2):
            done, removed = purge.finish(catalog, state_dir=state, stores=_stores(roots))
            assert done == [] and not any(removed.values())
    assert board.is_file() and binned.is_file() and purge.pending(catalog) == [pid]
    lines = [r.getMessage() for r in caplog.records if "isn't beside" in r.getMessage()]
    assert len(lines) == 1 and "moodboards" in lines[0] and pid not in lines[0]
    report = rehome_legacy_assets(lambda: catalog, state, roots=[AssetRoot("moodboard", roots["moodboard"], True)])
    assert report["status"] == "nothing to do"
    assert board.is_file() and not (elsewhere / "_global").exists()


def test_pairing_compares_real_folders(tmp_path):
    """A catalog reached through a symlinked ``~/.nebula`` pairs with the
    stores named by the real path, and a ``..`` in a root is normalised."""
    real = tmp_path / "real" / ".nebula"
    (real / "x").mkdir(parents=True)
    linked = tmp_path / "linkhome"
    linked.mkdir()
    (linked / ".nebula").symlink_to(real, target_is_directory=True)
    assert purge.roots_paired(linked / ".nebula", real / "moodboards")
    assert purge.roots_paired(real, linked / ".nebula" / "moodboards")
    assert purge.roots_paired(real, real / "x" / ".." / "moodboards")
    assert not purge.roots_paired(real, real / "x" / "moodboards")


def test_a_symlink_loop_leaves_the_store_unpaired_and_the_routes_up(ws, person, monkeypatch, tmp_path, caplog):
    client, store, roots, _ = ws
    loop = tmp_path / "loop"
    loop.symlink_to(loop)
    with caplog.at_level("WARNING", logger="services.project_asset_purge"):
        assert not purge.roots_paired(tmp_path, loop / "moodboards")
        assert not purge.roots_paired(loop, tmp_path / "moodboards")
    lines = [r.getMessage() for r in caplog.records if "can't be resolved" in r.getMessage()]
    assert len(lines) == 1 and "loop" not in lines[0]
    # A store root inside the loop: listings and Delete forever still answer.
    monkeypatch.setenv("NEBULA_MOODBOARD_ROOT", str(loop / "moodboards"))
    pid = "e4" * 16
    with store.transaction() as catalog:
        catalog.setdefault("trash", {})[pid] = _trashed_entry(pid, datetime.now(timezone.utc).isoformat())
        store.commit(catalog)
    character = _raw(roots["character"], pid, "c1", name="Kept going")
    listed = client.get("/api/projects")
    assert listed.status_code == 200, listed.text
    assert listed.json()["trash"][0]["goesWith"]["characters"] == ["Kept going"]
    assert client.get("/api/trash").status_code == 200
    assert client.get("/api/trash", params={"kind": "project"}).status_code == 200
    purged = client.request("DELETE", f"/api/projects/trash/{pid}", headers=person.headers)
    assert purged.status_code == 200, purged.text
    # The paired stores' files went; the unresolvable one keeps the id listed.
    assert not character.exists() and store.read()[PENDING] == [pid]


def test_an_asset_changed_before_its_lock_is_left(tmp_path):
    """Read again under the asset's lock: a write that landed after the
    folder was listed and no longer names the project keeps the asset. (A
    move to Global holds the same lock and writes ``_global/<id>.json``
    before it unlinks the old file, so the purge either finds the file still
    the project's or doesn't find it: moodboard_store.move, character_store.move.)"""
    from contextlib import contextmanager

    roots = {k: tmp_path / k for k in ("moodboard", "character", "style")}
    pid = "9" * 32
    path = _raw(roots["character"], pid, "moving")

    @contextmanager
    def moved_meanwhile(_asset_id):
        path.write_text(json.dumps({"id": "moving", "name": "moving", "projectId": None}))
        yield

    store = purge.AssetStore("character", roots["character"], (), moved_meanwhile)
    assert purge.delete_store_assets(store, pid, keep=set()) == []
    assert path.is_file()


# -- an id the catalog doesn't know is the re-home's, never deleted -----------------


def test_a_desktop_migration_with_a_new_catalog_moves_to_global_and_deletes_nothing(tmp_path, monkeypatch):
    """The desktop migration copies the stores but not ``projects/``. First
    start: no catalog; the open canvas becomes "Recovered canvas". Second
    start: every asset filed under a project of the old catalog goes to
    Global with a backup, as on main. Nothing is deleted."""
    from types import SimpleNamespace

    from services import project_store as project_store_module

    data = tmp_path / "Nebula"
    roots = {"moodboard": data / "moodboards", "character": data / "characters", "style": data / "presets"}
    for kind, env in (("moodboard", "NEBULA_MOODBOARD_ROOT"), ("character", "NEBULA_CHARACTER_ROOT"),
                      ("style", "NEBULA_PRESET_ROOT")):
        monkeypatch.setenv(env, str(roots[kind]))
    monkeypatch.delenv("NEBULA_NO_ASSET_REHOME", raising=False)
    store = ProjectStore(data / "state" / "projects")
    monkeypatch.setattr(main_module, "project_store", store)
    monkeypatch.setattr(main_module, "_STATE_DIR", data / "state")
    old = "7" * 32
    copied = {kind: _raw(root, old, f"{kind}-mine", name=f"Mine {kind}") for kind, root in roots.items()}
    notes = _notes(roots["moodboard"], "moodboard-mine")
    # First start: no catalog yet, and the open canvas isn't a project yet.
    monkeypatch.setattr(main_module, "cli_graph", SimpleNamespace(nodes={"n1": {"id": "n1"}}))
    asyncio.run(main_module._project_asset_purge_startup())
    asyncio.run(main_module._asset_project_rehome_startup())
    assert all(path.is_file() for path in copied.values())
    # The first listing files the canvas as "Recovered canvas".
    with store.transaction() as catalog:
        recovered = project_store_module.make_project("Recovered canvas")
        catalog["projects"][recovered["id"]] = recovered
        catalog["activeProjectId"] = recovered["id"]
        store.commit(catalog)
    # Second start.
    monkeypatch.setattr(main_module, "cli_graph", SimpleNamespace(nodes={}))
    asyncio.run(main_module._project_asset_purge_startup())
    asyncio.run(main_module._asset_project_rehome_startup())
    for kind, root in roots.items():
        assert (root / "_global" / f"{kind}-mine.json").is_file(), kind
        assert not copied[kind].exists()
        backup_kind = "preset" if kind == "style" else kind  # the re-home's kind names
        assert list((data / f"{backup_kind}-backups").rglob(f"{kind}-mine.json")), kind
    assert notes.is_file()
    assert PENDING not in store.read()


def test_the_startup_never_deletes_what_an_unknown_project_holds(ws, monkeypatch):
    """Absent from the catalog is no proof: only ids on the catalog's own
    list are purged (the startup replay finishes those and nothing else)."""
    client, store, roots, _ = ws
    keep, other, _revision = _two_projects(client)
    unknown = "8" * 32
    left = {kind: _raw(root, unknown, f"{kind}-x") for kind, root in roots.items()}
    binned = _raw_trashed(roots["character"], "c-binned", unknown)
    monkeypatch.delenv("NEBULA_NO_ASSET_REHOME", raising=False)
    asyncio.run(main_module._project_asset_purge_startup())
    assert all(path.is_file() for path in left.values()) and binned.is_file()


# -- only the stores beside the catalog ------------------------------------------------


def _trashed_entry(pid: str, deleted_at: str) -> dict:
    from services.project_store import make_project

    return {**make_project(pid[:2]), "id": pid, "deletedAt": deleted_at}


def _half_isolated(tmp_path, monkeypatch):
    """A backend on a copy of the person's catalog (its own state folder)
    whose store roots are still the person's defaults (HOME left real)."""
    real = tmp_path / "realhome"
    monkeypatch.setenv("HOME", str(real))
    for env in ("NEBULA_MOODBOARD_ROOT", "NEBULA_CHARACTER_ROOT", "NEBULA_PRESET_ROOT"):
        monkeypatch.delenv(env, raising=False)
    roots = {"moodboard": real / ".nebula" / "moodboards", "character": real / ".nebula" / "characters",
             "style": real / ".nebula" / "presets"}
    assert [s.root for s in purge.default_stores()] == list(roots.values())
    store = ProjectStore(tmp_path / "copy" / "state" / "projects")
    monkeypatch.setattr(main_module, "project_store", store)
    return store, roots


def test_a_copied_catalog_with_default_roots_never_deletes_the_real_stores(ws, monkeypatch, tmp_path, caplog):
    client, _store, _roots, _ = ws
    store, roots = _half_isolated(tmp_path, monkeypatch)
    expired, shown = "a1" * 16, "b2" * 16
    real = {}
    for kind, root in roots.items():
        for pid in (expired, shown):
            real[(kind, pid)] = _raw(root, pid, f"{kind}-{pid[:2]}")
        real[(kind, "binned")] = _raw_trashed(root, f"{kind}-binned", expired)
    long_ago = (datetime.now(timezone.utc) - timedelta(days=40)).isoformat()
    recent = datetime.now(timezone.utc).isoformat()
    with store.transaction() as catalog:
        for pid, when in ((expired, long_ago), (shown, recent)):
            catalog.setdefault("trash", {})[pid] = _trashed_entry(pid, when)
        store.commit(catalog)
    with caplog.at_level("WARNING", logger="services.project_asset_purge"):
        listed = client.get("/api/projects")
        assert listed.status_code == 200, listed.text
        assert client.get("/api/trash").status_code == 200
    # The expiry ran, and the real stores are untouched.
    assert all(path.is_file() for path in real.values())
    catalog = store.read()
    assert expired not in catalog["trash"] and catalog[PENDING] == [expired]
    # Nothing promised: the line can only name what would go.
    entry = next(entry for entry in listed.json()["trash"] if entry["id"] == shown)
    assert entry["goesWith"] == {"moodboards": [], "characters": [], "styles": []}
    # Logged once per start, a count and no names.
    lines = [r.getMessage() for r in caplog.records if "isn't beside" in r.getMessage()]
    assert len(lines) == 1 and lines[0].startswith("1 project(s)") and "a1" not in lines[0]
    # The re-home still sees the listed id: it never moves those to Global.
    from services.asset_project_rehome import AssetRoot, rehome_legacy_assets
    report = rehome_legacy_assets(store.read, tmp_path / "copy" / "state",
                                  roots=[AssetRoot("moodboard", roots["moodboard"], True)])
    assert report["status"] == "nothing to do"
    assert real[("moodboard", expired)].is_file()


def test_delete_forever_in_a_copied_catalog_leaves_the_real_stores(ws, person, monkeypatch, tmp_path):
    client, _store, _roots, _ = ws
    store, roots = _half_isolated(tmp_path, monkeypatch)
    pid = "c3" * 16
    when = datetime.now(timezone.utc).isoformat()
    with store.transaction() as catalog:
        catalog.setdefault("trash", {})[pid] = _trashed_entry(pid, when)
        store.commit(catalog)
    board = _raw(roots["moodboard"], pid, "b1")
    assert client.request("DELETE", f"/api/projects/trash/{pid}", headers=person.headers).status_code == 200
    assert board.is_file() and store.read()[PENDING] == [pid]


def test_a_store_not_beside_the_catalog_keeps_the_id_listed(tmp_path):
    state = tmp_path / ".nebula"
    pid = "d4" * 16
    roots = {k: state / k for k in ("moodboard", "character", "style")}
    stores = _stores(roots)
    elsewhere = tmp_path / "other" / "characters"
    stores[1] = purge.AssetStore("character", elsewhere)
    mine = _raw(roots["moodboard"], pid, "b1")
    theirs = _raw(elsewhere, pid, "c1")
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=state, stores=stores)
    assert done == [] and [item["id"] for item in removed["moodboard"]] == ["b1"]
    assert not mine.exists() and theirs.is_file()
    # With every store beside it, the same id is done.
    stores[1] = purge.AssetStore("character", roots["character"])
    assert purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=state, stores=stores)[0] == [pid]


def _real_nebula(home: Path, pid: str) -> tuple[ProjectStore, dict[str, Path]]:
    """The person's own ``~/.nebula`` (under ``home``): its catalog has P open,
    and P's board is live, in Recently deleted, and has Updates."""
    from services.project_store import make_project

    real = home / ".nebula"
    store = ProjectStore(real / "projects")
    with store.transaction() as catalog:
        catalog["projects"][pid] = {**make_project("Real"), "id": pid}
        store.commit(catalog)
    boards = real / "moodboards"
    record = _raw_trashed(boards, "b-binned", pid, name="Real trashed")
    files = {"live": _raw(boards, pid, "b-live", name="Real board"), "record": record,
             "trashed": record.with_name("b-binned.json"), "notes": _notes(boards, "b-live")}
    return store, files


def _copy_with_linked_store(tmp_path, monkeypatch, pid, deleted_at):
    """S1: an isolated backend (temp HOME) on a copied catalog in which P is
    in Recently deleted, whose ``.nebula/moodboards`` links to the person's
    real store (to reuse their boards). Returns (copy store, real files, iso
    ``.nebula``)."""
    real_store, files = _real_nebula(tmp_path / "realhome", pid)
    iso = tmp_path / "isohome"
    monkeypatch.setenv("HOME", str(iso))
    _clear_root_env(monkeypatch)
    (iso / ".nebula").mkdir(parents=True)
    (iso / ".nebula" / "moodboards").symlink_to(files["live"].parent.parent, target_is_directory=True)
    copy = ProjectStore(iso / ".nebula" / "projects")
    with copy.transaction() as catalog:
        catalog.update({key: value for key, value in real_store.read().items() if key in ("projects",)})
        entry = catalog["projects"].pop(pid)
        catalog.setdefault("trash", {})[pid] = {**entry, "deletedAt": deleted_at}
        copy.commit(catalog)
    monkeypatch.setattr(main_module, "project_store", copy)
    monkeypatch.setattr(main_module, "_STATE_DIR", iso / ".nebula")
    assert [store.root for store in purge.default_stores()][0] == iso / ".nebula" / "moodboards"
    return copy, files, iso / ".nebula"


@pytest.mark.parametrize("how", ["delete forever", "expiry on a listing"])
def test_a_copy_whose_store_links_to_the_real_one_deletes_nothing_real(ws, person, monkeypatch, tmp_path, how):
    client, _store, _roots, _ = ws
    pid = "f1" * 16
    long_ago = (datetime.now(timezone.utc) - timedelta(days=40)).isoformat()
    copy, files, iso = _copy_with_linked_store(
        tmp_path, monkeypatch, pid, long_ago if how == "expiry on a listing" else datetime.now(timezone.utc).isoformat())
    assert purge.names(pid, state_dir=iso)["moodboards"] == []
    trashed = client.get("/api/trash").json()["items"]
    if how == "delete forever":
        entry = next(item for item in client.get("/api/projects").json()["trash"] if item["id"] == pid)
        assert entry["goesWith"] == {"moodboards": [], "characters": [], "styles": []}
        assert client.request("DELETE", f"/api/projects/trash/{pid}", headers=person.headers).status_code == 200
    else:
        assert client.get("/api/projects").status_code == 200
    # The real board seen through the link is listed, but never as going with P.
    board = next(item for item in trashed if item.get("id") == "b-binned")
    assert "goesWithProject" not in board
    assert all(path.is_file() for path in files.values())
    assert pid not in (copy.read().get("trash") or {}) and copy.read()[PENDING] == [pid]
    monkeypatch.delenv("NEBULA_NO_ASSET_REHOME", raising=False)
    asyncio.run(main_module._asset_project_rehome_startup())
    assert all(path.is_file() for path in files.values())


def test_a_copy_never_moves_the_real_board_to_global(ws, person, monkeypatch, tmp_path):
    """No Global fallback: after Delete forever in the copy and its full
    start (the replay, then the re-home), the real board is still in the
    real ``<root>/P`` and no backup folder appears in the real tree."""
    client, _store, _roots, _ = ws
    pid = "f2" * 16
    copy, files, _iso = _copy_with_linked_store(tmp_path, monkeypatch, pid, datetime.now(timezone.utc).isoformat())
    assert client.request("DELETE", f"/api/projects/trash/{pid}", headers=person.headers).status_code == 200
    monkeypatch.delenv("NEBULA_NO_ASSET_REHOME", raising=False)
    asyncio.run(main_module._project_asset_purge_startup())
    asyncio.run(main_module._asset_project_rehome_startup())
    real = tmp_path / "realhome" / ".nebula"
    assert (real / "moodboards" / pid / "b-live.json").is_file() and all(path.is_file() for path in files.values())
    assert not (real / "moodboards" / "_global").exists()
    assert not list(tmp_path.joinpath("realhome").rglob("*-backups"))
    assert copy.read()[PENDING] == [pid]


def test_a_desktop_copy_whose_root_links_to_the_real_store_is_unpaired(tmp_path, monkeypatch):
    """S2: the desktop layout on a copied data folder whose explicit
    moodboard root links to the person's real store."""
    pid = "f3" * 16
    real_data = tmp_path / "Nebula"
    real_store = ProjectStore(real_data / "state" / "projects")
    with real_store.transaction() as catalog:
        real_store.commit(catalog)
    board = _raw(real_data / "moodboards", pid, "b-real")
    copy = tmp_path / "copy" / "Nebula"
    copy.mkdir(parents=True)
    (copy / "moodboards").symlink_to(real_data / "moodboards", target_is_directory=True)
    for kind, folder in (("moodboard", "moodboards"), ("character", "characters"), ("style", "presets")):
        monkeypatch.setenv(purge.ROOT_ENV[kind], str(copy / folder))
    assert not purge.roots_paired(copy / "state", copy / "moodboards", explicit=True)
    paired, unpaired = purge.paired_stores(copy / "state")
    assert [store.kind for store in unpaired] == ["moodboard"]
    catalog = {"projects": {}, "trash": {}, PENDING: [pid]}
    assert purge.finish(catalog, state_dir=copy / "state")[0] == [] and board.is_file()


@pytest.mark.parametrize("layout", ["~/.nebula", "desktop data folder"])
def test_linking_the_whole_folder_still_purges(tmp_path, layout):
    """``~/.nebula`` (or the desktop app's data folder) linked to another
    disk: the catalog and the stores are followed to the same place."""
    disk = tmp_path / "disk" / "nebula"
    linked = tmp_path / "home" / (".nebula" if layout == "~/.nebula" else "Nebula")
    state_rel = Path() if layout == "~/.nebula" else Path("state")
    store = ProjectStore(disk / state_rel / "projects")
    with store.transaction() as catalog:
        store.commit(catalog)
    linked.parent.mkdir(parents=True)
    linked.symlink_to(disk, target_is_directory=True)
    pid = "f4" * 16
    files = [_raw(disk / folder, pid, f"{folder}-x") for folder in ("moodboards", "characters", "presets")]
    explicit = layout != "~/.nebula"
    stores = [purge.AssetStore(kind, linked / folder, explicit=explicit)
              for kind, folder in (("moodboard", "moodboards"), ("character", "characters"), ("style", "presets"))]
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=linked / state_rel,
                                 stores=stores)
    assert done == [pid] and sorted(len(items) for items in removed.values()) == [1, 1, 1]
    assert not any(path.exists() for path in files)


def test_a_link_whose_real_folder_is_beside_the_catalog_still_purges(tmp_path):
    """Pairing is by real location, not "is it a link": a store folder linked
    to another folder inside ``~/.nebula``, and a catalog whose own
    ``projects`` folder is a link, both still pair."""
    state = tmp_path / ".nebula"
    synced = tmp_path / "synced" / "projects"
    store = ProjectStore(synced)
    with store.transaction() as catalog:
        store.commit(catalog)
    state.mkdir()
    (state / "projects").symlink_to(synced, target_is_directory=True)
    (state / "moodboards").symlink_to(state / "moodboards-v2", target_is_directory=True)
    (state / "moodboards-v2").mkdir()
    roots = {"moodboard": state / "moodboards", "character": state / "characters", "style": state / "presets"}
    pid = "f0" * 16
    board = _raw(state / "moodboards-v2", pid, "b1")
    character = _raw(roots["character"], pid, "c1")
    assert all(purge.roots_paired(state, root) for root in roots.values())
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=state, stores=_stores(roots))
    assert done == [pid] and not board.exists() and not character.exists()


def test_a_store_linked_to_nothing_keeps_the_id_and_never_reaches_global(tmp_path):
    """A store folder linked to a disk that isn't mounted is unpaired
    (the id stays listed); once the disk is back, the store is still
    linked on its own, so the boards are neither deleted nor moved to Global."""
    from services.asset_project_rehome import AssetRoot, rehome_legacy_assets

    state = tmp_path / ".nebula"
    state.mkdir()
    disk = tmp_path / "Volumes" / "Boards"
    (state / "moodboards").symlink_to(disk, target_is_directory=True)
    roots = {"moodboard": state / "moodboards", "character": state / "characters", "style": state / "presets"}
    pid = "f5" * 16
    assert not purge.roots_paired(state, roots["moodboard"])
    catalog = {"projects": {}, "trash": {}, PENDING: [pid]}
    assert purge.finish(catalog, state_dir=state, stores=_stores(roots))[0] == []
    board = _raw(disk, pid, "b-back")  # the disk is mounted again
    assert purge.finish(catalog, state_dir=state, stores=_stores(roots))[0] == [] and board.is_file()
    report = rehome_legacy_assets(lambda: catalog, state, roots=[AssetRoot("moodboard", roots["moodboard"], True)])
    assert report["status"] == "nothing to do" and board.is_file() and not (disk / "_global").exists()


def test_a_loop_at_the_store_root_is_unpaired_without_resolving(ws, person, monkeypatch, tmp_path):
    """A store root that is a link to itself is unpaired before anything is
    resolved (no reliance on how a Python version reports a loop), and the
    routes still answer."""
    client, store, roots, _ = ws
    loop = tmp_path / "loopboards"
    loop.symlink_to(loop)

    def no_resolve(self, strict=False):
        raise AssertionError("resolved")

    with monkeypatch.context() as patched:
        patched.setattr(Path, "resolve", no_resolve)
        assert not purge.roots_paired(tmp_path, loop)
    monkeypatch.setenv("NEBULA_MOODBOARD_ROOT", str(loop))
    pid = "f6" * 16
    with store.transaction() as catalog:
        catalog.setdefault("trash", {})[pid] = _trashed_entry(pid, datetime.now(timezone.utc).isoformat())
        store.commit(catalog)
    assert client.get("/api/projects").status_code == 200
    assert client.get("/api/trash").status_code == 200
    assert client.request("DELETE", f"/api/projects/trash/{pid}", headers=person.headers).status_code == 200
    assert store.read()[PENDING] == [pid]


def test_a_folder_beside_another_catalog_is_never_paired(tmp_path, monkeypatch):
    """``NEBULA_STATE_DIR=~/.nebula/state`` (a copied catalog) with all
    three roots set to their ``~/.nebula`` defaults, while the real
    ``~/.nebula/projects/catalog.json`` is there: unpaired. And the mirror, a
    copy at ``<data>/projects`` beside the real ``<data>/state/projects``."""
    home = tmp_path / "home"
    nebula = home / ".nebula"
    real_store = ProjectStore(nebula / "projects")
    with real_store.transaction() as catalog:
        real_store.commit(catalog)
    for kind, folder in (("moodboard", "moodboards"), ("character", "characters"), ("style", "presets")):
        monkeypatch.setenv(purge.ROOT_ENV[kind], str(nebula / folder))
    pid = "f7" * 16
    files = [_raw(store.root, pid, f"{store.kind}-real") for store in purge.default_stores()]
    assert all(store.explicit for store in purge.default_stores())
    assert purge.paired_stores(nebula / "state")[0] == []
    assert purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=nebula / "state")[0] == []
    assert all(path.is_file() for path in files)
    # The mirror.
    data = tmp_path / "Nebula"
    desktop = ProjectStore(data / "state" / "projects")
    with desktop.transaction() as catalog:
        desktop.commit(catalog)
    board = _raw(data / "moodboards", pid, "b-desktop")
    store = purge.AssetStore("moodboard", data / "moodboards", explicit=True)
    assert not purge.roots_paired(data, store.root, explicit=True) and not purge.roots_paired(data, store.root)
    assert purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=data, stores=[store])[0] == []
    assert board.is_file()
    # The catalog's own folder is never "another catalog".
    assert purge.roots_paired(data / "state", store.root, explicit=True)


def test_a_linked_trash_or_side_folder_inside_a_paired_store_is_never_followed(tmp_path):
    """A paired store whose ``.trash`` and ``.notes`` link to another
    store's: nothing in either goes."""
    from services.moodboard_store import BOARD_SIDE_FOLDERS

    state = tmp_path / ".nebula"
    root = state / "moodboards"
    other = tmp_path / "other" / "moodboards"
    pid = "f8" * 16
    mine = _raw(root, pid, "b-live")
    record = _raw_trashed(other, "b-binned", pid, name="Other trashed")
    notes = _notes(other, "b-live")
    (root / ".trash").symlink_to(other / ".trash", target_is_directory=True)
    (root / ".notes").symlink_to(other / ".notes", target_is_directory=True)
    store = purge.AssetStore("moodboard", root, BOARD_SIDE_FOLDERS)
    assert purge.names(pid, state_dir=state, stores=[store])["moodboards"] == ["b-live"]
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [pid]}, state_dir=state, stores=[store])
    # Its own live board goes; the id stays listed (a link was passed over).
    assert done == [] and [item["id"] for item in removed["moodboard"]] == ["b-live"]
    assert not mine.exists()
    assert record.is_file() and (other / ".trash" / "b-binned.json").is_file() and notes.is_file()


# -- Surviving mutants, pinned -------------------------------------------


def test_a_listed_id_back_in_recently_deleted_is_done_and_deletes_nothing(tmp_path):
    """Recovered with its old id, then sitting in Recently deleted: its files
    are its own again."""
    state = tmp_path / ".nebula"
    roots = {k: state / k for k in ("moodboard", "character", "style")}
    pid = "f9" * 16
    board = _raw(roots["moodboard"], pid, "b1")
    binned = _raw_trashed(roots["moodboard"], "b2", pid)
    catalog = {"projects": {}, "trash": {pid: _trashed_entry(pid, "2026-11-01T00:00:00+00:00")}, PENDING: [pid]}
    done, removed = purge.finish(catalog, state_dir=state, stores=_stores(roots))
    assert done == [pid] and not any(removed.values())
    assert board.is_file() and binned.is_file()


def test_an_unfinished_id_stays_listed_after_the_others_clear(ws, monkeypatch):
    """Two listed ids, one that can't finish yet: the second commit keeps it."""
    from contextlib import contextmanager

    _client, store, roots, _ = ws
    failing, fine = "fa" * 16, "fb" * 16
    stuck = _raw(roots["character"], failing, "c-stuck")
    gone = _raw(roots["character"], fine, "c-gone")

    @contextmanager
    def disk_error(asset_id):
        if asset_id == "c-stuck":
            raise PermissionError("read-only")
        yield

    stores = _stores(roots)
    stores[1] = purge.AssetStore("character", roots["character"], (), disk_error)
    monkeypatch.setattr(purge, "default_stores", lambda: stores)
    with store.transaction() as catalog:
        catalog[PENDING] = [failing, fine]
        store.commit(catalog)
        removed = main_module._purge_noted_assets(catalog)
    assert [item["id"] for item in removed["character"]] == ["c-gone"]
    assert store.read()[PENDING] == [failing]
    assert stuck.is_file() and not gone.exists()


def test_only_the_kind_whose_root_is_set_pairs_side_by_side(tmp_path, monkeypatch):
    """``NEBULA_MOODBOARD_ROOT`` alone, with the catalog at ``~/.nebula/state``:
    moodboards pair (the desktop allowance), the default characters and
    presets don't."""
    home = tmp_path / "home"
    monkeypatch.setenv("HOME", str(home))
    _clear_root_env(monkeypatch)
    monkeypatch.setenv("NEBULA_MOODBOARD_ROOT", str(home / ".nebula" / "moodboards"))
    paired, unpaired = purge.paired_stores(home / ".nebula" / "state")
    assert [store.kind for store in paired] == ["moodboard"]
    assert [store.kind for store in unpaired] == ["character", "style"]


def test_a_trashed_assets_file_goes_before_its_record(tmp_path, monkeypatch):
    """The crash rule: a record without its file is ignored by the trash; a
    file without its record would show up nowhere."""
    root = tmp_path / "moodboard"
    pid = "fc" * 16
    _raw_trashed(root, "b1", pid)
    order: list[str] = []
    unlink = Path.unlink

    def recorded(self, missing_ok=False):
        order.append(self.name)
        return unlink(self, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", recorded)
    purge.delete_store_assets(purge.AssetStore("moodboard", root), pid, keep=set())
    assert order == ["b1.json", "b1.trash.json"]


def test_the_trash_listing_flags_only_what_goes_with_its_project(ws):
    """``goesWithProject`` (the CLI's "removed for good with its project"):
    deleted from its project's own folder, in a store beside the catalog."""
    client, _store, roots, _ = ws
    pid = "fd" * 16
    _raw_trashed(roots["moodboard"], "b-mine", pid)
    _raw_trashed(roots["moodboard"], "b-global", None)
    odd = _raw_trashed(roots["character"], "c-odd", pid)
    odd.write_text(json.dumps({**json.loads(odd.read_text()), "scopeDir": "_global"}))
    items = {item["id"]: item for item in client.get("/api/trash").json()["items"]}
    assert items["b-mine"].get("goesWithProject") is True
    assert "goesWithProject" not in items["b-global"] and "goesWithProject" not in items["c-odd"]


# -- the trash pass, under the lock -------------------------------------------------


def test_a_trash_record_replaced_before_its_lock_is_left(tmp_path):
    """Restored, then deleted again from Global, between the listing and the
    lock: the record no longer names the project, so the Global copy stays."""
    from contextlib import contextmanager

    root = tmp_path / "character"
    pid = "e5" * 16
    record = _raw_trashed(root, "c1", pid)

    @contextmanager
    def replaced_meanwhile(_asset_id):
        record.write_text(json.dumps({"id": "c1", "name": "c1", "projectId": None, "scopeDir": "_global"}))
        yield

    store = purge.AssetStore("character", root, (), replaced_meanwhile)
    assert purge.delete_store_assets(store, pid, keep=set()) == []
    assert record.is_file() and (root / ".trash" / "c1.json").is_file()


def test_a_board_trashed_or_restored_between_passes_still_goes(tmp_path):
    """Deleted for good means gone: a board moved to Recently deleted while
    the live pass runs, and one restored while the trash pass runs, both go."""
    from contextlib import contextmanager

    from services import asset_trash

    root = tmp_path / "moodboard"
    pid = "f6" * 16
    first = _raw(root, pid, "a-first")
    second = _raw(root, pid, "b-second")
    _raw_trashed(root, "c-binned", pid)
    (root / pid / "c-binned.json").unlink(missing_ok=True)
    done_once: set[str] = set()

    @contextmanager
    def busy_store(asset_id):
        if asset_id == "a-first" and "trash" not in done_once:
            done_once.add("trash")
            asset_trash.move_to_trash(root, second, kind="moodboard", deleted_by=None)
        if asset_id == "c-binned" and "restore" not in done_once:
            done_once.add("restore")
            asset_trash.restore(root, "c-binned")
        yield

    store = purge.AssetStore("moodboard", root, (), busy_store)
    removed = purge.delete_store_assets(store, pid, keep=set())
    assert sorted(item["id"] for item in removed) == ["a-first", "b-second", "c-binned"]
    assert not first.exists() and not (root / pid).exists()
    assert not any((root / ".trash").iterdir())


# -- guards pinned one by one ------------------------------------------------------


def test_one_id_that_fails_doesnt_hold_up_the_others(tmp_path):
    """An OSError deleting one project's files leaves that id listed and
    still finishes the next one."""
    from contextlib import contextmanager

    state = tmp_path / ".nebula"
    roots = {k: state / k for k in ("moodboard", "character", "style")}
    failing, fine = "a7" * 16, "b8" * 16
    stuck = _raw(roots["character"], failing, "c-stuck")
    gone = _raw(roots["character"], fine, "c-gone")

    @contextmanager
    def disk_error(asset_id):
        if asset_id == "c-stuck":
            raise PermissionError("read-only")
        yield

    stores = _stores(roots)
    stores[1] = purge.AssetStore("character", roots["character"], (), disk_error)
    done, removed = purge.finish({"projects": {}, "trash": {}, PENDING: [failing, fine]}, state_dir=state, stores=stores)
    assert done == [fine] and [item["id"] for item in removed["character"]] == ["c-gone"]
    assert stuck.is_file() and not gone.exists()


def test_a_malformed_entry_on_the_list_is_ignored(tmp_path):
    """Only catalog-shaped ids are read off the list: a hand-edited entry
    neither raises nor blocks the real ids."""
    state = tmp_path / ".nebula"
    roots = {k: state / k for k in ("moodboard", "character", "style")}
    pid = "c9" * 16
    board = _raw(roots["moodboard"], pid, "b1")
    catalog = {"projects": {}, "trash": {}, PENDING: ["../escape", "A" * 32, 12, None, pid]}
    assert purge.pending(catalog) == [pid]
    done, _removed = purge.finish(catalog, state_dir=state, stores=_stores(roots))
    assert done == [pid] and not board.exists()


def test_a_file_whose_name_isnt_an_asset_id_is_left(tmp_path):
    """Only what the store itself could have written goes: a stray copy in
    the project's folder, or in the trash, whose name isn't an asset id."""
    root = tmp_path / "moodboard"
    pid = "d0" * 16
    real = _raw(root, pid, "b1", name="Real")
    stray = root / pid / "b1 copy.json"
    stray.write_text(json.dumps({"id": "b1", "name": "Stray", "projectId": pid}))
    trash = root / ".trash"
    trash.mkdir(parents=True)
    (trash / "x y.json").write_text(json.dumps({"id": "x y", "projectId": pid}))
    stray_record = trash / "x y.trash.json"
    stray_record.write_text(json.dumps({"id": "x y", "name": "Stray binned", "projectId": pid, "scopeDir": pid}))
    store = purge.AssetStore("moodboard", root)
    assert purge.names(pid, state_dir=tmp_path, stores=[store])["moodboards"] == ["Real"]
    assert [item["id"] for item in purge.delete_store_assets(store, pid, keep=set())] == ["b1"]
    assert not real.exists() and stray.is_file() and stray_record.is_file() and (trash / "x y.json").is_file()


@pytest.mark.parametrize("where", ["live", "trash"])
def test_anything_left_after_the_last_pass_keeps_the_id_listed(tmp_path, where):
    """A store busy the whole purge (a new board each time one goes): what is
    still there after the last pass isn't "deleted for good" yet, so the id
    stays on the list; a later pass, once it is quiet, finishes it."""
    from contextlib import contextmanager

    state = tmp_path / ".nebula"
    roots = {k: state / k for k in ("moodboard", "character", "style")}
    pid = "e5" * 16
    _raw(roots["moodboard"], pid, "b0")
    made = iter(range(1, 100))
    quiet = {"on": False}

    @contextmanager
    def busy(_asset_id):
        if not quiet["on"]:
            new = f"b{next(made)}"
            if where == "live":
                _raw(roots["moodboard"], pid, new)
            else:
                _raw_trashed(roots["moodboard"], new, pid)
        yield

    stores = _stores(roots)
    stores[0] = purge.AssetStore("moodboard", roots["moodboard"], (), busy)
    catalog = {"projects": {}, "trash": {}, PENDING: [pid]}
    done, removed = purge.finish(catalog, state_dir=state, stores=stores)
    assert done == [] and len(removed["moodboard"]) >= 3
    left = roots["moodboard"] / (pid if where == "live" else ".trash")
    assert any(left.glob("*.json"))
    quiet["on"] = True
    assert purge.finish(catalog, state_dir=state, stores=stores)[0] == [pid]
    assert not (roots["moodboard"] / pid).exists() and not any((roots["moodboard"] / ".trash").glob("*.json"))


@pytest.mark.parametrize("record_project, scope_dir", [("same", "_global"), ("other", "same")])
def test_a_trash_record_must_name_the_project_twice(tmp_path, record_project, scope_dir):
    root = tmp_path / "style"
    pid, other = "1a" * 16, "2b" * 16
    trash = root / ".trash"
    trash.mkdir(parents=True)
    (trash / "s1.json").write_text(json.dumps({"id": "s1", "projectId": pid}))
    record = trash / "s1.trash.json"
    record.write_text(json.dumps({"id": "s1", "name": "s1",
                                  "projectId": pid if record_project == "same" else other,
                                  "scopeDir": pid if scope_dir == "same" else scope_dir}))
    assert purge.delete_store_assets(purge.AssetStore("style", root), pid, keep=set()) == []
    assert record.is_file() and (trash / "s1.json").is_file()
    assert purge.names(pid, state_dir=tmp_path, stores=[purge.AssetStore("style", root)])["styles"] == []


def test_a_trash_record_without_its_file_is_left(tmp_path):
    root = tmp_path / "character"
    pid = "3c" * 16
    record = _raw_trashed(root, "c1", pid, name="Gone already")
    (root / ".trash" / "c1.json").unlink()
    store = purge.AssetStore("character", root)
    assert purge.names(pid, state_dir=tmp_path, stores=[store])["characters"] == []
    assert purge.delete_store_assets(store, pid, keep=set()) == []
    assert record.is_file()


def test_a_trashed_file_gone_before_its_lock_leaves_the_record(tmp_path):
    """Restored (the file moved back, the record not yet dropped) between
    the listing and the lock: the record isn't deleted from under it."""
    from contextlib import contextmanager

    root = tmp_path / "character"
    pid = "3d" * 16
    record = _raw_trashed(root, "c1", pid)

    @contextmanager
    def restored_meanwhile(_asset_id):
        (root / ".trash" / "c1.json").unlink()
        yield

    assert purge.delete_store_assets(purge.AssetStore("character", root, (), restored_meanwhile), pid, keep=set()) == []
    assert record.is_file()


@pytest.mark.parametrize("bad", ["../escape", "nebula_nodes", "A" * 32, "a" * 31])
def test_only_a_catalog_shaped_id_is_ever_purged(tmp_path, bad):
    root = tmp_path / "moodboard"
    _raw(root, "x", "b1", project_id=bad)
    with pytest.raises(ValueError):
        purge.delete_store_assets(purge.AssetStore("moodboard", root), bad, keep=set())


def test_a_symlinked_project_folder_is_never_followed(tmp_path):
    root = tmp_path / "moodboard"
    pid = "4d" * 16
    elsewhere = tmp_path / "elsewhere"
    target = _raw(elsewhere, "x", "b1", project_id=pid)
    partial = target.with_name("b9.json.tmp")
    partial.write_text("{")
    root.mkdir()
    (root / pid).symlink_to(target.parent, target_is_directory=True)
    assert purge.delete_store_assets(purge.AssetStore("moodboard", root), pid, keep=set()) == []
    assert target.is_file() and partial.is_file() and (root / pid).is_symlink()


def test_board_updates_stay_while_a_trashed_copy_of_the_id_is_waiting(tmp_path):
    from services.moodboard_store import BOARD_SIDE_FOLDERS

    root = tmp_path / "moodboard"
    pid = "5e" * 16
    _raw(root, pid, "shared")
    _raw_trashed(root, "shared", None)  # Global's copy, in Recently deleted
    notes = _notes(root, "shared")
    removed = purge.delete_store_assets(purge.AssetStore("moodboard", root, BOARD_SIDE_FOLDERS), pid, keep=set())
    assert [item["id"] for item in removed] == ["shared"]
    assert notes.is_file() and (root / ".trash" / "shared.json").is_file()


def test_only_catalog_shaped_ids_are_noted():
    catalog: dict = {}
    purge.note_purged(catalog, ["../escape", "nebula_nodes", "A" * 32, 12])
    assert PENDING not in catalog
    purge.note_purged(catalog, ["6f" * 16])
    assert catalog[PENDING] == ["6f" * 16]


def test_restoring_a_project_applies_the_expiry_to_the_others(ws, person):
    client, store, roots, _ = ws
    a = _create(client, "A")
    b = _create(client, "B", a["workspaceRevision"])
    c = _create(client, "C", b["workspaceRevision"])
    ida, idb = a["project"]["id"], b["project"]["id"]
    style_a = _raw(roots["style"], ida, "sa")
    _trash(client, ida, c["workspaceRevision"])
    _trash(client, idb, c["workspaceRevision"])
    with store.transaction() as catalog:
        catalog["trash"][ida]["deletedAt"] = (datetime.now(timezone.utc) - timedelta(days=31)).isoformat()
        store.commit(catalog)
    response = client.post(f"/api/projects/{idb}/restore")
    assert response.status_code == 200, response.text
    assert not style_a.exists() and PENDING not in store.read()


# -- `nebula trash list` -------------------------------------------------------------


def test_the_cli_names_only_the_kinds_a_project_has():
    import io

    from cli.commands import trash as trash_cli

    def line(goes):
        item = {"kind": "project", "id": "p1", "name": "P", "deletedAt": "2026-11-01T00:00:00+00:00",
                "deletedBy": {"kind": "person", "name": "You"}, "purgeAt": "2026-12-01T00:00:00+00:00"}
        if goes is not None:
            item["goesWith"] = goes
        client = type("C", (), {"shared": lambda self, *_a, **_k: {"items": [item]}})()
        out = io.StringIO()
        trash_cli.run_list(client, out=out)
        return out.getvalue().splitlines()[1]

    none = {"moodboards": [], "characters": [], "styles": []}
    assert "removed for good after 2026-12-01" in line(none)
    assert " with its" not in line(none) and " with its" not in line(None)
    assert "removed for good with its characters after 2026-12-01" in line({**none, "characters": ["Mara"]})
    assert "with its moodboards and styles after" in line({**none, "moodboards": ["a"], "styles": ["s"]})
    assert "with its moodboards, characters and styles after" in line(
        {"moodboards": ["a"], "characters": ["c"], "styles": ["s"]})


def test_the_cli_says_a_trashed_board_goes_with_its_project():
    import io

    from cli.commands import trash as trash_cli

    deleted = {"deletedAt": "2026-11-01T00:00:00+00:00", "deletedBy": {"kind": "person", "name": "You"}}
    project = {"kind": "project", "id": "p1", "name": "P", "purgeAt": "2026-12-01T00:00:00+00:00", **deleted}
    in_trash = {"kind": "moodboard", "id": "b1", "name": "Gamma", "projectId": "p1", "goesWithProject": True,
                **deleted}
    live_project = {"kind": "character", "id": "c1", "name": "Mara", "projectId": "p2", "goesWithProject": True,
                    **deleted}
    global_one = {"kind": "style", "id": "s1", "name": "Glow", "projectId": None, **deleted}
    # Filed under a project whose store isn't beside the catalog (or an older backend): no promise.
    kept = {"kind": "moodboard", "id": "b2", "name": "Kept", "projectId": "p1", **deleted}

    def lines(items):
        client = type("C", (), {"shared": lambda self, *_a, **_k: {"items": items}})()
        out = io.StringIO()
        trash_cli.run_list(client, out=out)
        return out.getvalue().splitlines()[1:-1]

    board, character, style, _project = lines([in_trash, live_project, global_one, project])
    assert board.endswith("[project p1]  (deleted 2026-11-01 00:00 by you, removed for good with its project after 2026-12-01)")
    assert character.endswith(", removed for good with its project)")
    assert "removed for good" not in style
    # Listed by kind (no projects in the listing): no date, still the clause.
    assert lines([in_trash])[0].endswith(", removed for good with its project)")
    assert lines([kept, project])[0].endswith("[project p1]  (deleted 2026-11-01 00:00 by you)")


# -- each store holds the asset's lock while it moves, trashes, restores or purges -----


def _held_elsewhere(lock, asset_id):
    """Hold ``lock(asset_id)`` on another thread until the returned event is set."""
    import threading

    taken, release = threading.Event(), threading.Event()

    def hold():
        with lock(asset_id):
            taken.set()
            release.wait(5)

    thread = threading.Thread(target=hold, daemon=True)
    thread.start()
    assert taken.wait(5)
    return release, thread


def _blocks_until_released(lock, asset_id, action):
    import threading

    release, holder = _held_elsewhere(lock, asset_id)
    done = threading.Event()
    errors: list[BaseException] = []

    def run():
        try:
            action()
        except BaseException as exc:  # noqa: BLE001 - reported below
            errors.append(exc)
        finally:
            done.set()

    worker = threading.Thread(target=run, daemon=True)
    worker.start()
    waited = done.wait(0.3)
    release.set()
    holder.join(5)
    assert done.wait(5) and not errors, errors
    return not waited


@pytest.mark.parametrize("kind", ["moodboard", "character", "style"])
@pytest.mark.parametrize("step", ["delete", "restore", "purge", "move", "update"])
def test_the_stores_hold_the_assets_lock(ws, kind, step):
    from services import character_store, moodboard_store, preset_store

    if kind == "style" and step == "move":
        pytest.skip("styles don't move")
    if kind == "moodboard" and step == "update":
        pytest.skip("board updates held the lock before")
    client, store, roots, _ = ws
    pid, _other, _revision = _two_projects(client)
    if kind == "moodboard":
        asset_id = _board(pid)["id"]
        api, lock = MoodboardStore(), moodboard_store._board_lock
    elif kind == "character":
        asset_id = character_store.CharacterStore().create(
            name="Mara", subjectType="person", referenceViews=["/api/outputs/a.png", "/api/outputs/b.png", "/api/outputs/c.png"], frozenTraitString="", seed=1,
            consistencyStrength=0.5, projectId=pid)["id"]
        api, lock = character_store.CharacterStore(), character_store._char_lock
    else:
        asset_id = preset_store.PresetStore().create(
            name="Dusk", category="Style", prompt="", params={}, modelId=None, refImages=[], scope="project",
            projectId=pid, params_version=preset_store.PARAMS_VERSION)["id"]
        api, lock = preset_store.PresetStore(), preset_store._preset_lock
    if step in ("restore", "purge"):
        api.delete(asset_id)
    action = {
        "delete": lambda: api.delete(asset_id),
        "restore": lambda: api.restore(asset_id),
        "purge": lambda: api.purge(asset_id),
        "move": lambda: api.move(asset_id, None),
        "update": lambda: api.update(asset_id, name="Renamed"),
    }[step]
    assert _blocks_until_released(lock, asset_id, action)


def test_the_purge_takes_each_stores_own_lock():
    from services import character_store, moodboard_store, preset_store

    assert [store.lock for store in purge.default_stores()] == [
        moodboard_store._board_lock, character_store._char_lock, preset_store._preset_lock]
