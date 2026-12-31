"""Prepare an export-only media directory so Chromium never follows source URLs."""
from __future__ import annotations

import asyncio
import base64
import binascii
import json
import re
import struct
from copy import deepcopy
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import unquote_to_bytes, urlsplit

from execution.person_line import as_person_line
from services.file_access import validate_file_references
from services.output import local_media_ref, portable_output_ref
from services.public_url import download_public_media, require_public_https

MAX_SOURCES = 64
MAX_MEDIA_BYTES = 512 * 1024**2
MAX_INLINE_BYTES = 8 * 1024**2
MAX_LOTTIE_BYTES = 8 * 1024**2
MAX_GLB_BYTES = 256 * 1024**2
MAX_GLB_JSON_BYTES = 16 * 1024**2
MAX_GLB_IMAGE_BYTES = 8 * 1024**2
_GLB_HEADER = struct.Struct("<4sII")
_GLB_CHUNK_HEADER = struct.Struct("<II")
_GLB_JSON_CHUNK = 0x4E4F534A
_GLB_BIN_CHUNK = 0x004E4942
_PASSIVE_IMAGE_DATA_URI = re.compile(
    r"^data:image/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]*={0,2})$"
)
_MEDIA_TYPES = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
    "image/webp": ".webp", "image/avif": ".avif", "image/svg+xml": ".svg",
    "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
    "application/json": ".json",
}
_EXTENSIONS = {*_MEDIA_TYPES.values(), ".jpeg"}
_SOURCE_LINE = "Choose a Nebula output, embed the media, or use a public HTTPS link for each layer."
_SIZE_LINE = "The layers exceed the 512 MiB export limit. Use smaller media or remove a layer."
_GLB_LINE = (
    "Choose a self-contained binary .glb file with embedded buffers and textures for each "
    "3D model layer. JSON .gltf files and external model resources are not supported."
)
_GLB_SIZE_LINE = "Choose a binary .glb file up to 256 MiB for each 3D model layer."


_LAYERS = {
    "SVGInput": "SVG", "ImageAssetNode": "image", "VideoAssetNode": "video", "LottieNode": "Lottie",
}


def _export_inputs(manifest: dict[str, Any]) -> dict[str, Any]:
    """Mirror the playback renderers. Only their effective media inputs are staged."""
    staged = deepcopy(manifest)
    embedded = {}
    for index, item in enumerate(staged.get("timeline", []), 1):
        if not isinstance(item, dict):
            raise as_person_line(ValueError(f"Remove layer {index} and add it again before exporting."))
        kind = item.get("componentType")
        props = item.get("props")
        if kind == "IsometricBlock":
            if not isinstance(props, dict):
                raise as_person_line(ValueError(f"Remove layer {index} and add it again before exporting."))
            props.pop("src", None)
            if props.get("geometry") == "gltf":
                gltf = props.get("gltfUrl")
                if not isinstance(gltf, str) or not gltf.strip():
                    raise as_person_line(ValueError(
                        f"Choose a binary .glb file for the 3D model on layer {index}."
                    ))
            else:
                # This field is inert for primitive geometry and must never reach
                # export Chromium as a latent external URL.
                props.pop("gltfUrl", None)
            continue
        if not isinstance(kind, str) or kind not in _LAYERS:
            if isinstance(props, dict):
                props.pop("src", None)
            continue
        if not isinstance(props, dict):
            raise as_person_line(ValueError(f"Add the {_LAYERS[kind]} for layer {index} before exporting."))
        svg = props.pop("svg", None) if kind == "SVGInput" else None
        if isinstance(svg, str) and svg:
            if svg not in embedded:
                if len(svg) > MAX_INLINE_BYTES or len(svg.encode("utf-8")) > MAX_INLINE_BYTES:
                    raise as_person_line(ValueError(f"Reduce the SVG on layer {index} to 8 MiB or less."))
                if len(embedded) >= MAX_SOURCES:
                    raise as_person_line(ValueError("Use at most 64 different media files in one export."))
                embedded[svg] = "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")
            props["src"] = embedded[svg]
        src = props.get("src")
        if not isinstance(src, str) or not src.strip():
            raise as_person_line(ValueError(f"Choose the {_LAYERS[kind]} source for layer {index}. {_SOURCE_LINE}"))
    validate_file_references(staged)
    return staged


