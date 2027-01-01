"""Every move to another model that can cost more says so.

The moves are found, not listed: each fixer in retired_nodes.py is given every
model value v0.2.0 could save and every string the module names, and whatever it
changes is a move. A new move with no prices, or a dearer one whose message
doesn't say so, fails here.
"""
from __future__ import annotations

import ast
import json
from datetime import date
from pathlib import Path

import pytest

from services import move_costs, retired_nodes
from services.model_pricing import estimate_node, load_pricing
from services.node_registry import NodeRegistry

BACKEND = Path(__file__).resolve().parents[1]
V020 = json.loads((BACKEND / "tests" / "fixtures" / "v020_models.json").read_text())["nodes"]
MODEL_KEYS = retired_nodes._MODEL_KEYS
NOT_MODELS = {"nebula-moodboard", "character"}
COSTS = ("costs more", "may cost more")


@pytest.fixture(autouse=True)
def every_shutdown_has_passed(monkeypatch):
    monkeypatch.setattr(retired_nodes, "_today", lambda: date(2029, 1, 1))


def _named_strings() -> set[str]:
    tree = ast.parse((BACKEND / "services" / "retired_nodes.py").read_text())
    return {node.value for node in ast.walk(tree) if isinstance(node, ast.Constant)
            and isinstance(node.value, str) and 0 < len(node.value) < 60 and " " not in node.value}


def _model_moves() -> list[tuple[str, str, str]]:
    """(node, model setting, old value) for every value a fixer changes."""
    named = _named_strings()
    moves = []
    for node in sorted(set(retired_nodes.RETIRED_PARAMS) - NOT_MODELS):
        saved = {str(value) for key in V020.get(node, {}).values() for value in key["options"]}
        for key in [key for key in MODEL_KEYS if key != "model_type" or key in V020.get(node, {})]:
            for value in sorted(named | saved):
                if retired_nodes.migrate_params(node, {key: value}).get(key) != value:
                    moves.append((node, key, value))
    return moves


def _settings(move: dict) -> list[dict]:
    """Settings that reach every price of a move, and none set."""
    whens = [row["when"] for side in ("before", "after") if isinstance(move[side], list) for row in move[side]]
    first = [{key: value[0] if isinstance(value, list) else value for key, value in when.items()} for when in whens]
    return [{}, *first]


def test_every_move_has_prices():
    moves = _model_moves()
    assert len(moves) > 40  # the search finds them
    missing = [(node, value) for node, _key, value in moves if move_costs.move_entry(node, value) is None]
    missing += [(node, None) for node, retired in retired_nodes.RETIRED.items()
                if retired["replacement"] != "sticky-note" and move_costs.move_entry(node, None) is None]
    assert missing == []
    held = {(node, move["from"]) for node, move in
            ((node, move) for move in json.loads(move_costs._PRICES.read_text())["moves"] for node in move["nodes"])}
    assert held == {(node, value) for node, _key, value in moves} | {
        (node, None) for node, retired in retired_nodes.RETIRED.items() if retired["replacement"] != "sticky-note"}


def test_the_prices_name_the_model_the_move_lands_on():
    for node, key, value in _model_moves():
        assert retired_nodes.migrate_params(node, {key: value})[key] == move_costs.move_entry(node, value)["to"], (node, value)
    # The one model that moves to two, by its sound.
    assert [move["to"] for (node, old), moves in move_costs._moves().items() for move in moves[1:]] == ["1.0-fast"]
    assert retired_nodes.migrate_params("seedance-v1-5", {"model": "1.5", "generate_audio": False})["model"] == "1.0-fast"


def _rate(rows, settings):
    return move_costs._range(rows, move_costs._settings(settings, {}))


def test_a_dearer_move_says_so():
    """Worked out here from the raw prices, not with the sentence's own verdict."""
    dearer = []
    for node, key, value in _model_moves():
        for settings in _settings(move_costs.move_entry(node, value)):
            before = {**settings, key: value}
            move = move_costs.move_entry(node, value, retired_nodes.migrate_params(node, before)[key])
            line = retired_nodes._param_notice(node, before)
            if isinstance(move["before"], dict):
                more = any(move["after"][meter] > price for meter, price in move["before"].items()) or "why" in move
                fal = move.get("onFal")
                more = more or bool(fal) and not any(before.get(k) == v for k, v in fal["unless"].items())
            else:
                was = _rate(move["before"], {**move.get("defaults", {}), **before})
                now = _rate(move["after"], {**move.get("defaults", {}), **retired_nodes.migrate_params(node, before)})
                more = was is None or now is None or now[1] > was[1] or now[0] > was[0]
            if more:
                dearer.append((node, value))
                assert line and any(words in line for words in COSTS), (node, value, settings, line)
            elif "seconds" not in move:
                assert not line or not any(words in line for words in COSTS), (node, value, settings, line)
    assert {("runway-aleph", "gen4_aleph"), ("veo-3", "veo-2.0-generate-001"), ("minimax-t2v", "MiniMax-Hailuo-2.3-Fast"),
            ("gemini-tts", "gemini-2.5-flash-preview-tts"), ("seedance-v1-5", "1.5")} <= set(dearer)
    assert not {("meshy-image-to-3d", "meshy-5"), ("elevenlabs-stt", "scribe_v1")} & set(dearer)


