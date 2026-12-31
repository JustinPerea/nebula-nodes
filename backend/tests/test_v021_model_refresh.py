"""v0.2.1's retirements, migrations and corrected prices."""
from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

import pytest

from models.graph import GraphNode, PortValueDict
from services import model_pricing, retired_nodes, saved_graph_upgrades
from services.app_version import APP_VERSION
from services.node_registry import NodeRegistry
from services.node_route import all_param_definitions

ROOT = Path(__file__).resolve().parents[2]
CATALOG = NodeRegistry().get_all()

# Every node v0.2.1 took out of the catalog, and what a saved one becomes.
NOTES = {
    "openai-tts", "worldlabs-environment", "worldlabs-world-export", "luma-ray2-t2v", "luma-ray2-i2v",
    "luma-ray2-flash-modify", "pika-i2v", "hunyuan-video", *retired_nodes._KREA_REMOVED,
}
REPLACED = {
    "ltx-video-2": "ltx-2-3",
    "gpt-image-1-5": "gpt-image-2-5-generate",
    "gpt-image-1-5-edit": "gpt-image-2-5-edit",
}
FROM_FEBRUARY = {
    "gpt-image-2-generate": "gpt-image-2-5-generate",
    "gpt-image-2-edit": "gpt-image-2-5-edit",
    "gpt-image-2-fal-generate": "gpt-image-2-5-generate",
    "gpt-image-2-fal-edit": "gpt-image-2-5-edit",
}


def _on(monkeypatch: pytest.MonkeyPatch, day: date) -> None:
    monkeypatch.setattr(retired_nodes, "_today", lambda: day)


@pytest.fixture(autouse=True)
def release_day(monkeypatch: pytest.MonkeyPatch) -> None:
    _on(monkeypatch, date(2026, 12, 31))


def _assert_valid(node: dict) -> None:
    """The node is in the catalog and every setting on it is one the node offers."""
    definition = CATALOG[node["definitionId"]]
    params = {param["key"]: param for param in all_param_definitions(definition)}
    for key, value in node["params"].items():
        if key.startswith("_"):
            continue
        assert key in params, f"{node['definitionId']} has no {key}"
        options = params[key].get("options")
        if options:
            assert str(value) in {str(option["value"]) for option in options}, (node["definitionId"], key, value)


def test_v021_retires_exactly_these_nodes() -> None:
    assert len(NOTES) == 19
    assert NOTES | set(REPLACED) == {
        node_id for node_id in retired_nodes.RETIRED
        if node_id not in {"imagen-4-generate", "sora-2", "sora-2-i2v", *FROM_FEBRUARY}
    }
    assert not (NOTES | set(REPLACED)) & set(CATALOG)
    assert set(FROM_FEBRUARY) <= set(CATALOG)


@pytest.mark.parametrize("node_id", sorted(NOTES))
def test_a_node_with_no_replacement_becomes_a_note_with_its_prompt_and_results(node_id: str) -> None:
    nodes = [
        {"id": "text", "definitionId": "text-input", "params": {"value": "waves"}},
        {"id": "old", "definitionId": node_id, "params": {"prompt": "a quiet harbor"},
         "outputs": {"video": {"type": "Video", "value": "/files/result.mp4"}}},
    ]
    edges = [
        {"source": "text", "sourceHandle": "text", "target": "old", "targetHandle": "prompt"},
        {"source": "old", "sourceHandle": "video", "target": "text", "targetHandle": "in"},
    ]
    migrated, migrated_edges, warnings = retired_nodes.migrate_graph(nodes, edges)
    note = migrated[1]
    assert note["definitionId"] == "sticky-note"
    assert note["label"].endswith("was retired")
    assert "a quiet harbor" in note["params"]["content"]
    assert "/files/result.mp4" in note["params"]["content"]
    assert note["outputs"] == {}
    assert migrated_edges == []
    assert len(warnings) == 1 and "now a note" in warnings[0]
    assert migrated[0] == nodes[0]
    _assert_valid(note)


