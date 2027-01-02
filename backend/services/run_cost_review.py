"""One-use receipts for the person's paid runs.

A browser first submits its decision with the exact run. Nothing starts
until it presents the matching receipt. Other verified clients can review a
server offer first. Both go through the same admission check. Keep only a
digest, a deadline and the quoted amounts and routes in process memory.
"""
from __future__ import annotations

import hashlib
import json
from collections import OrderedDict
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Callable, Mapping
from uuid import uuid4

from models.graph import GraphEdge, GraphNode, RunDecision, RunLine
from services import model_pricing, money, node_route, preview_drafts, run_clock


@dataclass(frozen=True)
class Receipt:
    expires: float
    content: bytes
    lines: list[RunLine]


_REVIEWS: OrderedDict[str, Receipt] = OrderedDict()
_MAX_REVIEWS = 64
_LIFETIME = 300
_CLOCKS: OrderedDict[str, float] = OrderedDict()


def issue_clock() -> str:
    """An opaque sample of *this boot's* monotonic clock, never permission.

    A tab keeps the latest sample sent before the click. Share samples
    across tabs for up to a second, so even a busy socket cannot evict
    another tab's unexpired sample. The browser supplies no elapsed time.
    """
    now = run_clock.elapsed()
    if _CLOCKS:
        last = next(reversed(_CLOCKS))
        if 0 <= now - _CLOCKS[last] < 1:
            return last
    token = uuid4().hex
    _CLOCKS[token] = now
    while len(_CLOCKS) > _LIFETIME + 1:
        _CLOCKS.popitem(last=False)
    return token


def deadline(clock: str | None) -> float | None:
    start = _CLOCKS.get(clock) if clock else None
    return None if start is None else start + _LIFETIME


def approval_deadline(clock: str | None) -> float:
    """Keep the pre-click deadline. Only an external client starts without a tab sample."""
    if clock is None:
        return run_clock.elapsed() + _LIFETIME
    return deadline(clock) or 0


def _reason(node: GraphNode, ports: Mapping[str, int], estimate: Mapping[str, Any], missing: bool) -> str:
    if estimate["classes"].get(node.id) == model_pricing.MAY_COST:
        return "your account may be charged after its allowance runs out"
    if missing:
        return "the price table is unavailable"
    reason = estimate["reasons"].get(node.id, {})
    if reason.get("kind") == "leftOut":
        return f"the estimate excludes {reason['plus']}"
    if node.id in estimate.get("unconfirmed", ()):
        return "the provider hasn’t confirmed the rate"
    if node.definition_id == preview_drafts.MODEL and preview_drafts.PORT in ports:
        return "the original draft’s length is unknown"
    if "reference_videos" in ports or "edit_video" in ports:
        return "the input video’s billable length is unknown"
    if node.id in estimate["awaitingInput"]:
        return "the input’s billable size or length is unknown"
    return "there’s no list price for these settings"


_CANVAS = "The canvas changed. Check the current inputs and run again."
_DECISION = "This decision no longer matches the run. Review the settings and run again."
_EXPIRED = "Run decisions expire after five minutes. Refresh the page and review the run again."
_REFRESH = "Refresh the page to check the current cost before you run again."
_PROVIDER = "The provider or billing method changed."
_PRICE = "The price changed."


def _refuse(message: str) -> dict[str, Any]:
    # A refusal never includes a new receipt. The tab must not resubmit.
    return {"code": "run_receipt_changed", "message": f"Nothing ran. {message}"}


def refresh_required() -> dict[str, Any]:
    return _refuse(_REFRESH)


def _amount(value: Decimal) -> str:
    return format(value.normalize(), "f")


def describe(line: RunLine) -> str:
    provider = node_route.provider_label(line.provider)
    if line.billing == "plan":
        return f"{provider} on your plan"
    if line.billing == "free":
        return f"{provider}, free"
    if line.maximum == "unknown":
        return f"{provider}, unpriced"
    return f"{provider}, up to {money.usd_upper(float(line.maximum))}"


