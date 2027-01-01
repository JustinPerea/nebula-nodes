"""Contract changes in Krea's December catalog, exercised without a provider."""
from __future__ import annotations

import json
from collections import Counter
from unittest.mock import AsyncMock

import pytest

from handlers import krea_gateway as gateway
from models.graph import GraphNode, PortValueDict
from services import model_pricing, node_route, retired_nodes
from tests.test_krea_catalog import CATALOG, K2_GUIDE_ADMONITION, REGISTRY, ROOT, SYNC


def test_the_new_guide_checks_turbo_against_medium_turbo():
    guide = K2_GUIDE_ADMONITION.replace(
        "| **Medium** |", r"| **Turbo** | \$0.015 | \$0.0175 | \$0.020 |" + "\n| **Medium** |"
    ).replace(" — you pay", ". You pay").replace(r"(\$0.040 Medium", r"(\$0.020 Turbo / \$0.040 Medium")
    parsed = SYNC.parse_k2_guide(guide, "2026-12-31")
    assert parsed["prices"]["turbo"] == [0.015, 0.0175, 0.02]
    assert parsed["prices"] == CATALOG[SYNC.K2_GUIDE_KEY]["prices"]
    assert parsed["quote"] == CATALOG[SYNC.K2_GUIDE_KEY]["quote"]
    assert SYNC.k2_guide_problems({**CATALOG, SYNC.K2_GUIDE_KEY: parsed}) == []
    parsed["prices"]["turbo"][1] = 0.03
    with pytest.raises(ValueError, match="differ from the guide"):
        SYNC.pricing_entries({**CATALOG, SYNC.K2_GUIDE_KEY: parsed})


def test_only_reviewed_deprecations_stay_live_and_a_missing_route_stops_sync():
    endpoint = "/generate/3d/meshy/meshy-7"
    job = {"deprecated": True, "summary": "Meshy V7", "requestBody": {"content": {
        "application/json": {"schema": {"type": "object", "properties": {}}}}}}
    spec = {"paths": {endpoint: {"post": job}, "/generate/3d/unknown/test": {"post": job}}}
    models = SYNC.refresh(json.dumps(spec).encode(), "2026-12-31")["models"]
    assert list(models) == ["krea-3d-meshy-meshy-7"]
    assert "January 31, 2027" in REGISTRY["krea-3d-meshy-meshy-7"]["capabilityNote"]
    assert SYNC.retirement_problems(CATALOG, CATALOG) == []
    assert "krea-3d-meshy-meshy-7" in str(SYNC.retirement_problems({"models": models}, {"models": {}}))
    removed = json.loads((ROOT / "backend/tests/fixtures/moved_settings.json").read_text())["retiredKrea"]
    assert set(removed) == set(retired_nodes._KREA_REMOVED)
    assert SYNC.retirement_problems({"models": dict.fromkeys(removed)}, {"models": {}}) == []


def test_new_inputs_are_typed_for_their_actual_jobs():
    assert Counter(model["endpoint"].split("/")[2] for model in CATALOG["models"].values()) == {
        "image": 51, "video": 56, "audio": 10, "enhance": 16, "3d": 14,
    }
    for field in ("composition_plan", "media_url", "references"):
        assert field in SYNC.NEVER_FIELDS
    swap = CATALOG["models"]["krea-video-krea-video-swap"]
    assert {port["id"]: port["dataType"] for port in swap["inputPorts"]} == {
        "source_video": "Video", "references": "Image", "prompt": "Text"}
    assert next(port for port in swap["inputPorts"] if port["id"] == "references")["maxConnections"] == 4
    assert REGISTRY["krea-image-meta-muse-image-2-edit"]["displayName"] == "Muse Image 2 Edit (Krea)"


def test_video_swap_shows_the_model_names_and_keeps_the_original_request_ids():
    definition = REGISTRY["krea-video-krea-video-swap"]
    model = next(p for p in definition["params"] if p["key"] == "model")
    assert {r["value"]: r["label"] for r in model["options"]} == {
        "happywan": "Happy-Wan", "happywan_prime": "Happy-Wan Prime",
        "seedance-2-5": "Standard (Seedance 2.5)", "wan30": "Lite (Wan 3.0)",
        "minimax_h3max_recast": "Recast (people only)",
    }
    assert "per second" in definition["capabilityNote"]
    assert model["default"] == "happywan"


