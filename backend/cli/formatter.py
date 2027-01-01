from __future__ import annotations

import json
from collections import Counter
from typing import Any

# The readiness rule lives with the backend so the CLI and MCP server agree.
from services import money
from services.wording import collapsed_owner, collapsed_summary, port_words
from services.node_readiness import node_access  # noqa: F401 (re-exported for tests and callers)
from services.agent_name_in_sentence import in_sentence
from services.agent_params import ASSET_PARAM_TYPES
from services.canvas_pins import agent_text, note_block, one_line  # an event is one line (PR #200)
from services.canvas_undo import UNDONE_VERBS, kept_lines, nothing_went_back
from services.maker_sizes import rule_note
from services.text_cut import clean_name
from services.wording import counted
from services import node_categories
from services.node_route import all_param_definitions, route_hides, route_param_definitions


_CATEGORY_HEADINGS = {
    "image-gen": "IMAGE GENERATION",
    "video-gen": "VIDEO GENERATION",
    "text-gen": "TEXT / CHAT",
    "audio-gen": "AUDIO",
    "3d-gen": "3D GENERATION",
    "transform": "TRANSFORM",
    "analyzer": "ANALYZER",
    "utility": "UTILITY",
    "universal": "UNIVERSAL",
}


def agent_node_price(value: Any) -> str:
    """A GET /api/agent/nodes `price` ("free", {"usd": [low, high]}, null) as
    `nebula context` prints prices: free, $0.04, $0.01–0.25, no list price."""
    if isinstance(value, dict):
        value = value.get("usd")
    return _price(value)


def format_agent_nodes(rows: list[dict[str, Any]], *, ranked: bool,
                       counts: dict[str, tuple[int, int]] | None = None) -> str:
    """`nebula nodes`: GET /api/agent/nodes rows as a table by category.

    A row that runs here shows how (key, free, krea, nous) and its list price
    at default settings; one that doesn't shows what it's `missing`. Rows keep
    the route's order inside a category (ready first, then best matches).
    `ranked` (a word search) lists categories in the order their best match
    comes, so the first row is the route's first; otherwise in
    node_categories.ORDER. `counts` is category -> (run here, match) for
    the heading."""
    by_cat: dict[str, list[dict[str, Any]]] = {}
    for row in rows:
        by_cat.setdefault(str(row.get("category") or "other"), []).append(row)
    order = list(by_cat) if ranked else node_categories.ordered(by_cat)
    id_width = max([len(str(row.get("id"))) for row in rows] + [20])
    name_width = min(max([len(str(row.get("name") or "")) for row in rows] + [12]), 32)

    lines: list[str] = []
    for category in order:
        members = by_cat[category]
        heading = _CATEGORY_HEADINGS.get(category, category.upper())
        ready, matched = (counts or {}).get(category, (sum(1 for row in members if row.get("runsWith")),
                                                       len(members)))
        lines.append(f"{heading} ({ready} of {matched} run here)" if ready != matched
                     else f"{heading} ({matched})")
        for row in members:
            head = f"  {str(row.get('id')):<{id_width}}  {str(row.get('name') or ''):<{name_width}}"
            if row.get("runsWith"):
                line = f"{head}  {str(row['runsWith']):<5} {agent_node_price(row.get('price'))}"
                if row.get("needsKeyFor"):
                    line += f"  (at its defaults; {_cli_words(str(row['needsKeyFor']))})"
            else:
                line = f"{head}  {row.get('missing') or 'needs setup'}"
            lines.append(line.rstrip())
        lines.append("")
    # Who can be billed past a free allowance (a Hugging Face Space route's
    # `billing`, on a row that runs free here), as every other agent surface
    # says it: once per distinct note, naming its nodes.
    billed: dict[str, list[str]] = {}
    for row in rows:
        if row.get("runsWith") and row.get("billing"):
            billed.setdefault(str(row["billing"]), []).append(str(row.get("id")))
    for note, ids in billed.items():
        lines.append(f"BILLING: {', '.join(ids)}: {_cli_words(note)}")
    return "\n".join(lines).rstrip("\n")


def _cli_words(text: str) -> str:
    """describe_node's and find_nodes' MCP-worded data in `nebula` words: the
    CLI names its own command, never the MCP tool (PR #203), from the one table
    (services/agent_words.cli_words). Refusals arrive already worded for the CLI."""
    from services.agent_words import cli_words

    return cli_words(text)


def _route_takes(node: dict[str, Any], route: dict[str, Any]) -> str:
    """What one route of a route-table node takes that differs from the
    PARAMS list (all_param_definitions): its own params, and the shared
    params it narrows (route_param_definitions), e.g. "resolution
    768sq|1k|2k|4k; grounding"."""
    union = {str(p.get("key")): p for p in all_param_definitions(node)}
    parts: list[str] = []
    for param in route_param_definitions(node, str(route.get("id"))):
        key = str(param.get("key"))
        if key.startswith("_") or param.get("hidden"):
            continue
        whole = union.get(key) or {}
        if param.get("options") != whole.get("options"):
            parts.append(f"{key} " + "|".join(str(o.get("value") if isinstance(o, dict) else o)
                                               for o in param.get("options") or []))
        elif (param.get("min"), param.get("max")) != (whole.get("min"), whole.get("max")):
            parts.append(f"{key} {param.get('min', '')}-{param.get('max', '')}")
        elif not any(key == str(p.get("key")) for p in node.get("sharedParams") or []):
            parts.append(key)
    return "; ".join(parts)


def format_node_detail(node: dict[str, Any]) -> str:
    """Format full detail for a single node (nebula info output)."""
    lines: list[str] = []
    name = node.get("displayName", node["id"])
    lines.append(f"{name} ({node['id']})")

    provider = node.get("apiProvider", "?")
    key = node.get("envKeyName", "?")
    if isinstance(key, list):
        key = " or ".join(key)
    routes_list = node.get("routes") if isinstance(node.get("routes"), list) else []
    optional_keys = list(dict.fromkeys(str(k) for route in routes_list if isinstance(route, dict)
                                       for k in route.get("optionalKeys") or []))
    if not key and optional_keys:
        # A keyless route: runs with no key, uses this one when set.
        key = f"none (optional {' or '.join(optional_keys)})"
    pattern = node.get("executionPattern", "?")
    lines.append(f"Provider: {provider} | Key: {key} | Exec: {pattern}")
    routes = node.get("routes") if isinstance(node.get("routes"), list) else []
    if routes:
        # A route-table node (services/node_route.py): one line per provider
        # route, in Auto order, and how to pick one.
        lines.append("ROUTES (_provider; auto takes the first with its key set, or a keyless one):")
        for route in routes:
            keys = " or ".join(str(k) for k in route.get("keys") or []) or (
                f"none (optional {' or '.join(str(k) for k in route['optionalKeys'])})"
                if route.get("optionalKeys") else "-")
            tags = [tag for tag in ("maker" if route.get("maker") else "",
                                    f"Krea plan {route['plan']}" if route.get("plan") else "") if tag]
            lines.append(f"  {str(route.get('id')):<16}{str(route.get('provider')):<14}{keys}"
                         + (f"  ({', '.join(tags)})" if tags else ""))
            takes = _route_takes(node, route)
            if takes:
                lines.append(f"  {'':<16}takes {takes}")
            # What this provider doesn't offer, one line: "no Seed".
            hides = route_hides(node, str(route.get("id")))
            if hides:
                lines.append(f"  {'':<16}{'; '.join(hides)}")
        lines.append("  Changing _provider is the person's call: `nebula propose` it; direct edits are refused.")
    lines.append("")

    inputs = node.get("inputPorts", [])
    if inputs:
        lines.append("INPUTS:")
        for p in inputs:
            req = "required" if p.get("required") else "optional"
            lines.append(f"  {p['id']:<16}{p['dataType']:<10}{req}")
        lines.append("")

    outputs = node.get("outputPorts", [])
    if outputs:
        lines.append("OUTPUTS:")
        for p in outputs:
            # A gate output is withheld on some runs; nodes wired to it are then skipped.
            gate = "gate" if p.get("conditional") else ""
            lines.append(f"  {p['id']:<16}{p['dataType']:<10}{gate}".rstrip())
        lines.append("")

    params = node.get("params", [])
    if routes:
        # Shared params and each route's own (services/node_route.py), once each.
        params = all_param_definitions(node)
    if params:
        lines.append("PARAMS:")
        for p in params:
            default = p.get("default", "")
            ptype = p.get("type", "")
            detail = f"{p['key']:<20}{ptype:<10}{default}"
            opts = p.get("options", [])
            if opts:
                # Show values (what `nebula set` accepts), not labels (UI display strings).
                # If label differs from value, annotate as "value (label)" so both are visible.
                parts = []
                for o in opts:
                    val = o.get("value", "")
                    lbl = o.get("label", "")
                    part = f"{val} ({lbl})" if lbl and lbl != val else str(val)
                    only = o.get("visibleWhen")
                    if only:
                        part += f" {{{_option_condition(only, p.get('visibleWhen') or {})}}}"
                    parts.append(part)
                detail += f"  [{', '.join(parts)}]"
            if p.get("min") is not None or p.get("max") is not None:
                lo = p.get("min", "")
                hi = p.get("max", "")
                detail += f"  min={lo} max={hi}"
            for controller, table in (p.get("defaultBy") or {}).items():
                # Grouped by value, every entry listed: an agent needs to know
                # which models leave the default.
                by_value: dict[str, list[str]] = {}
                for v, d in table.items():
                    by_value.setdefault(str(d), []).append(str(v))
                listed = "; ".join(f"{d} for {', '.join(vs)}" for d, vs in by_value.items())
                detail += f"  (default by {controller}: {listed})"
            vis = p.get("visibleWhen")
            if vis:
                conds = [f"{k}={v}" for k, vals in vis.items() for v in vals]
                detail += f"  (when {', '.join(conds[:3])})"
            source = ASSET_PARAM_TYPES.get(str(ptype))
            if source:
                detail += f"  (a {source['noun']} id; {source['list']} lists them)"
            lines.append(f"  {detail}")
        lines.append("")

    size_note = rule_note(node)
    if size_note:
        lines.append(f"SIZE: {size_note}")
        lines.append("")

    board = node.get("moodboardAdapter")
    if isinstance(board, dict):
        lines.extend(_moodboard_lines(board))
        lines.append("")

    return "\n".join(lines)


