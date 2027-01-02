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


def test_a_note_lists_everything_the_node_held() -> None:
    """The canvas shows none of this once the node is a note."""
    nodes = [
        {"id": "text", "definitionId": "text-input", "label": "Script", "params": {}},
        {"id": "old", "definitionId": "openai-tts", "label": "Narrator",
         "params": {"text": "Good evening.", "voice": "coral", "speed": 1.25, "instructions": "Slow and warm.", "_seen": 1},
         "outputs": {"audio": {"type": "Audio", "value": "/files/voice.mp3"},
                     "transcript": {"type": "Text", "value": "Good evening, everyone."}}},
        {"id": "cut", "definitionId": "video-edit", "label": "Final cut", "params": {}},
    ]
    edges = [{"source": "text", "sourceHandle": "text", "target": "old", "targetHandle": "text"},
             {"source": "old", "sourceHandle": "audio", "target": "cut", "targetHandle": "audio"}]
    note = retired_nodes.migrate_graph(nodes, edges)[0][1]["params"]["content"]
    for held in ("Good evening.", "Voice: coral", "Speed: 1.25", "Voice instructions: Slow and warm.",
                 "Text: from “Script” (Text)", "Audio: to “Final cut” (Audio)",
                 "Good evening, everyone.", "/files/voice.mp3"):
        assert held in note, held
    assert "_seen" not in note


def test_a_note_says_how_many_results_it_leaves_out() -> None:
    files = [f"/files/{index}.mp3" for index in range(203)]
    note = retired_nodes.migrate_graph([
        {"id": "old", "definitionId": "openai-tts", "params": {}, "outputs": {"audio": {"type": "Audio", "value": files}}},
    ], [])[0][0]["params"]["content"]
    assert files[199] in note and files[200] not in note
    assert "and 3 more, which are not listed here" in note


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
    ("gemini-chat", {"model": "gemini-2.5-pro"}, {"model": "gemini-3.8-flash", "thinkingLevel": "low"}),
    ("gemini-chat", {"model": "gemini-2.5-flash"}, {"model": "gemini-3.5-flash-lite", "thinkingLevel": "minimal"}),
    ("gemini-chat", {"model": "gemini-3.5-flash"}, {"model": "gemini-3.6-flash"}),
    ("gemini-embeddings", {"model": "gemini-embedding-2-preview"}, {"model": "gemini-embedding-2"}),
    ("elevenlabs-stt", {"model_id": "scribe_v1"}, {"model_id": "scribe_v3"}),
    ("seedance-v1-5", {"model": "1.5"}, {"model": "1.0"}),
    ("seedance-v1-5", {"model": "1.5", "generate_audio": False}, {"model": "1.0-fast", "generate_audio": False}),
    ("meshy-text-to-3d", {"ai_model": "meshy-7"}, {"ai_model": "meshy-7.1"}),
    ("meshy-retexture", {"ai_model": "meshy-5"}, {"ai_model": "meshy-6-lite"}),
    ("minimax-t2v", {"model": "MiniMax-Hailuo-2.3-Fast"}, {"model": "MiniMax-Hailuo-2.3"}),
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


MOVED_SETTINGS = json.loads((ROOT / "backend/tests/fixtures/moved_settings.json").read_text())["cases"]
V020_MODELS = json.loads((ROOT / "backend/tests/fixtures/v020_models.json").read_text())["nodes"]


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


def _seedance(params: dict, *ports: str) -> tuple[dict, str]:
    """A saved Seedance 1.5 Pro node with ``ports`` connected: (its settings once loaded, its line)."""
    saved = [{"id": "n0", "definitionId": "image-input", "params": {}},
             {"id": "n1", "definitionId": "seedance-v1-5", "label": "Shot", "params": params}]
    edges = [{"id": f"e-{port}", "source": "n0", "sourceHandle": "image", "target": "n1", "targetHandle": port}
             for port in ports]
    nodes, kept, lines = retired_nodes.migrate_graph(saved, edges)
    assert kept == edges and len(lines) == 1
    # Staging runs migrate_node next, which doesn't see the connections, on every load.
    for _ in range(2):
        nodes = [{**node, "params": retired_nodes.migrate_node(node["definitionId"], node["params"])[1]} for node in nodes]
    assert retired_nodes.migrate_graph(nodes, edges)[2] == []
    _assert_valid(nodes[1])
    return nodes[1]["params"], lines[0]