def changed_terms(shown: list[RunLine], actual: list[RunLine], name_of: Callable[[str], str], *,
                  exact: bool = False) -> str | None:
    """A cheaper price on the same route is fine. Never trade an increase
    against a decrease on another card, or a known limit for an open cost."""
    by_id = {line.id: line for line in shown}
    if len(by_id) != len(shown) or set(by_id) != {line.id for line in actual}:
        return _CANVAS
    for line in actual:
        old = by_id[line.id]
        def explain(reason: str) -> str:
            return f"{reason} “{name_of(line.id)}” now uses {describe(line)}. Check the settings and run again."

        if (line.provider, line.routeId, line.mode, line.billing) != (old.provider, old.routeId, old.mode, old.billing):
            return explain(_PROVIDER)
        if line.runs != old.runs:
            return _DECISION
        if line.maximum == "unknown" or old.maximum == "unknown":
            if line.maximum != old.maximum or line.subtotal != old.subtotal:
                return explain(_PRICE)
        elif Decimal(line.maximum) > Decimal(old.maximum) or exact and Decimal(line.maximum) != Decimal(old.maximum):
            return explain(_PRICE)
    return None


def _params(kind: str, params: Mapping[str, Any], shot_id: str | None) -> Mapping[str, Any]:
    """Only authored inputs. A sibling's render or a shot's progress can
    change while a decision is in flight. Paper sends just its pinned input."""
    if kind == "cinema-scene" and isinstance(scene := params.get("scene"), dict):
        shots = [{k: v for k, v in shot.items() if k not in ("output", "variations", "selectedVariation")}
                 for shot in scene.get("shots") or [] if isinstance(shot, dict)
                 and (shot_id is None or shot.get("id") == shot_id)]
        return {**params, "scene": {**scene, "shots": shots}}
    if kind == "paper-source" and isinstance(paper := params.get("_paperSource"), dict):
        return {**params, "_paperSource": {k: v for k, v in paper.items() if k != "snapshots"}}
    if kind == "video-edit" and isinstance(clips := params.get("clips"), list):
        # The canvas derives speed from an authored duration when sending.
        return {**params, "clips": [{k: v for k, v in clip.items() if k != "speed"}
                                    if isinstance(clip, dict) and "duration" in clip else clip for clip in clips]}
    return params


def _matches_canvas(nodes: list[GraphNode], edges: list[GraphEdge], live: tuple[list[GraphNode], list[GraphEdge]],
                    *, scope: str, shot: tuple[str, str] | None) -> bool:
    """Compare the scoped inputs, including the order of multi-input wires.
    Run node also depends on any *new* input wired into that scope. A cluster
    intentionally only receives wires inside the selected set."""
    current, connections = live
    ids = {node.id for node in nodes}
    saved = {node.id: node for node in current}
    for node in nodes:
        now = saved.get(node.id)
        if now is None:
            # Studio-only generations can have temporary nodes. A saved
            # canvas id disappearing is always an edit.
            if scope == "studio" and not (node.id.startswith("n") and node.id[1:].isdigit()):
                continue
            return False
        shot_id = shot[1] if shot and node.id == shot[0] else None
        if node.definition_id != now.definition_id or (
            _params(node.definition_id, node.params, shot_id) != _params(now.definition_id, now.params, shot_id)
        ):
            return False

    def inputs(wires: list[GraphEdge]) -> dict[tuple[str, str | None], list[tuple[str, str | None]]]:
        values: dict[tuple[str, str | None], list[tuple[str, str | None]]] = {}
        for edge in wires:
            if edge.target not in ids or scope in ("cluster", "studio") and edge.source not in ids:
                continue
            if scope == "studio" and (edge.source not in saved or edge.target not in saved):
                continue
            values.setdefault((edge.target, edge.target_handle), []).append((edge.source, edge.source_handle))
        return values

    return inputs(edges) == inputs(connections)


@dataclass(frozen=True)
class Quote:
    estimate: dict[str, Any]
    wired: dict[str, dict[str, int]]
    lines: list[RunLine]
    missing: bool


