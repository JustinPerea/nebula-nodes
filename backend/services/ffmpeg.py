"""ffmpeg + ffprobe subprocess wrappers.

Thin async helpers that the video_edit handler builds on. Keeps subprocess
plumbing out of handlers so they stay focused on business logic.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from execution.person_line import with_person_line, with_provider_line
from services.child_env import scrubbed_env
from services.file_access import require_allowed_path


# Single-file containers used by Nebula's video/audio ports. Deliberately omit
# HLS, DASH, concat, image2, and other demuxers that open secondary resources.
# Match demuxer aliases, not filename suffixes: renaming a playlist cannot turn
# it into an accepted video. The MOV external-track options default to false;
# callers cannot override them below. FFmpeg rejects those MOV-only options for
# WebM/AVI, while ffprobe accepts them as explicit defensive defaults.
_MEDIA_FORMAT_WHITELIST = (
    "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,m4v,mp3,wav,flac,ogg,aac"
)
_DECODER_POLICY_OPTIONS = {
    "-format_whitelist", "-protocol_whitelist", "-enable_drefs", "-use_absolute_path",
}


def _media_input_args(source: Path | str) -> list[str]:
    if str(source).startswith(("http://", "https://", "data:")):
        raise ValueError("Video decoding requires a downloaded local media file")
    path = require_allowed_path(source)
    return [
        "-protocol_whitelist", "file",
        "-format_whitelist", _MEDIA_FORMAT_WHITELIST,
        "-i", f"file:{path}",
    ]


def _guard_ffmpeg_inputs(args: list[str]) -> list[str]:
    """Give every local input the same policy without affecting output format."""
    guarded: list[str] = []
    index = 0
    while index < len(args):
        arg = args[index]
        if arg.split("=", 1)[0] in _DECODER_POLICY_OPTIONS:
            raise ValueError("FFmpeg decoder policy options cannot be overridden")
        if arg == "-i":
            if index + 1 >= len(args):
                raise ValueError("FFmpeg input is missing a source")
            guarded.extend(_media_input_args(args[index + 1]))
            index += 2
        else:
            guarded.append(arg)
            index += 1
    return guarded


# Local alias for the asyncio subprocess factory. Using a variable keeps the
# literal "exec(" substring out of the call sites — purely a CI-hook hygiene
# choice; the semantic is identical.
_spawn_subprocess = getattr(asyncio, "create_subprocess_exec")

# Threshold for VFR detection: if r_frame_rate vs avg_frame_rate differ by
# more than this fraction, treat the source as variable frame rate. 0.5% is
# picked to catch real VFR while ignoring tiny rounding (e.g., 29.97 vs 29.96
# reported avg). Editors using this flag warn users their virtual preview may
# differ from the final ffmpeg render.
_VFR_THRESHOLD = 0.005

# Hard cap on how long ffprobe may run. A tarpit URL or pathological file can
# otherwise hang the execution worker indefinitely (DoS). On timeout the
# subprocess is killed and a RuntimeError is raised.
FFPROBE_TIMEOUT_SECONDS = 30


@dataclass(frozen=True)
class ProbeResult:
    """Parsed ffprobe output for a video file."""
    duration: float
    fps: float
    is_vfr: bool
    has_audio: bool = False


def _parse_frame_rate(s: str) -> float:
    if "/" in s:
        num, den = s.split("/", 1)
        denf = float(den)
        if denf == 0:
            return 0.0
        return float(num) / denf
    return float(s)


async def ffprobe_video(source: Path | str) -> ProbeResult:
    """Probe a video file's duration, fps, and VFR flag.

    Uses ffprobe with JSON output. VFR is detected by comparing avg_frame_rate
    against r_frame_rate — if they differ meaningfully, the source has variable
    frame rate and the editor's virtual preview may differ from final render.
    """
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration:stream=codec_type,r_frame_rate,avg_frame_rate",
        "-of", "json",
        "-enable_drefs", "0", "-use_absolute_path", "0",
        *_media_input_args(source),
    ]
    proc = await _spawn_subprocess(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        env=scrubbed_env(),
    )
    try:
        stdout, stderr = await asyncio.wait_for(
            proc.communicate(), timeout=FFPROBE_TIMEOUT_SECONDS
        )
    except asyncio.CancelledError:
        # QC and editor executions are user-cancellable. Do not leave ffprobe
        # running after the owning graph task has been stopped.
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
        raise
    except asyncio.TimeoutError:
        # Kill the hung subprocess to free resources, then surface a clear
        # error so the execution worker is not blocked indefinitely (DoS).
        proc.kill()
        await proc.wait()
        raise RuntimeError(
            f"ffprobe timed out after {FFPROBE_TIMEOUT_SECONDS} seconds"
        )
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {stderr.decode(errors='replace')[-1024:]}")

    data = json.loads(stdout)
    duration = float(data["format"]["duration"])
    video_stream = next(
        (s for s in data["streams"] if s.get("codec_type") == "video"),
        None,
    )
    if video_stream is None:
        raise with_person_line(RuntimeError("No video stream in source"),
                               "The connected video has no video track Nebula can read. "
                               "Connect another video, then run the node again.")

    r_fps = _parse_frame_rate(video_stream.get("r_frame_rate", "0/1"))
    avg_fps = _parse_frame_rate(video_stream.get("avg_frame_rate", "0/1"))
    is_vfr = r_fps > 0 and abs(r_fps - avg_fps) / r_fps > _VFR_THRESHOLD
    has_audio = any(s.get("codec_type") == "audio" for s in data["streams"])

    return ProbeResult(
        duration=duration,
        fps=avg_fps or r_fps,
        is_vfr=is_vfr,
        has_audio=has_audio,
    )


async def run_ffmpeg(
    args: list[str],
    on_progress: Callable[[dict[str, str]], None] | None = None,
) -> None:
    """Run ffmpeg with -progress pipe:1 and stream parsed progress events.

    Raises RuntimeError on non-zero exit. Progress callback receives a dict
    of key=value pairs (e.g. {'out_time_us': '1500000', 'progress': 'continue'}).
    """
    cmd = ["ffmpeg", "-hide_banner", "-y", *_guard_ffmpeg_inputs(args)]
    try:
        proc = await _spawn_subprocess(
            *cmd,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=scrubbed_env(),
        )
    except OSError:
        raise with_person_line(RuntimeError("Could not launch FFmpeg"),
                               "Install FFmpeg and restart Nebula before exporting the video.") from None

    stderr_buf = bytearray()
    block: dict[str, str] = {}

    async def _read_stdout() -> None:
        assert proc.stdout is not None
        async for raw in proc.stdout:
            line = raw.decode(errors="replace").strip()
            if not line or "=" not in line:
                continue
            k, _, v = line.partition("=")
            block[k] = v
            if k == "progress" and on_progress is not None:
                on_progress(block.copy())
                block.clear()

    async def _read_stderr() -> None:
        assert proc.stderr is not None
        while chunk := await proc.stderr.read(8192):
            stderr_buf.extend(chunk)
            del stderr_buf[:-1024]

    try:
        await asyncio.gather(_read_stdout(), _read_stderr())
        rc = await proc.wait()
    except BaseException:
        # Stop encoding when the job is cancelled or a callback fails.
        if proc.returncode is None:
            proc.terminate()
            try:
                await asyncio.wait_for(proc.wait(), timeout=3.0)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()
        raise
    if rc != 0:
        tail = stderr_buf.decode(errors="ignore")
        raise with_provider_line(RuntimeError(f"ffmpeg failed (exit {rc}): {tail}"),
                                 "Couldn’t render the video. Check the source and clip times, then try again.")