@pytest.mark.parametrize(("node_id", "replacement"), sorted({**REPLACED, **FROM_FEBRUARY}.items()))
def test_a_replaced_node_keeps_its_connections_and_only_valid_settings(
    monkeypatch: pytest.MonkeyPatch, node_id: str, replacement: str,
) -> None:
    if node_id in FROM_FEBRUARY:
        _on(monkeypatch, date(2027, 2, 9))
        saved = [{"id": "old", "definitionId": node_id, "params": {}}]
        assert retired_nodes.migrate_graph(saved, [])[0] == saved
        _on(monkeypatch, date(2027, 2, 10))
    entry = retired_nodes.RETIRED[node_id]
    nodes = [{"id": "old", "definitionId": node_id, "params": {}}]
    edges = [{"source": "before", "sourceHandle": "out", "target": "old", "targetHandle": port}
             for port in entry["inputs"]]
    edges += [{"source": "old", "sourceHandle": port, "target": "after", "targetHandle": "in"}
              for port in entry["outputs"]]
    migrated, migrated_edges, warnings = retired_nodes.migrate_graph(nodes, edges)
    assert migrated[0]["definitionId"] == replacement
    _assert_valid(migrated[0])
    definition = CATALOG[replacement]
    inputs = {port["id"] for port in definition["inputPorts"]}
    outputs = {port["id"] for port in definition["outputPorts"]}
    assert len(migrated_edges) == len(edges)
    assert {edge["targetHandle"] for edge in migrated_edges if edge["target"] == "old"} <= inputs
    assert {edge["sourceHandle"] for edge in migrated_edges if edge["source"] == "old"} <= outputs
    assert len(warnings) == 1


def test_a_replaced_gpt_image_node_stays_on_a_model_that_costs_no_more(monkeypatch: pytest.MonkeyPatch) -> None:
    """2.6 costs more at Low, so nothing saved moves there."""
    _on(monkeypatch, date(2027, 3, 16))
    for node_id in ("gpt-image-1-5", "gpt-image-1-5-edit", *FROM_FEBRUARY):
        _, params, _ = retired_nodes.migrate_node(node_id, {"quality": "low"})
        assert params["model"].startswith("gpt-image-2.5-")
    for node_id in ("gpt-image-1-generate", "gpt-image-1-edit"):
        for old in ("gpt-image-1", "gpt-image-1.5", "gpt-image-1-mini"):
            assert retired_nodes.migrate_params(node_id, {"model": old})["model"].startswith("gpt-image-2.5-")


ALREADY_OFF = [
    ("quiver-arrow-generate", {"model": "arrow-1.1"}, {"model": "arrow-2.5"}),
    ("quiver-arrow-vectorize", {"model": "arrow-1.1-max"}, {"model": "arrow-2.5"}),
    ("gpt-image-1-generate", {"model": "gpt-image-1-mini"}, {"model": "gpt-image-2.5-flare"}),
    ("gpt-image-1-edit", {"model": "gpt-image-1.5"}, {"model": "gpt-image-2.5-sunburst"}),
    ("gpt-4o-chat", {"model": "gpt-4.1-nano"}, {"model": "gpt-6-luna", "reasoning_effort": "none"}),
    ("gemini-chat", {"model": "gemini-4-argon"}, {"model": "gemini-4-carbon"}),
    ("gemini-chat", {"model": "gemini-2.5-pro"}, {"model": "gemini-3.8-flash"}),
    ("gemini-chat", {"model": "gemini-2.5-flash"}, {"model": "gemini-3.5-flash-lite"}),
    ("gemini-chat", {"model": "gemini-3.5-flash"}, {"model": "gemini-3.6-flash"}),
    ("gemini-embeddings", {"model": "gemini-embedding-2-preview"}, {"model": "gemini-embedding-2"}),
    ("elevenlabs-stt", {"model_id": "scribe_v1"}, {"model_id": "scribe_v3"}),
    ("seedance-v1-5", {"model": "1.5"}, {"model": "1.0"}),
    ("meshy-text-to-3d", {"ai_model": "meshy-7"}, {"ai_model": "meshy-7.1"}),
]
DATED = [
    (date(2027, 1, 7), "quiver-arrow-generate", {"model": "arrow-2"}, {"model": "arrow-2.5"}),
    (date(2027, 1, 7), "quiver-arrow-vectorize", {"model": "arrow-2-telos"}, {"model": "arrow-2.5-telos"}),
    (date(2027, 1, 14), "gpt-4o-chat", {"model": "gpt-4o-mini"}, {"model": "gpt-6-luna", "reasoning_effort": "none"}),
    (date(2027, 1, 14), "gpt-4o-chat", {"model": "gpt-4.1", "reasoning_effort": "medium"}, {"model": "gpt-6-luna", "reasoning_effort": "none"}),
    (date(2027, 1, 28), "meshy-image-to-3d", {"ai_model": "meshy-6"}, {"ai_model": "latest"}),
    (date(2027, 1, 30), "gemini-tts", {"model": "gemini-2.5-pro-preview-tts"}, {"model": "gemini-3.8-flash-tts"}),
    (date(2027, 1, 31), "elevenlabs-music", {"model_id": "music_v1"}, {"model_id": "music_v2_5"}),
    (date(2027, 3, 1), "elevenlabs-sfx", {"model_id": "eleven_text_to_sound_v2"},
     {"model_id": "eleven_text_to_sound_v3"}),
    (date(2027, 3, 15), "nano-banana", {"model": "gemini-2.5-flash-image"}, {"model": "gemini-3.1-flash-lite-image"}),
]


