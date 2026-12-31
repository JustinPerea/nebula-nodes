"""One-time upgrades of params in saved graphs.

``services/retired_nodes.py`` handles values a provider shut down: those fixes
are stateless and run on every path, because a dead value is never right.
This module handles a value whose *meaning* changed. A saved value can't be
told apart from the same value set on purpose later, so each upgrade runs
once per saved graph, and the graph records that it ran (``PARAMS_VERSION``):

- a project in the catalog: ``project["_paramsVersion"]`` (projects/catalog.json;
  ``ProjectStore._read`` upgrades, ``make_project`` starts new projects current);
- the live graph file (state.json): ``"paramsVersion"`` (``CLIGraph.load``
  upgrades, every save writes the current version);
- a graph file being imported: ``"paramsVersion"`` in the .nebula file, which
  the canvas forwards to ``POST /api/graph/import``;
- a stale tab's canvas saved as a recovered copy: ``"paramsVersion"`` in the
  ``POST /api/projects/recover`` body, the version the tab's canvas was loaded
  at (a body without it came from a bundle older than the marker: version 0);
- Create drafts kept in the browser: ``paramsVersion`` in the localStorage
  payload (frontend/src/store/createDraftStore.ts, rule mirrored in
  frontend/src/lib/savedParamsUpgrades.ts);
- a style preset: ``"paramsVersion"`` in its file (services/preset_store.py;
  not the preset's ``version``, which counts edits). Reads upgrade a copy
  without writing, every write stores the upgraded params stamped current, and
  ``POST /api/presets`` takes the body's ``paramsVersion`` (missing = 0: main's
  Create posts without it), ``PUT`` the same (missing = current: no bundle
  sends PUT).

Order with ``services/retired_nodes.py``: these upgrades run first on every path
(the live graph's load, an import, a preset read, and a stored project, which is
upgraded when the catalog is read and migrated when it opens). Version 2 writes
down the model a node ran on; when that model is shut down, the migration then
moves it and tells the person. A migrated node never gets an old default: the
one it had is gone.

Run records are never rewritten: each one is what that run sent. The canvas
stamps each new record with the version it was sent at (``paramsVersion`` on
the record, outside its snapshot so recipe hashes don't change; a record
without it predates the stamp: version 0) and upgrades a copy of the recipe
when it is used again: replays, Create's "Reuse settings" and Paper freshness
(``upgradeRunSnapshot`` in frontend/src/lib/savedParamsUpgrades.ts). The
backend only stores records, so it keeps the stamp as sent.

A browser tab whose canvas loaded before an upgrade can't be upgraded in
place: its values may have been set in that tab, and its bundle has the old
rules. It is treated as stale instead:

- the bundle sends ``X-Nebula-Params-Version`` on every request; a request
  with a lower or higher version, or with none when it carries the canvas's
  ``X-Nebula-Workspace-Revision`` or comes from a browser (``Origin`` or
  ``Sec-Fetch-Site``: an old tab can be on the canvas with no project
  context), gets 409 ``params_outdated`` on every route that stores or runs
  params (``project_workspace_fence`` and ``_params_outdated`` in main.py;
  recovery stays open). Agents, the CLI, MCP and scripts send none of these
  headers and pass as sent;
- a boot that finds the catalog or state.json saved before ``PARAMS_VERSION``
  gives the workspace a new revision and writes both files at once
  (``ProjectStore.advance_params_version``), so tabs from before the restart
  stop merging graph syncs and stop saving;
- ``paramsVersion`` is in graphSync, ``GET /api/projects`` and the project
  create and open replies, and a bundle that sees another version (a backend
  that sends none predates the gate: version 0) stops saving and running,
  saves its unsaved work as a recovered copy, and reloads when the backend is
  newer (frontend/src/store/projectStore.ts).

A graph without the marker is version 0, saved before any upgrade existed.

Version 1 (Justin, 2026-10-17): claude-chat nodes on Claude Opus 4.6, Sonnet
4.6, Opus 4.7 or Opus 4.8 with Extended Thinking on, holding Max Tokens 4,096.
4,096 was the only default before 2026-10-16. On those models the toggle now
sends adaptive thinking with no budget, and "thinking tokens count toward
max_tokens, so a long thinking pass can consume the budget before the text
response completes" (platform.claude.com thinking-troubleshooting, fetched
2026-10-16). Their default is now 64,000, so the saved 4,096 becomes 64,000:
the card shows what runs, and a 4,096 typed afterwards is kept.

Version 2 (v0.2.1, 2026-12-31): the default model of several nodes moved to a
newer one. A node that never stored its model ran on the old default (the CLI and
agents save only what they set), so it gets that model written down
(``PINNED_DEFAULTS``) and keeps making what it made. Old defaults that are shut
down are here too: written down as they were, so retired_nodes.py moves the node to
the maker's replacement and tells the person, instead of the node changing to the
new default without a word.
"""
from __future__ import annotations

