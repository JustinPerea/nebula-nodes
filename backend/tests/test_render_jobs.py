from __future__ import annotations

import asyncio

import pytest

from services.render_jobs import RenderJobManager


@pytest.mark.asyncio
async def test_render_job_completes_with_served_output_url(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr("services.render_jobs.OUTPUT_ROOT", tmp_path)
    output = tmp_path / "run" / "final.mp4"

    async def runner(on_progress):
        output.parent.mkdir()
        on_progress(0.4)
        output.write_bytes(b"video")
        return output

    manager = RenderJobManager()
    job = manager.start("remotion", runner)
    assert job.task is not None
    await job.task

    assert job.status == "complete"
    assert job.progress == 1.0
    assert job.output_url == "/api/outputs/run/final.mp4"


@pytest.mark.asyncio
async def test_render_job_cancel_propagates_to_worker() -> None:
    cancelled = asyncio.Event()

    async def runner(on_progress):
        try:
            await asyncio.Future()
        finally:
            cancelled.set()

    manager = RenderJobManager()
    job = manager.start("video-edit", runner)
    await asyncio.sleep(0)
    manager.cancel(job.id)
    assert job.task is not None
    await job.task

    assert job.status == "cancelled"
    assert cancelled.is_set()


@pytest.mark.asyncio
async def test_failed_render_exposes_error_without_output() -> None:
    async def runner(on_progress):
        raise RuntimeError("encoder exploded")

    manager = RenderJobManager()
    job = manager.start("video-edit", runner)
    assert job.task is not None
    await job.task

    assert job.status == "failed"
    assert job.error == "encoder exploded"
    assert job.output_url is None


@pytest.mark.asyncio
async def test_render_status_uses_the_recovery_message():
    from execution.person_line import with_provider_line

    async def runner(on_progress):
        raise with_provider_line(RuntimeError("private worker diagnostics"), "Check the media and retry.")

    job = RenderJobManager().start("remotion", runner)
    await job.task
    assert job.payload()["error"] == "Check the media and retry."


@pytest.mark.asyncio
async def test_render_slots_limit_active_work_and_cancel_waiters(monkeypatch, tmp_path):
    from services import render_jobs

    monkeypatch.setattr(render_jobs, "OUTPUT_ROOT", tmp_path)
    started = []
    sealed = []
    monkeypatch.setattr(render_jobs, "create_run_dir", lambda name: tmp_path / name)
    monkeypatch.setattr(render_jobs, "seal_run_dir", sealed.append)
    gate = asyncio.Event()

    async def runner(on_progress):
        started.append(render_jobs.execution_run_dir.get())
        await gate.wait()
        return tmp_path / "movie.mp4"

    manager = RenderJobManager(max_jobs=3, concurrency=1)
    first, second, third = [manager.start("remotion", runner) for _ in range(3)]
    with pytest.raises(render_jobs.RenderQueueFull):
        manager.start("remotion", runner)
    await asyncio.sleep(0)
    assert len(started) == 1
    manager.cancel(second.id)
    await second.task
    assert second.status == "cancelled"
    manager.cancel(first.id)
    await first.task
    gate.set()
    await third.task
    assert len(started) == 2
    assert sealed == started
    assert third.status == "complete"


@pytest.mark.asyncio
async def test_graph_and_editor_share_capacity_after_failure_and_cancellation(tmp_path, monkeypatch):
    from handlers import remotion_node, video_edit
    from models.graph import GraphNode, PortValueDict
    from services import render_jobs
    from services.ffmpeg import ProbeResult

    manager = RenderJobManager(concurrency=2)
    for module in (remotion_node, video_edit):
        monkeypatch.setattr(module, "render_job_manager", manager)
    monkeypatch.setattr(render_jobs, "OUTPUT_ROOT", tmp_path)
    monkeypatch.setattr(render_jobs, "create_run_dir", lambda name: tmp_path / name)
    monkeypatch.setattr(render_jobs, "seal_run_dir", lambda folder: None)
    source = tmp_path / "source.mp4"
    source.touch()
    entered = asyncio.Queue()
    finish = asyncio.Event()
    active = peak = 0

    async def worker(name):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        try:
            entered.put_nowait(name)
            await finish.wait()
            if name == "graph animation":
                raise RuntimeError("failed")
            return tmp_path / "finished.mp4"
        finally:
            active -= 1

    async def probe(path):
        return ProbeResult(2, 24, False)

    monkeypatch.setattr(video_edit, "ffprobe_video", probe)
    monkeypatch.setattr(video_edit, "render_video_edit_file", lambda *args, **kw: worker("graph edit"))
    monkeypatch.setattr(remotion_node, "render_remotion_manifest", lambda *args, **kw: worker("graph animation"))
    editor = manager.start("remotion", lambda progress: worker("editor"))
    assert await asyncio.wait_for(entered.get(), 2) == "editor"
    animation = asyncio.create_task(remotion_node.handle_remotion_node(
        GraphNode(id="animation", definitionId="remotion", params={}), {}, {}))
    assert await asyncio.wait_for(entered.get(), 2) == "graph animation"
    edit = asyncio.create_task(video_edit.handle_video_edit(
        GraphNode(id="edit", definitionId="video-edit", params={"clips": [{"sourceIn": 0, "sourceOut": 1}]}),
        {"video_in": PortValueDict(type="Video", value=str(source))}, {}))
    await asyncio.sleep(0)
    assert entered.empty()
    manager.cancel(editor.id)
    await editor.task
    assert await asyncio.wait_for(entered.get(), 2) == "graph edit"
    finish.set()
    with pytest.raises(RuntimeError, match="failed"):
        await animation
    await edit
    async with asyncio.timeout(2), manager.slot(), manager.slot():
        assert active == 0 and peak == 2