@pytest.mark.parametrize("sound", [{}, {"generate_audio": None}, {"generate_audio": ""}, {"generate_audio": True}])
@pytest.mark.parametrize("ports", [("image",), ("image", "end_image")])
def test_a_seedance_15_node_with_sound_moves_to_pro_and_is_told_it_is_silent(sound: dict, ports: tuple) -> None:
    """v0.2.0 made sound unless it was switched off, so a node that never set it had sound."""
    params, line = _seedance({"model": "1.5", **sound}, *ports)
    assert params["model"] == "1.0"
    assert "now uses Seedance 1.0 Pro, because Seedance 1.5 Pro is no longer available." in line
    assert "Seedance 1.0 Pro makes video without sound. For sound, pick Seedance 2.0 Mini in “Model”." in line
    assert "It may cost more: $0.051 to $0.056 a second instead of $0.052." in line


def test_a_silent_seedance_15_node_moves_to_pro_fast_which_costs_less() -> None:
    params, line = _seedance({"model": "1.5", "generate_audio": False, "resolution": "1080p", "duration": "12"}, "image")
    assert params == {"model": "1.0-fast", "generate_audio": False, "resolution": "1080p", "duration": "12"}
    assert line == "“Shot”: now uses Seedance 1.0 Pro Fast, because Seedance 1.5 Pro is no longer available."


def test_a_silent_seedance_15_node_with_an_end_image_stays_on_pro_and_is_told_why() -> None:
    """Pro Fast has no end image, on fal or on BytePlus."""
    params, line = _seedance({"model": "1.5", "generate_audio": False}, "image", "end_image")
    assert params["model"] == "1.0"
    assert "Seedance 1.0 Pro Fast costs less but can’t use an end image." in line
    # The cost comes straight after the model it is about, so "It" can't mean Pro Fast.
    assert line.index("It costs more") < line.index("Seedance 1.0 Pro Fast costs less")
    assert "It costs more: $0.051 to $0.056 a second instead of $0.026." in line
    assert "For sound" not in line


def test_the_end_image_of_another_node_doesnt_count() -> None:
    nodes = [{"id": ref, "definitionId": "seedance-v1-5", "params": {"model": "1.5", "generate_audio": False}}
             for ref in ("a", "b")]
    edges = [{"source": "x", "sourceHandle": "image", "target": "a", "targetHandle": "end_image"}]
    moved = [retired_nodes.migrate_node(node["definitionId"], node["params"])[1]["model"]
             for node in retired_nodes.migrate_graph(nodes, edges)[0]]
    assert moved == ["1.0", "1.0-fast"]


def test_changing_a_setting_on_a_stored_seedance_15_node_counts_its_end_image() -> None:
    before = {"model": "1.5", "generate_audio": False}
    assert retired_nodes.migrate_param_update("seedance-v1-5", before, {"duration": "8"})["model"] == "1.0-fast"
    assert retired_nodes.migrate_param_update("seedance-v1-5", before, {"duration": "8"}, ["end_image"])["model"] == "1.0"


