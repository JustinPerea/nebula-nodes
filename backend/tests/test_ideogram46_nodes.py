"""Ideogram 4.6 multipart requests and Krea JSON use one set of graph inputs."""
from __future__ import annotations

import base64
import io
import json
import re
from email import policy
from email.parser import BytesParser
from pathlib import Path

import httpx
from PIL import Image
import pytest

from services import node_route
from tests.test_flux3_nodes import CATALOG, REGISTRY, ROOT, krea_hosts
from tests.test_route_clients import (
    KEYS, KREA, PNG, FakeHosts, node, ports, quick, registry_handler, validate,  # noqa: F401
)

MODELS = ("ideogram-4-6", "ideogram-4-6-precise", "ideogram-4-6-remix", "ideogram-4-6-layerize")
GENERATE, PRECISE, REMIX, LAYERIZE = MODELS
SCHEMAS = json.loads((ROOT / "backend/tests/fixtures/provider_schemas/ideogram46.json").read_text())["schemas"]
DIRECT = {
    GENERATE: "/v2/image/generate/ideogram-4-6",
    PRECISE: "/v2/image/precise-edit/ideogram-4-6",
    REMIX: "/v2/image/remix/ideogram-4-6",
    LAYERIZE: "/v2/design/layerize/ideogram-4-6",
}
ACCOUNT = {**KEYS, "IDEOGRAM_API_KEY": "fixture-ideogram"}
HOST = "https://api.ideogram.ai"
CDN = "https://example.test"
PROMPT = "Change the lettering to Morning"
NORMAL = {"prompt": PROMPT, "quality": "medium", "num_images": 1}
TEXT = {**NORMAL, "magic_prompt": "auto", "size": "2048x2048", "background": "auto"}


def png_row(pixels):
    data = io.BytesIO()
    image = Image.new("L", (len(pixels), 1))
    image.putdata(pixels)
    image.save(data, format="PNG")
    return "data:image/png;base64," + base64.b64encode(data.getvalue()).decode()


SOURCE, GUIDE, MASK = png_row([10, 20]), png_row([30, 40]), png_row([0, 255])


def pixels(data):
    with Image.open(io.BytesIO(data)) as img:
        return list(img.convert("L").tobytes())


def multipart(request):
    assert request.headers["content-type"].startswith("multipart/form-data")
    msg = BytesParser(policy=policy.default).parsebytes(
        b"Content-Type: " + request.headers["content-type"].encode() + b"\r\n\r\n" + request.content)
    files, fields = {}, {}
    for item in msg.iter_parts():
        key = item.get_param("name", header="content-disposition")
        if item.get_filename():
            files.setdefault(key, []).append(item.get_payload(decode=True))
        else:
            assert key not in fields
            value = item.get_content()
            fields[key] = (int(value) if key in ("seed", "num_images", "image_weight") else
                           json.loads(value) if key in ("private", "editable_text") else value)
    return fields, files


def direct_hosts(monkeypatch, result=None):
    entry = result if result is not None else {"is_image_safe": True, "url": CDN + "/picture.png"}
    return FakeHosts(monkeypatch, [
        ("POST", re.escape(HOST) + "/v2/.*", httpx.Response(200, json={"data": [entry]})),
        ("GET", re.escape(CDN) + r"/.*\.png", httpx.Response(200, content=PNG, headers={"content-type": "image/png"})),
    ])


def check_direct(hosts, name):
    path = DIRECT[name]
    requests = hosts.sent("POST", re.escape(HOST + path))
    assert len(requests) == 1 and len(hosts.sent("POST", ".*")) == 1
    fields, files = multipart(requests[0])
    validate(SCHEMAS[path], schema_body(fields, files))
    return fields, {key: [pixels(chunk) for chunk in chunks] for key, chunks in files.items()}


def schema_body(fields, files):
    payload = fields.copy()
    for key, chunks in files.items():
        if key in ("images", "reference_images"):
            payload[key] = ["file"] * len(chunks)
        else:
            assert len(chunks) == 1
            payload[key] = "file"
    return payload