@pytest.mark.asyncio
@pytest.mark.parametrize("choice,invalid,valid", [
    ("happywan", "4k", "720p"), ("happywan_prime", "768p", "1080p"),
    ("seedance-2-5", "768p", "4k"), ("wan30", "4k", "480p"),
    ("minimax_h3max_recast", "480p", "1080p"), ("minimax_h3max_recast", "720p", "768p"),
    ("minimax_h3max_recast", None, "768p"), (None, "768p", "720p"),
])
async def test_video_swap_only_sends_the_selected_resolution(choice, invalid, valid):
    name = "krea-video-krea-video-swap"
    model = gateway._model(name)
    inputs = {"source_video": PortValueDict(type="Video", value="https://example.test/scene.mp4"),
              "references": PortValueDict(type="Image", value="https://example.test/photo.png")}
    params = {"model": choice} if choice else {}
    if invalid:
        params["resolution"] = invalid
    with pytest.raises(ValueError, match="Video Swap resolution"):
        await gateway._request_body(GraphNode(id="swap", definitionId=name, params=params), inputs, model)
    params["resolution"] = valid
    body = await gateway._request_body(GraphNode(id="swap", definitionId=name, params=params), inputs, model)
    gateway._validate(body, model["requestSchema"])
    assert body["resolution"] == valid and body.get("model") == choice
    assert body["references"] == ["https://example.test/photo.png"]


def test_new_gateway_fields_cannot_be_dropped_by_the_maker_or_change_older_defaults():
    for suffix in ("v2", "v2-5"):
        music = REGISTRY["krea-audio-elevenlabs-music-" + suffix]
        assert node_route.direct_allowed(music, {"prompt": "Wind"})
        assert not node_route.direct_allowed(music, {"composition_plan": "{}"})
        assert not node_route.direct_allowed(music, {"seed": 0})
    video = REGISTRY["krea-video-bytedance-seedance-2-5"]
    assert node_route.direct_allowed(video, {"resolution": "720p", "output_format": "mp4"})
    for settings in ({"output_format": "mov"}, {"resolution": "4k"}, {"draft_job_id": "draft"}):
        assert not node_route.direct_allowed(video, settings)
    for name in ("google-veo-3-1", "google-gemini-omni-flash-1-1", "lightricks-ltx-video-2-5-fast"):
        aspect = next(p for p in REGISTRY["krea-video-" + name]["params"] if p["key"] == "aspect_ratio")
        assert aspect["default"] == "16:9"
    # The editor retains old connections. Krea's stricter limits apply before submission.
    h3 = "krea-video-minimax-h3-max"
    assert next(p for p in REGISTRY[h3]["inputPorts"] if p["id"] == "reference_images")["maxConnections"] == 12
    with pytest.raises(ValueError, match="reference_images"):
        gateway._validate({"prompt": "Fog", "reference_images": ["https://example.test/ref.png"] * 10},
                          CATALOG["models"][h3]["requestSchema"])


def test_source_video_seconds_cannot_be_billed_as_output_seconds_alone():
    entry = model_pricing.load_pricing()["nodes"]
    name = "krea-video-meta-muse-video-2"
    quote = model_pricing.estimate_node(entry[name], REGISTRY[name], {"duration": 5})
    assert quote["low"] == quote["high"] == 0.40
    assert model_pricing.estimate_node(entry[name], REGISTRY[name], {"duration": 5}, wired=["reference_videos"]) is None
    assert model_pricing.estimate_node(entry[name], REGISTRY[name], {"duration": 5, "reference_videos": '["input"]'}) is None
    for suffix in ("wan-3-0", "wan-3-0-prime"):
        name = "krea-video-alibaba-" + suffix
        assert model_pricing.estimate_node(entry.get(name), REGISTRY[name], {"duration": 5},
                                           wired=["reference_videos"]) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix,media", [("v2", "Audio"), ("v3", "Video")])