def _moodboard_lines(board: dict[str, Any]) -> list[str]:
    """What a wired moodboard does here (describe_node's moodboardAdapter):
    the card's line, then the channel, weight, ports it skips and the params
    or routes that change it, on one line."""
    route = f" (on {board['route']})" if board.get("route") else ""
    lines = [f"MOODBOARD: {board.get('line')}{route}"]
    parts = [str(board.get("channel") or board.get("note") or "")]
    weight = board.get("weight") if isinstance(board.get("weight"), dict) else None
    if weight:
        span = weight.get("range")
        parts.append(" ".join(str(bit) for bit in (
            "weight", weight.get("mode"), weight.get("field") or weight.get("param"),
            f"{span[0]}-{span[1]}" if isinstance(span, list) and len(span) == 2 else None) if bit))
    if board.get("needsWired"):
        parts.append(f"needs {', '.join(board['needsWired'])} connected")
    if board.get("never"):
        parts.append(f"never {', '.join(board['never'])}")
    for variant in board.get("variants") or []:
        when = ", ".join(f"{key}={value}" for key, value in (variant.get("when") or {}).items())
        slots = variant.get("slots")
        said = (f"up to {slots[0].get('max')}" if isinstance(slots, list) and slots and variant.get("line") == board.get("line")
                else variant.get("line"))
        parts.append(f"{when}: {said}")
    parts = [part for part in parts if part]
    if parts:
        lines.append("  " + " · ".join(parts))
    return lines


def _option_condition(only: dict[str, list[Any]], param_when: dict[str, list[Any]]) -> str:
    """When an option is offered: "not for model=a|b" when that is the shorter
    way to say it against the param's own visibleWhen (claude-chat effort
    xhigh isn't offered for Opus 4.6 / Sonnet 4.6), else "only model=a|b"."""
    conds = []
    for key, values in only.items():
        allowed = [str(v) for v in values]
        scope = [str(v) for v in param_when.get(key) or []]
        excluded = [v for v in scope if v not in allowed]
        if scope and set(allowed) <= set(scope) and len(excluded) < len(allowed):
            conds.append(f"not for {key}={'|'.join(excluded)}")
        else:
            conds.append(f"only {key}={'|'.join(allowed)}")
    return "; ".join(conds)


def _nodes(count: int) -> str:
    return f"{count} node" if count == 1 else f"{count} nodes"


def format_keys(settings: dict[str, Any], nodes: list[dict[str, Any]]) -> str:
    """Format which provider keys are set (nebula keys output).

    `settings` is MCP get_settings' view (project_client.get_settings):
    `configured` maps each key's name to true or false, so there is no part
    of a key here to print."""
    configured_map = settings.get("configured") if isinstance(settings.get("configured"), dict) else {}

    key_to_nodes: dict[str, list[str]] = {}
    # A keyless route's optionalKeys: the node runs without the key and uses
    # it when set.
    optional_to_nodes: dict[str, list[str]] = {}
    all_keys: set[str] = {str(name) for name in configured_map}
    for n in nodes:
        env = n.get("envKeyName", "")
        keys_list = env if isinstance(env, list) else [env] if env else []
        for k in keys_list:
            all_keys.add(k)
            key_to_nodes.setdefault(k, []).append(n.get("displayName", n["id"]))
        optional = {str(k) for route in n.get("routes") or [] if isinstance(route, dict)
                    for k in route.get("optionalKeys") or []} - set(keys_list)
        for k in sorted(optional):
            all_keys.add(k)
            optional_to_nodes.setdefault(k, []).append(n.get("displayName", n["id"]))

    configured: list[str] = []
    missing: list[str] = []

    for key_name in sorted(all_keys):
        node_names = key_to_nodes.get(key_name, [])
        optional_names = optional_to_nodes.get(key_name, [])
        count = len(node_names)
        users = node_names + optional_names
        preview = ", ".join(users[:3])
        if len(users) > 3:
            preview += ", ..."
        uses = f"{counted(len(users), 'node')} ({preview})" if users else "no node uses it"
        if configured_map.get(key_name) is True:
            configured.append(f"  {key_name:<25}{'set':<10}{uses}")
        elif count or not optional_names:
            missing.append(f"  {key_name:<25}{'':10}{_nodes(count)} unavailable")
        else:
            missing.append(f"  {key_name:<25}{'':10}optional: {counted(len(optional_names), 'node')} "
                           f"{'runs' if len(optional_names) == 1 else 'run'} without it ({preview})")

    lines: list[str] = []
    if configured:
        lines.append("CONFIGURED KEYS:")
        lines.extend(configured)
        lines.append("")
    if missing:
        lines.append("NOT CONFIGURED:")
        lines.extend(missing)
        lines.append("")

    shown = []
    if settings.get("executionMode"):
        shown.append(f"execution mode {settings['executionMode']}")
    if settings.get("batchSizeCap") is not None:
        shown.append(f"batch cap {settings['batchSizeCap']}")
    if settings.get("kreaConnectionMode"):
        shown.append(f"Krea via {settings['kreaConnectionMode']}")
    if settings.get("exportFolder"):
        shown.append(f"exports to {settings['exportFolder']}")
    routing = settings.get("routing") or {}
    if routing:
        shown.append("routing " + ", ".join(f"{node} → {choice}" for node, choice in sorted(routing.items())))
    if shown:
        lines.append(f"SETTINGS: {'; '.join(shown)}")
    lines.append("Set or not set only: the CLI has no person token, so it never shows any part of a key. "
                 "`nebula providers` checks that they work.")
    return "\n".join(lines)


def format_providers(status: dict[str, Any]) -> str:
    """Format MCP provider_status' view (nebula providers output)."""
    providers = status.get("providers") or {}
    lines = ["PROVIDERS (free, read-only checks, kept 5 minutes; --refresh checks again):"]
    if not providers:
        lines.append("  (none reported)")
    width = max([len(str(name)) for name in providers] + [8]) + 2
    for name, row in providers.items():
        if not isinstance(row, dict):
            continue
        checked = str(row.get("lastChecked") or "")[:16].replace("T", " ")
        when = f"checked {checked}" if checked and row.get("status") != "not_configured" else ""
        detail = f"  {row['detail']}" if row.get("detail") else ""
        lines.append(f"  {str(name):<{width}}{str(row.get('status') or '?'):<22}{when}{detail}".rstrip())
    krea = status.get("krea") or {}
    if krea:
        pending = " (sign-in waiting for the person, in Settings)" if krea.get("signInPending") else ""
        error = f": {krea['error']}" if krea.get("error") else ""
        lines.append("")
        lines.append(f"Krea account: {krea.get('status') or 'unknown'}{pending}{error}")
    return "\n".join(lines)


def format_graph(state: dict[str, Any], node_defs: dict[str, dict[str, Any]] | None = None) -> str:
    """Format current graph state (nebula graph output)."""
    nodes = state.get("nodes", [])
    edges = state.get("edges", [])

    if not nodes:
        return "Graph is empty."

    lines: list[str] = []
    lines.append("NODES:")
    for n in nodes:
        nid = n["id"]
        defn = node_defs.get(n["definitionId"], {}) if node_defs else {}
        name = defn.get("displayName", n["definitionId"])
        params_str = "  ".join(f"{k}={v}" for k, v in n.get("params", {}).items())
        outputs = n.get("outputs", {})
        status = ""
        if outputs:
            first_out = next(iter(outputs.values()), {})
            val = first_out.get("value", "") if isinstance(first_out, dict) else ""
            if val:
                status = f" -> {val}"
        lines.append(f"  {nid:<6}{name:<25}{params_str}{status}")

    if edges:
        lines.append("")
        lines.append("CONNECTIONS:")
        for e in edges:
            lines.append(f"  {e['source']}:{e['sourceHandle']} -> {e['target']}:{e['targetHandle']}")

    lines.append("")
    return "\n".join(lines)


def format_selection(selection: dict[str, Any]) -> str:
    """Format the bounded live canvas selection for human and agent callers."""
    nodes = selection.get("nodes", [])
    if not nodes:
        # Only a duplicate or a paste selected: the note still says so.
        if selection.get("tabOnlyNote"):
            return "No live canvas nodes selected.\n\n" + str(selection["tabOnlyNote"])
        return "No live canvas nodes selected."

    lines = [f"SELECTED NODES ({len(nodes)}):"]
    for node in nodes:
        node_id = node.get("id", "?")
        name = node.get("displayName") or node.get("definitionId") or "unknown"
        definition_id = node.get("definitionId", "unknown")
        lines.append(f"  {node_id:<8}{name} ({definition_id})")
        params = node.get("params")
        if params:
            lines.append(f"    params: {json.dumps(params, ensure_ascii=False, sort_keys=True)}")
        output_ports = node.get("outputPorts") or []
        if output_ports:
            lines.append(f"    outputs: {', '.join(str(port) for port in output_ports)}")

    connections = selection.get("connections", [])
    if connections:
        lines.append("")
        lines.append("RELATED CONNECTIONS:")
        for edge in connections:
            lines.append(
                f"  [{edge.get('relation', 'related')}] "
                f"{edge.get('source')}:{edge.get('sourceHandle')} -> "
                f"{edge.get('target')}:{edge.get('targetHandle')}"
            )

    missing = selection.get("missingNodeIds") or []
    if missing:
        lines.append("")
        lines.append("Ignored stale IDs: " + ", ".join(str(node_id) for node_id in missing))
    if selection.get("tabOnlyNote"):
        # A duplicated or pasted node only the person's tab has (PR #199).
        lines.append("")
        lines.append(str(selection["tabOnlyNote"]))
    return "\n".join(lines)


def _price(value: Any) -> str:
    if value in ("free", "by input size", "by audio length"):
        return str(value)
    if isinstance(value, (list, tuple)) and len(value) == 2:
        return money.usd_estimate(float(value[0]), float(value[1]))
    return "no list price"