@pytest.mark.asyncio
@pytest.mark.parametrize("name,settings,wires,expected,images", [
    (GENERATE, {}, {}, TEXT, {}),
    (GENERATE, {"quality": "high", "resolution": "4K", "aspect_ratio": "16:9", "seed": 0,
                "skip_prompt_expansion": True, "background": "transparent"},
     {"images": [SOURCE, GUIDE]}, {**TEXT, "quality": "high", "size": "5120x2880", "seed": 0,
                                    "magic_prompt": "off", "background": "transparent"},
     {"images": [[10, 20], [30, 40]]}),
    (GENERATE, {"preserve_source_size": True}, {"images": SOURCE}, {**TEXT, "size": "source"},
     {"images": [[10, 20]]}),
    (GENERATE, {"resolution": "4K", "aspect_ratio": "auto"}, {}, {**TEXT, "size": "auto_4k"}, {}),
    (PRECISE, {"seed": 11}, {"image": SOURCE, "mask": MASK, "reference_images": GUIDE},
     {**NORMAL, "seed": 11, "context_window": "auto"},
     {"image": [[10, 20]], "mask": [[0, 255]], "reference_images": [[30, 40]]}),
    (REMIX, {}, {"image": SOURCE}, {**NORMAL, "quality": "high", "size": "source"}, {"image": [[10, 20]]}),
    (REMIX, {"resolution": "4K", "image_weight": 36}, {"image": SOURCE, "reference_images": [GUIDE, SOURCE]},
     {**NORMAL, "quality": "high", "size": "source_4k", "image_weight": 36},
     {"image": [[10, 20]], "reference_images": [[30, 40], [10, 20]]}),
])
async def test_direct_posts_exactly_one_multipart_request(monkeypatch, name, settings, wires, expected, images):
    hosts = direct_hosts(monkeypatch)
    result = await registry_handler(name)(node(name, **settings), ports(prompt=PROMPT, **wires), dict(ACCOUNT))
    assert check_direct(hosts, name) == (expected, images)
    assert Path(result["image"]["value"]).read_bytes() == PNG


@pytest.mark.asyncio
async def test_layerize_saves_the_background_and_layers_with_positions_in_paint_order(monkeypatch):
    layers = [
        {"id": "back", "type": "image", "box": {"x": 0, "y": 0, "width": 100, "height": 80},
         "image": {"url": CDN + "/back.png"}},
        {"id": "front", "type": "image", "box": {"x": 5, "y": 6, "width": 20, "height": 30},
         "image": {"url": CDN + "/front.png"}},
    ]
    document = {"schema_version": 1, "canvas": {"width": 100, "height": 80}, "layers": layers}
    hosts = direct_hosts(monkeypatch, {"is_image_safe": True, "document": document})
    result = await registry_handler(LAYERIZE)(node(LAYERIZE, instructions="Separate the lettering"),
                                               ports(image=SOURCE), dict(ACCOUNT))
    assert check_direct(hosts, LAYERIZE) == ({"prompt": "Separate the lettering", "private": True,
                                             "resolution_tier": "auto"}, {"image": [[10, 20]]})
    assert [r.url.path for r in hosts.sent("GET", ".*")] == ["/back.png", "/front.png"]
    assert Path(result["image"]["value"]).read_bytes() == PNG
    assert len(result["images"]["value"]) == 2
    details = result["details"]["value"]
    assert details["canvas"] == document["canvas"] and CDN not in json.dumps(details)
    for layer, original, url in zip(details["layers"], layers, result["images"]["value"], strict=True):
        assert layer["box"] == original["box"]
        assert layer["image"]["url"] == url


@pytest.mark.asyncio
@pytest.mark.parametrize("name,wires,params,expected", [
    (GENERATE, {"prompt": PROMPT}, {}, {"prompt": PROMPT, "quality": "medium", "aspect_ratio": "1:1",
                                      "resolution": "2K", "skip_prompt_expansion": False, "preserve_source_size": False}),
    (GENERATE, {"prompt": PROMPT, "images": CDN + "/ref.png"}, {"preserve_source_size": True, "seed": 0},
     {"prompt": PROMPT, "quality": "medium", "image_urls": [CDN + "/ref.png"], "seed": 0,
      "skip_prompt_expansion": False, "preserve_source_size": True}),
    (PRECISE, {"prompt": PROMPT, "image": CDN + "/ref.png"}, {},
     {"prompt": PROMPT, "quality": "medium", "image_url": CDN + "/ref.png"}),
    (LAYERIZE, {"image": CDN + "/ref.png"}, {}, {"image_url": CDN + "/ref.png"}),
])
async def test_krea_uses_its_own_schema(monkeypatch, name, wires, params, expected):
    hosts = krea_hosts(monkeypatch, False)
    model = next(m for m in CATALOG.values() if m.get("foldedInto") == name)
    out = await registry_handler(name)(node(name, _provider="krea", **params), ports(**wires), dict(ACCOUNT))
    body = hosts.json("POST", KREA + re.escape(model["endpoint"]))
    validate(model["requestSchema"], body)
    assert body == expected
    assert out["image"]["type"] == "Image"