from typing import Any, Iterable

from services.retired_nodes import migrate_params

PARAMS_VERSION = 2

# Version 1. Frozen here (not read from the definition) so a later default
# change can't change what this upgrade did.
CLAUDE_THINKING_MODELS = frozenset({
    "claude-opus-4-6", "claude-sonnet-4-6", "claude-opus-4-7", "claude-opus-4-8",
})
OLD_MAX_TOKENS = 4096
UPGRADED_MAX_TOKENS = 64_000

# Version 2: definition id -> (param, the default it had before v0.2.1). Frozen, as
# above. Every node whose default model changed is here (a test compares them with
# v0.2.0's defaults), including the ones whose old default is off.
PINNED_DEFAULTS: dict[str, tuple[str, str]] = {
    "claude-chat": ("model", "claude-opus-5-5"),
    "gpt-4o-chat": ("model", "gpt-6.1-sol"),
    "nano-banana": ("model", "gemini-3.1-flash-image"),
    "recraft-v4-raster": ("model", "v4"),
    "wan-2-6-i2v": ("model", "2.6"),
    "seedance-v1-5": ("model", "1.5"),
    "gemini-chat": ("model", "gemini-4-argon"),
    "quiver-arrow-generate": ("model", "arrow-1.1"),
    "quiver-arrow-vectorize": ("model", "arrow-1.1"),
    "elevenlabs-stt": ("model_id", "scribe_v1"),
    "elevenlabs-tts": ("model_id", "eleven_multilingual_v2"),
    "elevenlabs-sfx": ("model_id", "eleven_text_to_sound_v2"),
    "elevenlabs-sts": ("model_id", "eleven_english_sts_v2"),
    "elevenlabs-music": ("model_id", "music_v1"),
    "qc-loop-safety": ("model", "jev-1.14.0"),
    "qc-frame-review": ("model", "jev-1.14.0"),
    "qc-composited-look": ("model", "jev-1.14.0"),
    "qc-camera-geometry": ("model", "jev-1.14.0"),
    "jev-decide": ("model", "jev-1.14.0"),
    "jev-pick-best": ("model", "jev-1.14.0"),
    "jev-box": ("model", "jev-1.14.0"),
}


def _is_old_max_tokens(value: Any) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, (int, float)):
        return value == OLD_MAX_TOKENS
    return isinstance(value, str) and value.strip() == str(OLD_MAX_TOKENS)


def upgrade_params(definition_id: Any, params: Any, version: int) -> dict[str, Any] | None:
    """The params a node saved at ``version`` should hold now, or None if unchanged."""
    if version >= PARAMS_VERSION or not isinstance(params, dict):
        return None
    upgraded = dict(params)
    if version < 1 and definition_id == "claude-chat":
        # A hand-edited file can hold any JSON here; only a model id string is
        # one of the four (a list or dict would make the set lookup raise).
        model = upgraded.get("model")
        # Same truthiness the backend handler uses for the toggle.
        if (isinstance(model, str) and model in CLAUDE_THINKING_MODELS and upgraded.get("extended_thinking")
                and _is_old_max_tokens(upgraded.get("max_tokens"))):
            upgraded["max_tokens"] = UPGRADED_MAX_TOKENS
    if version < 2 and isinstance(definition_id, str) and definition_id in PINNED_DEFAULTS:
        key, old_default = PINNED_DEFAULTS[definition_id]
        if upgraded.get(key) in (None, ""):
            upgraded[key] = old_default
    return upgraded if upgraded != params else None