def _media_fields(manifest: dict[str, Any]) -> Iterator[tuple[dict[str, Any], str, bool]]:
    sources: set[str] = set()
    for item in manifest.get("timeline", []):
        kind = item.get("componentType")
        props = item["props"]
        if kind == "IsometricBlock" and props.get("geometry") == "gltf":
            key, is_glb = "gltfUrl", True
        elif isinstance(kind, str) and kind in _LAYERS:
            key, is_glb = "src", False
        else:
            continue
        sources.add(props[key])
        if len(sources) > MAX_SOURCES:
            raise as_person_line(ValueError("Use at most 64 different media files in one export."))
        yield props, key, is_glb


def _local_file(src: str, *, error: str = _SOURCE_LINE) -> Path:
    try:
        ref = portable_output_ref(src, require_file=True)
        return Path(local_media_ref(ref))
    except (ValueError, RuntimeError, OSError):
        raise as_person_line(ValueError(error)) from None


def _require_glb_name(src: str) -> None:
    try:
        suffix = Path(urlsplit(src).path).suffix.lower()
    except ValueError:
        suffix = ""
    if suffix != ".glb":
        raise as_person_line(ValueError(_GLB_LINE))


def _validate_glb(path: Path) -> None:
    try:
        actual_size = path.stat().st_size
        if actual_size > MAX_GLB_BYTES:
            raise as_person_line(ValueError(_GLB_SIZE_LINE))
        if actual_size < _GLB_HEADER.size or actual_size % 4:
            raise as_person_line(ValueError(_GLB_LINE))

        json_chunk: bytes | None = None
        bin_length: int | None = None
        with path.open("rb") as stream:
            header = stream.read(_GLB_HEADER.size)
            if len(header) != _GLB_HEADER.size:
                raise as_person_line(ValueError(_GLB_LINE))
            magic, version, declared_length = _GLB_HEADER.unpack(header)
            if magic != b"glTF" or version != 2 or declared_length != actual_size:
                raise as_person_line(ValueError(_GLB_LINE))

            offset = _GLB_HEADER.size
            chunk_index = 0
            while offset < declared_length:
                if offset % 4 or declared_length - offset < _GLB_CHUNK_HEADER.size:
                    raise as_person_line(ValueError(_GLB_LINE))
                raw_chunk_header = stream.read(_GLB_CHUNK_HEADER.size)
                if len(raw_chunk_header) != _GLB_CHUNK_HEADER.size:
                    raise as_person_line(ValueError(_GLB_LINE))
                chunk_length, chunk_type = _GLB_CHUNK_HEADER.unpack(raw_chunk_header)
                chunk_end = offset + _GLB_CHUNK_HEADER.size + chunk_length
                if chunk_length % 4 or chunk_end > declared_length:
                    raise as_person_line(ValueError(_GLB_LINE))

                if chunk_index == 0:
                    if (
                        chunk_type != _GLB_JSON_CHUNK
                        or chunk_length == 0
                        or chunk_length > MAX_GLB_JSON_BYTES
                    ):
                        raise as_person_line(ValueError(_GLB_LINE))
                    json_chunk = stream.read(chunk_length)
                    if len(json_chunk) != chunk_length:
                        raise as_person_line(ValueError(_GLB_LINE))
                elif chunk_type == _GLB_BIN_CHUNK and bin_length is None:
                    bin_length = chunk_length
                    stream.seek(chunk_length, 1)
                else:
                    raise as_person_line(ValueError(_GLB_LINE))
                offset = chunk_end
                chunk_index += 1

            if offset != declared_length or stream.tell() != declared_length:
                raise as_person_line(ValueError(_GLB_LINE))
    except OSError:
        raise as_person_line(ValueError(_GLB_LINE)) from None
    if json_chunk is None:
        raise as_person_line(ValueError(_GLB_LINE))
    try:
        document = json.loads(json_chunk.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError):
        raise as_person_line(ValueError(_GLB_LINE)) from None
    if not isinstance(document, dict):
        raise as_person_line(ValueError(_GLB_LINE))
    asset = document.get("asset")
    if not isinstance(asset, dict) or asset.get("version") != "2.0":
        raise as_person_line(ValueError(_GLB_LINE))

    buffers = document.get("buffers", [])
    if not isinstance(buffers, list) or len(buffers) > 1:
        raise as_person_line(ValueError(_GLB_LINE))
    if buffers:
        buffer = buffers[0]
        if not isinstance(buffer, dict) or "uri" in buffer:
            raise as_person_line(ValueError(_GLB_LINE))
        byte_length = buffer.get("byteLength")
        if (
            not isinstance(byte_length, int)
            or isinstance(byte_length, bool)
            or byte_length < 0
            or bin_length is None
            or bin_length < byte_length
            or bin_length - byte_length > 3
        ):
            raise as_person_line(ValueError(_GLB_LINE))
    elif bin_length is not None:
        raise as_person_line(ValueError(_GLB_LINE))

    images = document.get("images", [])
    if not isinstance(images, list):
        raise as_person_line(ValueError(_GLB_LINE))
    for image in images:
        if not isinstance(image, dict):
            raise as_person_line(ValueError(_GLB_LINE))
        if "uri" in image:
            _validate_passive_image_uri(image["uri"])
        elif (
            not isinstance(image.get("bufferView"), int)
            or isinstance(image.get("bufferView"), bool)
            or image["bufferView"] < 0
            or bin_length is None
        ):
            raise as_person_line(ValueError(_GLB_LINE))

    used = document.get("extensionsUsed", [])
    required = document.get("extensionsRequired", [])
    if (
        not isinstance(used, list)
        or not isinstance(required, list)
        or any(not isinstance(name, str) for name in [*used, *required])
    ):
        raise as_person_line(ValueError(_GLB_LINE))
    if "KHR_draco_mesh_compression" in used or "KHR_draco_mesh_compression" in required:
        raise as_person_line(ValueError(
            "Remotion export does not support Draco-compressed GLBs. Export this model "
            "without Draco compression, then try again."
        ))
    _validate_nested_extensions(document)