@pytest.mark.asyncio
async def test_black_means_edit_even_when_the_provider_switches_to_krea(monkeypatch):
    hosts = krea_hosts(monkeypatch, False)
    source = base64.b64decode(png_row([10, 20, 30, 40]).split(",")[1])
    hosts.routes.append(("GET", CDN + "/a.png", httpx.Response(200, content=source, headers={"content-type": "image/png"})))
    hosts.routes.append(("POST", KREA + "/assets", httpx.Response(200, json={"image_url": CDN + "/mask.png"})))
    await registry_handler(PRECISE)(node(PRECISE, _provider="krea"),
                                    ports(prompt=PROMPT, image=CDN + "/a.png", mask=png_row([0, 127, 128, 255])),
                                    dict(ACCOUNT))
    uploaded, = hosts.sent("POST", KREA + "/assets")
    _, files = multipart(uploaded)
    assert pixels(files["file"][0]) == [255, 255, 0, 0]
    assert hosts.json("POST", KREA + "/generate/.*")["mask_url"] == CDN + "/mask.png"


@pytest.mark.asyncio
@pytest.mark.parametrize("name,settings,wires", [
    (GENERATE, {"quality": "very_low", "resolution": "4K"}, {}),
    (GENERATE, {"preserve_source_size": True}, {}),
    (GENERATE, {}, {"images": [SOURCE] * 6}),
    (PRECISE, {}, {"image": SOURCE, "reference_images": [GUIDE] * 4, "mask": MASK}),
    (PRECISE, {}, {"image": SOURCE, "reference_images": [GUIDE] * 5}),
    (REMIX, {}, {"image": SOURCE, "reference_images": [GUIDE] * 5}),
])
async def test_invalid_options_stop_before_files_are_sent(monkeypatch, name, settings, wires):
    hosts = FakeHosts(monkeypatch, [])
    definition = REGISTRY[name]
    inputs = ports(prompt=PROMPT, **wires)
    routed = node_route.with_wired_blockers(definition, settings, node_route.filled_counts(inputs))
    for r in definition["routes"]:
        assert node_route.route_block(definition, r, routed)
        with pytest.raises(ValueError):
            await registry_handler(name)(node(name, _provider=r["id"], **settings), inputs, dict(ACCOUNT))
    assert not hosts.requests


@pytest.mark.asyncio
@pytest.mark.parametrize("mask", [png_row([0, 0]), png_row([255, 255]), png_row([0, 255, 0])])
async def test_bad_masks_stop_before_submission(monkeypatch, mask):
    hosts = FakeHosts(monkeypatch, [])
    with pytest.raises(ValueError, match="mask"):
        await registry_handler(PRECISE)(node(PRECISE), ports(prompt=PROMPT, image=SOURCE, mask=mask), dict(ACCOUNT))
    assert not hosts.requests


@pytest.mark.asyncio
async def test_every_fixed_size_has_the_advertised_ratio_and_billing_tier(monkeypatch):
    definition = REGISTRY[GENERATE]
    for scale, area in (("2K", 2048**2), ("4K", 4096**2)):
        ratios = next(p for p in definition["sharedParams"] if p["key"] == "aspect_ratio")["options"]
        for item in ratios:
            ratio = item["value"]
            if ratio == "auto":
                continue
            hosts = direct_hosts(monkeypatch)
            await registry_handler(GENERATE)(node(GENERATE, resolution=scale, aspect_ratio=ratio),
                                             ports(prompt=PROMPT), dict(ACCOUNT))
            fields, _ = check_direct(hosts, GENERATE)
            width, height = map(int, fields["size"].split("x"))
            x, y = map(float, ratio.split(":"))
            assert width / height == pytest.approx(x / y)
            assert width % 32 == height % 32 == 0
            assert 256 <= min(width, height) <= max(width, height) <= 8192
            assert area // 4 < width * height <= area