def test_a_world_labs_note_keeps_the_ids_that_find_the_world_in_marble() -> None:
    nodes = [
        {"id": "a", "definitionId": "worldlabs-environment",
         "params": {"resume_operation_id": "op-1", "existing_world_id": "world-1"},
         "outputs": {"world": {"type": "World", "value": {"worldId": "world-1"}}}},
        {"id": "b", "definitionId": "worldlabs-environment", "params": {},
         "outputs": {"world": {"type": "World", "value": {"worldId": "world-2", "url": "https://marble.test/w2"}}}},
    ]
    first, second = (node["params"]["content"] for node in retired_nodes.migrate_graph(nodes, [])[0])
    assert first.count("world-1") == 1 and "Operation ID: op-1" in first
    assert "World ID: world-2" in second and "https://marble.test/w2" in second


def _assert_moves_and_says_so(node_id: str, params: dict, expected: dict) -> None:
    assert retired_nodes.migrate_params(node_id, params) == expected
    saved = [{"id": "n1", "definitionId": node_id, "label": "My node", "params": params}]
    # migrate_graph says it; migrate_node (what staging runs next) does it.
    nodes, _, warnings = retired_nodes.migrate_graph(saved, [])
    assert nodes == saved
    assert len(warnings) == 1 and warnings[0].startswith("“My node”: now uses ")
    _assert_valid({"definitionId": node_id, "params": expected})


@pytest.mark.parametrize(("node_id", "params", "expected"), ALREADY_OFF)
def test_a_model_that_is_already_off_moves_now(node_id: str, params: dict, expected: dict) -> None:
    _assert_moves_and_says_so(node_id, params, expected)


@pytest.mark.parametrize(("day", "node_id", "params", "expected"), DATED)
def test_a_model_with_a_date_ahead_moves_on_that_date(
    monkeypatch: pytest.MonkeyPatch, day: date, node_id: str, params: dict, expected: dict,
) -> None:
    _on(monkeypatch, day.fromordinal(day.toordinal() - 1))
    assert retired_nodes.migrate_params(node_id, params) == params
    assert retired_nodes.migrate_graph([{"id": "n1", "definitionId": node_id, "params": params}], [])[2] == []
    _on(monkeypatch, day)
    _assert_moves_and_says_so(node_id, params, expected)


def test_a_saved_seedance_15_node_is_told_that_10_has_no_sound() -> None:
    saved = [{"id": "n1", "definitionId": "seedance-v1-5", "params": {"model": "1.5"}}]
    line = retired_nodes.migrate_graph(saved, [])[2][0]
    assert "Seedance 1.0 Pro makes video without sound" in line
    assert "it costs more" in line


# -- defaults that moved: a node that never saved its model keeps the old one -----