# What a saved node sends once moved, on each provider: (model, end image).
FAL_V1 = "https://queue.fal.run/fal-ai/bytedance/seedance/v1/pro"


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["fal", "byteplus"])
@pytest.mark.parametrize(("sound", "ports", "fast"), [
    ({}, ("image",), False), ({"generate_audio": True}, ("image",), False),
    ({"generate_audio": False}, ("image",), True), ({"generate_audio": False}, ("image", "end_image"), False),
])
async def test_a_moved_seedance_node_sends_the_model_it_was_told(
    monkeypatch: pytest.MonkeyPatch, provider: str, sound: dict, ports: tuple, fast: bool,
) -> None:
    """The provider isn't saved on the node: the person's keys pick it, so each case has to work on both."""
    from unittest.mock import AsyncMock, MagicMock, patch

    from execution.engine import _with_current_params
    from execution.sync_runner import get_handler_registry
    from models.graph import GraphNode, PortValueDict
    from tests.test_byteplus_seedance import ModelArk

    node = _with_current_params(
        GraphNode(id="n1", definitionId="seedance-v1-5", params={"model": "1.5", "resolution": "720p", **sound}), ports)
    inputs = {"prompt": PortValueDict(type="Text", value="a kite"),
              **{port: PortValueDict(type="Image", value=f"https://x.test/{port}.png") for port in ports}}
    if provider == "byteplus":
        ark = ModelArk(monkeypatch)
        await get_handler_registry(AsyncMock())["seedance-v1-5"](node, inputs, {"BYTEPLUS_API_KEY": "test"})
        [body] = ark.bodies
        assert body["model"] == ("seedance-1-0-pro-fast-251015" if fast else "seedance-1-0-pro-250528")
        assert "generate_audio" not in body
        assert ("last_frame" in json.dumps(body)) == ("end_image" in ports)
        return
    response = MagicMock(status_code=200)
    response.json.return_value = {}
    with patch("handlers.fal_universal.httpx.AsyncClient") as client_class:
        client = AsyncMock()
        client.post.return_value = response
        client_class.return_value.__aenter__.return_value = client
        await get_handler_registry(AsyncMock())["seedance-v1-5"](node, inputs, {"FAL_KEY": "test"})
    assert client.post.call_args.args[0] == f"{FAL_V1}/{'fast/' if fast else ''}image-to-video"
    body = client.post.call_args.kwargs["json"]
    assert "generate_audio" not in body and ("end_image_url" in body) == ("end_image" in ports)


@pytest.mark.parametrize("case", MOVED_SETTINGS, ids=lambda case: f"{case['node']}-{'-'.join(map(str, case['before'].values()))}")
def test_the_settings_a_moved_model_gets(case: dict) -> None:
    """The browser's copy of the rule reads the same file (savedParamsUpgrades.v021.test.ts)."""
    assert retired_nodes.migrate_params(case["node"], case["before"]) == case["after"]


def test_a_gemini_node_with_thinking_off_gets_the_lowest_level_and_is_told() -> None:
    """Thinking is billed, and Gemini 3 can't turn it off."""
    from handlers.google_gemini import GEMINI_CHAT_THINKING_LEVELS

    for model, lowest in retired_nodes._GEMINI_LOWEST_THINKING.items():
        levels = GEMINI_CHAT_THINKING_LEVELS[model]
        assert lowest == min(levels, key=["minimal", "low", "medium", "high", "max"].index)
        assert retired_nodes._GEMINI_DEFAULT_THINKING in levels
    for old in ("gemini-2.5-pro", "gemini-2.5-flash"):
        for params in ({"model": old}, {"model": old, "thinkingBudget": 0, "thinkingLevel": "medium"}):
            line = retired_nodes.migrate_graph(
                [{"id": "n1", "definitionId": "gemini-chat", "params": params}], [])[2][0]
            assert "can’t turn thinking off" in line and "Thinking is billed as output" in line


# -- defaults that moved: a node that never saved its model keeps the old one -----


def test_every_default_model_that_moved_is_pinned() -> None:
    """Against v0.2.0's own defaults (fixtures/v020_models.json), so a move can't be missed."""
    moved = {}
    for node_id, keys in V020_MODELS.items():
        if node_id not in CATALOG:
            continue
        now = {p["key"]: p for p in all_param_definitions(CATALOG[node_id])}
        for key, old in keys.items():
            if old["default"] is not None and key in now and now[key].get("default") != old["default"]:
                moved[node_id] = (key, old["default"])
    assert moved and {node_id: pin for node_id, pin in saved_graph_upgrades.PINNED_DEFAULTS.items()
                      if node_id in V020_MODELS and pin[0] in V020_MODELS[node_id]} == moved


