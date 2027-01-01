"""Ideogram 4.6 on the v2 multipart API. The older Ideogram nodes keep their
original endpoint, mask and defaults. See docs/model-providers/ideogram/4-6.md.
"""
from __future__ import annotations

import asyncio
import base64
import io
from typing import Any

from PIL import Image

from execution.person_line import with_person_line
from handlers import ideogram
from models.graph import GraphNode, PortValueDict
from services.media_input import load_media
from services.output import download_run_media, get_run_dir, portable_output_ref

GENERATE = "/v2/image/generate/ideogram-4-6"
PRECISE = "/v2/image/precise-edit/ideogram-4-6"
REMIX = "/v2/image/remix/ideogram-4-6"
LAYERIZE = "/v2/design/layerize/ideogram-4-6"
# Our presets, not vendor defaults. Exact sizes use multiples of 32. The
# 2K tier ends at 2048² pixels and the 4K tier at 4096², independent of shape.
SIZES_2K = {
    "1:1": (2048, 2048), "4:3": (2304, 1728), "3:2": (2496, 1664), "16:9": (2560, 1440),
    "2.4:1": (3072, 1280), "4:5": (1792, 2240), "2:3": (1664, 2496), "9:16": (1440, 2560),
}
LARGE_INPUT = 50_000_000
FilePart = tuple[str, tuple[str, bytes, str]]


def _size(params: dict[str, Any]) -> str:
    if params.get("preserve_source_size"):
        return "source"
    tier, ratio = params["resolution"], params["aspect_ratio"]
    if ratio == "auto":
        return "auto_" + tier.lower()
    width, height = SIZES_2K[ratio]
    scale = 2 if tier == "4K" else 1
    return f"{width * scale}x{height * scale}"


def _image_info(data: bytes, *, source: bool = False) -> tuple[str, tuple[int, int]]:
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as image:
            size = image.size
            mime = Image.MIME[image.format]
            if source and image.width * image.height > 67_108_864:
                raise with_person_line(ValueError("Ideogram source exceeds 67108864 pixels"),
                                       "Use an image up to 67,108,864 pixels for Precise Edit.")
            image.verify()
            return mime, size
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise with_person_line(ValueError("Unreadable Ideogram image"),
                               "Connect a JPEG, PNG or WebP image, then run the node again.") from exc


def _mask(data: bytes, size: tuple[int, int], *, white_edits: bool) -> bytes:
    """Mask Painter's Ideogram setting means black edits. Only Krea inverts it."""
    _, dimensions = _image_info(data)
    if dimensions != size:
        raise with_person_line(ValueError("Ideogram mask size differs from its source"),
                               "Use a mask with the same width and height as the image.")
    with Image.open(io.BytesIO(data)) as image:
        mask = image.convert("L").point([255 if (v < 128) == white_edits else 0 for v in range(256)])
    if mask.getextrema() != (0, 255):
        raise with_person_line(ValueError("Ideogram mask needs black and white"),
                               "Paint the part to edit in black and leave the rest white.")
    output = io.BytesIO()
    mask.save(output, format="PNG")
    return output.getvalue()


async def krea_mask(source: str, value: str) -> str:
    """Check the pair before Krea uploads either file. Workspace and API use the same bytes."""
    image, _ = await load_media(source, label="Ideogram image", max_bytes=LARGE_INPUT)
    _, size = await asyncio.to_thread(_image_info, image)
    data, _ = await load_media(value, label="Ideogram mask", max_bytes=LARGE_INPUT)
    png = await asyncio.to_thread(_mask, data, size, white_edits=True)
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


async def _part(field: str, value: str, limit: int, *, source: bool = False) -> tuple[FilePart, tuple[int, int]]:
    data, _ = await load_media(value, label="Ideogram image", max_bytes=limit)
    mime, size = await asyncio.to_thread(_image_info, data, source=source)
    suffix = "jpg" if mime == "image/jpeg" else mime.split("/")[1]
    return (field, (f"{field}.{suffix}", data, mime)), size


def krea_details(job: dict[str, Any], references: list[str]) -> dict[str, Any]:
    """Give both providers the same local URLs and pixel positions. A result
    without placement data can still supply its images in stacking order."""
    from handlers.krea_gateway import layer_number, ordered_layers

    result = job.get("result") or {}
    data = result["data"] if isinstance(result.get("data"), dict) else {}
    stack = ordered_layers(result)
    # The general job schema names z_index 0 as the base. A foreground
    # layer's dimensions describe only its crop. Never infer the canvas
    # from a box or mix coordinates from a differently ordered list.
    base = next((item for item in stack if item["z_index"] == 0), {})
    canvas = {k: value for k in ("width", "height")
              if layer_number(value := data.get(k, base.get(k))) and value > 0}
    placements = stack or (data["layers"] if isinstance(data.get("layers"), list) else [])
    layers = []
    for index, ref in enumerate(references):
        layer = {"type": "image", "image": {"url": ref}}
        placement = placements[index] if index < len(placements) else None
        field = "bounding_box" if stack else "boundingBox"
        bounds = placement.get(field) if isinstance(placement, dict) else None
        if (isinstance(bounds, list) and len(bounds) == 4 and all(layer_number(c) for c in bounds)
                and bounds[0] < bounds[2] and bounds[1] < bounds[3]):
            x, y, right, bottom = bounds
            layer["box"] = {"x": x, "y": y, "width": right - x, "height": bottom - y}
        layers.append(layer)
    return {"canvas": canvas, "layers": layers}


