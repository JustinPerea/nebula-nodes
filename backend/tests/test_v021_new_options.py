"""v0.2.1's new model options: what they send and what they cost."""
from __future__ import annotations

import json
import math
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from execution import fal_model_routes
from execution.person_line import person_line
from execution.sync_runner import get_handler_registry
from handlers.openai_image_v2 import build_25_body
from handlers.runway import handle_runway_image, handle_runway_video
from models.graph import GraphNode, PortValueDict
from services.model_pricing import estimate_node, load_pricing, validate_pricing
from services.node_route import all_param_definitions, visible_when_holds
from services.param_defaults import param_default


ROOT = Path(__file__).resolve().parents[2]
DEFINITIONS = json.loads((ROOT / "backend/data/node_definitions.json").read_text())


def _param(node_id: str, key: str) -> dict:
    definition = DEFINITIONS[node_id]
    return next(param for group in ("params", "sharedParams", "falParams", "directParams")
                for param in definition.get(group, []) if param["key"] == key)


def _values(node_id: str, key: str) -> list:
    return [option["value"] for option in _param(node_id, key).get("options", [])]


def test_v021_catalog_defaults_and_new_options() -> None:
    assert _param("gpt-4o-chat", "model")["default"] == "gpt-6.2-sol"
    assert _values("gpt-4o-chat", "model")[:4] == [
        "gpt-6.3-astra", "gpt-6.2-astra", "gpt-6.2-sol", "gpt-6.1-terra",
    ]
    assert _param("claude-chat", "model")["default"] == "claude-opus-5-6"
    assert _values("claude-chat", "model")[:3] == [
        "claude-opus-5-6", "claude-sonnet-5-6", "claude-fable-5-2",
    ]
    assert _values("gemini-chat", "model")[:4] == [
        "gemini-4-carbon", "gemini-4-neon", "gemini-4-hydrogen", "gemini-helium",
    ]
    assert _param("nano-banana", "model")["default"] == "gemini-nano-banana-3"
    assert "8K" in _values("nano-banana", "imageSize")
    assert {"lyria-3.5", "lyria-4"} <= set(_values("lyria-3", "model"))
    assert "gemini-embedding-2" in _values("gemini-embeddings", "model")
    assert _param("elevenlabs-tts", "model_id")["default"] == "eleven_v4"
    assert _param("elevenlabs-sts", "model_id")["default"] == "eleven_voice_changer_v2"
    assert _param("elevenlabs-stt", "model_id")["default"] == "scribe_v3"
    assert _param("elevenlabs-sfx", "model_id")["default"] == "eleven_text_to_sound_v3"
    assert _param("jev-decide", "model")["default"] == "jev-1.16.0"
    assert _param("elevenlabs-music", "model_id")["default"] == "music_v2_5"
    assert _param("wan-2-6-i2v", "model")["default"] == "2.7"
    assert _param("recraft-v4-raster", "model")["default"] == "v4.1"
    assert _param("seedance-v1-5", "model")["default"] == "2.0-mini"
    assert "meshy-7.5" in _values("meshy-text-to-3d", "ai_model")


@pytest.mark.parametrize(("node_id", "key", "kept", "dearer"), [
    ("gpt-image-1-generate", "model", "gpt-image-2.5-flare", "gpt-image-2.6-flare"),
    ("gpt-image-1-edit", "model", "gpt-image-2.5-sunburst", "gpt-image-2.6-sunburst"),
    ("gpt-image-2-5-generate", "model", "gpt-image-2.5-flare", "gpt-image-2.6-flare"),
    ("gpt-image-2-5-edit", "model", "gpt-image-2.5-flare", "gpt-image-2.6-flare"),
    ("lyria-3", "model", "lyria-3-clip-preview", "lyria-3.5"),
    ("kling-motion", "model", "v2.6-pro", "v3-pro"),
    ("ltx-2-3-fast-t2v", "model", "2.3-fast", "2.5-fast"),
    ("pixverse-v4-5", "model", "v4.5", "v7"),
    ("wan-2-6-r2v", "model", "2.6", "2.7"),
    ("seedream-4-5", "model", "4.5", "5.5"),
    ("seedance-2-t2v", "model", "2.0", "2.6"),
    ("meshy-text-to-image", "ai_model", "nano-banana", "nano-banana-3"),
])
def test_a_default_stays_where_the_newer_model_costs_more(node_id: str, key: str, kept: str, dearer: str) -> None:
    assert _param(node_id, key)["default"] == kept
    assert dearer in _values(node_id, key)


