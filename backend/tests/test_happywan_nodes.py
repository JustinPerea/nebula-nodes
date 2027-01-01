"""The two Happy-Wan nodes use one stable set of ports on fal and Krea."""
from __future__ import annotations

import json
import re
from unittest.mock import AsyncMock

import pytest

from execution import route_clients
from services import model_pricing, node_route
from tests.test_flux3_nodes import CATALOG, PRICING, REGISTRY, ROOT, fal_hosts, krea_hosts
from tests.test_route_clients import (
    FAL, KEYS, KREA, FakeHosts, local_png, node, ports, quick, registry_handler, validate,  # noqa: F401
)

SCHEMAS = json.loads((ROOT / "backend/tests/fixtures/provider_schemas/happywan.json").read_text())["schemas"]
NODES = ["happy-wan", "happy-wan-prime"]
PROMPT = "A cloud crosses the sky"
IMG, END, CLIP, REF, SOUND = [f"https://example.test/{v}" for v in ("a.png", "b.png", "a.mp4", "b.mp4", "c.mp3")]
MEDIA = {"reference_images": [IMG], "reference_videos": [CLIP, REF], "reference_audios": [SOUND]}
FAL_MEDIA = {"reference_image_urls": [IMG], "reference_video_urls": [CLIP, REF], "reference_audio_urls": [SOUND]}
BASE = {"prompt": PROMPT, "resolution": "720p", "audio": True}
GENERATE = {**BASE, "aspect_ratio": "adaptive", "duration": 5}


@pytest.mark.asyncio
@pytest.mark.parametrize("name", NODES)
@pytest.mark.parametrize("suffix,settings,wires,expected", [
    ("text-to-video", {}, {}, GENERATE),
    ("image-to-video", {"generate_audio": False, "duration": 45}, {"end_image": END},
     {**GENERATE, "duration": 45, "audio": False, "end_image_url": END}),
    ("image-to-video", {"aspect_ratio": "9:16"}, {"start_image": IMG, "end_image": END},
     {**GENERATE, "aspect_ratio": "9:16", "start_image_url": IMG, "end_image_url": END}),
    ("reference-to-video", {}, MEDIA, {**GENERATE, **FAL_MEDIA}),
    ("reference-to-video", {}, {"reference_audios": SOUND}, {**GENERATE, "reference_audio_urls": [SOUND]}),
    ("edit-video", {"task": "edit", "duration": 45, "aspect_ratio": "4:3"}, MEDIA,
     {**BASE, **FAL_MEDIA, "video_url": CLIP, "reference_video_urls": [REF]}),
    ("extend-video", {"task": "extend", "duration": 2}, {"reference_videos": [CLIP, REF]},
     {**BASE, "duration": 2, "video_url": CLIP, "reference_video_urls": [REF]}),
    ("extend-video", {"task": "extend"}, {"reference_videos": CLIP},
     {**BASE, "duration": 5, "video_url": CLIP}),
])
async def test_fal_routes_choose_the_exact_payload(monkeypatch, name, suffix, settings, wires, expected):
    hosts = fal_hosts(monkeypatch, True)
    prime = name.endswith("prime")
    path = "alibaba/happy-wan/" + ("prime/" if prime else "") + suffix
    values = {**settings, **({"resolution": "4k", "dynamic_range": "hdr"} if prime else {})}
    out = await registry_handler(name)(node(name, _provider="fal", **values), ports(prompt=PROMPT, **wires), dict(KEYS))
    body = hosts.json("POST", FAL + re.escape(path))
    validate(SCHEMAS[path], body)
    assert body == {**expected, **({"resolution": "4k", "hdr": True} if prime else {})}
    assert out["video"]["type"] == "Video"
    assert len(hosts.sent("POST", FAL + ".*")) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("name", NODES)