@pytest.mark.parametrize(("node_id", "pin"), sorted(saved_graph_upgrades.PINNED_DEFAULTS.items()))
def test_a_node_that_never_saved_its_model_keeps_the_one_it_ran_on(node_id: str, pin: tuple[str, str]) -> None:
    key, old = pin
    assert saved_graph_upgrades.upgrade_params(node_id, {}, 1) == {key: old}
    assert saved_graph_upgrades.upgrade_params(node_id, {key: "chosen"}, 1) is None
    assert saved_graph_upgrades.upgrade_params(node_id, {}, 2) is None
    # An old default that is shut down moves to its replacement right after.
    _assert_valid({"definitionId": node_id, "params": retired_nodes.migrate_params(node_id, {key: old})})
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
    source = (ROOT / "frontend/src/lib/savedParamsUpgrades.ts").read_text()
    shared = dict(re.findall(r"^const ([A-Z0-9_]+) = \{(.*?)\};$", source, re.M))
    moved = {
        node_id: dict(re.findall(r"'([^']+)':\s*'([^']+)'", body or shared[name]))
        for node_id, body, name in re.findall(
            r"^  '([^']+)':\s*(?:\{(.*?)\}|([A-Z0-9_]+)),$", _ts_object("RETIRED_MODELS"), re.M | re.S)
    }
    for node_id, models in moved.items():
        key = next(k for k in ("model", "model_id", "ai_model")
                   if any(p["key"] == k for p in all_param_definitions(CATALOG[node_id])))
        for old, new in models.items():
            assert retired_nodes.migrate_params(node_id, {key: old})[key] == new
    for node_id, params, expected in ALREADY_OFF:
        if expected.get("model") == "1.0-fast":
            continue  # decided by the sound setting; both copies run MOVED_SETTINGS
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
    assert APP_VERSION == "0.2.2"
    assert '"0.2' not in (ROOT / "backend/main.py").read_text()


def test_pricing_file_names_only_nodes_in_the_catalog() -> None:
    nodes = json.loads((ROOT / "backend/data/model_pricing.json").read_text())["nodes"]
    assert set(nodes) <= set(CATALOG)
    assert list(nodes) == sorted(nodes)


@pytest.mark.parametrize("node_id,model,expected", [
    ("gpt-4o-chat", "gpt-4.1-nano",
     "now uses GPT-6 Luna, because GPT-4.1 nano is no longer available. "
     "Its output costs more ($0.50 instead of $0.40 per million tokens)."),
    ("gemini-chat", "gemini-2.5-pro",
     "now uses Gemini 3.8 Flash, because Gemini 2.5 Pro is no longer available. "
     "Its input costs more ($1.50 instead of $1.25 per million tokens) and its output costs less ($7.50 instead of $10.00). "
     "Gemini 3.8 Flash can’t turn thinking off, so “Thinking Level” is on Low, its lowest. Thinking is billed as output."),
    ("gpt-image-1-generate", "gpt-image-1-mini",
     "now uses GPT Image 2.5 Flare, because GPT Image 1 Mini is no longer available. "
     "It may cost more: $0.0047 to $0.21 an image instead of $0.005 to $0.052."),
    ("quiver-arrow-vectorize", "arrow-1.1",
     "now uses Arrow 2.5, because Arrow 1.1 is no longer available. "
     "It may cost more, because Quiver bills it by tokens instead of fixed credits."),
])
def test_a_saved_node_is_told_when_its_replacement_may_cost_more(node_id: str, model: str, expected: str) -> None:
    saved = [{"id": "n1", "definitionId": node_id, "params": {"model": model}}]
    assert retired_nodes.migrate_graph(saved, [])[2][0].endswith(expected)