async def test_scribe_transcribes_instead_of_looking_for_an_audio_download(monkeypatch, suffix, media):
    name = "krea-audio-elevenlabs-scribe-" + suffix
    model = gateway._model(name)
    assert model["mediaType"] == "Text" and model["inputPorts"][0]["dataType"] == "Any"
    assert REGISTRY[name]["outputPorts"][0]["dataType"] == "Text"
    url = "https://example.test/media"
    transcript = {"text": "Hello", "language_code": "eng", "language_probability": 0.99,
                  "words": [{"type": "word", "text": "Hello", "start": 0, "end": 1}]}
    job = {"status": "completed", "result": {"transcription": transcript}}
    generate = AsyncMock(return_value=job)
    monkeypatch.setattr("services.krea_mcp_generation.generate", generate)
    node = GraphNode(id="n1", definitionId=name, params={"_kreaAuth": "mcp"})
    out = await gateway.handle_krea_gateway(node, {"media_url": PortValueDict(type=media, value=url)}, {})
    assert generate.await_args.args[1] == {"media_url": url, "media_type": media.lower()}
    assert out["text"] == {"type": "Text", "value": "Hello"}
    assert out["words"]["value"] == transcript["words"] and out["job"]["value"] == job
    generate.return_value = {"status": "completed", "result": {}}
    with pytest.raises(RuntimeError, match="transcript"):
        await gateway.handle_krea_gateway(node, {"media_url": PortValueDict(type=media, value=url)}, {})


def test_layer_jobs_keep_each_image_in_stack_order():
    first, last = "https://example.test/base.png", "https://example.test/top.png"
    layers = [{"z_index": 1, "url": last}, {"z_index": 0, "url": first}]
    assert gateway._result_artifacts({"result": {"layers": layers}}, "Image") == [("Image", first), ("Image", last)]


def test_refresh_preserves_picker_order_and_appends_new_models():
    previous = {"models": {"second": {}, "retired": {}, "first": {}}}
    fresh = {"models": {"first": 1, "new": 2, "second": 3}}
    ordered = SYNC.picker_order(previous, fresh)
    assert list(ordered) == ["second", "first", "new"]
    assert ordered == fresh["models"]


@pytest.mark.asyncio
async def test_scribe_rejects_the_wrong_input_before_upload():
    name = "krea-audio-elevenlabs-scribe-v2"
    model = gateway._model(name)
    node = GraphNode(id="n1", definitionId=name, params={"media_type": "video"})
    for kind in ("Audio", "Image"):
        with pytest.raises(ValueError, match="media type"):
            await gateway._request_body(node, {"media_url": PortValueDict(type=kind, value="file")}, model)


def test_layerize_also_accepts_the_documented_back_to_front_image_urls():
    urls = ["https://example.test/sky.png", "https://example.test/title.png"]
    job = {"result": {"image_urls": urls, "data": {"layers": [{}]}}}
    assert gateway._result_artifacts(job, "Image") == [("Image", url) for url in urls]
    with pytest.raises(RuntimeError, match="media URLs"):
        gateway._result_artifacts(job, "Video")