def format_price_line(detail: dict[str, Any]) -> str | None:
    """`nebula info`'s PRICE line, from describe_node's answer
    (GET /api/agent/nodes/<id>): free, the price at default settings, the
    rate a node priced from its input's size is checked at, or no list price."""
    price = detail.get("price")
    if price == "free":
        return "PRICE: free"
    if not isinstance(price, dict):
        note = detail.get("priceNote")
        return f"PRICE: no list price. {note}" if note else "PRICE: no list price"
    unconfirmed = " (unconfirmed)" if price.get("unconfirmed") else ""
    if price.get("byInputSize"):
        return f"PRICE: {price['byInputSize']}{unconfirmed}"
    at = price.get("atDefaultsUsd")
    if isinstance(at, list) and len(at) == 2:
        billed = f" on {price['billedBy']}" if price.get("billedBy") else ""
        return f"PRICE: {_price(at)} per run at default settings{billed}{unconfirmed}"
    return "PRICE: no list price at default settings"


def format_billing_line(detail: dict[str, Any]) -> str | None:
    """`nebula info`'s BILLING line, from describe_node's answer: who can be
    billed past a free allowance (a Hugging Face Space route's `billing`),
    once per distinct note; None when no route has one."""
    notes = [str(route["billing"]) for route in detail.get("routes") or []
             if isinstance(route, dict) and route.get("billing")]
    unique = list(dict.fromkeys(_cli_words(note) for note in notes))
    return f"BILLING: {' '.join(unique)}" if unique else None


# What an older copy decided in a catalog restore, by name (start_here's
# catalogRestore; `nebula projects` prints the same).
_RESTORE_ROWS = (
    ("reverted", "Went back to the copy's version"),
    ("cameBack", "Deleted after the copy, now back"),
    ("backInTrash", "Restored after the copy, in Recently deleted again"),
)


def catalog_restore_lines(restore: dict[str, Any], *, canvas_block: bool = False) -> list[str]:
    """One line per kind of outcome a catalog restore reported, with names.
    ``canvas_block``: the CANVAS NOT SAVED block follows, so the waiting
    canvas is left to it (design, PR #199: said once)."""
    lines = []
    for key, label in _RESTORE_ROWS:
        listed = [row for row in restore.get(key) or [] if isinstance(row, dict)]
        # Only what still holds (rows marked current: false moved since).
        rows = [row for row in listed if row.get("current") is not False]
        count = max(restore.get(f"{key}Count") or 0, len(listed)) - (len(listed) - len(rows))
        if count <= 0:
            continue
        names = ", ".join(str(row.get("name")) for row in rows)
        more = count - len(rows)
        lines.append(f"  {label}: {names}{f' and {more} more' if more > 0 else ''}")
    if restore.get("kind") == "restored" and restore.get("damagedReadWhole") is False:
        # Design, PR #199: only unread project records may be missing.
        from services.catalog_recovery import restore_said_more

        # Design, PR #199: "no project is missing" only when nothing
        # else is said (the person's rule), never beside a left-out project.
        if restore.get("damagedRecordsUnread") is False and restore_said_more(restore):
            lines.append("  Damaged file not read whole, after its project records: every record in it was read")
        elif restore.get("damagedRecordsUnread") is False:
            lines.append("  Damaged file not read whole, after its projects: no project is missing")
        else:
            lines.append("  Damaged file not read whole: changes after the copy may be missing")
    recovered = restore.get("recoveredCanvas")
    if isinstance(recovered, dict) and recovered.get("id") and recovered.get("current") is not False:
        lines.append(f"  Live canvas saved as its own project: {recovered.get('nameNow') or recovered.get('name')} "
                     f"({recovered['id']})")
    waiting = restore.get("canvasNotFiled")
    if isinstance(waiting, dict) and waiting.get("current") is not False and not canvas_block:
        lines.append(f"  Live canvas not saved as a project yet: the list is at its {waiting.get('reason')} limit")
    return lines


# Proposed wording; design hasn’t seen it. The one place the line lives.
TAB_KEPT_LINE = "A tab is open, but it’s keeping edits of its own, so its view isn’t shared."


def tab_state_line(view: Any, node_count: int | None = None) -> str:
    """Whether anyone is looking at the canvas, in the design’s states: no
    tab, a tab that keeps edits of its own (``view.kept``: its view isn’t shared),
    a tab whose view report is over 30 s old (``view.stale``), or watching,
    which says what the view shows from ``view.onScreen`` (a count, sent when the
    visible area is known) and the canvas’s ``node_count``. A payload from before
    ``view.connected`` reads as no tab while stale."""
    view = view if isinstance(view, dict) else {}
    stale = bool(view.get("stale", True))
    if not view.get("connected", not stale):
        return "No Nebula tab is open."
    if view.get("kept"):
        # The tab keeps edits of its own: its view is hidden by design, not old.
        return TAB_KEPT_LINE
    if stale:
        return "A tab is open, but its view is more than 30 s old."
    if node_count == 0:
        return "Watching: an empty canvas."
    on_screen = view.get("onScreen")
    if node_count is None or not isinstance(on_screen, int) or isinstance(on_screen, bool):
        return "Watching: the canvas."
    on_screen = max(0, min(on_screen, node_count))
    if on_screen == node_count:
        return "Watching: the one node on screen." if node_count == 1 else f"Watching: all {node_count} nodes on screen."
    if on_screen == 0:
        return "Watching: the one node is off screen." if node_count == 1 else f"Watching: none of the {node_count} nodes on screen."
    return f"Watching: {on_screen} of {node_count} nodes on screen."


def format_start(start: dict[str, Any]) -> str:
    """Render GET /api/agent/start (services/agent_start.py) for `nebula context`:
    the canvas, pins, proposals, boards, the nodes that run here with prices,
    the spend limits and what to do next. The boards' `read` and `use` lines
    and NEXT's build, propose and point lines are the exact commands, so a
    first build needs neither `nebula apply --help` nor `nebula info
    nebula-moodboard`."""
    from services import node_categories

    lines: list[str] = []
    restore = start.get("catalogRestore") or {}
    waiting = start.get("canvasNotFiled") or {}
    if restore.get("note"):
        # Nebula restored a damaged project list (services/project_store.py).
        lines.append(f"PROJECT LIST RESTORED: {restore['note']}")
        lines.extend(catalog_restore_lines(restore, canvas_block=bool(waiting.get("note"))))
    if waiting.get("note"):
        # The live canvas isn't a project and the list had no room to save it.
        state = "room now" if waiting.get("roomNow") else f"{waiting.get('reason')} limit"
        lines.append(f"CANVAS NOT SAVED AS A PROJECT ({state}): {waiting['note']}")
    canvas = start.get("canvas") or {}
    project = canvas.get("project") or {}
    title = f"{project.get('name')} ({project.get('id')})" if project else "no project open"
    lines.append(f"CANVAS: {title}, {counted(canvas.get('nodeCount', 0), 'node')}")
    lines.append(f"  {tab_state_line(canvas.get('view'), canvas.get('nodeCount'))}")
    selection = canvas.get("selection") or []
    lines.append(f"  selected: {', '.join(selection) if selection else 'nothing'}")
    if canvas.get("tabOnlyNote"):
        lines.append(f"  {canvas['tabOnlyNote']}")
    for agent in canvas.get("agents") or []:
        target = agent.get("target") or {}
        if "surface" in target:
            lines.append(f"  {agent.get('name')}'s cursor is on {_surface_words(target, agent.get('anchorNames'))}")
            continue
        at = target.get("nodeId") or (f"({target.get('x')},{target.get('y')})" if target else "?")
        lines.append(f"  {agent.get('name')}'s cursor is at {at}")
    for node in canvas.get("nodes") or []:
        state = f" [{node['state']}]" if node.get("state") not in (None, "unknown", "idle") else ""
        inputs = f" <- {', '.join(node['inputsFrom'])}" if node.get("inputsFrom") else ""
        params = node.get("params") or {}
        shown = ", ".join(f"{key}={json.dumps(value, ensure_ascii=False)}" for key, value in params.items())
        more = f", +{node['moreParams']} more" if node.get("moreParams") else ""
        lines.append(f"  {node.get('id')}  {node.get('name')} ({node.get('definitionId')}){state}{inputs}")
        if shown:
            lines.append(f"      {shown}{more}")
    others = canvas.get("others") or {}
    if others:
        lines.append("  also: " + ", ".join(f"{node_id} {name}" for node_id, name in others.items()))
    if canvas.get("more"):
        lines.append(f"  ({canvas['more']})")

    pins = start.get("pins") or {}
    lines.append("")
    lines.append(f"PINS ({pins.get('openCount', 0)} open) — requests from the person:")
    for pin in pins.get("open") or []:
        anchor = pin.get("anchor") or {}
        at = anchor.get("nodeId") or f"({anchor.get('x')},{anchor.get('y')})"
        lines.append("  " + pin_line(f"{pin.get('id')} on {at}", pin.get("text")))
    if pins.get("more"):
        lines.append(f"  ({pins['more']})")

    proposals = start.get("proposals") or {}
    if proposals.get("count"):
        lines.append("")
        lines.append(f"PROPOSALS ({proposals['count']} waiting for the person):")
        for proposal in proposals.get("open") or []:
            note = json.dumps(str(proposal.get("note") or ""), ensure_ascii=False)
            lines.append(f"  {proposal.get('id')} by {proposal.get('agent')}: {note} "
                         f"(expires in {_minutes(proposal.get('expiresInSeconds'))}{_cant_run(proposal)})"
                         f"{ledger_hold_note(proposal.get('ledgerHold'))}")
        if proposals.get("more"):
            lines.append(f"  ({proposals['more']})")

    boards = start.get("boards") or {}
    lines.append("")
    lines.append(f"BOARDS ({boards.get('count', 0)}):")
    for row in boards.get("rows") or []:
        analyzed = "analyzed" if row.get("analyzed") else "not analyzed"
        direction = f" — {row['direction']}" if row.get("direction") else ""
        lines.append(f"  {row.get('id')}  {row.get('name')} [{row.get('where')}] "
                     f"{counted(row.get('images', 0), 'image')}, {analyzed}{direction}")
    if boards.get("more"):
        lines.append(f"  ({boards['more']})")
    if boards.get("read"):
        lines.append(f"  {boards['read']}.")
    if boards.get("use"):
        lines.append(f"  {boards['use']}")

    nodes = start.get("nodes") or {}
    lines.append("")
    lines.append(f"NODES THAT RUN HERE ({nodes.get('ready', 0)} of {nodes.get('total', 0)}; "
                 "price per run at default settings):")
    for category, ids in (nodes.get("byCategory") or {}).items():
        listed = ", ".join(f"{node_id} {_price(price)}" for node_id, price in ids.items())
        lines.append(f"  {node_categories.label(category)}: {listed}")
    for access, ids in (nodes.get("runsWith") or {}).items():
        lines.append(f"  runs with {access}: {', '.join(ids)}")
    rest = nodes.get("rest") or {}
    if rest:
        lines.append("  not shown: " + ", ".join(f"{count} {category}" for category, count in rest.items()))
    for note in nodes.get("notes") or []:
        lines.append(f"  {note}")
    if nodes.get("krea"):
        lines.append(f"  Krea account: {nodes['krea']}")
    if nodes.get("more"):
        lines.append(f"  ({nodes['more']})")
    unready = int(nodes.get("total") or 0) - int(nodes.get("ready") or 0)
    if unready > 0:
        # `nebula nodes` is find_nodes' twin: what runs here by default, the rest with --all.
        lines.append(f"  ({unready} more can't run here yet: `nebula nodes --all` lists them with what each needs)")

    spend = start.get("spend") or {}
    lines.append("")
    per_run = spend.get("perRunUsd")
    per_run_text = f"{_usd(float(per_run))} per run" if isinstance(per_run, (int, float)) else "no per-run limit"
    if spend.get("note"):
        # The limits couldn't be read (a settings file Nebula can't read).
        lines.append(f"SPEND: {spend['note']}")
    elif not spend.get("limited", True):
        lines.append(f"SPEND: not limited ({per_run_text} for agents)")
    else:
        limit = spend.get("limitUsd")
        used = float(spend.get("usedUsd") or 0)
        window = f" in the last {spend['window']}" if spend.get("window") else ""
        budget = (f"{_usd(used)} of {_usd(float(limit))} used{window}" if isinstance(limit, (int, float))
                  else f"{_usd(used)} used{window}, no budget limit")
        if spend.get("budget") == "app":
            shared_limit = spend.get("sharedLimitUsd")
            shared_used = float(spend.get("sharedUsedUsd") or 0)
            budget += (f"; every outside agent together {_usd(shared_used)} of {_usd(float(shared_limit))}"
                       if isinstance(shared_limit, (int, float))
                       else f"; every outside agent together {_usd(shared_used)}, no limit")
        plan = spend.get("kreaPlanRuns") or {}
        plan_limit = plan.get("limit")
        plan_text = f"Krea plan runs {plan.get('used') or 0} of {plan_limit if plan_limit is not None else 'no limit'}"
        lines.append(f"SPEND: {per_run_text}; {spend.get('budget')} budget {budget}; {plan_text}")
        daily = spend.get("daily")
        if isinstance(daily, dict):
            lines.append(f"  {daily_total_line(daily)}")
        if spend.get("ledgerNote"):
            lines.append(f"  {spend['ledgerNote']}")
        lines.append("  (a run over a limit goes through `nebula propose`; `nebula spend` has the detail)")

    nxt = start.get("next") or {}
    events = nxt.get("events") or {}
    lines.append("")
    lines.append("NEXT:")
    for key in ("describe", "build", "propose", "point", "pins"):
        if nxt.get(key):
            lines.append(f"  {nxt[key]}")
    lines.append(f"  Events cursor {events.get('cursor')} (journal {events.get('journal')}).")
    return "\n".join(lines)


