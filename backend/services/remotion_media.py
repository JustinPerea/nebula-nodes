"""Prepare an export-only media directory so Chromium never follows source URLs."""
from __future__ import annotations

import asyncio
import base64
import binascii
import json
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
_MEDIA_TYPES = {
    "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif",
    "image/webp": ".webp", "image/avif": ".avif", "image/svg+xml": ".svg",
    "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov",
    "application/json": ".json",
}
_EXTENSIONS = {*_MEDIA_TYPES.values(), ".jpeg"}
_SOURCE_LINE = "Choose a Nebula output, embed the media, or use a public HTTPS link for each layer."
_SIZE_LINE = "The layers exceed the 512 MiB export limit. Use smaller media or remove a layer."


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


def _media_fields(manifest: dict[str, Any]) -> Iterator[dict[str, Any]]:
    sources: set[str] = set()
    for item in manifest.get("timeline", []):
        kind = item.get("componentType")
        if not isinstance(kind, str) or kind not in _LAYERS:
            continue
        props = item["props"]
        sources.add(props["src"])
        if len(sources) > MAX_SOURCES:
            raise as_person_line(ValueError("Use at most 64 different media files in one export."))
        yield props


def _local_file(src: str) -> Path:
    try:
        ref = portable_output_ref(src, require_file=True)
        return Path(local_media_ref(ref))
    except (ValueError, RuntimeError, OSError):
        raise as_person_line(ValueError(_SOURCE_LINE)) from None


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
    checked: set[str] = set()
    remaining = MAX_MEDIA_BYTES
    for field in _media_fields(_export_inputs(manifest)):
        src = field["src"]
        if src in checked:
            continue
        checked.add(src)
        if src.startswith("https://"):
            try:
                await asyncio.wait_for(require_public_https(src, "Remotion"), timeout=5)
            except (RuntimeError, TimeoutError, ValueError):
                raise as_person_line(ValueError(_SOURCE_LINE)) from None
        elif src.startswith("data:"):
            _, data = _inline(src)
            remaining -= len(data)
            if remaining < 0:
                raise as_person_line(ValueError(_SIZE_LINE))
        else:
            _local_file(src)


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
    files: dict[str, Path] = {}
    remaining = MAX_MEDIA_BYTES
    for field in _media_fields(staged):
        src = field["src"]
        if src not in files:
            path = media_dir / f"media-{len(files)}"
            if src.startswith("https://"):
                with path.open("xb") as stream:
                    mime = await download_public_media(src, stream, max_bytes=remaining)
                ext = _MEDIA_TYPES.get(mime.split(";")[0].lower(), Path(urlsplit(src).path).suffix.lower())
            elif src.startswith("data:"):
                ext, data = _inline(src)
                if len(data) > remaining:
                    raise as_person_line(ValueError(_SIZE_LINE))
                path.write_bytes(data)
            else:
                ext = await asyncio.to_thread(_copy_output, src, path, remaining)
            if ext not in _EXTENSIONS or path.stat().st_size == 0:
                raise as_person_line(ValueError("Choose a nonempty image, video, or Lottie JSON file for each layer."))
            remaining -= path.stat().st_size
            files[src] = path.rename(path.with_suffix(ext))
        field["src"] = files[src].name

    for item in staged.get("timeline", []):
        if isinstance(item, dict) and item.get("componentType") == "LottieNode":
            src = (item.get("props") or {}).get("src")
            if src:
                _validate_lottie(media_dir / src)
    return staged
