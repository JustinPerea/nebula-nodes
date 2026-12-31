"""Tests for POST /api/video-edit/preview-render."""

from __future__ import annotations

import asyncio
import shutil
import subprocess
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from main import app


def _setup_preview_route(tmp_path, monkeypatch):
    """Shared fixture-ish helper for preview-render tests."""
    src = tmp_path / "src.mp4"
    src.write_bytes(b"fake")
    run_dir = tmp_path / "output" / "run-1"
    run_dir.mkdir(parents=True)
    monkeypatch.setattr("routes.video_edit_preview.get_run_dir", lambda: run_dir)
    monkeypatch.setattr("routes.video_edit_preview.OUTPUT_ROOT", tmp_path / "output")
    return src


def test_preview_render_returns_preview_url(tmp_path, monkeypatch) -> None:
    client = TestClient(app)
    src = _setup_preview_route(tmp_path, monkeypatch)

    probe_result = type("PR", (), {"duration": 4.0, "fps": 30.0, "is_vfr": False, "has_audio": True})()

    async def fake_ffmpeg(args, on_progress=None):
        Path(args[-1]).touch()

    with (
        patch("routes.video_edit_preview.ffprobe_video", AsyncMock(return_value=probe_result)),
        patch("routes.video_edit_preview.run_ffmpeg", side_effect=fake_ffmpeg),
    ):
        response = client.post(
            "/api/video-edit/preview-render",
            json={
                "sourceUrl": str(src),
                "clips": [
                    {"id": "c1", "sourceIn": 0.5, "sourceOut": 2.0, "speed": 1.0, "volume": 1.0, "mute": False},
                ],
            },
        )
    assert response.status_code == 200
    body = response.json()
    assert body["previewUrl"].startswith("/api/outputs/")
    assert "_preview/" in body["previewUrl"]


def test_preview_render_chains_scale_into_filter_complex(tmp_path, monkeypatch) -> None:
    """ffmpeg rejects mixing simple -vf with -filter_complex on the same
    stream. The preview route must chain the scale stage into the filter
    graph and remap the output label, not pass -vf separately. Regression
    for the "Filtergraph 'scale=640:-2' was specified for a stream fed from
    a complex filtergraph" error caught in Phase F smoke.
    """
    client = TestClient(app)
    src = _setup_preview_route(tmp_path, monkeypatch)

    probe_result = type("PR", (), {"duration": 4.0, "fps": 30.0, "is_vfr": False, "has_audio": True})()
    captured: list[list[str]] = []

    async def fake_ffmpeg(args, on_progress=None):
        captured.append(args)
        Path(args[-1]).touch()

    with (
        patch("routes.video_edit_preview.ffprobe_video", AsyncMock(return_value=probe_result)),
        patch("routes.video_edit_preview.run_ffmpeg", side_effect=fake_ffmpeg),
    ):
        response = client.post(
            "/api/video-edit/preview-render",
            json={
                "sourceUrl": str(src),
                "clips": [
                    {"id": "c1", "sourceIn": 0.0, "sourceOut": 2.0, "speed": 1.0, "volume": 1.0, "mute": False},
                ],
            },
        )

    assert response.status_code == 200
    args = captured[0]
    assert "-vf" not in args  # no simple -vf flag
    filter_complex = args[args.index("-filter_complex") + 1]
    assert "scale=640:-2" in filter_complex  # scale chained into graph
    assert "[outvs]" in filter_complex  # scaled output relabeled
    # Mapping uses the scaled label, not the raw concat output
    map_indices = [i for i, a in enumerate(args) if a == "-map"]
    map_targets = [args[i + 1] for i in map_indices]
    assert "[outvs]" in map_targets
    assert "[outv]" not in map_targets


def _preview_request(src):
    return {"sourceUrl": str(src), "clips": [{"sourceIn": 0, "sourceOut": 0.4}]}


def _isolate_output(tmp_path, monkeypatch):
    root = tmp_path / "output"
    root.mkdir()
    for module in ["routes.video_edit_preview", "services.output", "main"]:
        monkeypatch.setattr(module + ".OUTPUT_ROOT", root)
    return root


@pytest.mark.skipif(not shutil.which("ffmpeg") or not shutil.which("ffprobe"), reason="FFmpeg is required")
def test_silent_video_preview_uses_real_ffmpeg(tmp_path, monkeypatch):
    from services.ffmpeg import ffprobe_video

    root = _isolate_output(tmp_path, monkeypatch)
    src = root / "silent.mp4"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "color=blue:size=96x64:rate=10",
                    "-an", "-t", "0.5", "-threads", "1", "-c:v", "libx264", str(src)], check=True, timeout=20)
    client = TestClient(app)
    response = client.post("/api/video-edit/preview-render", json=_preview_request(src))
    assert response.status_code == 200
    url = response.json()["previewUrl"]
    assert client.get(url).status_code == 200
    path = root / url.removeprefix("/api/outputs/")
    probe = asyncio.run(ffprobe_video(path))
    assert probe.duration > 0 and not probe.has_audio
    assert subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                    "-show_entries", "stream=width", "-of", "csv=p=0", str(path)],
                                   timeout=10).strip() == b"640"


