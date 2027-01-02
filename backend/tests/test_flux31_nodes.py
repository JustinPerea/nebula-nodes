"""FLUX 3.1 on BFL and Krea. Both the transport and media files are local fakes."""
from __future__ import annotations

import copy
import json
import re

import pytest

from services import model_pricing, node_route
from tests.test_flux3_nodes import CATALOG, PRICING, REGISTRY, ROOT, krea_hosts
from tests.test_route_clients import (
    KEYS, KREA, MP4, PNG, FakeHosts, bfl_hosts, node, ports, quick, registry_handler, validate,  # noqa: F401
)

BFL = json.loads((ROOT / "backend/tests/fixtures/provider_schemas/flux31.json").read_text())["schemas"]
IMAGE, VIDEO = "flux-3-1-image", "flux-3-1-video"
FRAME, CLIP, SOUND = [f"https://example.test/input.{ext}" for ext in ("png", "mp4", "wav")]
PROMPT = "Morning fog"
BFL_IMAGE = {"prompt": PROMPT, "mode": "quality", "aspect_ratio": "auto", "resolution": "1MP",
             "grounding": "off", "output_format": "jpeg", "safety_tolerance": 2}
BFL_VIDEO = {"prompt": PROMPT, "mode": "quality", "aspect_ratio": "auto", "resolution": "hd",
             "duration": 5, "safety_tolerance": 2}
REFS = {"reference_images": [FRAME], "reference_videos": [CLIP], "reference_audios": [SOUND]}


@pytest.mark.asyncio
@pytest.mark.parametrize("kind,params,wires,expected", [
    ("image", {}, {}, BFL_IMAGE),
    ("image", {"mode": "fast", "resolution": "4MP", "grounding": "force", "output_format": "png"},
     {"images": FRAME, "mask": FRAME}, {**BFL_IMAGE, "mode": "fast", "resolution": "4MP",
                                       "grounding": "force", "output_format": "png", "images": [FRAME], "mask": FRAME}),
    ("video", {}, {}, BFL_VIDEO),
    ("video", {"duration": 12, "resolution": "uhd"}, {"start_image": FRAME},
     {**BFL_VIDEO, "duration": 12, "resolution": "uhd", "start_frame": FRAME}),
    ("video", {"mode": "fast"}, REFS,
     {**BFL_VIDEO, "mode": "fast", "references": [{"type": "image", "url": FRAME},
                                                  {"type": "video", "url": CLIP},
                                                  {"type": "audio", "url": SOUND}]}),
    ("video", {}, {"reference_audios": "data:audio/wav;base64,YQ=="},
     {**BFL_VIDEO, "references": [{"type": "audio", "base64": "data:audio/wav;base64,YQ=="}]}),
])
async def test_bfl_sends_the_priced_defaults_even_for_a_sparse_agent_recipe(monkeypatch, kind, params, wires, expected):
    name = "flux-3-1-" + kind
    hosts = bfl_hosts(monkeypatch, MP4 if kind == "video" else PNG)
    out = await registry_handler(name)(node(name, **params), ports(prompt=PROMPT, **wires), dict(KEYS))
    path = "flux-3.1-" + kind
    body = hosts.json("POST", re.escape("https://api.bfl.ai/v1/" + path))
    validate(BFL[path], body)
    assert body == expected
    assert out[kind]["type"] == kind.capitalize()


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["image", "video"])
@pytest.mark.parametrize("mode", ["quality", "fast"])
async def test_krea_uses_the_selected_speed_in_the_path_and_only_krea_fields(monkeypatch, kind, mode):
    name = "flux-3-1-" + kind
    video = kind == "video"
    endpoint = ("/generate/video/black-forest-labs/flux-3.1-video" if video else
                "/generate/image/bfl/flux-3.1-image") + ("-fast" if mode == "fast" else "")
    hosts = krea_hosts(monkeypatch, video)
    wires = REFS if video else {"images": FRAME, "mask": FRAME}
    values = {"resolution": "uhd", "duration": 8} if video else {"resolution": "8MP"}
    out = await registry_handler(name)(node(name, _provider="krea", mode=mode, **values),
                                       ports(prompt=PROMPT, **wires), dict(KEYS))
    model = next(m for m in CATALOG.values() if m["endpoint"] == endpoint)
    assert model["foldedInto"] == name
    body = hosts.json("POST", KREA + re.escape(endpoint))
    validate(model["requestSchema"], body)
    expected = ({**REFS, "resolution": "2160p", "duration": 8} if video else
                {"image_urls": [FRAME], "mask_url": FRAME, "grounding": "off", "resolution": "8MP"})
    assert body == {"prompt": PROMPT, "aspect_ratio": "auto", **expected}
    assert out[kind]["type"] == kind.capitalize()


@pytest.mark.asyncio
@pytest.mark.parametrize("name,values,wires", [
    (IMAGE, {}, {"mask": FRAME}),
    (IMAGE, {}, {"images": [FRAME] * 10, "mask": FRAME}),
    (IMAGE, {"aspect_ratio": "match_first_image"}, {}),
    (VIDEO, {}, {"start_image": FRAME, "reference_videos": CLIP}),
    (VIDEO, {}, {"reference_images": [FRAME] * 7, "reference_audios": [SOUND, SOUND]}),
])
async def test_invalid_combinations_stop_on_both_providers_before_upload(monkeypatch, name, values, wires):
    hosts = FakeHosts(monkeypatch, [])
    definition = REGISTRY[name]
    routed = node_route.with_wired_blockers(definition, values, node_route.filled_counts(ports(**wires)))
    for route in definition["routes"]:
        assert node_route.route_block(definition, route, routed)
        with pytest.raises(ValueError):
            await registry_handler(name)(node(name, _provider=route["id"], **values),
                                         ports(prompt=PROMPT, **wires), dict(KEYS))
    assert not hosts.requests


def test_default_sending_is_opt_in_and_checked():
    definition = copy.deepcopy(REGISTRY[IMAGE])
    assert node_route.routes_problems(definition) == []
    assert all(route["sendDefaults"] is True for route in definition["routes"])
    definition["routes"][0]["sendDefaults"] = "no"
    assert any("sendDefaults" in issue for issue in node_route.routes_problems(definition))
    assert not any(route.get("sendDefaults") for route in REGISTRY["flux-3-image"]["routes"])


def test_every_priced_setting_matches_the_source_and_workspace_compute_is_separate():
    for name in (IMAGE, VIDEO):
        entry = PRICING["nodes"][name]
        assert entry["routes"]["bfl"]["checked"] == "2026-12-31"
        plan = {"id": "n", "definitionId": name, "params": {"_provider": "krea", "_kreaAuth": "mcp"}}
        estimate = model_pricing.estimate_run([plan], PRICING, REGISTRY, {}, None)
        assert "n" in estimate["plan"] and "n" not in estimate["priced"]
    for mode in ("fast", "quality"):
        suffix = "-fast" if mode == "fast" else ""
        schema = CATALOG["krea-image-bfl-flux-3-1-image" + suffix]
        for point in schema["pricing"]["price_points"]:
            values = {"mode": mode, **point["dimensions"]}
            shown = model_pricing.estimate_routes(REGISTRY[IMAGE], values, [], PRICING)
            assert shown["krea"]["low"] == shown["krea"]["high"] == point["amount"]