async def _layers(entry: dict[str, Any]) -> dict[str, Any]:
    """Keep the back-to-front stack and canvas coordinates. Signed URLs expire,
    so replace each one with a portable pointer to its local image."""
    document = entry.get("document") or {}
    if document.get("schema_version") != 1 or not isinstance(document.get("layers"), list):
        raise with_person_line(RuntimeError("Ideogram returned no layer document"),
                               "Ideogram sent a layer file Nebula couldn’t read. Check the result in Ideogram.")
    layers, paths, references = [], [], []
    run_dir = get_run_dir()
    for layer in document["layers"]:
        saved = {k: layer[k] for k in ("type", "id", "box", "rotation") if k in layer}
        if layer.get("type") == "image":
            url = (layer.get("image") or {}).get("url")
            if not url:
                raise with_person_line(RuntimeError("Ideogram returned a layer without an image"),
                                       "An image is missing from a layer. Check the result in Ideogram.")
            path = await download_run_media(url, "Image", run_dir)
            paths.append(str(path))
            references.append(portable_output_ref(str(path), require_file=True))
            saved["image"] = {"url": references[-1]}
        layers.append(saved)
    if not paths:
        raise with_person_line(RuntimeError("Ideogram returned no image layers"),
                               "Ideogram returned no image layers. Check the result in Ideogram.")
    return {"image": {"type": "Image", "value": paths[0]},
            "images": {"type": "Array", "value": references},
            "details": {"type": "Any", "value": {"canvas": document["canvas"], "layers": layers}}}


async def run(node: GraphNode, inputs: dict[str, PortValueDict], api_keys: dict[str, str],
              path: str) -> dict[str, Any]:
    """One synchronous request. No new account, publish or callback controls."""
    from execution.route_clients import Where, one_value, port_values, refuse_unwired

    if path not in (GENERATE, PRECISE, REMIX, LAYERIZE):
        raise with_person_line(ValueError("Unknown Ideogram 4.6 endpoint"),
                               "Nebula couldn’t load this Ideogram model. Reopen the project. Nothing was sent to Ideogram.")
    where = Where(path, "Ideogram 4.6")
    allowed = {GENERATE: {"prompt", "images"}, PRECISE: {"prompt", "image", "reference_images", "mask"},
               REMIX: {"prompt", "image", "reference_images"}, LAYERIZE: {"image"}}
    refuse_unwired(inputs, allowed[path], where)
    token = ideogram._require_key(api_keys)
    params = node.params
    fields: dict[str, Any] = {}
    files: list[FilePart] = []
    if path == LAYERIZE:
        fields["private"] = "true"
        ideogram._field(node, fields, "prompt", "resolution_tier")
        if len(str(fields.get("prompt", ""))) > 2_048:
            raise with_person_line(ValueError("Layerize accepts up to 2,048 characters"),
                                   "Shorten the instructions to 2,048 characters or fewer.")
    else:
        fields.update(prompt=ideogram._required_text(inputs, "prompt", "Prompt"), num_images=1)
        if len(fields["prompt"]) > 10_000:
            raise with_person_line(ValueError("Ideogram prompt exceeds 10000 characters"),
                                   "Shorten the prompt to 10,000 characters or fewer.")
        ideogram._validate_int_range(node, "seed", 0, 2_147_483_647, "Seed")
        ideogram._field(node, fields, "quality", "seed")
    if path == GENERATE:
        fields["size"] = _size(params)
        ideogram._field(node, fields, "magic_prompt", "background")
        for value in port_values(inputs, "images"):
            part, _ = await _part("images", str(value), ideogram.MAX_INPUT_IMAGE_BYTES)
            files.append(part)
    else:
        limit = LARGE_INPUT if path in (PRECISE, LAYERIZE) else ideogram.MAX_INPUT_IMAGE_BYTES
        source = ideogram._required_image_ref(inputs, "image", "Image")
        part, size = await _part("image", source, limit, source=path == PRECISE)
        files.append(part)
        if path == PRECISE:
            ideogram._field(node, fields, "context_window")
            mask = one_value(inputs, "mask", where)
            if mask is not None:
                data, _ = await load_media(str(mask), label="Ideogram mask", max_bytes=limit)
                png = await asyncio.to_thread(_mask, data, size, white_edits=False)
                files.append(("mask", ("mask.png", png, "image/png")))
        if path == REMIX:
            fields["size"] = "source_4k" if params["resolution"] == "4K" else "source"
            ideogram._validate_int_range(node, "image_weight", 1, 100, "Image weight")
            ideogram._field(node, fields, "image_weight")
        for value in port_values(inputs, "reference_images"):
            part, _ = await _part("reference_images", str(value), limit)
            files.append(part)
    result = await ideogram._post_multipart(path, token, fields, files)
    entries = result.get("data") or []
    if not entries or entries[0].get("is_image_safe") is False:
        raise with_person_line(RuntimeError("Ideogram returned no usable image"),
                               "Ideogram returned no image. Try a different prompt or source image.")
    if path == LAYERIZE:
        return await _layers(entries[0])
    return await ideogram._save_first_image(result)