def test_running_old_history_with_a_removed_node_says_it_cant_run_again() -> None:
    from execution.engine import validate_graph
    from models.graph import GraphEdge

    nodes = [GraphNode(id="t", definitionId="text-input", params={"value": "hi"}),
             GraphNode(id="v", definitionId="openai-tts", params={"voice": "coral"}),
             GraphNode(id="i", definitionId="gpt-image-1-5", params={})]
    edges = [GraphEdge(id="e", source="t", sourceHandle="text", target="v", targetHandle="text")]
    errors = {error.node_id: error for error in validate_graph(nodes, edges, {})}
    assert set(errors) == {"v", "i"}
    assert errors["v"].person == ("This run used OpenAI TTS, which is no longer available, so it can’t be run again. "
                                  "Use ElevenLabs TTS or Gemini TTS instead.")
    assert "openai-tts was retired" in errors["v"].message
    assert errors["i"].person.endswith("Run the node on the canvas instead.")


def test_a_line_about_two_nodes_is_plural():
    nodes = [{"id": f"n{i}", "definitionId": "pika-i2v", "label": f"Shot {i}", "params": {}, "outputs": {}} for i in (1, 2)]
    _, _, warnings = retired_nodes.migrate_graph(nodes, [])[:3]
    assert warnings == ["“Shot 1” and “Shot 2”: fal removed Pika 2.2. Each is now a note that lists what it held, "
                        "and its connections were removed."]


def test_agents_dont_read_a_notes_results_or_the_signed_part_of_its_links() -> None:
    """The person sees everything the node held. Agents read what they could read before it was a note."""
    from services.selection_context import _safe_value

    [note], _, _ = retired_nodes.migrate_graph([{
        "id": "n1", "definitionId": "luma-ray2-i2v", "params": {
            "prompt": "x", "api_key": "k-123", "image_url": "https://a.example/in.png?sig=IN"},
        "outputs": {"video": {"type": "Video", "value": "https://a.example/v.mp4?sig=OUT"},
                    "text": {"type": "Text", "value": "a caption"}},
    }], [])
    person = note["params"]["content"]
    assert "sig=IN" in person and "sig=OUT" in person and "a caption" in person
    assert "k-123" not in person
    agent = _safe_value(note["params"], key="params")["content"]
    assert "https://a.example/in.png" in agent and "sig=" not in agent
    assert "a caption" not in agent and "v.mp4" not in agent


@pytest.mark.parametrize("link", [
    "https://a.example/it's.png?sig=S1", "https://a.example/in.png?name='x'&sig=S1", 'https://a.example/in.png?q="x"&sig=S1',
    "HTTPS://a.example/in.png?sig=S1", "https://a.example/<b>.png?sig=S1", "https://a.example/in.png#sig=S1",
    "https://a.example/my photo.png?sig=S1", "https://a.example/in.png?name=my photo&sig=S1", "https://a.example/in.png?a=b\n&sig=S1",
])
def test_every_way_an_agent_reads_a_note_trims_its_links(link: str) -> None:
    from services import canvas_events
    from services.selection_context import _safe_value, safe_param

    [note], _, _ = retired_nodes.migrate_graph([{
        "id": "n1", "definitionId": "luma-ray2-i2v", "params": {"image_url": link, "extra": [link, link]},
        "outputs": {"video": {"type": "Video", "value": "https://a.example/v.mp4"}}}], [])
    params = note["params"]
    assert link.replace("\n", "%0A") in params["content"]
    moved = {**params, "content": params["content"] + " edited"}
    for text in (_safe_value(params, key="params")["content"], safe_param(params, "content"),
                 canvas_events.param_changes(params, moved)["values"]["content"],
                 canvas_events.param_changes({}, params)["values"]["content"]):
        assert "a.example/" in text and "S1" not in text and "v.mp4" not in text


def test_a_note_leaves_out_a_key_inside_a_setting() -> None:
    [note], _, _ = retired_nodes.migrate_graph([{"id": "n1", "definitionId": "luma-ray2-i2v", "params": {
        "request": {"size": "wide", "headers": {"Authorization": "S1"}, "parts": [{"api_key": "S2", "name": "kept"}], "_x": "S3"},
        "only": {"token": "S4"}}}], [])
    content = note["params"]["content"]
    assert "wide" in content and "kept" in content
    assert not any(secret in content for secret in ("S1", "S2", "S3", "S4"))