def collapsed_line(name: str, summary: str, port: str | None = None) -> str:
    """Design: “Preview” · moodboard bundle, 51 KB. Add --verbose to print it.
    With ``port`` (a node with more than one port of results): “Preview”’s images · list of 12, 3 KB. …"""
    return f"{collapsed_owner(name, port)} · {summary}. Add --verbose to print it."


def format_run_results(results: dict[str, Any], node_defs: dict[str, dict[str, Any]] | None = None, *,
                       verbose: bool = False, names: Any = None, port_labels: Any = None) -> str:
    """Format execution results. A dict, a list or a string over 200 characters
    prints as one summary line unless ``verbose``. ``names`` is the node names as
    the canvas shows them: a dict, or a function that returns one (called only
    when a value collapses); a node it doesn’t know shows by its id. ``port_labels``
    is {node id: {port id: label}} the same way: a node with more than one port of
    results names the port in each summary line."""
    outputs = results.get("results", {})
    errors = results.get("errors", {})
    duration = results.get("duration", 0)

    shown_names: dict[str, str] | None = None

    def name_of(nid: str) -> str:
        nonlocal shown_names
        if shown_names is None:
            found = names() if callable(names) else names
            shown_names = dict(found or {})
        return shown_names.get(nid) or nid

    shown_labels: dict[str, dict[str, str]] | None = None

    def port_of(nid: str, port_id: str) -> str:
        nonlocal shown_labels
        if shown_labels is None:
            found = port_labels() if callable(port_labels) else port_labels
            shown_labels = dict(found or {})
        return port_words((shown_labels.get(nid) or {}).get(port_id), port_id)

    lines: list[str] = []
    for nid, node_outputs in outputs.items():
        if isinstance(node_outputs, dict):
            for port_id, port_val in node_outputs.items():
                val = port_val.get("value", "") if isinstance(port_val, dict) else port_val
                port_type = port_val.get("type") if isinstance(port_val, dict) else None
                summary = None if verbose else collapsed_summary(port_type, val)
                if summary:
                    port = port_of(nid, str(port_id)) if len(node_outputs) > 1 else None
                    lines.append(collapsed_line(name_of(nid), summary, port))
                else:
                    lines.append(f"{nid}: {val}")
        else:
            lines.append(f"{nid}: done")

    for nid, notes in (results.get("notes") or {}).items():
        for note in notes:
            lines.append(f"{nid}: note — {note}")

    for nid, err in errors.items():
        lines.append(f"{nid}: ERROR — {err}")

    # A gate upstream withheld these nodes' input, so they never ran (and cost nothing).
    for nid, reason in (results.get("skipped") or {}).items():
        lines.append(f"{nid}: skipped — {reason}")

    if duration is not None:
        lines.append(f"\nCompleted in {duration}s")
    return "\n".join(lines)


