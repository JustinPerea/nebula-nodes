"""Kling 4.0, Flash and 4.5 Preview, using the published schemas and mocked transports."""
from __future__ import annotations

import json
import re
from unittest.mock import AsyncMock

import httpx
import pytest

from execution import route_clients
from services import model_pricing, node_route
from tests.test_flux3_nodes import CATALOG, PRICING, REGISTRY, ROOT, fal_hosts, krea_hosts
from tests.test_route_clients import (
    FAL, KEYS, KREA, MP4, FakeHosts, local_png, node, ports, quick, registry_handler, validate,  # noqa: F401
)

SCHEMAS = json.loads((ROOT / "backend/tests/fixtures/provider_schemas/kling4.json").read_text())["schemas"]
STANDARD, IMAGE, FLASH, PREVIEW = "kling-v4", "kling-v4-image", "kling-v4-flash", "kling-v4-5-preview"
VIDEO = "kling/v4/"
DRAFT = "7f58a0c9-1d45-4eed-86cd-51b0503e70a5"
P, FRAME, LAST, CLIP = "Sunrise", "https://example.test/a.png", "https://example.test/b.png", "https://example.test/c.mp4"
RATIO = {"aspect_ratio": "16:9"}
BASE = {"prompt": P, "resolution": "1080p", "duration": 5, "hdr": False}
QUICK = {"prompt": P, "resolution": "720p", "duration": 5}
PRE = {"prompt": P, "resolution": "1080p", "duration": 10}
PIC = {"prompt": P, "resolution": "2K", "aspect_ratio": "auto"}