def test_replace_only_successful_previews_for_the_calling_tab(tmp_path, monkeypatch):
    from services.output import is_being_written

    root = _isolate_output(tmp_path, monkeypatch)
    src = root / "src.mp4"
    src.touch()
    writes = []

    async def render(args):
        path = Path(args[-1])
        writes.append(path)
        assert is_being_written(path)
        path.write_bytes(b"preview")
        if len(writes) == 3:
            raise RuntimeError("interrupted")

    monkeypatch.setattr("routes.video_edit_preview.ffprobe_video", AsyncMock(return_value=SimpleNamespace(has_audio=False, duration=2.0, fps=30.0)))
    monkeypatch.setattr("routes.video_edit_preview.run_ffmpeg", render)
    client = TestClient(app)

    def send(tab):
        response = client.post("/api/video-edit/preview-render", headers={"X-Nebula-Tab": tab}, json=_preview_request(src))
        return root / response.json()["previewUrl"].removeprefix("/api/outputs/")

    first = send("first")
    other = send("other")
    with pytest.raises(RuntimeError, match="interrupted"):
        send("first")
    assert first.exists() and other.exists()
    latest = send("first")
    assert latest.exists() and other.exists() and not first.exists()
    assert all(not is_being_written(path) and not path.parent.exists() for path in writes)


@pytest.mark.parametrize("route", ["preview-render", "export"])
def test_invalid_clips_refused_before_probing_or_rendering(tmp_path, monkeypatch, route):
    probe = AsyncMock()
    monkeypatch.setattr("routes.video_edit_preview.ffprobe_video", probe)
    src = tmp_path / "src.mp4"
    src.touch()
    request = _preview_request(src)
    request["clips"][0]["speed"] = "0"
    response = TestClient(app).post(f"/api/video-edit/{route}", json=request)
    assert response.status_code == 400
    assert "speed" in response.json()["detail"]
    probe.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize("delay", ["probe", "encode"])
async def test_late_preview_cannot_remove_the_newer_tabs_file(monkeypatch, tmp_path, delay):
    import httpx
    from routes import video_edit_preview as preview
    from services.ffmpeg import ProbeResult

    root = _isolate_output(tmp_path, monkeypatch)
    source = root / "source.mp4"
    source.touch()
    started, release = asyncio.Event(), asyncio.Event()

    async def block_first(phase):
        if delay == phase and not started.is_set():
            started.set()
            await release.wait()

    async def probe(path):
        if path == source:
            await block_first("probe")
        return ProbeResult(1, 30, False)

    async def encode(args):
        Path(args[-1]).write_bytes(b"preview")
        await block_first("encode")

    monkeypatch.setattr(preview, "ffprobe_video", probe)
    monkeypatch.setattr(preview, "run_ffmpeg", encode)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
        async def send():
            return await client.post("/api/video-edit/preview-render",
                                     headers={"X-Nebula-Tab": "one"}, json=_preview_request(source))

        older = asyncio.create_task(send())
        try:
            await asyncio.wait_for(started.wait(), 5)
            latest = await send()
            assert latest.status_code == 200
        finally:
            release.set()
            obsolete = await older
        assert obsolete.status_code == 409
        assert (await client.get(latest.json()["previewUrl"])).content == b"preview"
    assert len(list((root / "_preview").iterdir())) == 1
    assert not preview._latest_preview


def test_an_unplayable_preview_keeps_the_last_good_one(monkeypatch, tmp_path):
    from routes import video_edit_preview as preview
    from services.ffmpeg import ProbeResult

    root = _isolate_output(tmp_path, monkeypatch)
    source = root / "movie.mp4"
    source.touch()
    valid = ProbeResult(1, 25, False)
    monkeypatch.setattr(preview, "ffprobe_video", AsyncMock(side_effect=[
        valid, valid, valid, RuntimeError("missing track"), valid,
    ]))

    async def encode(args):
        Path(args[-1]).write_bytes(b"preview")

    monkeypatch.setattr(preview, "run_ffmpeg", encode)
    client = TestClient(app)
    url = "/api/video-edit/preview-render"
    good = client.post(url, json=_preview_request(source)).json()["previewUrl"]
    assert client.post(url, json=_preview_request(source)).status_code == 422
    request = _preview_request(source)
    request["clips"][0].update(sourceIn=2, sourceOut=3)
    assert client.post(url, json=request).status_code == 400
    assert client.get(good).content == b"preview"
    assert len(list((root / "_preview").iterdir())) == 1