def quote(items: list[dict[str, Any]], links: list[tuple[str, str | None, str, str | None]], *,
          definitions: Mapping[str, Mapping[str, Any]], api_keys: Mapping[str, Any],
          sizes: Mapping[str, Mapping[str, Any]], passes: int = 1) -> Quote:
    """Price the same scoped inputs for the proposal, preparation and start."""
    try:
        pricing = model_pricing.load_pricing()
    except (OSError, ValueError):
        pricing = None
    wired = model_pricing.wired_counts(items, [(src, dst, port) for src, _, dst, port in links])
    multipliers = model_pricing.run_multipliers(items, [(src, dst) for src, _, dst, _ in links])
    recipients: dict[str, dict[str, Any]] = {}
    estimate = model_pricing.estimate_run(items, pricing or {}, definitions, api_keys, multipliers, wired,
                                          sizes=sizes, links=links, recipients=recipients)
    unknown = model_pricing.open_costs(estimate)
    lines = []
    for node_id, billing in estimate["classes"].items():
        route = recipients.get(node_id)
        if not route:
            continue  # An unavailable route cannot receive a valid receipt.
        amount = estimate["priced"].get(node_id)
        high = money.decimal_usd(amount["high"]) * passes if amount else Decimal(0)
        fields = {**route, "runs": route["runs"] * passes}
        lines.append(RunLine(id=node_id, **fields, billing=billing,
                             maximum="unknown" if node_id in unknown else _amount(high),
                             subtotal=_amount(high) if amount and node_id in unknown else None))
    return Quote(estimate, wired, lines, pricing is None)


def wire_lines(lines: list[RunLine]) -> list[dict[str, Any]]:
    return [line.model_dump(exclude_none=True) | {"provider": line.provider, "routeId": line.routeId}
            for line in lines]


def accept_decision(raw: Any, cost: Mapping[str, Any], *, from_tab: bool, targets: int,
                    id_map: Mapping[str, str]) -> RunDecision | str | None:
    """Compare the offer the bar displayed, then substitute only the ids
    assigned to proposed cards. A refusal leaves the proposal open."""
    lines = [RunLine.model_validate(row) for row in cost.get("lines", [])]
    if not lines and not cost.get("paidRuns") and not cost.get("planRuns") and not cost.get("mayCostRuns"):
        return None
    scope = "node" if targets == 1 else "cluster"
    if raw is None and not from_tab:
        # An external review client can apply edits but still has to
        # request a server offer on the separate run. Never grant a clock.
        decision = RunDecision(scope=scope, passes=1, lines=lines)
    else:
        try:
            decision = RunDecision.model_validate(raw)
        except ValueError:
            return _REFRESH
        if not decision.clock:
            return _REFRESH
        if (deadline(decision.clock) or 0) <= run_clock.elapsed():
            return _EXPIRED
        if decision.scope != scope or decision.passes != 1 or decision.seed is not None:
            return _DECISION
        names = {row["ref"]: row.get("name") or "This card" for row in cost["nodes"]}
        # Accept must agree with the offer on the bar before it may
        # apply the edits. A lower charge later, at start, is safe.
        if changed := changed_terms(decision.lines, lines, lambda ref: names.get(ref, "This card"), exact=True):
            return changed
    return decision.model_copy(update={"lines": [
        line.model_copy(update={"id": id_map.get(line.id, line.id)}) for line in decision.lines]})


