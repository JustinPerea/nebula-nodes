"""Follow a Preview draft's origin through value-preserving graph paths.

Mirror previewDrafts.ts. Neither a pasted ID nor its format proves who made it.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Iterable, Mapping

from models.graph import DraftArrayValue, DraftIDValue, PortValueDict
from services import node_route

MODEL = "kling-v4-5-preview"
PORT = "draft_job_id"
Link = tuple[str, str | None, str, str | None]  # source, output, target, input
_CHOOSE = "Choose the provider that made this draft on the finishing card."
_MIXED = "These drafts use different providers. Connect drafts from one provider to each finishing card."


@dataclass(frozen=True)
class Draft:
    provider: str | None
    plan: bool
    seconds: int | None
    uncertain: bool = False
    mixed: bool = False
    missing: bool = False

    def routed(self, params: Mapping[str, Any]) -> dict[str, Any]:
        if not self.provider or self.uncertain or node_route.provider_choice(params) != node_route.AUTO:
            return dict(params)
        auth = {"_kreaAuth": "mcp" if self.plan else "api-token"} if self.provider == "krea" else {}
        return {**params, "_provider": self.provider, **auth}

    def mismatch(self, params: Mapping[str, Any]) -> str | None:
        if self.missing:
            return "A full video has no draft ID. Connect a 480p draft or select one in the array."
        choice = node_route.provider_choice(params)
        if self.mixed:
            return _MIXED
        if choice == node_route.AUTO and (self.uncertain or not self.provider):
            return _CHOOSE
        if not self.provider or choice in (node_route.AUTO, self.provider):
            return None
        origin = node_route.provider_label(self.provider)
        choices = origin if self.uncertain else f"Auto or {origin}"
        return (f"{origin} made this draft. {node_route.provider_label(choice)} can’t finish it. "
                f"Choose {choices} on the finishing card.")


def _selected(ports: list[str], selector: Mapping[str, Any]) -> list[str]:
    """Array Builder appends the connected slots in port order, skipping gaps."""
    params = selector.get("params") or {}
    if selector.get("definitionId") == "iterator-text":
        cap = params.get("batch_size_cap", 10)
        return ports[:cap] if isinstance(cap, int) and cap >= 1 else ports
    mode = params.get("mode", "first")
    if not ports or mode == "random":
        return ports
    try:
        index = 0 if mode == "first" else -1 if mode == "last" else int(params.get("index", 0))
        return [ports[min(index, len(ports) - 1)]]
    except (ValueError, IndexError, TypeError, OverflowError):
        return []


def connected(items: Iterable[Mapping[str, Any]], links: Iterable[Link],
              definition: Mapping[str, Any], api_keys: Mapping[str, Any], *,
              builder_slots: dict[str, list[str]] | None = None) -> dict[str, Draft]:
    """Resolve every draft before charging an upstream card. Keep selector
    positions across Router/Reroute. Never price a finish using the card's
    own duration or a duration from a different branch."""
    by_id = {item["id"]: item for item in items}
    if not definition or not any(n.get("definitionId") == MODEL for n in by_id.values()):
        return {}
    incoming: dict[str, dict[str | None, list[tuple[str, str | None]]]] = {}
    for source, output, target, handle in links:
        incoming.setdefault(target, {}).setdefault(handle, []).append((source, output))

    def trace(target: str) -> Draft:
        pending = [(src, out, ()) for src, out in incoming[target][PORT]]
        seen = set()
        origins: set[tuple[str, bool]] = set()
        builders: dict[str, list[str]] = {}
        lengths: set[int | None] = set()
        uncertain = len(pending) != 1
        while pending:
            source, output, selections = pending.pop()
            key = (source, output, selections)
            if key in seen:
                continue
            seen.add(key)
            if len(seen) > 2 * len(by_id):
                # A cyclic graph (or too many nested selection paths) can't
                # establish a provider. Normal graph validation also checks cycles.
                uncertain = True
                break
            parent = by_id.get(source, {})
            kind = parent.get("definitionId")
            inputs = incoming.get(source, {})
            params = parent.get("params") or {}
            if kind == MODEL and output == PORT and not selections:
                params = node_route.effective_values(definition, params)
                if PORT in inputs or (params.get("resolution") != "480p" and "resolution" not in inputs):
                    return Draft(None, False, None, missing=True)
                route = node_route.select_route(definition, node_route.with_wired_blockers(
                    definition, params, {port: len(wires) for port, wires in inputs.items()}), api_keys)
                if route.route_id in ("fal", "krea"):
                    origins.add((route.route_id, route.kind == node_route.PLAN))
                    seconds = params.get("duration")
                    known = (params.get("resolution") == "480p" and "resolution" not in inputs and "duration" not in inputs
                             and isinstance(seconds, int) and 3 <= seconds <= 45)
                    lengths.add(seconds if known else None)
                else:
                    uncertain = True
                continue
            if ((kind == "reroute" and output == "output") or (kind == "preview" and output == "input")
                    or (kind == "router" and output in ("out1", "out2", "out3"))):
                ports = ["input"]
            elif (kind == "array-selector" and output == "item") or (kind == "iterator-text" and output == "text"):
                ports = ["array"]
                selections = (*selections, source)
            elif kind == "array-builder" and output == "array" and selections:
                # Execution uses these exact connected slots, including
                # any that produce no value. Unwired gaps never count.
                builders[source] = [f"item{i}" for i in range(1, 9) if f"item{i}" in inputs]
                ports = _selected(builders[source], by_id[selections[-1]])
                selections = selections[:-1]
            elif kind == "combine-text" and output == "text":
                ports = [p for p in ("text1", "text2", "text3") if p in inputs]
                template = params.get("template")
                if template:
                    ports = [p for p in ports if "{" + p + "}" in str(template)]
                if len(ports) != 1 or (template and template != "{" + ports[0] + "}"):
                    uncertain = True
            else:
                uncertain = True
                continue
            if not ports:
                uncertain = True
            for port in ports:
                wires = inputs.get(port, [])
                if len(wires) != 1:
                    uncertain = True
                pending.extend((src, out, selections) for src, out in wires)
        # Only builders feeding a Preview draft input reach this trace.
        # The selected slot may itself be empty. Its neighbours must
        # not move into it even when a provider was chosen by hand.
        if builder_slots is not None:
            builder_slots.update(builders)
        if len(origins) != 1:
            return Draft(None, False, None, uncertain=True, mixed=bool(origins))
        provider, plan = origins.pop()
        return Draft(provider, plan, lengths.pop() if not uncertain and len(lengths) == 1 else None, uncertain)

    return {ref: trace(ref) for ref, item in by_id.items()
            if item.get("definitionId") == MODEL and PORT in incoming.get(ref, {})}


def build_array(ports: Iterable[PortValueDict | None]) -> dict[str, Any]:
    """Preserve the provenance of each item, including nested arrays."""
    items, tags = [], {}
    for port in ports:
        index = str(len(items))
        items.append(port.value if port is not None else None)
        if isinstance(port, DraftIDValue):
            tags[index] = {"draftProvider": port.draftProvider, "draftPlan": port.draftPlan}
        elif isinstance(port, DraftArrayValue):
            tags.update({f"{index}.{path}": tag.model_dump() for path, tag in port.draftItems.items()})
    return {"type": "Array", "value": items, **({"draftItems": tags} if tags else {})}


def array_item(port: PortValueDict, index: int, kind: str) -> dict[str, Any]:
    """Selection and iteration unwrap exactly one item, never infer from text."""
    item = port.value[index]
    result = {"type": kind, "value": item}
    if isinstance(port, DraftArrayValue):
        key = str(index % len(port.value))
        if isinstance(item, str) and key in port.draftItems:
            result.update(port.draftItems[key].model_dump())
        elif isinstance(item, list):
            children = {path[len(key) + 1:]: tag.model_dump()
                        for path, tag in port.draftItems.items() if path.startswith(key + ".")}
            if children:
                result["draftItems"] = children
    return result