@pytest.mark.asyncio
@pytest.mark.parametrize("name,path,values,wires,expected", [
    (IMAGE, "text-to-image", {}, {}, PIC),
    (IMAGE, "image-to-image", {"resolution": "8k"}, {"images": FRAME},
     {**PIC, "resolution": "8K", "image_urls": [FRAME]}),
    (STANDARD, "text-to-video", {}, {}, {**BASE, **RATIO}),
    (STANDARD, "image-to-video", {"dynamic_range": "hdr", "resolution": "4k", "duration": 30},
     {"start_image": FRAME, "keyframes": [LAST], "end_image": LAST},
     {**BASE, "resolution": "4k", "duration": 30, "hdr": True,
      "start_image_url": FRAME, "middle_image_urls": [LAST], "end_image_url": LAST}),
    (STANDARD, "reference-to-video", {"keep_audio": True},
     {"start_image": FRAME, "reference_images": LAST, "reference_videos": CLIP},
     {**BASE, **RATIO, "start_image_url": FRAME, "image_urls": [LAST], "video_urls": [CLIP], "keep_audio": True}),
    (FLASH, "flash/text-to-video", {}, {}, {**QUICK, **RATIO}),
    (FLASH, "flash/image-to-video", {"duration": 20}, {"start_image": FRAME},
     {**QUICK, "duration": 20, "start_image_url": FRAME}),
    (FLASH, "flash/reference-to-video", {}, {"reference_videos": CLIP},
     {**QUICK, **RATIO, "video_urls": [CLIP], "keep_audio": False}),
    (FLASH, "flash/video-to-video", {}, {"edit_video": CLIP, "reference_images": FRAME},
     {**QUICK, "video_url": CLIP, "image_urls": [FRAME], "keep_audio": False}),
    (PREVIEW, "text-to-video", {}, {}, {**PRE, **RATIO}),
    (PREVIEW, "image-to-video", {"duration": 45}, {"start_image": FRAME, "end_image": LAST},
     {**PRE, "duration": 45, "start_image_url": FRAME, "end_image_url": LAST}),
    (PREVIEW, "reference-to-video", {"resolution": "480p"}, {"reference_images": FRAME},
     {**PRE, **RATIO, "resolution": "480p", "image_urls": [FRAME]}),
    (PREVIEW, "draft-to-video", {}, {"draft_job_id": DRAFT}, {"draft_id": DRAFT}),
])
async def test_every_fal_request_matches_its_own_schema(monkeypatch, name, path, values, wires, expected):
    hosts = fal_hosts(monkeypatch, name != IMAGE)
    endpoint = ("kling/v4.5-preview/" if name == PREVIEW else VIDEO) + path
    inputs = wires if "draft_job_id" in wires else {"prompt": P, **wires}
    out = await registry_handler(name)(node(name, _provider="fal", **values), ports(**inputs), dict(KEYS))
    body = hosts.json("POST", FAL + re.escape(endpoint))
    validate(SCHEMAS[endpoint], body)
    assert expected == body
    assert ("image" if name == IMAGE else "video") in out
    assert len(hosts.sent("POST", FAL + ".*")) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("name,values,wires,expected", [
    (IMAGE, {}, {"images": FRAME}, {**PIC, "resolution": "2k", "image_urls": [FRAME]}),
    (STANDARD, {"dynamic_range": "hdr"}, {"start_image": FRAME, "end_image": LAST},
     {**PRE, **RATIO, "duration": 5, "dynamic_range": "hdr", "start_image": FRAME, "end_image": LAST}),
    (FLASH, {}, {"edit_video": CLIP, "reference_images": FRAME},
     {**QUICK, **RATIO, "edit_video": CLIP, "reference_images": [FRAME]}),
    (FLASH, {"element_references": json.dumps([{"tag": "sky", "images": [FRAME, LAST]}])}, {},
     {**QUICK, **RATIO, "element_references": [{"tag": "sky", "images": [FRAME, LAST]}]}),
    (PREVIEW, {}, {"reference_images": FRAME}, {**PRE, **RATIO, "reference_images": [FRAME]}),
    (PREVIEW, {}, {"draft_job_id": DRAFT}, {"draft_job_id": DRAFT}),
])
async def test_krea_keeps_its_own_field_names_and_prices(monkeypatch, name, values, wires, expected):
    hosts = krea_hosts(monkeypatch, name != IMAGE)
    model = next(m for m in CATALOG.values() if m.get("foldedInto") == name)
    inputs = wires if "draft_job_id" in wires else {"prompt": P, **wires}
    out = await registry_handler(name)(node(name, _provider="krea", **values), ports(**inputs), dict(KEYS))
    body = hosts.json("POST", KREA + re.escape(model["endpoint"]))
    validate(model["requestSchema"], body)
    assert body == expected
    assert ("image" if name == IMAGE else "video") in out


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["fal", "krea"])
async def test_draft_returns_an_id_that_the_same_provider_can_finish(monkeypatch, provider):
    media = "https://gen.krea.ai/out/video.mp4"
    hosts = FakeHosts(monkeypatch, [
        ("POST", FAL + ".*", httpx.Response(200, json={"video": {"url": media}, "draft_id": DRAFT})),
        ("POST", KREA + "/generate/.*", httpx.Response(200, json={
            "status": "completed", "job_id": DRAFT, "result": {"urls": [media]}})),
        ("GET", re.escape(media), httpx.Response(200, content=MP4, headers={"content-type": "video/mp4"})),
    ])
    out = await registry_handler(PREVIEW)(node(PREVIEW, _provider=provider, resolution="480p"),
                                          ports(prompt=P), dict(KEYS))
    assert out["draft_job_id"] == {"type": "Text", "value": DRAFT, "draftProvider": provider, "draftPlan": False}
    assert out["video"]["type"] == "Video" and len(hosts.sent("POST", ".*")) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize("name,values,wires,providers", [
    (STANDARD, {"dynamic_range": "hdr", "resolution": "720p"}, {}, ["fal", "krea"]),
    (STANDARD, {}, {"start_image": FRAME, "reference_images": [LAST] * 10}, ["fal", "krea"]),
    (STANDARD, {}, {"keyframes": [FRAME]}, ["fal", "krea"]),
    (STANDARD, {}, {"start_image": FRAME, "keyframes": [FRAME], "end_image": LAST}, ["krea"]),
    (STANDARD, {"keep_audio": True}, {"start_image": FRAME}, ["fal"]),
    (FLASH, {}, {"start_image": FRAME, "edit_video": CLIP}, ["fal", "krea"]),
    (FLASH, {}, {"edit_video": CLIP, "reference_videos": [CLIP] * 5}, ["fal", "krea"]),
    (PREVIEW, {}, {"start_image": FRAME, "reference_images": FRAME}, ["fal", "krea"]),
    (PREVIEW, {}, {"end_image": LAST}, ["fal", "krea"]),
    (PREVIEW, {}, {"prompt": P, "draft_job_id": DRAFT}, ["fal", "krea"]),
])
async def test_invalid_choices_stop_before_an_upload(monkeypatch, name, values, wires, providers):
    hosts = FakeHosts(monkeypatch, [])
    definition = REGISTRY[name]
    inputs = ports(**{"prompt": P, **wires})
    routed = node_route.with_wired_blockers(definition, values, node_route.filled_counts(inputs))
    for provider in providers:
        assert node_route.route_block(definition, node_route.route_by_id(definition, provider), routed)
        with pytest.raises(ValueError):
            await registry_handler(name)(node(name, _provider=provider, **values), inputs, dict(KEYS))
    assert not hosts.requests