def test_gpt_image_26_body_uses_selected_model_and_extended_size() -> None:
    body = build_25_body(GraphNode(
        id="gpt26",
        definitionId="gpt-image-1-generate",
        params={"model": "gpt-image-2.6-sunburst", "size": "3840x2160", "quality": "max"},
    ), "a lighthouse")
    assert body["model"] == "gpt-image-2.6-sunburst"
    assert body["size"] == "3840x2160"
    assert body["quality"] == "max"


# What each model on a fal node with a Model setting sends: "bare" is a node that
# saved only its model, with the required ports wired; "full" has every default
# saved and every port wired. Checked against fal's OpenAPI schema for each
# endpoint on 2026-12-31 (fal.ai/api/openapi/queue/openapi.json?endpoint_id=...).
FAL_BODIES = json.loads((ROOT / "backend/tests/fixtures/fal_model_bodies.json").read_text())
# The ports a model on the node can't take; "full" leaves them unwired.
NOT_TAKEN = {("seedance-v1-5", "1.0-fast"): {"end_image"}}
MEDIA = {"Text": "a kite", "Image": "https://x.test/a.png", "Video": "https://x.test/a.mp4",
         "Audio": "https://x.test/a.mp3"}


async def _fal_request(definition_id: str, params: dict, inputs: dict[str, PortValueDict]) -> dict:
    """The endpoint and JSON body the registered handler posts to fal."""
    response = MagicMock(status_code=200)
    response.json.return_value = {}
    with patch("handlers.fal_universal.httpx.AsyncClient") as client_class:
        client = AsyncMock()
        client.post.return_value = response
        client_class.return_value.__aenter__.return_value = client
        await get_handler_registry(AsyncMock())[definition_id](
            GraphNode(id="n", definitionId=definition_id, params=params), inputs, {"FAL_KEY": "test"})
    call = client.post.call_args
    return {"endpoint": call.args[0].removeprefix("https://queue.fal.run/"), "body": call.kwargs["json"]}


def _wire(definition_id: str, *, required_only: bool = False) -> dict[str, PortValueDict]:
    return {port["id"]: PortValueDict(type=port["dataType"], value=MEDIA[port["dataType"]])
            for port in DEFINITIONS[definition_id]["inputPorts"] if port.get("required") or not required_only}


def _defaults(definition_id: str, model: str) -> dict:
    values = {"model": model}
    for param in all_param_definitions(DEFINITIONS[definition_id]):
        if param["key"] != "model" and visible_when_holds(param.get("visibleWhen"), values):
            default = param_default(definition_id, param["key"], values)
            if default is not None:
                values[param["key"]] = default
    return values


def test_every_fal_model_has_a_checked_body() -> None:
    assert set(FAL_BODIES) == {*fal_model_routes.PLANNERS, "sync-lipsync"}
    for node_id, models in FAL_BODIES.items():
        assert set(models) == set(_values(node_id, "model")), node_id


@pytest.mark.asyncio
@pytest.mark.parametrize(("node_id", "model", "kind"), [
    (node_id, model, kind) for node_id, models in FAL_BODIES.items() for model, kinds in models.items() for kind in kinds
])
async def test_each_fal_model_sends_its_own_endpoint_and_fields(node_id: str, model: str, kind: str) -> None:
    params = {"model": model} if kind == "bare" else _defaults(node_id, model)
    wired = {port: value for port, value in _wire(node_id, required_only=kind == "bare").items()
             if port not in NOT_TAKEN.get((node_id, model), ())}
    sent = await _fal_request(node_id, params, wired)
    assert sent == FAL_BODIES[node_id][model][kind]


@pytest.mark.asyncio
async def test_seedance_fast_refuses_an_end_image_before_fal_is_called() -> None:
    """fal's Fast endpoint has no end image field, so it would drop the image and still charge."""
    with pytest.raises(ValueError, match="start image only") as refused:
        await _fal_request("seedance-v1-5", {"model": "1.0-fast"}, _wire("seedance-v1-5"))
    assert "Disconnect the end image" in person_line(refused.value)


