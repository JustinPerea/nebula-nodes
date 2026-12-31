"""File-backed preset ("style") store. Mirrors moodboard_store / character_store.

Presets live in ~/.nebula/presets/_global/<id>.json (global) or
~/.nebula/presets/<projectId>/<id>.json (project). Override the root with
NEBULA_PRESET_ROOT (read on every call so tests can monkeypatch it).

A preset saved on a node that was retired or folded into another (the three
Krea FLUX nodes, now the Krea routes of the FLUX nodes) is read as the node
it became, the way saved graphs load (services/retired_nodes.migrate_node):
the new model id, its renamed values, and ``_provider: krea`` with the saved
``_kreaAuth``, so applying it in Create bills the same way it did. The file
keeps what was saved.

Each file records the params version its ``params`` were saved at
(``paramsVersion``; a file without it predates the marker: version 0). The
version is separate from ``version``, which counts edits. Reads upgrade a copy
of an older preset's params (services/saved_graph_upgrades.py) without writing,
and every write stores the upgraded params with the current version, so a
value saved after an upgrade is never upgraded again.

Deleting a Style moves it to Recently deleted (``<root>/.trash``,
services/asset_trash.py), the way boards and characters go: the file moves
untouched and a restore brings it back with the same id. Reads skip the trash
folder, so a trashed Style isn't found, listed or edited until it is restored.
Deleting for good is the person's alone (main.py checks the person gate).
"""
from __future__ import annotations

import json
import os
import re
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from services import asset_trash
from services.asset_trash import is_trash_folder
from services.retired_nodes import migrate_node, retired_to_note
from services.saved_graph_upgrades import PARAMS_VERSION, stored_version, upgrade_params

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
_GLOBAL_DIR = "_global"

# One lock per Style id: an update, a delete to Recently deleted, a restore
# and a purge each hold it, as a purge of its project does
# (services/project_asset_purge.py), so none of them acts on a file another
# has moved or deleted in between.
_LOCKS: dict[str, threading.RLock] = {}
_LOCKS_GUARD = threading.Lock()


@contextmanager
def _preset_lock(preset_id: str):
    with _LOCKS_GUARD:
        lock = _LOCKS.setdefault(preset_id, threading.RLock())
    with lock:
        yield


def _root() -> Path:
    return Path(os.environ.get("NEBULA_PRESET_ROOT") or Path.home() / ".nebula" / "presets").expanduser()