@pytest.mark.parametrize(("node_id", "pin"), sorted(saved_graph_upgrades.PINNED_DEFAULTS.items()))
def test_a_node_that_never_saved_its_model_keeps_the_one_it_ran_on(node_id: str, pin: tuple[str, str]) -> None:
    key, old = pin
    assert saved_graph_upgrades.upgrade_params(node_id, {}, 1) == {key: old}
    assert saved_graph_upgrades.upgrade_params(node_id, {key: "chosen"}, 1) is None
    assert saved_graph_upgrades.upgrade_params(node_id, {}, 2) is None
    _assert_valid({"definitionId": node_id, "params": {key: old}})
    param = next(p for p in all_param_definitions(CATALOG[node_id]) if p["key"] == key)
    assert param["default"] != old, "a pin is only needed where the default moved"


def _ts_object(name: str) -> str:
    source = (ROOT / "frontend/src/lib/savedParamsUpgrades.ts").read_text()
    match = re.search(rf"\b{name}\b[^=]*=\s*(?:Object\.freeze\()?\{{(.*?)\n\}}", source, re.S)
    assert match, name
    return match.group(1)


def test_the_canvas_pins_the_same_defaults() -> None:
    pinned = {
        (node_id or bare): (key, value)
        for node_id, bare, key, value in re.findall(
            r"^\s*(?:'([^']+)'|(\w+)):\s*\[\s*'([^']+)',\s*'([^']+)'\s*\]", _ts_object("PINNED_DEFAULTS"), re.M)
    }
    assert pinned == saved_graph_upgrades.PINNED_DEFAULTS


def test_the_canvas_moves_the_same_retired_models() -> None:
    """Create drafts and run recipes in the browser never pass through migrate_params."""
    moved = {
        node_id: dict(re.findall(r"'([^']+)':\s*'([^']+)'", body))
        for node_id, body in re.findall(r"^  '([^']+)':\s*\{(.*?)\},$", _ts_object("RETIRED_MODELS"), re.M | re.S)
    }
    for node_id, models in moved.items():
        key = next(k for k in ("model", "model_id", "ai_model")
                   if any(p["key"] == k for p in all_param_definitions(CATALOG[node_id])))
        for old, new in models.items():
            extra = {"reasoning_effort": "none"} if node_id == "gpt-4o-chat" else {}
            assert retired_nodes.migrate_params(node_id, {key: old}) == {key: new, **extra}
    for node_id, params, expected in ALREADY_OFF:
        assert moved[node_id][next(iter(params.values()))] == next(iter(expected.values()))


# -- prices ---------------------------------------------------------------------


def _rows(node_id: str, route: str | None = None) -> list[dict]:
    entry = model_pricing.load_pricing()["nodes"][node_id]
    return (entry["routes"][route] if route else entry)["rows"]


def _prices(node_id: str, route: str | None = None) -> list:
    return [row["price"] for row in _rows(node_id, route)]


def test_v021_corrected_prices() -> None:
    pricing = model_pricing.load_pricing()["nodes"]
    assert _prices("flux-3-image", "replicate") == [0.041, 0.048, 0.07, 0.1, 0.607]
    assert _prices("krea-image-google-nano-banana-2-1", "krea") == [0.045, 0.06, 0.12]
    assert sum(price == 0.0398 for node_id in ("nano-banana-fal", "nano-banana-fal-edit")
               for price in _prices(node_id, "fal")) == 4
    assert _prices("flux-video-upscale", "bfl") == [0.035, 0.05]
    assert _prices("krea-3", "fal") == [[0.03, 0.06], [0.03, 0.62]]
    assert pricing["krea-3"]["routes"]["fal"]["extras"][0]["price"] == 0.02
    klein = {row["match"].get("model"): row["price"] for row in _rows("flux-2-pro", "fal")}
    assert (klein["klein-9b"], klein["klein-4b"]) == (0.006, 0.005)
    base = _rows("flux-3-image-klein-base", "fal")
    assert next(row["price"] for row in base if row["match"]["image_size"] == "square_hd") == 0.027
    before = [0.125, 0.15, 0.175, 0.2, 0.2, 0.225, 0.24, 0.25, 0.275, 0.28, 0.3,
              0.32, 0.325, 0.35, 0.36, 0.375, 0.4, 0.4, 0.44, 0.48, 0.48, 0.52,
              0.56, 0.56, 0.6, 0.64, 0.72, 0.8, 0.88, 0.96, 1.04, 1.12, 1.2]
    assert _prices("krea-video-minimax-h3-max-turbo") == [pytest.approx(value * 0.75) for value in before]


