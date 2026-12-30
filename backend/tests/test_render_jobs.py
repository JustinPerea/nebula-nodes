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