def store_root() -> Path:
    """This store's root folder, resolved now (env var, else ~/.nebula/...).
    Public so other code (services/asset_project_rehome.py) finds the same
    folder this store writes to."""
    return _root()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _write_json(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def _scope_dir(scope: str, projectId: str | None) -> Path:
    if scope == "project":
        if not projectId:
            raise ValueError("projectId is required for scope='project'")
        if not _ID_RE.fullmatch(projectId):
            raise ValueError("invalid projectId")
        candidate = _root() / projectId
        if not candidate.resolve().is_relative_to(_root().resolve()):
            raise ValueError("invalid projectId")
        return candidate
    return _root() / _GLOBAL_DIR


def slug_for_preset(name: str) -> str:
    """Stable slug from a preset name.

    Shared single source of truth for the shipped-thumbnail filename
    (``backend/data/presets/thumbnails/<slug>.webp``, written by
    ``scripts/generate_preset_thumbnails.py``) and the seeded
    ``Preset.thumbnail`` URL (``/api/presets/thumbnails/<slug>``). Keeping one
    implementation means the generator and the seeder can never drift.
    """
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "preset"


def _upgraded(preset: Any) -> Any:
    """``preset`` as read from disk, with its params upgraded from the version
    it was saved at. Changes only the in-memory dict, never the file. A partial
    preset (no model, no Extended Thinking, or not a claude-chat preset) is
    left as stored: ``upgrade_params`` only matches the full saved shape."""
    if not isinstance(preset, dict):
        return preset
    version = stored_version(preset.get("paramsVersion"))
    upgraded = upgrade_params(preset.get("modelId"), preset.get("params"), version)
    if upgraded is not None:
        preset["params"] = upgraded
    # A file written by a newer backend keeps its own (higher) version.
    preset["paramsVersion"] = max(version, PARAMS_VERSION)
    return preset


def _find_file(preset_id: str) -> Path | None:
    if not _ID_RE.fullmatch(preset_id):
        return None
    root = _root()
    if not root.exists():
        return None
    for sub in root.iterdir():
        # Skip the trash (``.trash``): a deleted Style isn't found until restored.
        if sub.is_dir() and not is_trash_folder(sub):
            candidate = sub / f"{preset_id}.json"
            if candidate.exists():
                return candidate
    return None


def _as_current(preset: dict[str, Any]) -> dict[str, Any]:
    """The preset as the current catalog reads it: a retired or folded
    ``modelId`` becomes the node it is now, with its params migrated. One with
    no replacement leaves the Style with no model, as a Style saved without one:
    its prompt and references still work."""
    model_id = preset.get("modelId")
    if not isinstance(model_id, str) or not model_id:
        return preset
    if retired_to_note(model_id):
        return {**preset, "modelId": None, "params": {}}
    params = preset.get("params") if isinstance(preset.get("params"), dict) else {}
    new_id, new_params, _label = migrate_node(model_id, dict(params))
    if new_id == model_id and new_params == params:
        return preset
    return {**preset, "modelId": new_id, "params": new_params}


class VersionConflict(Exception):
    """An update sent ``base_version`` and the Style has moved on since:
    someone else saved it. ``preset`` is the Style as it is now."""

    def __init__(self, preset: dict[str, Any]) -> None:
        super().__init__(f"the Style changed since you read it (it is at version {preset.get('version')})")
        self.preset = preset


class PresetStore:
    _IMMUTABLE = {"id", "createdAt", "projectId"}

    def create(self, *, name: str, category: str, prompt: str, params: dict[str, Any],
               modelId: str | None, refImages: list[str], scope: str, projectId: str | None,
               params_version: int, thumbnail: str = "") -> dict[str, Any]:
        """``params_version`` is the version the caller's ``params`` were made
        at (``PARAMS_VERSION`` for current code); older params are upgraded
        before they are stored."""
        params = dict(params or {})
        upgraded = upgrade_params(modelId, params, params_version)
        if upgraded is not None:
            params = upgraded
        preset_id = uuid.uuid4().hex[:12]
        now = _now()
        preset = {
            "id": preset_id,
            "name": name,
            "category": category,
            "prompt": prompt,
            "params": params,
            "modelId": modelId,
            "refImages": list(refImages or []),
            "thumbnail": thumbnail,
            "version": 1,
            # A caller newer than this backend keeps its own version, so a later
            # backend doesn't upgrade params that are already past its upgrade.
            "paramsVersion": max(params_version, PARAMS_VERSION),
            "scope": "project" if (scope == "project" and projectId) else "global",
            "projectId": projectId if scope == "project" else None,
            "createdAt": now,
            "updatedAt": now,
        }
        _write_json(_scope_dir(scope, projectId) / f"{preset_id}.json", preset)
        return preset

    def get(self, preset_id: str) -> dict[str, Any] | None:
        path = _find_file(preset_id)
        if not path:
            return None
        return _upgraded(_as_current(json.loads(path.read_text(encoding="utf-8"))))

    def list(self, scope: str, projectId: str | None = None) -> list[dict[str, Any]]:
        directory = _scope_dir(scope, projectId)
        if not directory.exists():
            return []
        items: list[dict[str, Any]] = []
        for p in directory.glob("*.json"):
            try:
                items.append(_upgraded(_as_current(json.loads(p.read_text(encoding="utf-8")))))
            except (json.JSONDecodeError, OSError):
                continue
        items.sort(key=lambda x: x.get("createdAt", ""))
        return items

    def update(self, preset_id: str, *, params_version: int = PARAMS_VERSION,
               base_version: int | None = None, **fields: Any) -> dict[str, Any]:
        """``params_version`` is the version of ``params`` in ``fields`` (current
        unless the caller says otherwise). Without new params, the stored params
        keep the version they were saved at. Either way the merged params are
        upgraded once against the merged ``modelId`` and the file is stamped,
        so a thumbnail-only update also stores an older preset upgraded.

        ``base_version`` (the ``version`` the caller read) makes it a checked
        write: VersionConflict when the Style is at another version. A
        ``modelId`` of "" clears the model (a style-only Style)."""
        if not _ID_RE.fullmatch(str(preset_id)):
            raise KeyError(preset_id)
        with _preset_lock(preset_id):
            return self._update(preset_id, params_version, base_version, fields)

    def _update(self, preset_id: str, params_version: int, base_version: int | None,
                fields: dict[str, Any]) -> dict[str, Any]:
        path = _find_file(preset_id)
        if not path:
            raise KeyError(preset_id)
        try:
            preset = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:  # moved to Recently deleted after it was found
            raise KeyError(preset_id) from None
        if base_version is not None and int(preset.get("version", 1)) != base_version:
            raise VersionConflict(_upgraded(_as_current(preset)))
        stored = stored_version(preset.get("paramsVersion"))
        new_params = fields.get("params") is not None
        for key, value in fields.items():
            if key in self._IMMUTABLE or key == "paramsVersion" or value is None:
                continue
            preset[key] = value
        if preset.get("modelId") == "":
            preset["modelId"] = None
        version = params_version if new_params else stored
        upgraded = upgrade_params(preset.get("modelId"), preset.get("params"), version)
        if upgraded is not None:
            preset["params"] = upgraded
        preset["paramsVersion"] = max(version, PARAMS_VERSION)
        preset["version"] = int(preset.get("version", 1)) + 1
        preset["updatedAt"] = _now()
        _write_json(path, preset)
        return _as_current(preset)

    def delete(self, preset_id: str, deleted_by: dict[str, Any] | None = None) -> dict[str, Any]:
        """Move a Style to Recently deleted and return the trash record.
        ``deleted_by`` is who asked (services/canvas_events.actor_record).
        KeyError when there is no live Style with that id."""
        if not _ID_RE.fullmatch(str(preset_id)):
            raise KeyError(preset_id)
        with _preset_lock(preset_id):
            path = _find_file(preset_id)
            if not path:
                raise KeyError(preset_id)
            return asset_trash.move_to_trash(_root(), path, kind="style", deleted_by=deleted_by)

    # -- Recently deleted (services/asset_trash.py) --

    def trashed(self, preset_id: str) -> dict[str, Any] | None:
        """The trash record when this Style is in Recently deleted, else None."""
        return asset_trash.trashed(_root(), asset_trash.validate_id(preset_id))

    def list_trash(self, scope: str | None = None, projectId: str | None = None) -> list[dict[str, Any]]:
        if projectId is not None and not _ID_RE.fullmatch(projectId):
            raise ValueError("invalid projectId")
        return asset_trash.list_trashed(_root(), scope=scope, project_id=projectId)

    def restore(self, preset_id: str) -> dict[str, Any]:
        """Bring a trashed Style back with the same id and contents, and return
        it as reads give it."""
        with _preset_lock(asset_trash.validate_id(preset_id)):
            asset_trash.restore(_root(), preset_id)
        restored = self.get(preset_id)
        if restored is None:  # moved back, then gone again before the read
            raise KeyError(preset_id)
        return restored

    def purge(self, preset_id: str) -> None:
        """Delete a trashed Style for good. Only the person may (main.py)."""
        with _preset_lock(asset_trash.validate_id(preset_id)):
            asset_trash.purge(_root(), preset_id)


preset_store = PresetStore()
