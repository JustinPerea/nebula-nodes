"""What an update changed in a saved project, kept until the person has read it.

A retired model moves, or a node becomes a note, when its canvas is loaded
(services/retired_nodes.py). That happens at three moments the person may not be
looking: when Nebula starts on the canvas that was open, when an agent opens a
project, and when the person opens one. So the lines don't travel with one
answer. They are written here, per project, before the changed canvas is, and
every way the person's tab loads a project carries them (main._update_notice)
until the person closes the notice. A restart keeps them.

Beside the lines is the path of a copy of the project from just before that
change. It is a graph file (``.nebula``) that Load canvas opens, holding the
snapshot exactly as it was stored, and nothing writes over it. A later change
(another model's shutdown date) gets a copy of its own, unless the project is
still the one the last copy holds. Loading a copy in this version makes the same
moves again; it keeps what a note can't, such as the connections. A project keeps
its first copy and the newest ones (``COPIES_PER_PROJECT``), and any an open notice
names. They are all deleted when the project is deleted for good.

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
COPIES_PER_PROJECT = 5  # each can be as large as a project (16 MB)
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")
# "<project>.nebula", then "<project>.2.nebula" and so on: an id has no dot.
_COPY_NAME = re.compile(r"([A-Za-z0-9_-]{1,128})(?:\.([1-9][0-9]*))?\.nebula")

# What the notice says about the copies, before their paths. Loading a file replaces
# the canvas it is loaded on, so it says to use a new project (unsavedEditsCopy.ts).
_HOW_TO_OPEN = ("To look at it, make a new project first. Then open {what} there with “Load canvas” under “Canvas actions”. "
                "Loading it here would replace this project’s canvas. Nebula makes the same changes to the copy you open.")
ONE_COPY = "Nebula kept a copy of this project from just before the change. " + _HOW_TO_OPEN.format(what="this file")
MORE_COPIES = ("Nebula kept a copy of this project from just before each change, oldest first. "
               + _HOW_TO_OPEN.format(what="one of these files"))
NO_COPY = "Nebula couldn’t save a copy of this project from before the change. Check that your disk has free space."
A_COPY_MISSING = "Nebula couldn’t save a copy from before one of the changes. Check that your disk has free space."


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
            str(project_id): {
                "id": entry["id"], "lines": [line for line in entry["lines"] if isinstance(line, str)],
                "copies": [name for name in entry.get("copies") or [] if isinstance(name, str) and _COPY_NAME.fullmatch(name)],
                "copyFailed": entry.get("copyFailed") is True,
            }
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

    def note(self, project_id: str | None, lines: Iterable[str], copy: str | bool | None = None) -> None:
        """Add what changed to what the person hasn't read yet, with ``keep_copy``'s
        answer for this change. New lines give the notice a new id, so closing an
        older one can't hide them."""
        self._add(project_id, lines, [copy] if isinstance(copy, str) else [], failed=copy is False)

    def _add(self, project_id: str | None, lines: Iterable[str], copies: list[str], *, failed: bool) -> None:
        lines = list(dict.fromkeys(lines))
        held = self._entries.get(_key(project_id), {"lines": [], "copies": [], "copyFailed": False})
        added = [line for line in lines if line not in held["lines"]]
        new_copies = [name for name in copies if name not in held["copies"]]
        if not lines or not (added or new_copies):
            return
        self._entries[_key(project_id)] = {
            "id": uuid4().hex, "lines": [*held["lines"], *added], "copies": [*held["copies"], *new_copies],
            "copyFailed": held["copyFailed"] or failed,
        }
        self._save()

    def waiting(self, project_id: str | None) -> dict[str, Any] | None:
        """{id, lines, copies?, copyNote?}: what the person hasn't closed yet, or
        None. ``copies`` are the paths of the project from before each change, and
        ``copyNote`` is how to open them, or that one couldn't be saved."""
        entry = self._entries.get(_key(project_id))
        if entry is None:
            return None
        paths = [str(path) for name in entry["copies"]
                 if self._copies is not None and os.path.isfile(path := self._copies / name)]
        words = [MORE_COPIES if len(paths) > 1 else ONE_COPY] if paths else []
        if entry["copyFailed"]:
            words.append(A_COPY_MISSING if paths else NO_COPY)
        return {"id": entry["id"], "lines": list(entry["lines"]), **({"copies": paths} if paths else {}),
                **({"copyNote": " ".join(words)} if words else {})}

    def dismiss(self, project_id: str | None, notice_id: str) -> bool:
        """The person closed notice ``notice_id``. False when it isn't the one waiting."""
        if self._entries.get(_key(project_id), {}).get("id") != notice_id:
            return False
        del self._entries[_key(project_id)]
        self._save()
        return True

    # -- the copies --------------------------------------------------------------

    def sweep(self) -> None:
        """At start, before any copy is written: delete the temporary files a crash left."""
        for path in self._copies.glob(".*.tmp") if self._copies is not None else ():
            try:
                path.unlink()
            except OSError as exc:
                print(f"[project_updates] could not delete {path}: {exc}", flush=True)

    def copies_of(self, project_id: str | None) -> list[Path]:
        """This project's copies, oldest first. Raises OSError when the folder
        can't be read."""
        key = _key(project_id) or "canvas"
        if self._copies is None or not self._copies.is_dir():
            return []
        found = [(int(match[2] or 1), path) for path in self._copies.iterdir()
                 if (match := _COPY_NAME.fullmatch(path.name)) and match[1] == key and path.is_file()]
        return [path for _, path in sorted(found)]

    def _next_copy(self, project_id: str | None) -> Path | None:
        key = _key(project_id) or "canvas"
        if self._copies is None or not _SAFE_ID.fullmatch(key):
            return None
        held = self.copies_of(project_id)
        number = int(_COPY_NAME.fullmatch(held[-1].name)[2] or 1) + 1 if held else 1
        return self._copies / (f"{key}.{number}.nebula" if number > 1 else f"{key}.nebula")

    def keep_copy(self, project_id: str | None, name: Any, snapshot: Any, params_version: Any) -> str | bool | None:
        """Keep ``snapshot`` as it is, if loading it would move or retire a node.
        Returns the copy's file name (the last one's, when the project hasn't
        changed since it was made), None when there is nothing to keep, or False
        when it couldn't be saved. The project still opens."""
        version = stored_version(params_version)
        if not changes_on_load(snapshot, version):
            return None
        try:
            path = self._next_copy(project_id)
            if path is None:
                return None
            held = self.copies_of(project_id)
            if held and _holds(held[-1], snapshot, version):
                return held[-1].name
            _write_private(path, json.dumps({
                **snapshot,
                "version": GRAPH_FILE_VERSION,
                "paramsVersion": version,
                "name": name.strip() if isinstance(name, str) and name.strip() else "Canvas",
                "createdAt": datetime.now(timezone.utc).isoformat(),
            }, ensure_ascii=False))
        except (OSError, TypeError, ValueError) as exc:
            print(f"[project_updates] could not keep a copy of project {_key(project_id) or '(unfiled)'}: {exc}", flush=True)
            return False
        self._trim([*held, path])
        return path.name

    def _trim(self, copies: list[Path]) -> None:
        """Past the limit, the oldest go: never the first (from before Nebula
        changed anything), the one just made, or one an open notice names."""
        named = {name for entry in self._entries.values() for name in entry["copies"]}
        spare = [path for path in copies[1:-1] if path.name not in named]
        for path in spare[:max(0, len(copies) - COPIES_PER_PROJECT)]:
            try:
                path.unlink()
            except OSError as exc:
                print(f"[project_updates] could not delete {path}: {exc}", flush=True)

    # -- projects coming and going -------------------------------------------------

    def adopt(self, old: str | None, new: str) -> None:
        """The canvas of ``old`` (None: no project) was filed as project ``new``."""
        if _key(old) == new:
            return
        entry = self._entries.pop(_key(old), None)
        moved: dict[str, str] = {}
        try:
            held = self.copies_of(old)
        except OSError as exc:
            print(f"[project_updates] could not move the copies of {_key(old) or '(unfiled)'}: {exc}", flush=True)
            held = []
        for path in held:
            target = self._next_copy(new)
            if target is None:
                break
            try:
                os.replace(path, target)
                moved[path.name] = target.name
            except OSError as exc:
                print(f"[project_updates] could not move {path}: {exc}", flush=True)
        if entry is not None:
            self._add(new, entry["lines"], [moved.get(name, name) for name in entry["copies"]], failed=entry["copyFailed"])
            self._save()

    def forget(self, project_ids: Iterable[str]) -> set[str]:
        """These projects were deleted for good. Returns the ones with a copy
        that couldn't be deleted, to try again."""
        left: set[str] = set()
        for project_id in filter(None, project_ids):
            if self._entries.pop(_key(project_id), None) is not None:
                self._save()
            try:
                held = self.copies_of(project_id)
            except OSError as exc:
                print(f"[project_updates] could not list the copies of {project_id}: {exc}", flush=True)
                left.add(project_id)
                continue
            for path in held:
                try:
                    path.unlink()
                except OSError as exc:
                    print(f"[project_updates] could not delete {path}: {exc}", flush=True)
                    left.add(project_id)
        return left