def _validate_passive_image_uri(value: Any) -> None:
    if not isinstance(value, str):
        raise as_person_line(ValueError(_GLB_LINE))
    match = _PASSIVE_IMAGE_DATA_URI.fullmatch(value)
    if match is None:
        raise as_person_line(ValueError(_GLB_LINE))
    encoded = match.group(1)
    if len(encoded) > 4 * ((MAX_GLB_IMAGE_BYTES + 2) // 3):
        raise as_person_line(ValueError(_GLB_LINE))
    try:
        decoded = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise as_person_line(ValueError(_GLB_LINE)) from None
    if len(decoded) > MAX_GLB_IMAGE_BYTES:
        raise as_person_line(ValueError(_GLB_LINE))


def _validate_extension_values(value: Any) -> None:
    pending = [value]
    while pending:
        current = pending.pop()
        if isinstance(current, dict):
            for key, child in current.items():
                if key == "uri":
                    _validate_passive_image_uri(child)
                else:
                    pending.append(child)
        elif isinstance(current, list):
            pending.extend(current)


def _validate_nested_extensions(value: Any) -> None:
    pending = [value]
    while pending:
        current = pending.pop()
        if isinstance(current, dict):
            if "KHR_draco_mesh_compression" in current:
                raise as_person_line(ValueError(
                    "Remotion export does not support Draco-compressed GLBs. Export this model "
                    "without Draco compression, then try again."
                ))
            for key, child in current.items():
                if key == "extensions":
                    _validate_extension_values(child)
                pending.append(child)
        elif isinstance(current, list):
            pending.extend(current)


def _inline(src: str) -> tuple[str, bytes]:
    header, sep, body = src[5:].partition(",")
    ext = _MEDIA_TYPES.get(header.split(";", 1)[0].lower())
    if not sep or not ext or not body or len(body) > 2 * MAX_INLINE_BYTES:
        raise as_person_line(ValueError(_SOURCE_LINE))
    try:
        data = base64.b64decode(body, validate=True) if header.endswith(";base64") else unquote_to_bytes(body)
    except (binascii.Error, ValueError):
        raise as_person_line(ValueError(_SOURCE_LINE)) from None
    if len(data) > MAX_INLINE_BYTES:
        raise as_person_line(ValueError("Use an embedded file up to 8 MiB or upload it to Nebula."))
    return ext, data


async def validate_render_sources(manifest: dict[str, Any]) -> None:
    """Reject unusable sources before queuing. Actual downloads independently pin every hop."""
    checked: set[tuple[str, bool]] = set()
    remaining = MAX_MEDIA_BYTES
    for field, key, is_glb in _media_fields(_export_inputs(manifest)):
        src = field[key]
        source_key = (src, is_glb)
        if source_key in checked:
            continue
        checked.add(source_key)
        if is_glb:
            _require_glb_name(src)
        if src.startswith("https://"):
            try:
                await asyncio.wait_for(require_public_https(src, "Remotion"), timeout=5)
            except (RuntimeError, TimeoutError, ValueError):
                raise as_person_line(ValueError(_GLB_LINE if is_glb else _SOURCE_LINE)) from None
        elif src.startswith("data:"):
            if is_glb:
                raise as_person_line(ValueError(_GLB_LINE))
            _, data = _inline(src)
            remaining -= len(data)
            if remaining < 0:
                raise as_person_line(ValueError(_SIZE_LINE))
        else:
            path = _local_file(src, error=_GLB_LINE if is_glb else _SOURCE_LINE)
            if is_glb:
                _validate_glb(path)


def _copy_output(src: str, dest: Path, remaining: int) -> str:
    source = _local_file(src)
    with source.open("rb") as reader, dest.open("xb") as writer:
        while chunk := reader.read(1024**2):
            remaining -= len(chunk)
            if remaining < 0:
                raise as_person_line(ValueError(_SIZE_LINE))
            writer.write(chunk)
    return source.suffix.lower()


def _validate_lottie(path: Path) -> None:
    """Lottie can load secondary image, audio and font URLs outside its JSON source."""
    error = "Choose a Lottie JSON file up to 8 MiB with embedded images and no external font paths."
    try:
        if path.stat().st_size > MAX_LOTTIE_BYTES:
            raise ValueError
        data = json.loads(path.read_bytes())
        if not isinstance(data.get("layers"), list):
            raise ValueError
        for asset in data.get("assets", []):
            if asset.get("u") or (asset.get("p") and not asset["p"].startswith("data:image/")):
                raise ValueError
        if any(font.get("fPath") for font in data.get("fonts", {}).get("list", [])):
            raise ValueError
    except (ValueError, TypeError, AttributeError, RecursionError):
        raise as_person_line(ValueError(error)) from None


async def stage_render_media(manifest: dict[str, Any], media_dir: Path) -> dict[str, Any]:
    """Replace sources with generated bundle filenames. Keep the editor's manifest intact."""
    staged = _export_inputs(manifest)
    files: dict[tuple[str, bool], Path] = {}
    remaining = MAX_MEDIA_BYTES
    for field, field_name, is_glb in _media_fields(staged):
        src = field[field_name]
        source_key = (src, is_glb)
        if source_key not in files:
            path = media_dir / f"media-{len(files)}"
            if is_glb:
                _require_glb_name(src)
            if src.startswith("https://"):
                with path.open("xb") as stream:
                    mime = await download_public_media(
                        src,
                        stream,
                        max_bytes=min(remaining, MAX_GLB_BYTES) if is_glb else remaining,
                    )
                ext = ".glb" if is_glb else _MEDIA_TYPES.get(
                    mime.split(";")[0].lower(), Path(urlsplit(src).path).suffix.lower())
            elif src.startswith("data:"):
                if is_glb:
                    raise as_person_line(ValueError(_GLB_LINE))
                ext, data = _inline(src)
                if len(data) > remaining:
                    raise as_person_line(ValueError(_SIZE_LINE))
                path.write_bytes(data)
            else:
                if is_glb:
                    _validate_glb(_local_file(src, error=_GLB_LINE))
                ext = await asyncio.to_thread(_copy_output, src, path, remaining)
            if is_glb:
                _validate_glb(path)
            elif ext not in _EXTENSIONS or path.stat().st_size == 0:
                raise as_person_line(ValueError("Choose a nonempty image, video, or Lottie JSON file for each layer."))
            remaining -= path.stat().st_size
            if remaining < 0:
                raise as_person_line(ValueError(_SIZE_LINE))
            files[source_key] = path.rename(path.with_suffix(ext))
        field[field_name] = files[source_key].name

    for item in staged.get("timeline", []):
        if isinstance(item, dict) and item.get("componentType") == "LottieNode":
            src = (item.get("props") or {}).get("src")
            if src:
                _validate_lottie(media_dir / src)
    return staged
