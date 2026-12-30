"""Final video-editor and Remotion export routes with job lifecycle APIs."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from handlers.remotion_node import _validate_manifest
from handlers.video_edit import (
    VIDEO_EXPORT_FORMATS,
    VIDEO_EXPORT_QUALITIES,
    VIDEO_EXPORT_RESOLUTIONS,
    _resolve_local_path,
    render_video_edit_file,
    validated_clips,
)
from services.remotion_media import validate_render_sources
from services.remotion_render import render_remotion_manifest
from services.file_access import ProtectedPathError, validate_file_references
from services.render_jobs import RenderQueueFull, RenderRunner, render_job_manager
from services import refusal_copy

# The design's 404 pattern: the video the edit cuts from is gone.
SOURCE_GONE = "That video isn’t there anymore. Reload to get the latest outputs."


router = APIRouter(tags=["render-exports"])


class VideoExportRequest(BaseModel):
    sourceUrl: str
    clips: list[dict[str, Any]]
    format: Literal["mp4", "mov", "webm", "gif"] = "mp4"
    resolution: Literal["source", "1080p", "720p", "480p"] = "source"
    quality: Literal["high", "balanced", "small"] = "balanced"


class RemotionRenderRequest(BaseModel):
    manifest: dict[str, Any]


def _enqueue(kind: str, runner: RenderRunner) -> dict[str, object | None]:
    try:
        return render_job_manager.start(kind, runner).payload()
    except RenderQueueFull as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc


@router.post("/api/video-edit/export", status_code=202)
async def start_video_export(req: VideoExportRequest) -> dict[str, object | None]:
    try:
        source_path = _resolve_local_path(req.sourceUrl)
    except ProtectedPathError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if source_path is None:
        raise refusal_copy.refusal(404, f"Source not found: {req.sourceUrl}", SOURCE_GONE)
    try:
        clips = validated_clips(req.clips)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if req.format not in VIDEO_EXPORT_FORMATS:
        raise HTTPException(status_code=400, detail="unsupported format")
    if req.resolution not in VIDEO_EXPORT_RESOLUTIONS:
        raise HTTPException(status_code=400, detail="unsupported resolution")
    if req.quality not in VIDEO_EXPORT_QUALITIES:
        raise HTTPException(status_code=400, detail="unsupported quality")

    async def _runner(on_progress):
        return await render_video_edit_file(
            source_path,
            clips,
            output_format=req.format,
            resolution=req.resolution,
            quality=req.quality,
            on_progress=on_progress,
        )

    return _enqueue("video-edit", _runner)


@router.post("/api/remotion-render", status_code=202)
async def start_remotion_render(req: RemotionRenderRequest) -> dict[str, object | None]:
    try:
        _validate_manifest(req.manifest)
        validate_file_references(req.manifest)
        await validate_render_sources(req.manifest)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async def _runner(on_progress):
        return await render_remotion_manifest(req.manifest, on_progress=on_progress)

    return _enqueue("remotion", _runner)


@router.get("/api/render-jobs/{job_id}")
async def get_render_job(job_id: str) -> dict[str, object | None]:
    job = render_job_manager.get(job_id)
    if job is None:
        raise refusal_copy.not_found("render job not found", "render", "renders")
    return job.payload()


@router.delete("/api/render-jobs/{job_id}")
async def cancel_render_job(job_id: str) -> dict[str, object | None]:
    job = render_job_manager.cancel(job_id)
    if job is None:
        raise refusal_copy.not_found("render job not found", "render", "renders")
    return job.payload()
