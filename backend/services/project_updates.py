"""What an update changed in a saved project, kept until the person has read it.

A retired model moves, or a node becomes a note, when its canvas is loaded
(services/retired_nodes.py). That happens at three moments the person may not be
looking: when Nebula starts on the canvas that was open, when an agent opens a
project, and when the person opens one. So the lines don't travel with one
answer. They are written here, per project, before the changed canvas is, and
every way the person's tab loads a project carries them (main._update_notice)
until the person closes the notice. A restart keeps them.

Beside the lines is the path of a copy of the project from before its first such
change. It is a graph file (``.nebula``) that Load graph opens, written once per
project and never again, holding the snapshot exactly as it was stored. Loading
it in this version makes the same moves again; it keeps what a note can't,
such as the connections. It is deleted when the project is deleted for good.

One small JSON file in the state dir, and the copies in
``projects/before-update/``. Both are private like the other state files. With no
state dir (tests, persistence off) the lines live in memory and there are no
copies.
"""
from __future__ import annotations

import copy
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Mapping
from uuid import uuid4

from services.retired_nodes import needs_graph_migration
from services.saved_graph_upgrades import stored_version, upgrade_flat_nodes

FILE_VERSION = 1
GRAPH_FILE_VERSION = 3  # frontend/src/lib/graphFile.ts
COPIES_FOLDER = Path("projects") / "before-update"
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")


def _key(project_id: str | None) -> str:
    # "" is the canvas with no project (before the first one, or not filed yet).
    return str(project_id or "")