@pytest.mark.parametrize(("model", "low", "high"), [
    ("seedance2", 0.14, 0.30), ("seedance2_fast", 0.11, 0.24), ("seedance2_mini", 0.07, 0.15),
])
def test_runway_seedance_is_priced_by_ratio(model: str, low: float, high: float) -> None:
    rows = [row for row in _rows("runway-video") if row["match"].get("model") == model]
    assert rows and all("ratio" in row["match"] for row in rows)
    assert {row["price"] for row in rows} >= {low, high}


def test_veo_lite_uses_and_prices_the_lite_fal_endpoint() -> None:
    from handlers.veo import fal_veo_route

    node = GraphNode(
        id="veo", definitionId="veo-3",
        params={"model": "veo-3.1-lite-generate-001", "resolution": "720p", "duration": "4"},
    )
    routed, _ = fal_veo_route(node, {"prompt": PortValueDict(type="Text", value="waves")})
    assert routed.params["endpoint_id"] == "fal-ai/veo3.1/lite"
    lite = [row for row in _rows("veo-3", "fal") if row["match"]["model"] == "veo-3.1-lite-generate-001"]
    assert [(row["match"], row["price"]) for row in lite] == [
        ({"model": "veo-3.1-lite-generate-001", "resolution": "720p"}, 0.05),
        ({"model": "veo-3.1-lite-generate-001", "resolution": "1080p"}, 0.08),
    ]
    with pytest.raises(ValueError, match="no 4K"):
        fal_veo_route(node.model_copy(update={"params": {**node.params, "resolution": "4k"}}), {})


def test_hailuo_23_fast_is_not_offered_for_text_to_video() -> None:
    def models(node_id: str) -> set:
        param = next(p for p in all_param_definitions(CATALOG[node_id]) if p["key"] == "model")
        return {option["value"] for option in param["options"]}

    assert "MiniMax-Hailuo-2.3-Fast" not in models("minimax-t2v")
    assert "MiniMax-Hailuo-2.3-Fast" in models("minimax-i2v")


def test_the_app_version_is_one_constant() -> None:
    assert APP_VERSION == "0.2.1"
    assert '"0.2' not in (ROOT / "backend/main.py").read_text()


def test_pricing_file_names_only_nodes_in_the_catalog() -> None:
    nodes = json.loads((ROOT / "backend/data/model_pricing.json").read_text())["nodes"]
    assert set(nodes) <= set(CATALOG)
    assert list(nodes) == sorted(nodes)


@pytest.mark.parametrize("node_id,model,expected", [
    ("gpt-4o-chat", "gpt-4.1-nano",
     "now uses GPT-6 Luna, because GPT-4.1 nano is no longer available. Its output costs slightly more."),
    ("gemini-chat", "gemini-2.5-pro",
     "now uses Gemini 3.8 Flash, because Gemini 2.5 Pro is no longer available. "
     "Its input costs slightly more and its output costs less."),
    ("gpt-image-1-generate", "gpt-image-1-mini",
     "now uses GPT Image 2.5 Flare, because GPT Image 1 Mini is no longer available. It may cost more per image."),
    ("quiver-arrow-vectorize", "arrow-1.1",
     "now uses Arrow 2.5, because Arrow 1.1 is no longer available. "
     "Quiver bills it by tokens instead of fixed credits, so a run may cost more or less."),
])
def test_a_saved_node_is_told_when_its_replacement_may_cost_more(node_id: str, model: str, expected: str) -> None:
    saved = [{"id": "n1", "definitionId": node_id, "params": {"model": model}}]
    assert retired_nodes.migrate_graph(saved, [])[2][0].endswith(expected)