def _content(snapshot: Any, version: int) -> tuple[list[Any], list[Any]]:
    """A snapshot's nodes and connections with their settings brought to this
    version, so a stored project compares equal before and after that upgrade."""
    snapshot = snapshot if isinstance(snapshot, dict) else {}
    nodes = []
    for node in snapshot.get("nodes") or []:
        data = node.get("data") if isinstance(node, dict) and isinstance(node.get("data"), dict) else {}
        flat = {"definitionId": data.get("definitionId"), "params": copy.deepcopy(data.get("params"))}
        upgrade_flat_nodes([flat], version)
        nodes.append([node.get("id"), node.get("position"), data.get("label"), data.get("outputs"), flat]
                     if isinstance(node, dict) else node)
    edges = [[edge.get(key) for key in ("source", "sourceHandle", "target", "targetHandle")] if isinstance(edge, dict) else edge
             for edge in snapshot.get("edges") or []]
    return nodes, edges


def _holds(path: Path, snapshot: Any, version: int) -> bool:
    """Whether the copy at ``path`` is this same project, not one from before later edits."""
    try:
        kept = json.loads(path.read_text(encoding="utf-8"))
        return _content(kept, stored_version(kept.get("paramsVersion"))) == _content(snapshot, version)
    except (OSError, ValueError, AttributeError):
        return False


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
    # An empty list means the browser held all of them. Only a missing list
    # means the live graph held them all, as in main._overlaid_snapshot.
    held_nodes = set((project or {}).get("_backendNodeIds", old_nodes))
    held_edges = set((project or {}).get("_backendEdgeIds", old_edges))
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
