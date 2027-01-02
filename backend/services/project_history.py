"""Merge the History edits a tab made into the project's current snapshot."""
from __future__ import annotations

from typing import Any

# frontend/src/lib/runHistory.ts keeps all active records, then the newest
# completed ones with the space left. Older projects can hold more than 100.
MAX_RUN_HISTORY = 100
MAX_SAVED_RUNS = 500


class HistoryError(ValueError):
    pass


def _edits(changes: Any, incoming: set[str]) -> tuple[set[str], set[str], set[str]]:
    if not isinstance(changes, dict) or changes.keys() - {"added", "updated", "removed"}:
        raise HistoryError("Project history changes must list the runs added, updated or removed.")

    def ids(key: str) -> set[str]:
        values = changes.get(key, [])
        if (not isinstance(values, list) or len(values) > MAX_SAVED_RUNS or
                any(not isinstance(value, str) or not 0 < len(value) <= 256 for value in values)):
            raise HistoryError("Project history changes require a list of run IDs.")
        return set(values)

    added, updated, removed = ids("added"), ids("updated"), ids("removed")
    if (added | updated) - incoming or added & updated or removed & incoming:
        raise HistoryError("Project history changes don’t match the saved runs.")
    return added, updated, removed


def _started(record: dict[str, Any]) -> float:
    value = record.get("startedAt")
    return value if isinstance(value, (int, float)) else 0


def merge_history(project: dict[str, Any], previous: list[dict[str, Any]], changes: Any,
                  revisions: set[str]) -> bool:
    """Inside the catalog transaction, after staging a normal or handoff save.

    A missing record is never a deletion. An older browser sends no edit
    list, so let it contribute new runs and finish running ones. Remember
    intentional removals for as long as an old save or a retry could arrive
    from the open canvas or its handoff. Only IDs stay, outside the snapshot.
    Return whether the merged snapshot needs another size check.
    """
    snapshot = project["snapshot"]
    submitted = snapshot["runHistory"]
    current = {record["id"]: record for record in previous}
    incoming = {record["id"]: record for record in submitted}
    if changes is None:
        added = set(incoming) - current.keys()
        updated = {key for key in incoming.keys() & current.keys() if current[key]["status"] == "running"}
        removed: set[str] = set()
    else:
        added, updated, removed = _edits(changes, set(incoming))

    # A workspace switch fences out old writers. Do not retain a permanent
    # log of the IDs someone cleared, or copy it to an exported project.
    deletions = {revision: ids for revision, ids in project.get("_removedRunIds", {}).items()
                 if revision in revisions}
    known = removed & current.keys()
    if known:
        for revision in revisions:
            deletions[revision] = sorted(known.union(deletions.get(revision, [])))
    if deletions:
        project["_removedRunIds"] = deletions
    else:
        project.pop("_removedRunIds", None)
    forgotten = {key for ids in deletions.values() for key in ids}
    for key in known:
        del current[key]

    appended = False
    for key, record in incoming.items():
        old = current.get(key)
        if old is None:
            if key in added and key not in forgotten:
                current[key] = record
                appended = True
        elif key in updated or key in added:
            # The first save may still be waiting for its reply when the
            # run finishes. A late copy can never put it back in progress.
            if old["status"] != "running" and (old["status"] != record["status"] or key in added):
                continue
            current[key] = {**old, **record}
            if "charges" in old:
                current[key]["charges"] = old["charges"]
            if "statusNote" not in record:
                current[key].pop("statusNote", None)  # Reconnected or finished.

    merged = list(current.values())
    if appended:
        merged.sort(key=_started, reverse=True)
        limit = max(MAX_RUN_HISTORY, len(previous), len(submitted))
        active = sum(record["status"] == "running" for record in merged)
        if active > MAX_SAVED_RUNS:
            raise HistoryError("Project history has too many active runs. Let a run finish before saving.")
        if len(merged) > limit:
            keep = max(0, limit - active)
            finished = [row["id"] for row in merged if row["status"] != "running"]
            expired = set(finished[keep:])
            merged = [row for row in merged if row["id"] not in expired]
    snapshot["runHistory"] = merged
    return merged != submitted