def _brief(value: Any, limit: int = 70) -> str:
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    text = " ".join(str(text).split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _node_lines(node: dict[str, Any], *, open_on_canvas: bool = True) -> list[str]:
    """One node as look_at_canvas and get_project give it (`nebula look`,
    `nebula project show`): its line, then its error, an input's file name,
    params, a universal node's ports (from its model) and which outputs
    exist."""
    lines: list[str] = []
    pos = node.get("position")
    size = node.get("size")
    where = f"@({pos['x']:.0f},{pos['y']:.0f})" if pos else "@(?)"
    if size:
        where += f" {size['width']}×{size['height']}"
    screen = ""
    if node.get("onScreen") is False:
        screen = " off-screen"
    model = f" ({node['model']})" if node.get("model") else ""
    lines.append(f"  {node.get('id', '?'):<6}{node.get('name', '?')}{model} [{node.get('state', '?')}] {where}{screen}")
    if node.get("error"):
        # Why its last run failed, as the card says it.
        hint = f" ({node['errorHint']})" if node.get("errorHint") else ""
        # A stop at a call only the person may make says how to propose it in
        # its last sentence: whole (PR #203).
        error = node["error"] if node.get("stopped") else _brief(node["error"], 300)
        lines.append(f"        error: {error}{hint}")
    if node.get("fileName"):
        # The name the canvas shows for its file (filePath is the stored
        # copy): services/upload_names.py.
        lines.append(f"        file: {json.dumps(str(node['fileName']), ensure_ascii=False)}")
    file_names = node.get("fileNames")
    if isinstance(file_names, dict):
        # Its other file params, by the same name rule.
        for key, name in file_names.items():
            if key != "filePath" and name:
                lines.append(f"        file ({key}): {json.dumps(str(name), ensure_ascii=False)}")
    params = {k: v for k, v in (node.get("params") or {}).items() if v not in (None, "", {}, [])}
    if params:
        lines.append(f"        params: {_brief(params, 110)}")
    ports = node.get("ports")
    if isinstance(ports, dict):
        line = (f"        ports: in {', '.join(ports.get('inputs') or []) or '(none)'}"
                f" → out {', '.join(ports.get('outputs') or []) or '(none)'}")
        if ports.get("unconfirmed"):
            line += f" (unconfirmed: {', '.join(ports['unconfirmed'])})"
        lines.append(line)
    ready = [f"{port} ({info.get('type') or '?'})" for port, info in (node.get("outputs") or {}).items()
             if isinstance(info, dict) and info.get("available")]
    if ready:
        where_file = f"  (nebula path {node.get('id')} for the file)" if open_on_canvas else ""
        lines.append(f"        outputs ready: {', '.join(ready)}{where_file}")
    return lines


def format_snapshot(snapshot: dict[str, Any]) -> str:
    """Render GET /api/canvas/snapshot as a compact picture of the canvas."""
    lines: list[str] = []
    view = snapshot.get("view") or {}
    viewport = view.get("viewport")
    area = view.get("visibleArea")
    if not view.get("reported"):
        lines.append("VIEW: no browser has reported the canvas yet (positions/states unknown)")
    else:
        age = view.get("secondsAgo")
        stale = f". {tab_state_line(view)}" if view.get("stale") else ""
        zoom = f"zoom {viewport['zoom']:.2f}" if viewport else "zoom ?"
        if area:
            span = (f"showing x {area['x']:.0f}…{area['x'] + area['width']:.0f}, "
                    f"y {area['y']:.0f}…{area['y'] + area['height']:.0f}")
        else:
            span = "visible area unknown"
        lines.append(f"VIEW: {zoom}, {span} (reported {age}s ago){stale}")

    selection = snapshot.get("selection") or []
    lines.append(f"SELECTED: {', '.join(selection) if selection else 'nothing'}")
    if snapshot.get("tabOnlyNote"):
        # Nodes only the person's tab has.
        lines.append(f"  {snapshot['tabOnlyNote']}")

    pins = [pin for pin in snapshot.get("pins") or [] if isinstance(pin, dict)]
    if pins:
        # Before NODES: the person's requests are the first thing an agent should read.
        open_count = sum(1 for pin in pins if pin.get("status") == "open")
        lines.append("")
        lines.append(f"PINS ({open_count} open) — notes from the person:")
        for pin in pins:
            lines.append(f"  {format_pin(pin)}")
        if open_count:
            lines.append('  (act on a note, then: nebula pin resolve <id> --say "...")')

    proposals = [p for p in snapshot.get("proposals") or [] if isinstance(p, dict)]
    if proposals:
        lines.append("")
        lines.append(f"PROPOSALS ({len(proposals)} waiting for the person):")
        for proposal in proposals:
            left = proposal.get("expiresInSeconds")
            expires = f" (expires in {_minutes(left)}{_cant_run(proposal)})" if isinstance(left, (int, float)) else ""
            note = json.dumps(str(proposal.get("note") or ""), ensure_ascii=False)
            lines.append(f"  {proposal.get('id', '?')} by {proposal.get('agent') or 'an agent'}: {note}{expires}"
                         f"{ledger_hold_note(proposal.get('ledgerHold'))}")
        lines.append("  (nebula proposal <id> --wait to hear the decision)")

    nodes = snapshot.get("nodes") or []
    total = snapshot.get("nodeCount", len(nodes))
    truncated = " (truncated)" if snapshot.get("truncated") else ""
    lines.append("")
    lines.append(f"NODES ({total}){truncated}:")
    if not nodes:
        lines.append("  (canvas is empty)")
    for node in nodes:
        lines.extend(_node_lines(node))

    edges = snapshot.get("edges") or []
    if edges:
        lines.append("")
        lines.append("CONNECTIONS:")
        for edge in edges:
            lines.append(f"  {edge.get('source')}.{edge.get('sourceHandle')} → {edge.get('target')}.{edge.get('targetHandle')}")

    agents = snapshot.get("agents") or []
    if agents:
        lines.append("")
        lines.append("AGENT CURSORS:")
        for agent in agents:
            target = agent.get("target") or {}
            if "surface" in target:
                at = "on " + _surface_words(target, agent.get("anchorNames"))
            elif "nodeId" in target:
                at = "at " + target["nodeId"] + (f".{target['handle']}" if target.get("handle") else "")
            else:
                at = f"at ({target.get('x', 0):.0f},{target.get('y', 0):.0f})"
            say = f' "{agent["say"]}"' if agent.get("say") else ""
            lines.append(f"  {agent.get('name')} {at}{say} ({agent.get('secondsAgo')}s ago)")

    events = snapshot.get("events")
    if isinstance(events, dict) and events.get("cursor") is not None:
        lines.append("")
        lines.append(f"EVENTS: cursor {events['cursor']} (nebula watch --since {events['cursor']})")
    return "\n".join(lines)


def _surface_words(target: dict[str, Any], names: Any = None) -> str:
    """Where a cursor on a surface item is, as `nebula look` and `agents`
    say it: moodboard “Desert light”, image 12 (note); character “Mara”,
    view 2; style “Dusk grain” (prompt). The names come with the event
    (anchorNames); without them, the item's ids."""
    surface = str(target.get("surface") or "moodboard")
    key, sub_word = {"character": ("character", "view"), "style": ("style", "")}.get(surface, ("board", "image"))
    noun = surface if surface in ("character", "style") else "moodboard"
    item = str(target.get("itemId") or "")
    item_id, _, sub_id = item.partition("/")
    names = names if isinstance(names, dict) else {}
    shown = clean_name(names.get(key))  # the server cleans it already; an older one may not
    name = shown or clean_name(item_id) or "?"
    words = f"{noun} “{name}”" if shown else f"{noun} {name}"
    if sub_id and sub_word:
        words += f", {sub_word} {names.get(sub_word) or sub_id}"
    if target.get("part"):
        words += f" ({target['part']})"
    return words


def _ago(iso: Any, now: float | None = None) -> str:
    from datetime import datetime
    import time as _time

    if not isinstance(iso, str):
        return ""
    try:
        seconds = max(0, int((now if now is not None else _time.time()) - datetime.fromisoformat(iso).timestamp()))
    except ValueError:
        return ""
    if seconds < 60:
        return "just now"
    if seconds < 3600:
        return f"{seconds // 60}m ago"
    if seconds < 86400:
        return f"{seconds // 3600}h ago"
    return f"{seconds // 86400}d ago"


def quote_note(text: Any) -> str:
    """A one-line note in quotes, JSON-escaped."""
    return json.dumps(str(text or ""), ensure_ascii=False)


def pin_line(head: str, text: Any, tail: str = "", indent: str = "    ", after: str = "") -> str:
    """`head: "note"tail after` for a one-line note. A note of several lines
    goes under `head tail:`, each line indented the same (`indent`, two past
    the two-space row it sits in), blank lines empty: the lines the person
    typed keep their shape, lists included (PR #200, design 2026-10-28). The
    channel push prints it the same way. `after` (an answer) follows the
    note, as on one line: under it, on its own line at the row's indent,
    where no line of the note can start."""
    note = agent_text(text)  # an output path: no control byte, no variation selector (design)
    if "\n" not in note:
        return f"{head}: {quote_note(note)}{tail}{after}"
    block = f"{head}{tail}:\n" + note_block(note, indent)
    return block + (f"\n{indent[:-2]}{after.strip()}" if after else "")


def format_pin(pin: dict[str, Any], now: float | None = None) -> str:
    """One pin as `pin_8c41d2aa on n4: "warmer" (12m ago)`."""
    anchor = pin.get("anchor") or {}
    if "nodeId" in anchor:
        where = f"on {anchor['nodeId']}"
    else:
        try:
            where = f"at ({float(anchor.get('x', 0)):.0f},{float(anchor.get('y', 0)):.0f})"
        except (TypeError, ValueError):
            where = "on the canvas"
        if pin.get("detached") and pin.get("detachedFrom"):
            where += f" (its node {pin['detachedFrom']} was removed)"
    head = f"{pin.get('id', '?')} {where}"
    reply = pin.get("reply") or {}
    if pin.get("status") == "resolved" and reply:
        name = (reply.get("agent") or {}).get("name")
        agent = in_sentence(str(name)) if name else "an agent"
        answer = json.dumps(agent_text(reply.get("text"), multiline=False), ensure_ascii=False)
        return pin_line(head, pin.get("text"), after=f" — resolved by {agent}: {answer}")
    ago = _ago(pin.get("createdAt"), now)
    return pin_line(head, pin.get("text"), f" ({ago})" if ago else "")


def _actor_label(actor: dict[str, Any] | None) -> str:
    actor = actor or {}
    if actor.get("kind") == "agent":
        return str(actor.get("name") or "Agent")
    if actor.get("kind") == "person":
        return "Person"
    if actor.get("kind") == "system":  # Nebula itself, e.g. a proposal expiring
        return "Nebula"
    return "Unnamed client"


def format_event(event: dict[str, Any]) -> str:
    """One journal event as `[57] 14:03:08  Person  moved n3, n4`."""
    import time as _time

    at = event.get("at")
    clock = _time.strftime("%H:%M:%S", _time.localtime(at / 1000)) if isinstance(at, (int, float)) else "--:--:--"
    kind = str(event.get("kind") or "")
    data = event.get("data") or {}
    summary = str(event.get("summary") or kind)
    if kind == "canvas.replaced" and data.get("proposalsKept"):
        # A reopen of the open project (design, PR #199, 3): its ids stay.
        # Design: "open proposals still open" only when any were open
        # (an event from before the count says it as before), and the nodes
        # that got Nebula ids, counted.
        parts = ["node ids kept"]
        if not isinstance(data.get("proposalsOpen"), int) or data["proposalsOpen"] > 0:
            parts.append("open proposals still open")
        renamed = data.get("renumberedCount")
        if not isinstance(renamed, int):
            renamed = len(data["renumbered"]) if isinstance(data.get("renumbered"), dict) else 0
        if renamed:
            parts.append("1 node got a Nebula id" if renamed == 1 else f"{renamed} nodes got Nebula ids")
        summary = f"Reopened the open project — {', '.join(parts)}; run nebula look"
    elif kind == "canvas.replaced":
        summary = f"Canvas replaced ({data.get('reason') or 'import'}) — node ids restarted; run nebula look"
    elif kind == "canvas.cleared":
        summary = "Cleared the canvas — run nebula look"
    elif kind == "node.params" and data.get("values"):
        shown = ", ".join(
            f"{key}={_brief(json.dumps(value, ensure_ascii=False) if isinstance(value, str) else value, 40)}"
            for key, value in list(data["values"].items())[:3]
        )
        summary = f"{summary}: {shown}"
    elif kind == "run.failed" and data.get("error"):
        # A stop at a call only the person may make says how to propose: whole
        # (PR #203).
        error = data["error"] if data.get("proposalNeeded") is True else _brief(data["error"], 100)
        summary = f"{summary}: {error}"
    elif kind == "run.skipped" and data.get("reason"):
        summary = f"{summary}: {_brief(data['reason'], 100)}"
    elif kind == "pin.added" and data.get("pinId"):
        summary = f"{summary} — nebula pin resolve {data['pinId']} --say \"...\" when done"
    elif kind == "pin.resolved" and data.get("pinId"):
        summary = f"answered note {data['pinId']}: {_brief(data.get('reply') or '', 100)}"
    elif kind == "pin.removed" and data.get("pinId"):
        summary = f"deleted note {data['pinId']}"
    elif kind == "proposal.created" and data.get("proposalId"):
        summary = f"{summary} — waiting for the person (nebula proposal {data['proposalId']} --wait)"
    elif kind == "proposal.accepted" and data.get("proposalId"):
        mapped = ", ".join(f"{ref} → {node_id}" for ref, node_id in (data.get("idMap") or {}).items())
        runs = data.get("runNodeIds") or []
        summary = f"accepted proposal {data['proposalId']}" + (f": {mapped}" if mapped else "")
        if runs:
            summary += f". Run pending for {', '.join(runs)}"
    elif kind == "proposal.run_canceled" and data.get("proposalId"):
        summary = f"The run for accepted proposal {data['proposalId']} didn’t start."
    elif kind == "proposal.rejected" and data.get("proposalId"):
        reason = f': "{_brief(data["reason"], 100)}"' if data.get("reason") else ""
        summary = f"rejected proposal {data['proposalId']}{reason}"
    elif kind == "proposal.accept_refused" and data.get("proposalId"):
        limit = data.get("limit") or {}
        top = limit.get("max") if isinstance(limit.get("max"), int) and not isinstance(limit.get("max"), bool) else None
        # A limit with no max reads by its kind alone, never "None".
        what = {"depth": f"nested more than {top} levels deep" if top is not None else "nested too deeply to save",
                "values": f"holding more than {top:,} values" if top is not None else "too complex to save",
                "nodes": f"holding more than {top:,} nodes" if top is not None else "holding more nodes than it saves",
                "connections": (f"holding more than {top:,} connections" if top is not None
                                else "holding more connections than it saves"),
                "size": (f"over Nebula's save limit of {top / (1024 * 1024):g} MiB" if top is not None
                         else "too large to save")}.get(limit.get("kind")) or "too complex to save"
        summary = (f"the person's Accept of proposal {data['proposalId']} was refused: the canvas would be {what}; "
                   f"it is still open (withdraw it and propose something smaller)")
    elif kind == "proposal.reopened" and data.get("proposalId"):
        summary = (f"{summary} — waiting for the person again "
                   f"(nebula proposal {data['proposalId']} --wait)")
    return f"[{event.get('seq', '?')}] {clock}  {_actor_label(event.get('actor'))}  {one_line(summary)}"


def format_events(response: dict[str, Any]) -> str:
    return "\n".join(format_event(event) for event in response.get("events") or [])


def _cant_run(proposal: dict[str, Any]) -> str:
    """"; 1 node can't run here" for a proposal brief with `cantRun` (canvas_proposals.brief)."""
    count = proposal.get("cantRun")
    if not isinstance(count, int) or isinstance(count, bool) or count <= 0:
        return ""
    return f"; {count} node{'s' if count != 1 else ''} can't run here"


def _minutes(seconds: Any) -> str:
    try:
        seconds = max(0, int(seconds))
    except (TypeError, ValueError):
        return "?"
    if seconds < 60:
        return f"{seconds}s"
    return f"{round(seconds / 60)} min"


def _cost_line(cost: dict[str, Any]) -> str:
    """What the proposed run spends, by cost class (model_pricing.cost_class,
    canvas_proposals.summarize_cost): paid runs with their providers and the
    list-price figure, runs that may bill the person's own account, runs on
    their Krea plan, and free runs. Design, PR #203: "up to 1 paid
    run (fal) and 1 on the person's Krea plan, $0.03 at list prices". A plan
    run is never "free", never "runs locally" and never in the figure; a
    free run that calls a provider (a sourced $0, Idol without a token) says
    which, never "runs locally"."""
    up_to = "up to " if cost.get("upTo") else ""
    paid = _count(cost.get("paidRuns"))
    may = _count(cost.get("mayCostRuns"))
    plan = _count(cost.get("planRuns"))
    free = _count(cost.get("freeRuns"))
    entries = [entry for entry in cost.get("nodes") or [] if isinstance(entry, dict)]
    # Each part is tagged one way (design, PR #203): by where its runs go, as ids, with a count
    # per id once there's more
    # than one: "1 paid run (openai) and 1 free (huggingface)", "3 paid runs
    # (2 anthropic, 1 krea) and 2 free (1 fal, 1 local)". A free run goes
    # where it runs (a Space's "huggingface", `runsOn`), else to its
    # provider, else it runs locally.
    paid_ids = [str(entry["provider"]) for entry in entries
                if entry.get("kind") not in ("plan", "mayCost", "free") and entry.get("provider")]
    # Without an entry for each paid run (an older backend's cost): its
    # providers, as before.
    paid_tag = _tags(paid_ids, paid) if len(paid_ids) == paid else (
        f" ({', '.join(cost.get('providers') or [])})" if cost.get("providers") else "")
    # A free run with no place runs locally, so every free run is counted
    # once; without an entry for each (an older backend's cost), none is
    # tagged by place (PR #203).
    free_ids = ["local" if entry.get("label") == LOCAL_LABEL else str(entry.get("runsOn") or entry.get("provider") or "local")
                for entry in entries if entry.get("kind") == "free"]
    # Entries that don't match the count, more or fewer: none is tagged,
    # not even "(runs locally)", rather than tagging the first few (design).
    free_unsure = bool(free_ids) and len(free_ids) != free
    if len(free_ids) != free:
        free_ids = []
    # "run" goes on the first class only and carries through the rest, and
    # a class that stands alone keeps it (design, PR #203): "1 paid
    # run (google), 1 on the person's Krea plan and 1 free (fal)", "1 run on
    # the person's Krea plan and 1 free (local)", "1 free run (fal)".
    runs = lambda count: f"run{'s' if count != 1 else ''}"  # noqa: E731
    alone = sum(1 for count in (paid, may, plan, free) if count) <= 1
    parts: list[str] = []
    first = lambda count: runs(count) + " " if not parts else ""  # noqa: E731
    if paid:
        parts.append(f"{paid} paid {first(paid)}".rstrip() + paid_tag)
    if may:
        names = ", ".join(str(row.get("name")) for row in cost.get("mayCost") or [])
        parts.append(f"{may} {first(may)}that may bill the person's own account ({names})")
    if plan:
        parts.append(f"{plan} {first(plan)}on the person's Krea plan")
    if free or not parts:
        if set(free_ids) <= {"local"}:
            # Every free run is local (or no entry says where): "(runs
            # locally)" when they are the whole run, else tagged as the
            # paid part is, "1 paid run (openai) and 1 free (local)" (design, PR #203).
            where = "" if free_unsure else (" (runs locally)" if alone else (" (local)" if free_ids else ""))
        else:
            where = _tags(free_ids, free)
        parts.append(f"{free} free {first(free)}".rstrip() + where)
    line = up_to + _and(parts)
    if not paid:
        return line
    estimate = cost.get("estimate")
    if not estimate or estimate.get("high") is None:
        return line + ", no list price"
    low, high = float(estimate.get("low") or 0), float(estimate["high"])
    amount = money.usd_estimate(low, high)
    if estimate.get("open"):
        return line + f", listed subtotal {amount}"
    return line + f", {amount} at list prices"


# A local node's cost entry (canvas_proposals.cost_for).
LOCAL_LABEL = "free · runs locally"


def _tags(ids: list[str], total: int) -> str:
    """Where a part's runs go: "(fal)" when every run goes to one place,
    "(1 fal, 1 local)" by count when they go to several (ids in order, local
    last), and "" when none is known. A part with runs it can't place names
    only the ones it can, by count."""
    counts = Counter(ids)
    if not counts:
        return ""
    if len(counts) == 1 and len(ids) == total:
        return f" ({ids[0]})"
    order = sorted(counts, key=lambda where: (where == "local", where))
    return " (" + ", ".join(f"{counts[where]} {where}" for where in order) + ")"


def _count(value: Any) -> int:
    try:
        return max(0, int(value or 0))
    except (TypeError, ValueError):
        return 0


def _and(parts: list[str]) -> str:
    """"a", "a and b", "a, b and c"."""
    if len(parts) <= 1:
        return "".join(parts)
    return f"{', '.join(parts[:-1])} and {parts[-1]}"


def daily_total_line(daily: dict[str, Any]) -> str:
    """The daily total over everything that isn't the person, as `nebula
    context` and `nebula spend` print it: the limit as Settings writes it
    ("$5"), used and left to the cent."""
    from services import agent_spend

    limit = daily.get("limitUsd")
    used = money.usd_spent(float(daily.get("usedUsd") or 0))
    if not isinstance(limit, (int, float)) or isinstance(limit, bool):
        return f"Daily total, everything that isn't the person, last 24 hours: no limit ({used} used)"
    left = money.usd_spent(float(daily.get("leftUsd") or 0))
    return (f"Daily total, everything that isn't the person, last 24 hours: "
            f"{agent_spend.limit_usd(limit)}, {used} used, {left} left")


def _usd(amount: float) -> str:
    """Settings and budgets use their own rounding. Run prices use money.usd_estimate."""
    if amount <= 0:
        return "$0"
    if amount >= 10:
        return f"${round(amount)}"
    if amount >= 0.1:
        return f"${amount:.2f}"
    return f"${float(f'{amount:.2g}'):g}"


def ledger_hold_note(hold: Any, now: float | None = None) -> str:
    """" <sentence>" after a waiting proposal's line while the spend ledger's
    hold it waited in still holds (``ledgerHold``, agent_spend.hold_line),
    else "": the proposal's note never holds it, since its end time would go
    stale (PR #242)."""
    import time as _time

    from services.agent_spend import hold_line

    line = hold_line(hold, _time.time() if now is None else now)
    return f" {line}" if line else ""


def format_proposal(view: dict[str, Any], *, created: bool = False, now_ms: float | None = None) -> str:
    """A proposal as the person will see it: what it adds, connects, sets and runs.

    The verbs are a column 8 wide (the widest, "connects", plus a space), so
    every value starts in the same column."""
    import time as _time

    proposal_id = view.get("id", "?")
    status = view.get("status") or "open"
    now = now_ms if now_ms is not None else _time.time() * 1000
    left = (float(view.get("expiresAt") or 0) - now) / 1000
    where = _ASSET_DECIDE_IN.get(str(view.get("decideIn") or "")) if view.get("kind") else None
    if created:
        head = f"Proposal {proposal_id} is {where or 'on the canvas'} for the person (expires in {_minutes(left)})."
    else:
        name = (view.get("agent") or {}).get("name")
        agent = in_sentence(str(name)) if name else "an agent"
        when = f", expires in {_minutes(left)}" if status == "open" else ""
        reason = f" — {view['reason']}" if view.get("reason") and status != "open" else ""
        note = json.dumps(str(view.get("note") or ""), ensure_ascii=False)
        head = f"{proposal_id} by {agent} [{status}{when}]{reason}: {note}"
    wait = view.get("wait") if isinstance(view.get("wait"), dict) else {}
    if status == "open":
        head += ledger_hold_note(wait.get("ledgerHold"), now / 1000)
    lines = [head]
    if view.get("kind"):
        # A project's or a board's (services/asset_proposals.py): what it changes, no graph.
        lines.extend(_asset_change_lines(view, where))
        if created:
            lines.append(f"Check the outcome: nebula proposal {proposal_id} --wait")
        return "\n".join(lines)
    # After Accept the agent needs the result of the separate run decision.
    # Printing the original plan here could promise a run the person declined.
    has_run_status = status == "accepted" and bool(view.get("runStatus"))
    if has_run_status:
        lines.append(f"  outcome  {format_proposal_outcome(view)}")
    elif view.get("plan"):
        # The card's own line under the note, word for word (node names, the
        # model and who pays, the run chip's price).
        lines.append(f"  card     {view['plan']}")
    for node in view.get("nodes") or []:
        cost = (node.get("cost") or {}).get("label") or "?"
        pos = node.get("position") or {}
        try:
            where = f"  @({float(pos.get('x', 0)):.0f},{float(pos.get('y', 0)):.0f})"
        except (TypeError, ValueError):
            where = ""
        lines.append(f"  adds     {node.get('ref')}  {node.get('name') or node.get('definitionId')}  [{cost}]{where}")
    for edge in view.get("edges") or []:
        lines.append(f"  connects {edge.get('source')}.{edge.get('sourceHandle')} → {edge.get('target')}.{edge.get('targetHandle')}")
    for change in view.get("params") or []:
        keys = ", ".join((change.get("changes") or {}).keys())
        lines.append(f"  sets     {change.get('nodeId')}: {keys}")
    for edge in view.get("removedEdges") or []:
        # Wires its model change drops: the new model has no port for them.
        lines.append(f"  removes  {edge.get('source')}.{edge.get('sourceHandle')} → "
                     f"{edge.get('target')}.{edge.get('targetHandle')}")
    if not has_run_status:
        run = view.get("run") or []
        if run:
            lines.append(f"  runs     {', '.join(run)} — {_cost_line(view.get('cost') or {})}")
        else:
            lines.append("  runs     nothing until the person chooses")
    if status == "open":
        # The run's nodes that can't run here: if the person accepts, it fails at them.
        for row in (view.get("cost") or {}).get("notReady") or []:
            if isinstance(row, dict):
                lines.append(f"  can't    {row.get('ref') or row.get('nodeId')}  {row.get('name') or ''}: "
                             f"{row.get('missing') or 'not set up here'}")
    if created:
        lines.append(f"Check the outcome: nebula proposal {proposal_id} --wait")
    return "\n".join(lines)


def saved_canvas_message(result: Any) -> str | None:
    """The design's agent reply when Nebula saved the person's canvas as its own
    project before this write (PR #199, the design's rule (a)): the reply's
    `savedCanvas.message`, or None. Every printer of a canvas write prints it
    after its action line, so an agent on the CLI learns
    what the JSON says: a project was made, and where its write went."""
    saved = result.get("savedCanvas") if isinstance(result, dict) else None
    message = saved.get("message") if isinstance(saved, dict) else None
    return message if isinstance(message, str) and message.strip() else None


def with_saved_canvas(line: str, result: Any) -> str:
    """``line``, then the design's saved-canvas reply on its own line when there is one."""
    message = saved_canvas_message(result)
    return f"{line}\n{message}" if message else line


def format_applied(result: dict[str, Any], *, undo: bool = True) -> str:
    """`nebula apply`'s result: what changed, then each new node's id for the
    next command, then how to undo it (a steps plan prints one undo line for
    all its steps instead, so `undo=False` there)."""
    lines = [with_saved_canvas(f"Applied: {result.get('summary') or 'no change'}.", result)]
    refs = {node_id: ref for ref, node_id in (result.get("idMap") or {}).items()}
    for node in result.get("added") or []:
        node_id = str(node.get("id") or "")
        lines.append(f"  {refs.get(node_id, '?')} → {node_id}  {node.get('name') or node.get('definitionId') or ''}".rstrip())
    arrange = result.get("arrange")
    if isinstance(arrange, dict) and arrange.get("message"):
        lines.append(f"  Arrange: {arrange['message']}")
    # Universal nodes (OpenRouter, Nous Portal, Replicate) whose model was set:
    # the ports it gave them, or why they have only their basic ones.
    for node_id, ports in (result.get("modelPorts") or {}).items():
        if isinstance(ports, dict):
            lines.append(f"  Ports of {node_id} ({ports.get('model')}): in {', '.join(ports.get('inputs') or []) or '-'}; "
                         f"out {', '.join(ports.get('outputs') or []) or '-'}")
    for node_id, note in (result.get("modelPortNotes") or {}).items():
        lines.append(f"  Ports of {node_id}: {note}")
    # Placeholders: the nodes this apply made pending, or made ready.
    if result.get("pending"):
        lines.append(f"  Placeholders (runs skip them until ready): {', '.join(result['pending'])}. "
                     f"When they're ready: nebula apply --ready {' --ready '.join(result['pending'])}")
    if "ready" in result:
        lines.append(f"  Ready: {', '.join(result['ready']) or 'none'}"
                     + (f"; not placeholders: {', '.join(result['notPending'])}" if result.get("notPending") else ""))
    token = (result.get("undo") or {}).get("token") if undo else None
    if token:
        minutes = int((result["undo"].get("expiresInSeconds") or 0) // 60)
        lines.append(f"  Undo: nebula undo {token}  (for {minutes} minutes; parts changed or run since stay)")
    return "\n".join(lines)




def format_undone(result: dict[str, Any]) -> str:
    """`nebula undo`'s result: what went back, then each part left as it was."""
    status = result.get("status")
    if status == "already-undone":
        return result.get("message") or "Already undone; nothing changed."
    if status == "skipped":
        # The server's message lists each part too (for MCP and HTTP callers);
        # here they go on their own lines below, so line one leaves them out.
        lines = [nothing_went_back(result.get("skipped") or [])]
    else:
        done = ", ".join(f"{verb} {len(result.get(key) or [])}" for key, verb in UNDONE_VERBS if result.get(key))
        # Not the server's message when nothing was counted: it lists the parts
        # left too, and they go on their own lines below.
        lines = [f"Undone: {done}." if done else (
            "Undone: no change." if result.get("skipped") or result.get("undoId") else
            result.get("message") or "Undone: no change.")]
    # What the edit's deletes removed, put back with the nodes (design, 2026-10-23).
    pins = result.get("reattached") or []
    if pins:
        lines.append(f"  Back on {'its node' if len(pins) == 1 else 'their nodes'}: {', '.join(pins)}")
    for row in result.get("pinsLeft") or []:
        lines.append(f"  Couldn't re-attach {row.get('id')}: {row.get('reason')}")
    reopened = result.get("reopened") or []
    if reopened:
        lines.append(f"  Reopened: {', '.join(reopened)}")
    for row in result.get("notReopened") or []:
        lines.append(f"  Couldn't reopen {row.get('id')}: {row.get('reason')}")
    for line in kept_lines(result.get("skipped") or []):
        lines.append(f"  {line}")
    return "\n".join(lines)


def format_step_stop(number: int, total: int, reason: str, applied: list[dict[str, Any]]) -> str:
    """Why a steps plan stopped, and what the steps before it left on the canvas."""
    lines = [f"error: step {number} of {total} was refused, so it and the steps after it weren't applied: {reason}"]
    if not applied:
        lines.append("Nothing was applied.")
        return "\n".join(lines)
    done = "Step 1 was applied and stays" if len(applied) == 1 else f"Steps 1-{len(applied)} were applied and stay"
    lines.append(f"{done} on the canvas:")
    for index, result in enumerate(applied, start=1):
        mapped = ", ".join(f"{ref} → {node_id}" for ref, node_id in (result.get("idMap") or {}).items())
        lines.append(f"  step {index}: {result.get('summary') or 'no change'}" + (f" ({mapped})" if mapped else ""))
    rest = f"step {number}" if number == total else f"steps {number}-{total}"
    lines.append(f"To finish, fix step {number} and apply {rest} on their own, "
                 "using the node ids above in place of those +refs.")
    return "\n".join(lines)


# Where the person decides an asset proposal (its view's `decideIn`).
_ASSET_DECIDE_IN = {"projects": "on the Projects screen", "moodboard-studio": "in Moodboard Studio",
                    "commons": "in the Commons"}


def _asset_value(value: Any) -> str:
    if value is None:
        return "automatic"
    return ("on" if value else "off") if isinstance(value, bool) else str(value)


def _commons_edit_line(edit: Any) -> str:
    """One commons proposal edit (services/commons_proposals.py) in one line."""
    if not isinstance(edit, dict) or len(edit) != 1:
        return "  sets   ?"
    what, body = next(iter(edit.items()))
    body = body if isinstance(body, dict) else {}
    if what == "correction":
        leaf = str(body.get("field_path") or "?").removesuffix(".value")
        value = json.dumps(body.get("value"), ensure_ascii=False)
        if leaf == "keywords":
            return f"  sets   keywords {'+' if body.get('op') == 'add' else '−'} {value}"
        return f"  sets   {leaf} → {value}"
    if what == "region" and "id" not in body:
        return f"  sets   new region {json.dumps(str(body.get('label') or ''), ensure_ascii=False)} at {body.get('box')}"
    # Text the agent wrote (label, note, why) is quoted; a role, status or box isn't.
    parts = [f"{key} {json.dumps(value, ensure_ascii=False) if key in ('label', 'note', 'why') else value}"
             for key, value in body.items() if key != "id"]
    return f"  sets   {what} {body.get('id')}: {', '.join(parts)}"


def _asset_change_lines(view: dict[str, Any], where: str | None) -> list[str]:
    lines = [f"  asks   {view.get('summary') or 'a change'}"]
    if view.get("kind") == "commons":
        # The summary names no reference (design, PR #202: it is the Agent log's
        # words); the proposing agent's own view still says which one.
        target = (view.get("target") or {}).get("id")
        if target:
            lines.append(f"  on     Commons reference {target}")
        lines.extend(_commons_edit_line(edit) for edit in (view.get("change") or {}).get("edits") or [])
    for key, values in (view.get("change") or {}).items():
        if isinstance(values, dict):
            label = {"cover": "cover", "sendNotes": "“Moodboard notes to generators”"}.get(key, key)
            lines.append(f"  sets   {label}: {_asset_value(values.get('from'))} → {_asset_value(values.get('to'))}")
            lost = values.get("lostPin") if key == "cover" else None
            if isinstance(lost, dict):
                lines.append(f"  was    pinned {lost.get('url')}, whose image is gone: that pin no longer counts")
    if where and view.get("status", "open") == "open":
        lines.append(f"  decide {where}")
    return lines


def format_proposal_outcome(view: dict[str, Any]) -> str:
    """The person's decision in one line, with or without `--wait`."""
    status = view.get("status")
    if status == "accepted" and view.get("kind"):
        applied = view.get("applied") or {}
        if "cover" in applied:
            return ("Accepted by the person: the cover is automatic again." if applied["cover"] is None
                    else f"Accepted by the person: the cover is now {applied['cover']}.")
        if applied.get("sendNotes"):
            return "Accepted by the person: the moodboard’s notes now go to generators."
        if isinstance(applied.get("edits"), list):
            count = len(applied["edits"])
            return f"Accepted by the person: {count} change{'' if count == 1 else 's'} made to the reference."
        return "Accepted by the person."
    if status == "accepted":
        mapped = ", ".join(f"{ref} → {node_id}" for ref, node_id in (view.get("idMap") or {}).items())
        line = "Accepted by the person" + (f": {mapped}." if mapped else ".")
        runs = view.get("runNodeIds") or []
        if view.get("runStatus") == "canceled":
            line += " The run didn’t start."
        elif runs and view.get("runStatus") == "started":
            line += f" The canvas started {', '.join(runs)}."
        elif runs and view.get("runStatus") == "pending":
            line += f" The run for {', '.join(runs)} is pending. Check this proposal again before expecting results."
        elif runs:
            line += f" They will run {', '.join(runs)} from the canvas."
        return line
    if status == "rejected":
        return f'Rejected: "{view["reason"]}"' if view.get("reason") else "Rejected (no reason given)."
    if status == "invalidated":
        return f"Invalidated: {view.get('reason') or 'the canvas changed'}"
    if status == "expired":
        return "Expired: the person didn't decide within 15 minutes."
    if status == "withdrawn":
        return "Withdrawn."
    return f"Still open ({view.get('id')})."


def _when_ms(value: Any) -> str:
    from datetime import datetime

    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return ""
    try:
        return datetime.fromtimestamp(value / 1000).strftime("%Y-%m-%d %H:%M")
    except (OverflowError, OSError, ValueError):
        return ""


def format_project(view: dict[str, Any]) -> str:
    """A saved project as MCP get_project reads it (nebula project show)."""
    project_id = view.get("id")
    is_open = view.get("open") is True
    updated = str(view.get("updatedAt") or "")[:16].replace("T", " ")
    state = "open on the canvas" if is_open else "closed"
    lines = [f"PROJECT {view.get('name')} ({project_id}), {state}" + (f"; updated {updated}" if updated else "")]
    by = view.get("createdBy")
    if isinstance(by, dict):
        lines.append(f"MADE BY: {_actor_label(by)}")
    cover = view.get("cover")
    if isinstance(cover, dict):
        images = [image for image in cover.get("images") or [] if isinstance(image, str)]
        lines.append(f"COVER: {cover.get('source') or '?'}" + (f", {', '.join(images[:4])}" if images else ""))

    nodes = view.get("nodes") or []
    truncated = " (truncated)" if view.get("truncated") else ""
    lines.append("")
    lines.append(f"NODES ({view.get('nodeCount', len(nodes))}){truncated}:")
    if not nodes:
        lines.append("  (empty)")
    for node in nodes:
        lines.extend(_node_lines(node, open_on_canvas=is_open))

    edges = view.get("edges") or []
    if edges:
        lines.append("")
        lines.append("CONNECTIONS:")
        for edge in edges:
            lines.append(f"  {edge.get('source')}.{edge.get('sourceHandle')} → {edge.get('target')}.{edge.get('targetHandle')}")

    runs = [run for run in view.get("runHistory") or [] if isinstance(run, dict)]
    count = view.get("runHistoryCount", len(runs))
    if runs:
        lines.append("")
        newest = f"newest {len(runs)} of {count}" if count != len(runs) else str(count)
        lines.append(f"RUN HISTORY ({newest}):")
        for run in runs:
            parts = [str(run.get("id")), str(run.get("status") or "?")]
            if run.get("trigger"):
                parts.append(str(run["trigger"]))
            started = _when_ms(run.get("startedAt"))
            if started:
                parts.append(started)
            if isinstance(run.get("durationSec"), (int, float)):
                parts.append(f"{run['durationSec']:g}s")
            ran = run.get("nodeIds") or []
            if ran:
                parts.append(f"ran {', '.join(ran)}")
            made = [f"{node_id}.{port}" for node_id, ports in (run.get("outputs") or {}).items()
                    if isinstance(ports, dict)
                    for port, info in ports.items() if isinstance(info, dict) and info.get("available")]
            if made:
                parts.append(f"made {', '.join(made)}")
            lines.append("  " + "  ".join(parts))
            if run.get("statusNote"):
                lines.append(f"        note: {_brief(run['statusNote'], 200)}")

    lines.append("")
    if is_open:
        lines.append("It is open: `nebula look` shows it live.")
    else:
        lines.append(f"`nebula project open {project_id}` opens it; outputs' files (`nebula path`) are read once it is open.")
    return "\n".join(lines)


# -- questions for the person -----------------------------------------

_QUESTION_STATUS = {
    "open": "waiting for the person",
    "answered": "answered",
    "dismissed": "dismissed by the person (no answers)",
    "withdrawn": "withdrawn",
}


def format_questions(view: dict[str, Any]) -> str:
    """A question set and, once answered, each answer (or "No answer.")."""
    set_id = view.get("id", "?")
    status = str(view.get("status") or "open")
    questions = [q for q in view.get("questions") or [] if isinstance(q, dict)]
    count = len(questions)
    lines = [f"{set_id} [{_QUESTION_STATUS.get(status, status)}]: {count} question{'' if count == 1 else 's'}"]
    if view.get("note"):
        lines[0] += f" ({json.dumps(str(view['note']), ensure_ascii=False)})"
    answers = {str(a.get("questionId")): a for a in view.get("answers") or [] if isinstance(a, dict)}
    for question in questions:
        options = question.get("options") or []
        how = []
        if options:
            how.append(("any of: " if question.get("multiple") else "one of: ") + " / ".join(map(str, options)))
        if question.get("allowText", True):
            how.append("or typed" if options else "typed")
        lines.append(f"  {question.get('id')}. {question.get('text')}  [{', '.join(how)}]")
        if status == "answered":
            answer = answers.get(str(question.get("id"))) or {}
            if not answer.get("answered"):
                lines.append("     → No answer.")
                continue
            if answer.get("choices"):
                lines.append(f"     → {', '.join(map(str, answer['choices']))}")
            if answer.get("text"):
                text = str(answer["text"]).replace("\n", "\n       ")
                lines.append(f"     → \"{text}\"")
    return "\n".join(lines)


def _seconds_ago(seconds: Any) -> str:
    if not isinstance(seconds, (int, float)):
        return ""
    if seconds < 60:
        return "just now"
    minutes = int(seconds // 60)
    if minutes < 60:
        return f"{minutes} min ago"
    return f"{minutes // 60} h ago"


def needs_you_line(counts: dict[str, Any]) -> str:
    """'1 question', '2 proposals', '1 question, 1 proposal' (the design's count line)."""
    parts = []
    for key, one, many in (("questions", "question", "questions"), ("proposals", "proposal", "proposals")):
        count = int(counts.get(key) or 0)
        if count:
            parts.append(f"{count} {one if count == 1 else many}")
    return ", ".join(parts)


def format_agents(roster: dict[str, Any]) -> str:
    """`nebula agents`: the roster as the Agents panel groups it (MCP list_agents)."""
    agents = roster.get("agents") or []
    if not agents:
        return "No agents are around in the open project."
    lines: list[str] = []
    for group, heading in (("needsYou", "Needs you"), ("working", "Working")):
        rows = [entry for entry in agents if entry.get("group") == group]
        if not rows:
            continue
        lines.append(heading)
        for entry in rows:
            agent = entry.get("agent") or {}
            name = str(agent.get("name") or "Agent") + ("" if agent.get("verified") else " (named itself)")
            status = entry.get("status")
            action = entry.get("lastAction")
            if status:
                detail = str(status.get("text") or "") + (f" ({status['nodeId']})" if status.get("nodeId") else "")
            elif action:
                label = f" “{action['label']}”" if action.get("label") else ""
                node = f" ({action['nodeId']})" if action.get("nodeId") else ""
                detail = f"{action.get('verb')}{label}{node} · {_seconds_ago(action.get('secondsAgo'))}"
            else:
                detail = ""
            parts = [name]
            if group == "needsYou":
                parts.append(needs_you_line(entry.get("needsYou") or {}))
                if entry.get("waitingSeconds") is not None:
                    parts.append(f"waiting since {_seconds_ago(entry['waitingSeconds'])}".replace("since just now", "just now"))
            elif detail:
                parts.append(detail)
            lines.append("  " + " · ".join(part for part in parts if part))
            if group == "needsYou" and detail:
                lines.append(f"    {detail}")
            surface = (entry.get("cursor") or {}).get("surface")
            if isinstance(surface, dict) and isinstance(surface.get("target"), dict):
                lines.append(f"    cursor on {_surface_words(surface['target'], surface.get('anchorNames'))}")
            # What its runs are running now, and its placeholders.
            for running in entry.get("running") or []:
                seconds = int(float(running.get("secondsAgo") or 0))
                lines.append(f"    Running {running.get('model') or running.get('nodeId')} ({running.get('nodeId')})"
                             f" · {seconds // 60}:{seconds % 60:02d}")
            pending = entry.get("pending") or []
            if pending:
                lines.append(f"    {len(pending)} placeholder{'' if len(pending) == 1 else 's'} (runs skip them): "
                             f"{', '.join(pending)}")
    return "\n".join(lines)