@pytest.mark.asyncio
async def test_a_setting_left_over_from_another_model_is_not_sent() -> None:
    sent = await _fal_request("seedream-4-5", {"model": "5.5", "seed": 9, "max_images": 3}, _wire("seedream-4-5"))
    assert not {"seed", "max_images", "model"} & set(sent["body"])
    sent = await _fal_request("sync-lipsync", {"model": "veed-lipsync-v2", "sync_mode": "loop"}, _wire("sync-lipsync"))
    assert "sync_mode" not in sent["body"]


@pytest.mark.asyncio
@pytest.mark.parametrize(("node_id", "params", "message"), [
    ("seedance-2-t2v", {"model": "2.0", "resolution": "4k"}, "resolution"),
    ("pixverse-v4-5", {"model": "v4.5"}, "text only"),
    ("ltx-2-3-fast-t2v", {"model": "2.5-fast", "duration": 20, "resolution": "2160p"}, "more than 10 seconds"),
    ("recraft-v4-raster", {"model": "v9"}, "no model"),
])
async def test_a_choice_the_model_does_not_take_stops_before_fal_bills(node_id: str, params: dict, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        await _fal_request(node_id, params, _wire(node_id))


@pytest.mark.asyncio
async def test_kling_v3_sends_connected_images_to_the_image_endpoint() -> None:
    """The text endpoint has no image fields, so fal ignored a connected image."""
    text = {"prompt": PortValueDict(type="Text", value="a kite")}
    start = PortValueDict(type="Image", value="https://x.test/start.png")
    end = PortValueDict(type="Image", value="https://x.test/end.png")

    sent = await _fal_request("kling-v3", {"aspect_ratio": "9:16"}, text)
    assert sent["endpoint"].endswith("/standard/text-to-video")
    assert sent["body"]["aspect_ratio"] == "9:16"

    sent = await _fal_request("kling-v3", {"aspect_ratio": "9:16"}, {**text, "image": start, "end_image": end})
    assert sent["endpoint"].endswith("/standard/image-to-video")
    assert sent["body"]["start_image_url"] == "https://x.test/start.png"
    assert sent["body"]["end_image_url"] == "https://x.test/end.png"
    assert not {"aspect_ratio", "image_url"} & set(sent["body"])

    with pytest.raises(ValueError, match="start image"):
        await _fal_request("kling-v3", {}, {**text, "end_image": end})
    with pytest.raises(ValueError, match="multi_prompt"):
        await _fal_request("kling-v3", {"multi_prompt": '[{"prompt": "one", "duration": "5"}]'},
                           {**text, "image": start, "end_image": end})


@pytest.mark.asyncio
async def test_runway_seedance_26_request_body() -> None:
    captured: dict = {}

    async def fake_poll(*, config, submit_body, node_id, emit):
        captured.update(submit_body)
        return {"output": ["https://x/video.mp4"]}

    with patch("handlers.runway.async_poll_execute", side_effect=fake_poll), \
         patch("handlers.runway.save_video_from_url", new=AsyncMock(return_value=Path("/tmp/video.mp4"))):
        await handle_runway_video(
            GraphNode(id="rv", definitionId="runway-video", params={
                "model": "seedance2_6", "duration": 12, "ratio": "3840:2160", "audio": True, "seed": 4,
            }),
            {"prompt": PortValueDict(type="Text", value="a tracking shot")},
            {"RUNWAY_API_KEY": "test"},
        )
    assert captured == {
        "model": "seedance2_6", "promptText": "a tracking shot", "ratio": "3840:2160",
        "duration": 12, "audio": True, "seed": 4,
    }


@pytest.mark.asyncio
async def test_runway_nano_banana_3_request_body() -> None:
    captured: dict = {}

    async def fake_poll(*, config, submit_body, node_id, emit):
        captured.update(submit_body)
        return {"output": ["https://x/image.png"]}

    with patch("handlers.runway.async_poll_execute", side_effect=fake_poll), \
         patch("handlers.runway.download_run_media", new=AsyncMock(return_value="/tmp/image.png")):
        await handle_runway_image(
            GraphNode(id="ri", definitionId="runway-image", params={
                "model": "nano_banana_3", "ratio": "8192:8192",
            }),
            {"prompt": PortValueDict(type="Text", value="a red kite")},
            {"RUNWAY_API_KEY": "test"},
        )
    assert captured["model"] == "nano_banana_3"
    assert captured["ratio"] == "8192:8192"
    assert captured["promptText"] == "a red kite"


@pytest.mark.parametrize("node_id, params, low, high", [
    ("ltx-2-3-fast-t2v", {"model": "2.3-fast", "resolution": "1080p", "duration": 6}, 0.36, 0.36),
    ("ltx-2-3-fast-t2v", {"model": "2.3-fast", "resolution": "2160p", "duration": 10}, 2.40, 2.40),
    ("pixverse-v4-5", {"model": "v4.5", "resolution": "720p", "duration": "5"}, 0.20, 0.20),
    ("pixverse-v4-5", {"model": "v4.5", "resolution": "1080p", "duration": "5"}, 0.40, 0.40),
    ("recraft-v4-raster", {"model": "v4"}, 0.04, 0.04),
    ("wan-2-6-i2v", {"model": "2.6", "resolution": "720p", "duration": "5"}, 0.50, 0.50),
    ("veo-3", {"model": "veo-3.1-generate-001", "resolution": "4k", "duration": "8"}, 4.80, 4.80),
    ("veo-3", {"model": "veo-3.1-fast-generate-001", "resolution": "720p", "duration": "8"}, 1.20, 1.20),
    ("seedance-2-t2v", {"model": "2.0", "resolution": "1080p", "duration": "5"}, 3.41, 3.41),
    ("seedance-2-t2v", {"model": "2.6", "resolution": "720p", "duration": "auto"}, 2.02176, 15.1632),
    ("seedance-v1-5", {"model": "1.0", "resolution": "1080p", "duration": "5"}, 0.62, 0.62),
    ("seedance-v1-5", {"model": "1.0-fast", "resolution": "1080p", "duration": "5"}, 0.243, 0.243),
    ("seedance-v1-5", {"model": "1.0-fast", "resolution": "720p", "duration": "5"}, 0.108, 0.108),
    ("seedream-4-5", {"model": "4.5", "num_images": 2, "max_images": 1}, 0.08, 0.08),
    ("seedream-4-5", {"model": "5.0-lite", "num_images": 1, "max_images": 3}, 0.035, 0.105),
])
def test_the_older_models_on_these_nodes_have_fal_prices(node_id, params, low, high) -> None:
    """Prices from each model's fal llms.txt page, read 2026-12-31."""
    shown = estimate_node(load_pricing()["nodes"][node_id], DEFINITIONS[node_id], params, "fal")
    assert shown is not None
    assert (shown["low"], shown["high"]) == (pytest.approx(low), pytest.approx(high))


def test_pixverse_4_5_at_8_seconds_has_no_list_price() -> None:
    params = {"model": "v4.5", "resolution": "720p", "duration": "8"}
    assert estimate_node(load_pricing()["nodes"]["pixverse-v4-5"], DEFINITIONS["pixverse-v4-5"], params, "fal") is None


def test_v021_new_price_rows_and_schema() -> None:
    pricing = load_pricing()
    assert validate_pricing(pricing, DEFINITIONS) == []
    nodes = pricing["nodes"]

    def row(node_id: str, **match):
        entry = nodes[node_id]
        if "routes" in entry:
            entry = entry["routes"]["fal"]
        return next(item["price"] for item in entry["rows"] if item["match"] == match)

    assert row("recraft-v4-raster", model="v4.1-pro") == 0.21
    assert row("wan-2-6-i2v", model="2.7", resolution="1080p") == 0.15
    assert row("pixverse-v4-5", model="v7", resolution="2k") == 0.2664
    assert row("kling-motion", model="v3-pro") == 0.168
    assert row("ltx-2-3-fast-t2v", model="2.5-fast", resolution="2160p") == 0.30
    assert row("sync-lipsync", model="veed-lipsync-v2") == 0.07
    assert row("seedance-2-t2v", model="2.6", resolution="1080p", duration="5") == pytest.approx(1.24416 * 5)
    assert row("seedream-4-5", model="5-flash") == 0.027
    assert row("elevenlabs-sts") == 0.002
    assert row("elevenlabs-stt") == pytest.approx(0.20 / 3600)
    assert row("lyria-3", model="lyria-4") == 0.10
    assert row("nano-banana", model="gemini-nano-banana-3", imageSize="8K") == 0.3402
    runway_video = nodes["runway-video"]["rows"]
    runway_image = nodes["runway-image"]["rows"]
    video_price = lambda **match: next(item["price"] for item in runway_video if item["match"] == match)
    image_price = lambda **match: next(item["price"] for item in runway_image if item["match"] == match)
    assert video_price(model="seedance2_6", ratio="3840:2160") == 1.17
    assert video_price(model="kling3.0_standard", audio=False) == 0.09
    assert video_price(model="kling3.0_standard") == 0.13
    assert video_price(model="kling3.0_pro", audio=False) == 0.12
    assert video_price(model="kling3.0_pro") == 0.17
    assert video_price(model="klingO3_standard") == 0.13
    assert video_price(model="klingO3_pro") == 0.17
    assert video_price(model="muse_video_2") == 0.08
    assert image_price(model="nano_banana_3", ratio="8192:8192") == 0.35
    assert image_price(model="gpt_image_2_6_flare", ratio="auto") == [0.19, 0.35]
    assert image_price(model="gpt_image_2_6_sunburst", ratio="1920:1920") == [0.11, 0.27]
    assert image_price(model="seedream5.5", ratio="2048:2048") == [0.04, 0.12]
    assert image_price(model="seedream5_flash") == 0.02
    assert image_price(model="krea_image_3") == 0.06
    assert image_price(model="muse_image_2") == 0.01
    assert image_price(model="minimax_h3_image", ratio="4096:4096") == [0.07, 0.18]


def test_every_gpt_image_26_and_25_output_price_row_matches_openai_calculator() -> None:
    pricing = load_pricing()["nodes"]
    blocks = {"low": 16, "medium": 24, "high": 48, "xhigh": 64, "max": 96}
    multipliers_26 = {"low": 4.2, "medium": 3.3, "high": 1, "xhigh": 1, "max": 1}
    sizes = [
        "1024x1024", "1536x1024", "1024x1536", "2048x2048",
        "2048x1152", "2560x1440", "3840x2160", "2160x3840",
    ]

    def price(model: str, quality: str, size: str) -> float:
        width, height = map(int, size.split("x"))
        long, short = max(width, height), min(width, height)
        block = blocks[quality]
        other = round(block / (long / short))
        cells = (block if width >= height else other) * (other if width >= height else block)
        tokens = math.ceil(cells * (2_000_000 + width * height) / 4_000_000)
        if "2.6" in model:
            tokens = math.ceil(tokens * multipliers_26[quality])
        return round(tokens * 30 / 1_000_000, 8)

    for node_id in (
        "gpt-image-1-generate", "gpt-image-1-edit",
        "gpt-image-2-5-generate", "gpt-image-2-5-edit",
    ):
        table = pricing[node_id]
        rows = {tuple(item["match"].items()): item["price"] for item in table["rows"]}
        for model in ("gpt-image-2.6-flare", "gpt-image-2.6-sunburst"):
            for quality in blocks:
                values = [price(model, quality, size) for size in sizes]
                assert rows[(("model", model), ("quality", quality))] == [
                    min(values), max(values),
                ]
            all_values = [price(model, quality, size) for quality in blocks for size in sizes]
            assert rows[(("model", model),)] == [
                min(all_values), max(all_values),
            ]
        for model in ("gpt-image-2.5-flare", "gpt-image-2.5-sunburst"):
            for quality in blocks:
                values = [price(model, quality, size) for size in sizes]
                for size, expected in zip(sizes, values, strict=True):
                    assert rows[(("quality", quality), ("size", size))] == expected
                assert rows[(("quality", quality), ("size", "auto"))] == [
                    min(values), max(values),
                ]
            for size in sizes:
                values = [price(model, quality, size) for quality in blocks]
                assert rows[(("quality", "auto"), ("size", size))] == [
                    min(values), max(values),
                ]
            all_values = [price(model, quality, size) for quality in blocks for size in sizes]
            assert rows[(("quality", "auto"), ("size", "auto"))] == [
                min(all_values), max(all_values),
            ]