def check(
    run_id: str, nodes: list[GraphNode], edges: list[GraphEdge], *, review_id: str | None,
    passes: int, definitions: Mapping[str, Mapping[str, Any]], api_keys: Mapping[str, Any],
    sizes: Mapping[str, Mapping[str, Any]], name_of: Callable[[str], str], workspace: tuple[str, str | None, int],
    live_graph: Callable[[], tuple[list[GraphNode], list[GraphEdge]]],
    decision: RunDecision | None = None, history: bool = False, target: str | None = None,
    shot_id: str | None = None, seed: int | None = None, server_scope: str | None = None,
    approval_id: str | None = None, from_tab: bool = False, approved: RunDecision | None = None,
) -> dict[str, Any] | None:
    """None admits the run. A prepared receipt has status reviewed. All
    other replies refuse admission. Consume an attempted receipt even when
    the graph, provider, price or clock has moved."""
    previous = _REVIEWS.pop(review_id, None) if review_id else None
    items = [{"id": n.id, "definitionId": n.definition_id, "params": n.params} for n in nodes]
    links = [(e.source, e.source_handle, e.target, e.target_handle) for e in edges]
    priced = quote(items, links, passes=passes, definitions=definitions, api_keys=api_keys, sizes=sizes)
    estimate, lines = priced.estimate, priced.lines
    classes = estimate["classes"]
    billable = any(kind != model_pricing.FREE for kind in classes.values())
    # A tab never uses the external client's offer path, including before
    # reconnecting after a restart. Old wall-clock decisions cannot qualify.
    if (billable and from_tab and not decision) or (decision and not decision.clock):
        return refresh_required()
    if len(lines) != len(classes):
        return _refuse(_PROVIDER)
    if approved:
        if changed := changed_terms(approved.lines, lines, name_of):
            return _refuse(changed)
        # Accept is the click. Even a fresh, otherwise valid decision
        # cannot replace the one held by an accepted or deferred run.
        if approved.clock and approved != decision:
            return _refuse(_DECISION)
        if not approved.clock and from_tab and billable:
            return refresh_required()
    if not decision and not review_id and not billable:
        return None
    if review_id and not previous:
        return _refuse(_DECISION)
    if decision:
        if (decision.scope == "history") != history or decision.passes != passes or decision.seed != seed:
            return _refuse(_DECISION)
        if changed := changed_terms(decision.lines, lines, name_of):
            return _refuse(changed)
    if not history and not server_scope:
        shot = (target, shot_id) if target and shot_id else None
        scope = decision.scope if decision else "node" if target else "graph"
        if not _matches_canvas(nodes, edges, live_graph(), scope=scope, shot=shot):
            return _refuse(_CANVAS)

    # Bind every requested input, the endpoint and the exact scope that
    # survived placeholder filtering. Server-assigned ids change on each
    # attempt for graph/run and quick, so use those endpoints as identities.
    identity = ["server", server_scope] if server_scope else ["snapshot", run_id]
    content = [workspace, identity, history, target, shot_id, seed, passes, approval_id,
               [n.model_dump(mode="json") for n in nodes], links, decision.model_dump() if decision else None]
    digest = hashlib.sha256(json.dumps(content, sort_keys=True, separators=(",", ":")).encode()).digest()
    now = run_clock.elapsed()
    expires = deadline(decision.clock) if decision else now + _LIFETIME
    if expires is None or expires <= now or previous and previous.expires <= now:
        return _refuse(_EXPIRED)
    if previous:
        if previous.content != digest:
            return _refuse(_DECISION)
        if changed := changed_terms(previous.lines, lines, name_of):
            return _refuse(changed)
        return None

    token = uuid4().hex
    _REVIEWS[token] = Receipt(expires, digest, decision.lines if decision else lines)
    while len(_REVIEWS) > _MAX_REVIEWS:
        _REVIEWS.popitem(last=False)
    if decision:
        return {"status": "reviewed", "costReviewId": token, "runId": run_id}

    # A verified client without a browser decision must review this offer
    # explicitly. Its lifetime starts before that decision, never after it.
    unknown = model_pricing.open_costs(estimate)
    by_id = {node.id: node for node in nodes}
    rows = [{"id": line.id, "name": name_of(line.id), "provider": line.provider,
             "reason": _reason(by_id[line.id], priced.wired.get(line.id, {}), estimate, priced.missing)}
            for line in lines if line.id in unknown]
    total = sum((money.decimal_usd(amount["high"]) * passes for amount in estimate["priced"].values()), Decimal(0))
    message = ["Nothing ran. Review the cost before you run this again."]
    if estimate["priced"]:
        label = "listed subtotal" if rows else "list price"
        message.append(f"The {label} is {money.usd_upper(float(total))}.")
    message.extend(f"“{row['name']}” — {row['reason']}." for row in rows)
    return {"code": "run_cost_review_required", "reviewId": token, "runId": run_id,
            "items": rows, "subtotal": float(total) if estimate["priced"] else None,
            "lines": wire_lines(lines),
            "message": "\n".join(message)}