@pytest.mark.parametrize("task,wires,settings", [
    ("generate", {}, {"aspect_ratio": "adaptive", "duration": 5}),
    ("generate", {"end_image": END}, {"aspect_ratio": "adaptive", "duration": 5}),
    ("generate", MEDIA, {"aspect_ratio": "adaptive", "duration": 5}),
    ("edit", MEDIA, {}),
    ("extend", {"reference_videos": [CLIP, REF]}, {"duration": 5}),
])
async def test_krea_uses_one_endpoint_and_the_original_reference_order(monkeypatch, name, task, wires, settings):
    hosts = krea_hosts(monkeypatch, True)
    model = next(m for m in CATALOG.values() if m.get("foldedInto") == name)
    out = await registry_handler(name)(node(name, _provider="krea", task=task, generate_audio=False),
                                       ports(prompt=PROMPT, **wires), dict(KEYS))
    body = hosts.json("POST", KREA + re.escape(model["endpoint"]))
    validate(model["requestSchema"], body)
    assert body == {"prompt": PROMPT, "task": task, "resolution": "720p", "generate_audio": False,
                    **({"dynamic_range": "sdr"} if name.endswith("prime") else {}), **wires, **settings}
    assert out["video"]["type"] == "Video"


@pytest.mark.asyncio
@pytest.mark.parametrize("name", NODES)
@pytest.mark.parametrize("values,wires", [
    ({"task": "edit"}, {}),
    ({"task": "extend"}, {"reference_images": IMG}),
    ({"task": "edit"}, {"start_image": IMG, "reference_videos": CLIP}),
    ({"task": "extend"}, {"reference_audios": SOUND, "reference_videos": CLIP}),
    ({"task": "generate"}, {"end_image": END, "reference_videos": CLIP}),
    ({"task": "generate"}, {"start_image": IMG, "reference_images": IMG}),
    ({"task": "generate"}, {"reference_videos": [CLIP] * 11}),
])
async def test_mixed_or_missing_sources_are_refused_on_both_routes(monkeypatch, name, values, wires):
    hosts = FakeHosts(monkeypatch, [])
    definition = REGISTRY[name]
    inputs = ports(prompt=PROMPT, **wires)
    routed = node_route.with_wired_blockers(definition, values, node_route.filled_counts(inputs))
    for route in definition["routes"]:
        assert node_route.route_block(definition, route, routed)
        with pytest.raises(ValueError):
            await registry_handler(name)(node(name, _provider=route["id"], **values), inputs, dict(KEYS))
    assert not hosts.requests


@pytest.mark.asyncio
@pytest.mark.parametrize("field,limit", [("reference_videos", 100), ("reference_audios", 15)])
async def test_oversize_references_do_not_start_an_upload(monkeypatch, field, limit, local_png):
    hosts = fal_hosts(monkeypatch, True)
    upload = AsyncMock(return_value=IMG)
    monkeypatch.setattr(route_clients, "_upload_to_fal", upload)
    with open(local_png, "r+b") as file:
        file.truncate(limit * 1024 * 1024 + 1)
    with pytest.raises(ValueError, match=f"up to {limit} MB"):
        await registry_handler(NODES[0])(node(NODES[0], _provider="fal"),
                                         ports(prompt=PROMPT, **{field: [local_png]}), dict(KEYS))
    assert not hosts.requests
    upload.assert_not_called()


@pytest.mark.parametrize("name", NODES)
def test_both_api_rates_match_every_published_krea_point_with_or_without_sound(name):
    model = next(m for m in CATALOG.values() if m.get("foldedInto") == name)
    definition = REGISTRY[name]
    for row in model["pricing"]["price_points"]:
        settings = {("dynamic_range" if k == "dynamicRange" else k): v for k, v in row["dimensions"].items()}
        for sound in (True, False):
            estimates = model_pricing.estimate_routes(definition, {**settings, "generate_audio": sound}, [], PRICING)
            assert set(estimates) == {"fal", "krea"}
            for quote in estimates.values():
                assert quote["low"] == quote["high"] == pytest.approx(row["amount"])
    for task in ("edit", "extend", "generate"):
        assert model_pricing.estimate_routes(definition, {"task": task}, ["reference_videos"], PRICING) == {
            "fal": None, "krea": None}