def test_a_dearer_replacement_says_so():
    for node, retired in retired_nodes.RETIRED.items():
        if retired["replacement"] == "sticky-note":
            continue
        move = move_costs.move_entry(node, None)
        for settings in _settings(move):
            was = _rate(move["before"], {**move.get("defaults", {}), **settings})
            now = _rate(move["after"], {**move.get("new_defaults", move.get("defaults", {})), **retired["params"](dict(settings))})
            line = retired_nodes._retired_notice(node, retired, settings)
            more = was is None or now is None or now[1] > was[1] or now[0] > was[0]
            assert any(words in line for words in COSTS) == more, (node, settings, line)


def test_the_new_prices_match_the_price_table():
    """``after`` repeats rates the run estimate also holds; they can't drift apart."""
    registry, pricing = NodeRegistry(), load_pricing()
    checked = 0
    for node, old, move in [(*moved, move) for moved, moves in move_costs._moves().items() for move in moves]:
        target = retired_nodes.RETIRED[node]["replacement"] if old is None else node
        entry, definition = pricing["nodes"].get(target), registry.get(target)
        if entry is None or not isinstance(move["after"], list) or move["unit"] in ("run", "hour", "minute"):
            continue
        for row in move["after"]:
            if row["price"] is None:
                continue
            params = {key: value[0] if isinstance(value, list) else value for key, value in
                      {**(move.get("new_defaults") or {}), **row["when"]}.items()}
            key = next((key for key in MODEL_KEYS if key in {**V020.get(target, {}), "model": 1}), "model")
            if old is None and not move["to"] == target:
                params.setdefault("model", move["to"])
            elif old is not None:
                params.setdefault(key, move["to"])
            seconds = 1
            if move["unit"] == "second":
                seconds = 8 if target == "veo-3" else 5
                params["duration"] = str(seconds) if target != "runway-video" else seconds
            routes = list(entry.get("routes", {"": 0}))
            if node == "veo-3":
                routes = ["google"]  # each Veo costs the same as its successor on fal too; the entry holds Google's rates
            for route in routes:
                estimate = estimate_node(entry, definition, params, route or None)
                if not estimate or estimate.get("low") is None:
                    continue
                low, high = move_costs._range([row], {})
                assert estimate["low"] / seconds >= low - 6e-4 and estimate["high"] / seconds <= high + 6e-4, (
                    node, old, params, route, estimate)
                checked += 1
    assert checked > 25


@pytest.mark.parametrize("node, params, words", [
    ("meshy-image-to-3d", {"ai_model": "meshy-6"}, "With a fal key, a textured model costs more: $1.20 instead of $0.80."),
    ("meshy-text-to-3d", {"ai_model": "meshy-6", "mode": "full"}, "With a fal key, a textured model costs more: $1.20 instead of $0.80."),
    ("seedance-v1-5", {"model": "1.5"}, "It may cost more: $0.051 to $0.056 a second instead of $0.052."),
    ("runway-video", {"model": "veo3"}, "It costs more: each clip is now 6 seconds instead of 5."),
    ("gemini-chat", {"model": "gemini-4-argon"}, "It may cost more, because it can use more thinking tokens, which are billed as output."),
    ("gpt-4o-chat", {"model": "gpt-4.1-nano"}, "Its output costs more ($0.50 instead of $0.40 per million tokens)."),
])
def test_the_words(node, params, words):
    assert words in retired_nodes._param_notice(node, params)


def test_a_silent_seedance_node_kept_on_pro_by_its_end_image_says_it_costs_more():
    silent = {"model": "1.5", "generate_audio": False}
    line = retired_nodes._param_notice("seedance-v1-5", silent, ["prompt", "image", "end_image"])
    assert "It costs more: $0.051 to $0.056 a second instead of $0.026." in line
    assert "$" not in retired_nodes._param_notice("seedance-v1-5", silent, ["prompt", "image"])


@pytest.mark.parametrize("node, params", [
    ("meshy-image-to-3d", {"should_texture": False}), ("meshy-text-to-3d", {"mode": "preview"}), ("meshy-multi-image-to-3d", {}),
])
def test_a_meshy_6_node_that_costs_the_same_on_fal_has_no_price_line(node, params):
    assert "$" not in retired_nodes._param_notice(node, {"ai_model": "meshy-6", **params})


def test_a_meshy_6_node_says_the_price_from_the_day_it_moves(monkeypatch):
    monkeypatch.setattr(retired_nodes, "_today", lambda: date(2027, 1, 27))
    assert retired_nodes._param_notice("meshy-text-to-3d", {"ai_model": "meshy-6"}) is None
    monkeypatch.setattr(retired_nodes, "_today", lambda: date(2027, 1, 28))
    assert "$1.20 instead of $0.80" in retired_nodes._param_notice("meshy-text-to-3d", {"ai_model": "meshy-6"})