@pytest.mark.asyncio
async def test_local_references_upload_once_and_keep_order(monkeypatch, local_png):
    hosts = fal_hosts(monkeypatch, True)
    uploaded = AsyncMock(return_value=FRAME)
    monkeypatch.setattr(route_clients, "_upload_to_fal", uploaded)
    await registry_handler(STANDARD)(node(STANDARD, _provider="fal"),
                                     ports(prompt=P, start_image=local_png, reference_images=[LAST, local_png]),
                                     dict(KEYS))
    body = hosts.json("POST", FAL + VIDEO + "reference-to-video")
    assert body["start_image_url"] == FRAME and body["image_urls"] == [LAST, FRAME]
    uploaded.assert_awaited_once()


def test_preview_is_named_and_every_krea_price_point_matches_the_estimate():
    assert "Preview" in REGISTRY[PREVIEW]["displayName"]
    for name in (STANDARD, FLASH, PREVIEW):
        model = next(m for m in CATALOG.values() if m.get("foldedInto") == name)
        for point in model["pricing"]["price_points"]:
            values = {("dynamic_range" if k == "dynamicRange" else k): v for k, v in point["dimensions"].items()}
            shown = model_pricing.estimate_routes(REGISTRY[name], values, (), PRICING)["krea"]
            assert shown["low"] == shown["high"] == pytest.approx(point["amount"])


@pytest.mark.asyncio
@pytest.mark.parametrize("provider", ["fal", "krea"])
async def test_preview_requires_a_prompt_or_a_completed_draft_before_upload(monkeypatch, provider):
    hosts = FakeHosts(monkeypatch, [])
    with pytest.raises(ValueError, match="prompt"):
        await registry_handler(PREVIEW)(node(PREVIEW, _provider=provider), ports(start_image=FRAME), dict(KEYS))
    assert not hosts.requests


@pytest.mark.asyncio
@pytest.mark.parametrize("field,limit", [("reference_images", 30), ("reference_videos", 300)])
async def test_oversize_local_reference_stops_before_uploading_any_files(monkeypatch, local_png, field, limit):
    hosts = fal_hosts(monkeypatch, True)
    uploaded = AsyncMock(return_value=FRAME)
    monkeypatch.setattr(route_clients, "_upload_to_fal", uploaded)
    with open(local_png, "r+b") as file:
        file.truncate(limit * 1024 * 1024 + 1)
    with pytest.raises(ValueError, match=f"up to {limit} MB"):
        await registry_handler(STANDARD)(node(STANDARD, _provider="fal"),
                                         ports(prompt=P, **{field: [local_png]}), dict(KEYS))
    uploaded.assert_not_called()
    assert not hosts.requests