def _write_private(path: Path, text: str) -> None:
    """Write ``path`` whole or not at all, readable by this user only."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    try:
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, "O_NOFOLLOW", 0), 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            os.fchmod(handle.fileno(), 0o600)
            handle.write(text)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except OSError:
        tmp.unlink(missing_ok=True)
        raise


class ProjectUpdates:
    def __init__(self, state_dir: Path | None = None) -> None:
        self._path = state_dir / "project-updates.json" if state_dir is not None else None
        self._copies = state_dir / COPIES_FOLDER if state_dir is not None else None
        self._entries: dict[str, dict[str, Any]] = self._load()

    # -- the lines ---------------------------------------------------------------

    def _load(self) -> dict[str, dict[str, Any]]:
        if self._path is None:
            return {}
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except (OSError, ValueError) as exc:
            print(f"[project_updates] could not read {self._path}: {exc}; starting empty", flush=True)
            return {}
        projects = raw.get("projects") if isinstance(raw, dict) else None
        return {
            str(project_id): {"id": entry["id"], "lines": [line for line in entry["lines"] if isinstance(line, str)]}
            for project_id, entry in (projects.items() if isinstance(projects, dict) else ())
            if isinstance(entry, dict) and isinstance(entry.get("id"), str) and isinstance(entry.get("lines"), list)
        }

    def _save(self) -> None:
        if self._path is None:
            return
        try:
            _write_private(self._path, json.dumps({"version": FILE_VERSION, "projects": self._entries}, ensure_ascii=False))
        except OSError as exc:
            # The person still reads them until the backend stops.
            print(f"[project_updates] could not save {self._path}: {exc}", flush=True)

    def note(self, project_id: str | None, lines: Iterable[str]) -> None:
        """Add what changed to what the person hasn't read yet. New lines give
        the notice a new id, so closing an older one can't hide them."""
        held = self._entries.get(_key(project_id), {"lines": []})["lines"]
        added = [line for line in dict.fromkeys(lines) if line not in held]
        if added:
            self._entries[_key(project_id)] = {"id": uuid4().hex, "lines": [*held, *added]}
            self._save()

    def waiting(self, project_id: str | None) -> dict[str, Any] | None:
        """{id, lines, copy?}: what the person hasn't closed yet, or None.
        ``copy`` is the path of the project from before the change."""
        entry = self._entries.get(_key(project_id))
        if entry is None:
            return None
        path = self.copy_of(project_id)
        return {**copy.deepcopy(entry), **({"copy": str(path)} if path else {})}

    def dismiss(self, project_id: str | None, notice_id: str) -> bool:
        """The person closed notice ``notice_id``. False when it isn't the one waiting."""
        if self._entries.get(_key(project_id), {}).get("id") != notice_id:
            return False
        del self._entries[_key(project_id)]
        self._save()
        return True

    # -- the copies --------------------------------------------------------------

    def _copy_path(self, project_id: str | None) -> Path | None:
        name = _key(project_id) or "canvas"
        return self._copies / f"{name}.nebula" if self._copies is not None and _SAFE_ID.fullmatch(name) else None

    def copy_of(self, project_id: str | None) -> Path | None:
        path = self._copy_path(project_id)
        return path if path is not None and path.is_file() else None

    def keep_copy(self, project_id: str | None, name: Any, snapshot: Any, params_version: Any) -> None:
        """Keep ``snapshot`` as it is, if loading it would move or retire a node
        and no copy of this project exists yet. Best effort: a full disk is
        printed, and the project still opens."""
        path = self._copy_path(project_id)
        if path is None or path.exists() or not changes_on_load(snapshot, stored_version(params_version)):
            return
        document = {
            **snapshot,
            "version": GRAPH_FILE_VERSION,
            "paramsVersion": stored_version(params_version),
            "name": name.strip() if isinstance(name, str) and name.strip() else "Canvas",
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        try:
            _write_private(path, json.dumps(document, ensure_ascii=False))
        except (OSError, TypeError, ValueError) as exc:
            print(f"[project_updates] could not keep a copy of project {_key(project_id) or '(unfiled)'}: {exc}", flush=True)

    # -- projects coming and going -------------------------------------------------

    def adopt(self, old: str | None, new: str) -> None:
        """The canvas of ``old`` (None: no project) was filed as project ``new``."""
        if _key(old) == new:
            return
        entry = self._entries.pop(_key(old), None)
        path, target = self.copy_of(old), self._copy_path(new)
        if path is not None and target is not None and not target.exists():
            try:
                os.replace(path, target)
            except OSError as exc:
                print(f"[project_updates] could not move {path}: {exc}", flush=True)
        if entry is not None:
            self._save()
            self.note(new, entry["lines"])

    def forget(self, project_ids: Iterable[str]) -> set[str]:
        """These projects were deleted for good. Returns the ones whose copy
        couldn't be deleted, to try again."""
        left: set[str] = set()
        for project_id in project_ids:
            if self._entries.pop(_key(project_id), None) is not None:
                self._save()
            if project_id and (path := self.copy_of(project_id)) is not None:
                try:
                    path.unlink()
                except OSError as exc:
                    print(f"[project_updates] could not delete {path}: {exc}", flush=True)
                    left.add(project_id)
        return left


def changes_on_load(snapshot: Any, version: int) -> bool:
    """Whether loading this stored snapshot moves or retires a node, so the
    person is told and a copy is worth keeping."""
    nodes = snapshot.get("nodes") if isinstance(snapshot, dict) else None
    flat = [{"definitionId": node["data"].get("definitionId"), "params": node["data"].get("params")}
            for node in (nodes if isinstance(nodes, list) else [])
            if isinstance(node, dict) and isinstance(node.get("data"), dict)]
    upgrade_flat_nodes(flat, version)
    return needs_graph_migration(flat)


def with_live_canvas(project: Mapping[str, Any] | None, state: Mapping[str, Any]) -> dict[str, Any]:
    """The open project's stored snapshot with the canvas from state.json, both
    as read from disk. The canvas is the newer of the two for the nodes Nebula
    holds; a node only the browser had made is in the snapshot alone."""
    stored = project.get("snapshot") if isinstance(project, Mapping) and isinstance(project.get("snapshot"), dict) else {}
    old_nodes = {node["id"]: node for node in stored.get("nodes") or [] if isinstance(node, dict) and "id" in node}
    old_edges = {edge["id"]: edge for edge in stored.get("edges") or [] if isinstance(edge, dict) and "id" in edge}
    held_nodes = set((project or {}).get("_backendNodeIds") or old_nodes)
    held_edges = set((project or {}).get("_backendEdgeIds") or old_edges)
    nodes, edges = [], []
    live_nodes = [node for node in state.get("nodes") or [] if isinstance(node, dict) and node.get("id")]
    live_edges = [edge for edge in state.get("edges") or [] if isinstance(edge, dict)]
    for node in live_nodes:
        old = old_nodes.get(node["id"], {})
        data = {key: node[key] for key in ("definitionId", "params", "outputs", "label") if node.get(key) is not None}
        nodes.append({
            "type": "model-node", **old, "id": node["id"],
            "position": node.get("position") or old.get("position") or {"x": 0, "y": 0},
            "data": {"label": str(node.get("definitionId") or "Node"), "params": {}, "outputs": {}, "state": "idle",
                     **(old.get("data") if isinstance(old.get("data"), dict) else {}), **data},
        })
    for index, edge in enumerate(live_edges):
        edge_id = str(edge.get("id") or f"edge-{index + 1}")
        edges.append({"type": "typed-edge", **old_edges.get(edge_id, {}), **edge, "id": edge_id})
    here = {node["id"] for node in live_nodes}
    nodes += [node for node_id, node in old_nodes.items() if node_id not in here and node_id not in held_nodes]
    here = {edge["id"] for edge in edges}
    edges += [edge for edge_id, edge in old_edges.items() if edge_id not in here and edge_id not in held_edges]
    return {**copy.deepcopy(dict(stored)), "nodes": nodes, "edges": edges}