@pytest.mark.asyncio
async def test_krea_layer_details_keep_the_same_local_images_and_coordinates_as_direct(monkeypatch):
    urls = [CDN + "/sky.png", CDN + "/word.png"]
    stack = {"width": 120, "height": 90,
             "layers": [{"boundingBox": [0, 0, 120, 90]}, {"boundingBox": [20, 10, 70, 80]}]}
    hosts = krea_hosts(monkeypatch, False)
    hosts.routes[1] = ("GET", KREA + "/jobs/job1", httpx.Response(200, json={
        "job_id": "job1", "status": "completed", "result": {"image_urls": urls, "data": stack}}))
    hosts.routes.append(("GET", re.escape(CDN) + r"/.*\.png", httpx.Response(
        200, content=PNG, headers={"content-type": "image/png"})))
    saved = await registry_handler(LAYERIZE)(node(LAYERIZE, _provider="krea"),
                                              ports(image=CDN + "/src.png"), dict(ACCOUNT))
    details = saved["details"]["value"]
    assert details["canvas"] == {"width": 120, "height": 90}
    assert details["layers"][1]["box"] == {"x": 20, "y": 10, "width": 50, "height": 70}
    assert [layer["image"]["url"] for layer in details["layers"]] == saved["images"]["value"]
    assert CDN not in json.dumps(details)


@pytest.mark.asyncio
async def test_layerize_checks_its_shorter_instruction_limit_before_sending_the_image(monkeypatch):
    hosts = direct_hosts(monkeypatch)
    limit = SCHEMAS[DIRECT[LAYERIZE]]["properties"]["prompt"]["maxLength"]
    with pytest.raises(ValueError, match=f"{limit:,} characters"):
        await registry_handler(LAYERIZE)(node(LAYERIZE, instructions="a" * (limit + 1)),
                                         ports(image=SOURCE), dict(ACCOUNT))
    assert not hosts.requests


@pytest.mark.asyncio
async def test_krea_precise_checks_dimensions_before_uploading_either_file(monkeypatch):
    hosts = FakeHosts(monkeypatch, [])
    inputs = ports(prompt=PROMPT, image=png_row([1, 2, 3, 4]), mask=png_row([0, 127, 255]))
    with pytest.raises(ValueError, match="mask size differs"):
        await registry_handler(PRECISE)(node(PRECISE, _provider="krea"), inputs, dict(ACCOUNT))
    assert not hosts.requests


@pytest.mark.asyncio
async def test_krea_layer_details_follow_the_general_job_stacking_order(monkeypatch):
    # The job schema calls layer zero the base image. The foreground is
    # deliberately first in the response and has different dimensions.
    stack = [{"z_index": 1, "url": CDN + "/word.png", "width": 50, "height": 70,
              "bounding_box": [20, 10, 70, 80]},
             {"z_index": 0, "url": CDN + "/sky.png", "width": 120, "height": 90,
              "bounding_box": [0, 0, 120, 90]}]
    hosts = krea_hosts(monkeypatch, False)
    hosts.routes[1] = ("GET", KREA + "/jobs/job1", httpx.Response(200, json={
        "job_id": "job1", "status": "completed", "result": {"layers": stack}}))
    hosts.routes.append(("GET", re.escape(CDN) + r"/.*\.png", httpx.Response(
        200, content=PNG, headers={"content-type": "image/png"})))
    saved = await registry_handler(LAYERIZE)(node(LAYERIZE, _provider="krea"),
                                              ports(image=CDN + "/src.png"), dict(ACCOUNT))
    details = saved["details"]["value"]
    assert details["canvas"] == {"width": 120, "height": 90}
    assert [layer["box"] for layer in details["layers"]] == [
        {"x": 0, "y": 0, "width": 120, "height": 90},
        {"x": 20, "y": 10, "width": 50, "height": 70}]
    assert [layer["image"]["url"] for layer in details["layers"]] == saved["images"]["value"]
    assert CDN not in json.dumps(details)


def test_krea_never_infers_a_canvas_from_a_crop_or_uses_an_invalid_box():
    from handlers.ideogram_46 import krea_details

    result = {"layers": [{"z_index": 1, "width": 50, "height": 70, "bounding_box": [5, 6, 3, 4]}],
              "data": {"layers": [{"boundingBox": [0, 0, 5, 5]}]}}
    details = krea_details({"result": result}, ["local.png"])
    assert details == {"canvas": {}, "layers": [{"type": "image", "image": {"url": "local.png"}}]}