def test_missing_audio_on_an_existing_seedance_node_stays_unset():
    key = "krea-video-bytedance-seedance-2-5"
    # The BytePlus route reads a definition default even on old nodes.
    assert "default" not in next(p for p in REGISTRY[key]["params"] if p["key"] == "generate_audio")
    assert CATALOG["models"][key]["requestSchema"]["properties"]["generate_audio"]["default"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", ["v2", "v2-5"])
async def test_music_takes_one_prompt_or_plan_and_only_its_own_controls(suffix):
    name = "krea-audio-elevenlabs-music-" + suffix
    model = gateway._model(name)

    async def body(**params):
        node = GraphNode(id="n1", definitionId=name, params=params)
        return await gateway._request_body(node, {}, model)

    chunk = {"text": "Wind", "duration_ms": 120000, "positive_styles": ["ambient"]}
    plan = {"chunks": [chunk]}
    valid = await body(composition_plan=json.dumps(plan), seed=0, force_instrumental=False, prompt="")
    assert valid == {"composition_plan": plan, "seed": 0}
    gateway._validate(valid, model["requestSchema"])
    assert (await body(prompt="Wind", music_length_ms=4000))["music_length_ms"] == 4000
    for invalid in ({}, {"prompt": "Wind", "composition_plan": plan}, {"prompt": "Wind", "seed": 0},
                    {"composition_plan": plan, "music_length_ms": 4000},
                    {"composition_plan": plan, "force_instrumental": True},
                    {"composition_plan": {"chunks": [chunk] * 6}}):
        with pytest.raises(ValueError, match="Krea music"):
            await body(**invalid)


@pytest.mark.asyncio
@pytest.mark.parametrize("node_id,field", [
    ("krea-3d-tripo-h3-5", "geometry_quality"),
    ("krea-3d-tripo-p2", "texture_quality"),
])
async def test_tripo_sends_the_displayed_quality_when_the_schema_has_no_default(node_id, field):
    model = CATALOG["models"][node_id]
    node = GraphNode(id="mesh", definitionId=node_id, params={})
    selected = next(p for p in REGISTRY[node_id]["params"] if p["key"] == field)
    assert (await gateway._request_body(node, {}, model))[field] == selected["default"] == "standard"
    node.params[field] = "detailed"
    assert (await gateway._request_body(node, {}, model))[field] == "detailed"


@pytest.mark.parametrize("node_id", [
    "krea-video-alibaba-wan-3-0", "krea-video-alibaba-wan-3-0-prime",
    "krea-video-bytedance-seedance-2-5-flash", "krea-video-bytedance-seedance-2-6",
    "krea-video-bytedance-seedance-2-6-flash",
])
def test_calculator_quotes_only_known_seconds_on_the_api_balance(node_id):
    entry = model_pricing.load_pricing()["nodes"][node_id]
    assert any(s["url"] == "https://www.krea.ai/app/api/pricing" for s in entry["sources"])
    definition = REGISTRY[node_id]
    assert model_pricing.estimate_node(entry, definition, {})
    assert model_pricing.estimate_node(entry, definition, {"_kreaAuth": "mcp"}) is None
    assert model_pricing.estimate_node(entry, definition, {}, wired=["reference_videos"]) is None
    assert model_pricing.estimate_node(entry, definition, {"reference_videos": '["input"]'}) is None
    if node_id.endswith("wan-3-0-prime"):
        assert model_pricing.estimate_node(entry, definition, {"reference_video_seconds": 7}) is None


def test_sound_effects_note_shows_the_unrounded_api_rate_and_per_clip_limit():
    name = "krea-audio-elevenlabs-sound-effects-v2"
    price = model_pricing.load_pricing()["nodes"][name]
    note = REGISTRY[name].get("capabilityNote", "")
    rate = model_pricing.estimate_node(price, REGISTRY[name], {"duration_seconds": 1})["high"]
    maximum = model_pricing.estimate_node(price, REGISTRY[name], {})["high"]
    assert f"${rate:g} per second" in note
    assert f"${maximum:g} per clip" in note


def test_sound_effects_never_guesses_one_second_for_a_missing_duration():
    name = "krea-audio-elevenlabs-sound-effects-v2"
    price = model_pricing.load_pricing()["nodes"][name]
    for setting in (None, ""):
        auto = model_pricing.estimate_node(price, REGISTRY[name], {"duration_seconds": setting})
        assert (auto["low"], auto["high"]) == pytest.approx((.001, .044))
    for setting in ("auto", 0):
        assert model_pricing.estimate_node(price, REGISTRY[name], {"duration_seconds": setting}) is None
    amount = model_pricing.estimate_node(price, REGISTRY[name], {"duration_seconds": 0.5})
    assert amount["low"] == amount["high"] == .001


@pytest.mark.parametrize("endpoint,dimensions", [
    ("/generate/image/alibaba/qwen-image-3.5", {"resolutionTier": "1k", "referenceImageCount": 0}),
    ("/generate/3d/tencent/hunyuan3d-3.6", {"input": "single-image", "generate_texture": True}),
    ("/generate/video/alibaba/wan-3.0-prime", {"resolution": "720p", "billableSeconds": 5}),
])
def test_a_partial_pricing_table_cannot_turn_into_an_incomplete_range(endpoint, dimensions):
    model = next(m for m in CATALOG["models"].values() if m["endpoint"] == endpoint)
    incomplete = {"currency": "USD", "unit": "request", "price_points": [{"amount": .01, "dimensions": dimensions}]}
    damaged = {**model, "pricing": incomplete}
    damaged.pop("pricingUnmapped", None)
    with pytest.raises(ValueError, match="incomplete"):
        SYNC.krea_entry("trial", damaged, CATALOG, {}, {})
