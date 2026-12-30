"""Server-side Remotion renderer backed by the repository's React composition."""

from __future__ import annotations

import asyncio
import json
import os
import signal
from contextlib import suppress
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, Callable
from uuid import uuid4

from services.child_env import scrubbed_env
from services.output import get_run_dir
from services.remotion_media import stage_render_media
from execution.person_line import as_person_line, with_person_line, with_provider_line
from services.file_access import require_allowed_path


_REPO_ROOT = Path(__file__).resolve().parent.parent.parent
_RENDER_SCRIPT = _REPO_ROOT / "frontend" / "scripts" / "render-remotion.mjs"
_spawn_subprocess = getattr(asyncio, "create_subprocess_exec")


RENDER_TIMEOUT_SECONDS = 30 * 60
TERMINATION_GRACE_SECONDS = 5.0
ERROR_BYTES = 2048
# The worker escapes control characters as up to six ASCII bytes each.
MAX_EVENT_BYTES = 16 * 1024
_RETRY = "Couldn’t export the composition. Check each layer’s media and try again."


async def _drain(stream: asyncio.StreamReader, *, keep: int = 0) -> bytes:
    tail = bytearray()
    while chunk := await stream.read(8192):
        if keep:
            tail.extend(chunk)
            del tail[:-keep]
    return bytes(tail)


async def _stop_worker(proc: asyncio.subprocess.Process) -> None:
    if proc.returncode is not None:
        return
    # Start the worker in its own process group. Give Remotion's cancel handler
    # time to close its browser and encoder before stopping the whole group.
    assert proc.stdout is not None
    discard = asyncio.create_task(_drain(proc.stdout))
    try:
        with suppress(ProcessLookupError):
            proc.terminate()
        try:
            await asyncio.wait_for(proc.wait(), timeout=TERMINATION_GRACE_SECONDS)
        except TimeoutError:
            with suppress(ProcessLookupError):
                if os.name == "posix":
                    os.killpg(proc.pid, signal.SIGKILL)
                else:
                    proc.kill()
            await proc.wait()
    finally:
        discard.cancel()
        await asyncio.gather(discard, return_exceptions=True)


async def _render(
    request_path: Path, output_path: Path, on_progress: Callable[[float], None] | None,
) -> None:
    try:
        proc = await _spawn_subprocess(
            "node", str(_RENDER_SCRIPT), str(request_path), str(output_path),
            cwd=str(_REPO_ROOT / "frontend"), limit=MAX_EVENT_BYTES,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
            start_new_session=os.name == "posix", env=scrubbed_env(),
        )
    except OSError:
        raise as_person_line(RuntimeError(
            "Couldn’t start the video exporter. Install Node.js 22 or newer, run setup again and restart Nebula."
        )) from None
    stderr_task = None
    try:
        assert proc.stdout is not None and proc.stderr is not None
        stderr_task = asyncio.create_task(_drain(proc.stderr, keep=ERROR_BYTES))
        worker_error = None
        while True:
            try:
                raw_line = await proc.stdout.readuntil()
            except asyncio.IncompleteReadError as exc:
                if not exc.partial:
                    break
                raw_line = exc.partial
            except asyncio.LimitOverrunError:
                raise with_provider_line(RuntimeError("Render worker message exceeded the size limit."), _RETRY) from None
            try:
                event = json.loads(raw_line.decode(errors="replace"))
            except (ValueError, RecursionError):
                continue
            if not isinstance(event, dict):
                continue
            if event.get("type") == "progress" and on_progress is not None:
                try:
                    progress = float(event.get("value", 0.0))
                except (TypeError, ValueError):
                    continue
                on_progress(max(0.0, min(progress, 1.0)))
            elif event.get("type") == "error":
                message = str(event.get("error") or "Remotion render failed").encode("utf-8", "replace")
                worker_error = message[-ERROR_BYTES:].decode("utf-8", "ignore")

        return_code = await proc.wait()
        tail = (await stderr_task).decode(errors="ignore").strip()
        if return_code != 0 or worker_error:
            detail = worker_error or tail or f"worker exited {return_code}"
            raise with_provider_line(RuntimeError(f"Remotion render failed: {detail}"), _RETRY)
        if not output_path.is_file() or output_path.stat().st_size == 0:
            raise with_person_line(RuntimeError("Remotion render completed without an output file"),
                                   "The export didn’t produce a video. Check the available disk space and try again.")
        if on_progress is not None:
            on_progress(1.0)
    except BaseException:
        await _stop_worker(proc)
        raise
    finally:
        if stderr_task is not None:
            stderr_task.cancel()
            await asyncio.gather(stderr_task, return_exceptions=True)


async def render_remotion_manifest(
    manifest: dict[str, Any],
    *,
    output_dir: Path | None = None,
    on_progress: Callable[[float], None] | None = None,
) -> Path:
    """Render one immutable manifest. Keep inputs and the bundle outside served outputs."""
    if not _RENDER_SCRIPT.is_file():
        raise with_person_line(RuntimeError(f"Remotion render worker not found: {_RENDER_SCRIPT}"),
                               "The video exporter is missing. Reinstall Nebula and try again.")

    destination_dir = require_allowed_path(output_dir or get_run_dir())
    output_path = destination_dir / f"{uuid4().hex[:12]}.mp4"
    success = False
    try:
        async with asyncio.timeout(RENDER_TIMEOUT_SECONDS):
            with TemporaryDirectory(prefix="nebula-render-") as scratch:
                media_dir = Path(scratch) / "media"
                media_dir.mkdir()
                prepared = await stage_render_media(manifest, media_dir)
                destination_dir.mkdir(parents=True, exist_ok=True)
                request_path = Path(scratch) / "request.json"
                request_path.write_text(json.dumps({
                    "manifest": prepared, "mediaDir": str(media_dir),
                }), encoding="utf-8")
                await _render(request_path, output_path, on_progress)
        success = True
        return output_path
    except TimeoutError:
        raise as_person_line(RuntimeError(
            "The export exceeded 30 minutes. Shorten the composition or use smaller media and try again.")) from None
    finally:
        if not success:
            output_path.unlink(missing_ok=True)