def _params_of(node: dict[str, Any]) -> Any:
    """A saved node's params. One saved with none ran on its defaults."""
    return {} if node.get("params") is None else node["params"]


def upgrade_flat_nodes(nodes: Iterable[Any], version: int) -> int:
    """Upgrade ``{definitionId, params}`` nodes in place (live graph, import
    bodies). Returns how many changed."""
    changed = 0
    for node in nodes:
        if not isinstance(node, dict):
            continue
        upgraded = upgrade_params(node.get("definitionId"), _params_of(node), version)
        if upgraded is not None:
            node["params"] = upgraded
            changed += 1
    return changed


def upgrade_snapshot(snapshot: Any, version: int) -> int:
    """Upgrade a saved canvas snapshot in place: its React Flow nodes
    (``{data: {definitionId, params}}``) and its Create draft
    (``{modelId, params}``), which Generate in Create sends as saved.

    Run records (``runHistory``) are left alone. Each one is what that run
    sent (main sent 4,096), and a Paper run keeps a hash of its recipe
    (runHistory.ts ``recipeRevision``), so rewriting one would record a
    request that never happened. The canvas upgrades a copy instead, by the
    record's ``paramsVersion`` stamp, when the record is replayed or reused
    (``upgradeRunSnapshot`` in frontend/src/lib/savedParamsUpgrades.ts): a
    replay of a version-0 record that sent 4,096 sends 64,000."""
    if not isinstance(snapshot, dict):
        return 0
    changed = 0
    nodes = snapshot.get("nodes")
    for node in nodes if isinstance(nodes, list) else []:
        data = node.get("data") if isinstance(node, dict) else None
        if not isinstance(data, dict):
            continue
        upgraded = upgrade_params(data.get("definitionId"), _params_of(data), version)
        if upgraded is not None:
            data["params"] = upgraded
            changed += 1
    draft = snapshot.get("createDraft")
    if isinstance(draft, dict):
        # The Create model id is the node definition id (createModels.ts).
        # No canvas load migrates a draft, so a model that is shut down moves here.
        model_id, params = draft.get("modelId"), draft.get("params")
        upgraded = upgrade_params(model_id, params, version) or params
        if version < PARAMS_VERSION and isinstance(model_id, str) and isinstance(upgraded, dict):
            upgraded = migrate_params(model_id, upgraded)
        if upgraded != params:
            draft["params"] = upgraded
            changed += 1
    return changed


def request_version(body: dict[str, Any], missing: int | None) -> int | None:
    """``body["paramsVersion"]`` from a request, or ``missing`` without the key.
    Raises ValueError unless it is a non-negative integer."""
    if "paramsVersion" not in body:
        return missing
    version = body["paramsVersion"]
    if not isinstance(version, int) or isinstance(version, bool) or version < 0:
        raise ValueError("paramsVersion must be a non-negative integer")
    return version


def stored_version(value: Any) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def upgrade_project(project: dict[str, Any]) -> int:
    """Bring one catalog project (or trash entry) to ``PARAMS_VERSION``."""
    version = stored_version(project.get("_paramsVersion"))
    if version >= PARAMS_VERSION:
        return 0
    changed = upgrade_snapshot(project.get("snapshot"), version)
    project["_paramsVersion"] = PARAMS_VERSION
    return changed


def catalog_params_behind(catalog: dict[str, Any]) -> bool:
    """Whether a catalog read from disk (not yet upgraded) holds a project or
    trash entry saved before ``PARAMS_VERSION``."""
    return any(
        isinstance(project, dict) and stored_version(project.get("_paramsVersion")) < PARAMS_VERSION
        for group in (catalog.get("projects"), catalog.get("trash")) if isinstance(group, dict)
        for project in group.values()
    )


def upgrade_catalog(catalog: dict[str, Any]) -> int:
    """Upgrade every project and trash entry in a catalog read from disk."""
    changed = 0
    for group in (catalog.get("projects"), catalog.get("trash")):
        if isinstance(group, dict):
            for project in group.values():
                if isinstance(project, dict):
                    changed += upgrade_project(project)
    return changed
