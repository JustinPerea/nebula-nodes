"""POST /api/video-edit/preview-render — low-res render-on-demand.

Used by the editor surface to verify virtual-vs-rendered divergence
before committing the user to a full Run. Output lives under
output/_preview/ until a later render replaces it.
"""

from __future__ import annotations

import hashlib
import re
import time
from contextlib import suppress
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from handlers.video_edit import (
    _build_filter_complex, _resolve_local_path, check_video_track, clips_for_source, validated_clips,
)
from services.file_access import ProtectedPathError, require_allowed_path
from services.ffmpeg import ffprobe_video, run_ffmpeg
from services.output import OUTPUT_ROOT, get_run_dir, seal_run_dir
from services import refusal_copy

# The design's 404 pattern: the video the edit cuts from is gone.
SOURCE_GONE = "That video isn’t there anymore. Reload to get the latest outputs."

router = APIRouter(prefix="/api/video-edit", tags=["video-edit"])


# Only running requests hold entries. A superseded request never becomes
# current again, including when the newer request fails or gets cancelled.
_latest_preview: dict[str, object] = {}


class PreviewRenderRequest(BaseModel):
    sourceUrl: str
    clips: list[dict[str, Any]]


class PreviewRenderResponse(BaseModel):
    previewUrl: str


@router.post("/preview-render", response_model=PreviewRenderResponse)
async def preview_render(req: PreviewRenderRequest, request: Request) -> PreviewRenderResponse:
    try:
        src_path = _resolve_local_path(req.sourceUrl)
    except ProtectedPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if src_path is None:
        raise refusal_copy.refusal(404, f"Source not found: {req.sourceUrl}", SOURCE_GONE)
    try:
        clips = validated_clips(req.clips)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    tab = hashlib.sha256(request.headers.get("X-Nebula-Tab", "").encode()).hexdigest()[:16]
    owner = _latest_preview[tab] = object()
    try:
        return await _render(src_path, clips, tab, owner)
    finally:
        if _latest_preview.get(tab) is owner:
            del _latest_preview[tab]


async def _render(src_path: Path, clips: list[dict[str, Any]], tab: str, owner: object) -> PreviewRenderResponse:
    def ensure_current() -> None:
        if _latest_preview.get(tab) is not owner:
            raise HTTPException(status_code=409, detail="A newer preview has replaced this request.")

    probe = await ffprobe_video(src_path)
    ensure_current()
    try:
        clips = clips_for_source(clips, probe)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    filter_complex, has_audio = _build_filter_complex(
        clips, include_audio=bool(probe.has_audio and any(not c.get("mute", False) for c in clips)),
    )
    # Chain the preview downscale into the filter_complex graph itself —
    # ffmpeg rejects mixing -vf (simple filter) with -filter_complex on the
    # same stream. Concat outputs [outv]; we re-label after scaling.
    filter_complex = f"{filter_complex};[outv]scale=640:-2[outvs]"

    preview_dir = OUTPUT_ROOT / "_preview"
    if preview_dir.is_symlink() or require_allowed_path(preview_dir).parent != OUTPUT_ROOT.resolve():
        raise HTTPException(status_code=400, detail="Invalid preview folder")
    preview_dir.mkdir(exist_ok=True)
    # Snapshot completed previews only after verifying ownership. A newer
    # preview that finishes during encoding can never be in this snapshot.
    previous = list(preview_dir.glob("*_preview.mp4"))
    filename = f"{tab}-{uuid4().hex[:12]}_preview.mp4"
    output_path = preview_dir / filename
    args = [
        "-i", str(src_path),
        "-filter_complex", filter_complex,
        "-map", "[outvs]",
    ]
    if has_audio:
        args += ["-map", "[outa]"]
    args += [
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-crf", "32",
    ]
    if has_audio:
        args += ["-c:a", "aac", "-b:a", "96k"]
    run_dir = get_run_dir()
    pending = run_dir / filename
    try:
        await run_ffmpeg([*args, str(pending)])
        ensure_current()
        try:
            check_video_track(await ffprobe_video(pending))
        except (ValueError, RuntimeError, OSError) as exc:
            raise HTTPException(422, "The preview has no readable video. Check the clip times and try again.") from exc
        ensure_current()
        pending.replace(output_path)
    finally:
        seal_run_dir(run_dir)
        with suppress(OSError):
            pending.unlink(missing_ok=True)
            run_dir.rmdir()  # Only an empty, preview-only run.
    cutoff = time.time() - 24 * 3600
    for old in previous:
        if not re.fullmatch(r"[0-9a-f]{16}-[0-9a-f]{12}_preview[.]mp4", old.name):
            continue
        with suppress(OSError):
            if not old.is_symlink() and (old.name.startswith(tab + "-") or old.stat().st_mtime < cutoff):
                old.unlink()
    rel = output_path.relative_to(OUTPUT_ROOT)
    return PreviewRenderResponse(previewUrl=f"/api/outputs/{rel}")
