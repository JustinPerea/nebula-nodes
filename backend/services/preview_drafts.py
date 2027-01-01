"""Kling 4.5 Preview drafts are account-specific. Never infer an origin from ID syntax.

Trace only a unique wire from the Draft ID output, through zero or more Reroutes.
The canvas mirrors this in previewDrafts.ts. A pasted ID has no verifiable length.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Mapping

from services import node_route

MODEL = "kling-v4-5-preview"
PORT = "draft_job_id"
Link = tuple[str, str | None, str, str | None]  # source, output, target, input


@dataclass(frozen=True)
class Draft:
    provider: str
    plan: bool
    seconds: int | None

    def routed(self, params: Mapping[str, Any]) -> dict[str, Any]:
        if node_route.provider_choice(params) != node_route.AUTO:
            return dict(params)
        # Keep the same Krea connection on Auto. Never rewrite the saved card.
        auth = {"_kreaAuth": "mcp" if self.plan else "api-token"} if self.provider == "krea" else {}
        return {**params, "_provider": self.provider, **auth}

    def mismatch(self, params: Mapping[str, Any]) -> str | None:
        choice = node_route.provider_choice(params)
        if choice in (node_route.AUTO, self.provider):
            return None
        origin = node_route.provider_label(self.provider)
        return (f"{origin} made this draft. {node_route.provider_label(choice)} can’t finish it. "
                f"Choose Auto or {origin} on the finishing card.")


def connected(items: Iterable[Mapping[str, Any]], links: Iterable[Link],
              definition: Mapping[str, Any], api_keys: Mapping[str, Any]) -> dict[str, Draft]:
    """Only trust a duration from a 480p invocation included in this run."""
    by_id = {item["id"]: item for item in items}
    if not definition or not any(n.get("definitionId") == MODEL for n in by_id.values()):
        return {}
    incoming: dict[tuple[str, str | None], list[tuple[str, str | None]]] = {}
    for source, output, target, handle in links:
        incoming.setdefault((target, handle), []).append((source, output))
    result = {}
    for target, item in by_id.items():
        if item.get("definitionId") != MODEL:
            continue
        wires = incoming.get((target, PORT), [])
        seen = {target}
        while len(wires) == 1:
            source, output = wires[0]
            if source in seen or source not in by_id:
                break
            seen.add(source)
            parent = by_id[source]
            if parent.get("definitionId") == "reroute" and output == "output":
                wires = incoming.get((source, "input"), [])
                continue
            if parent.get("definitionId") != MODEL or output != PORT:
                break
            params = node_route.effective_values(definition, parent.get("params"))
            route = node_route.select_route(definition, params, api_keys)
            if route.route_id in ("fal", "krea"):
                seconds = params.get("duration")
                known = (params.get("resolution") == "480p" and (source, PORT) not in incoming
                         and (source, "duration") not in incoming and isinstance(seconds, int) and 3 <= seconds <= 45)
                result[target] = Draft(route.route_id, route.kind == node_route.PLAN, seconds if known else None)
            break
    return result
