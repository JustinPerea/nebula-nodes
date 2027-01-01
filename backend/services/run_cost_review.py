"""One person's decision about a run whose price has no dependable ceiling.

A refusal returns a short-lived, single-use id. Only the person's launch can
redeem it. Keep just a digest in memory. No settings, file contents, prompts
or credentials are stored. A retry prices the actual scoped graph again.
"""
from __future__ import annotations

import hashlib
import json
import time
from collections import OrderedDict
from decimal import Decimal, ROUND_CEILING
from typing import Any, Callable, Mapping
from uuid import uuid4

from models.graph import GraphEdge, GraphNode
from services import model_pricing, node_route, preview_drafts

_REVIEWS: OrderedDict[str, tuple[float, bytes]] = OrderedDict()
_MAX_REVIEWS = 64
_LIFETIME = 300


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


def check(
    run_id: str, nodes: list[GraphNode], edges: list[GraphEdge], *, review_id: str | None,
    passes: int, definitions: Mapping[str, Mapping[str, Any]], api_keys: Mapping[str, Any],
    sizes: Mapping[str, Mapping[str, Any]], name_of: Callable[[str], str], workspace: str,
    server_scope: str | None = None,
) -> dict[str, Any] | None:
    """None admits a priced run or a matching decision. Otherwise ask again."""
    try:
        pricing = model_pricing.load_pricing()
    except (OSError, ValueError):
        pricing = None
    items = [{"id": n.id, "definitionId": n.definition_id, "params": n.params} for n in nodes]
    wired = model_pricing.wired_counts(items, [(e.source, e.target, e.target_handle) for e in edges])
    multipliers = model_pricing.run_multipliers(items, [(e.source, e.target) for e in edges])
    links = [(e.source, e.source_handle, e.target, e.target_handle) for e in edges]
    estimate = model_pricing.estimate_run(items, pricing or {}, definitions, api_keys, multipliers, wired,
                                          sizes=sizes, links=links)
    unknown = model_pricing.open_costs(estimate)
    if not unknown and not review_id:
        return None
    drafts = preview_drafts.connected(items, links, definitions.get(preview_drafts.MODEL) or {}, api_keys)
    rows, routes = [], {}
    for node in nodes:
        if node.id not in estimate["classes"]:
            continue
        definition = definitions.get(node.definition_id) or {}
        params = drafts[node.id].routed(node.params) if node.id in drafts else node.params
        ports = wired.get(node.id, {})
        routed = node_route.with_wired_blockers(definition, params, ports)
        route = node_route.select_route(definition, routed, api_keys)
        routes[node.id] = [route.provider, route.kind, route.route_id]
        if node.id in unknown:
            rows.append({"id": node.id, "name": name_of(node.id), "provider": route.provider,
                         "reason": _reason(node, ports, estimate, pricing is None)})
    subtotal = estimate["high"] * passes if estimate["high"] is not None else None
    # Include all inputs and outputs (e.g. resumable jobs), the scope that
    # survived placeholder filtering, routes and the fresh estimate.
    # /graph/run and /quick assign a new id on every request. Bind those
    # decisions to the endpoint and graph, separate from a submitted run.
    identity = ["server", server_scope] if server_scope else ["snapshot", run_id]
    scope = [workspace, identity, passes, [n.model_dump(mode="json") for n in nodes], links,
             routes, rows, estimate["priced"], subtotal]
    digest = hashlib.sha256(json.dumps(scope, sort_keys=True, separators=(",", ":")).encode()).digest()
    now = time.monotonic()
    while _REVIEWS and next(iter(_REVIEWS.values()))[0] <= now:
        _REVIEWS.popitem(last=False)
    if review_id and _REVIEWS.pop(review_id, (0, b""))[1] == digest:
        return None
    token = uuid4().hex
    _REVIEWS[token] = (now + _LIFETIME, digest)
    while len(_REVIEWS) > _MAX_REVIEWS:
        _REVIEWS.popitem(last=False)
    lines = ["Nothing ran. Review the cost before you run this again."]
    if subtotal is not None:
        amount = Decimal(str(subtotal)).quantize(Decimal("0.01"), rounding=ROUND_CEILING)
        label = "listed subtotal" if rows else "list price"
        lines.append(f"The {label} is ${amount:,.2f}.")
    lines.extend(f"“{row['name']}” — {row['reason']}." for row in rows)
    return {"code": "run_cost_review_required", "reviewId": token, "runId": run_id,
            "items": rows, "subtotal": subtotal, "message": "\n".join(lines)}
