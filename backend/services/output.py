from __future__ import annotations

import base64
import binascii
import errno
import hashlib
import ipaddress
import json
import logging
import mimetypes
import os
import re
import shutil
import socket
import threading
from contextvars import ContextVar
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote, unquote_to_bytes, urlsplit
from uuid import uuid4

from services.ffmpeg import ffprobe_video
from services.settings import load_settings
from services.file_access import require_allowed_path
from services.media_types import MEDIA_EXTENSIONS
from services.public_url import DeliveryAuth, download_public_media

logger = logging.getLogger(__name__)

# Ensure video/3D mime types are registered (mimetypes may lack these on some
# platforms; FileResponse and inline <video> need the right content-type).
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("model/gltf-binary", ".glb")
# SPZ does not yet have an IANA-registered media type.  macOS otherwise maps
# the extension to text/plain, which invites proxies and download clients to
# reinterpret a binary Gaussian-splat payload.  Keep it explicitly opaque.
mimetypes.add_type("application/octet-stream", ".spz")

# Project-local output dir by default; override via NEBULA_OUTPUT_ROOT so the
# test suite can sandbox to a tmp dir (pytest conftest sets this) and ops can
# point a prod deploy at persistent storage without editing source.
DEFAULT_OUTPUT_ROOT = Path(__file__).resolve().parent.parent.parent / "output"


def validate_output_root(value: str | None) -> Path:
    """Check a setting without creating its folder. Relative paths use the repository root."""
    if value is not None and not isinstance(value, str):
        raise ValueError("Expected a folder name")
    path = Path(value).expanduser() if value and value.strip() else DEFAULT_OUTPUT_ROOT
    if not path.is_absolute():
        path = DEFAULT_OUTPUT_ROOT.parent / path
    path = require_allowed_path(path)
    if path.exists() and not path.is_dir():
        raise NotADirectoryError("The output folder must be a directory")
    return path


def _resolve_output_root() -> Path:
    """Try the environment or saved setting first. Recover from an obsolete setting
    without writing to the disallowed folder or silently editing the person's settings.
    """
    chosen = os.environ.get("NEBULA_OUTPUT_ROOT", "")
    if not chosen.strip():
        try:
            chosen = load_settings().get("outputPath")
        except Exception:
            chosen = None
    try:
        candidate = validate_output_root(chosen)
        candidate.mkdir(parents=True, exist_ok=True)
        return candidate
    except (OSError, ValueError, RuntimeError):
        logger.warning("Cannot use the selected output folder. Trying the default folder. "
                       "Choose a different output folder in Settings.")
    # The fallback is subject to exactly the same restrictions, including
    # when an installation places its default output directory under state.
    fallback = validate_output_root(None)
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


OUTPUT_ROOT = _resolve_output_root()


# The execution engine binds this once for the lifetime of a graph run. Async
# child tasks inherit ContextVars, so every existing handler can continue to
# call get_run_dir() without allocating a second directory after a clock tick.
execution_run_dir: ContextVar[Path | None] = ContextVar(
    "execution_run_dir",
    default=None,
)


# Run folders Nebula may still be writing into (services/input_sizes.py): a
# handler's clip grows while ffmpeg or a download writes it, so a price
# measured from it then would be smaller than what the provider is sent. A
# folder joins when it is made and leaves when its writer says it's done
# (seal_run_dir: the engine at a run's end, a render job, the edit preview).
# One that is never sealed stays unmeasured, which is the safe side: its
# node needs a proposal. Process-local: a restart ends every writer. A single
# file joins too while link_new copies it in at its final name on a volume
# with no hard links.
_LIVE_RUN_DIRS: set[str] = set()
_LIVE_RUN_DIRS_LOCK = threading.Lock()


def create_run_dir(run_id: str | None = None) -> Path:
    """Create a collision-proof output directory for one execution run.

    It counts as being written until ``seal_run_dir`` (see _LIVE_RUN_DIRS)."""
    require_allowed_path(OUTPUT_ROOT)
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H-%M-%S_%f")
    safe_run_id = re.sub(r"[^A-Za-z0-9_-]+", "-", str(run_id or "run")).strip("-")
    safe_run_id = (safe_run_id or "run")[:32]
    for _attempt in range(10):
        run_dir = OUTPUT_ROOT / f"{timestamp}-{safe_run_id}-{uuid4().hex[:8]}"
        try:
            with _LIVE_RUN_DIRS_LOCK:
                run_dir.mkdir(parents=True, exist_ok=False)
                _LIVE_RUN_DIRS.add(str(run_dir.resolve()))
            return run_dir
        except FileExistsError:
            continue
    raise RuntimeError("could not allocate a unique output directory")


def seal_run_dir(run_dir: Path | str | None) -> None:
    """Say a run folder's writer is done: its files can be measured now."""
    if run_dir is None:
        return
    with _LIVE_RUN_DIRS_LOCK:
        _LIVE_RUN_DIRS.discard(str(Path(run_dir).resolve()))


def is_being_written(path: Path | str) -> bool:
    """True when ``path`` is inside a run folder Nebula may still be writing."""
    resolved = Path(path).resolve()
    with _LIVE_RUN_DIRS_LOCK:
        live = list(_LIVE_RUN_DIRS)
    return any(resolved == Path(folder) or resolved.is_relative_to(folder) for folder in live)


# os.link's errors on a volume that has no hard links (exFAT, FAT, many SMB
# shares: EPERM/ENOTSUP), across volumes (EXDEV) or past a link count (EMLINK).
_NO_HARD_LINK = frozenset({errno.EPERM, errno.ENOTSUP, errno.EOPNOTSUPP, errno.EXDEV, errno.EMLINK})


def link_new(source: Path | str, target: Path | str) -> None:
    """Put ``source``'s bytes at ``target``, a name nothing holds yet:
    FileExistsError when something does (it is left as it was).

    A hard link makes it appear whole at once. Where the volume has none
    (an external exFAT drive is common for video), the bytes are copied
    into a file created exclusively at ``target`` ("xb"), so an existing
    file is still never replaced; while that copy runs the name counts as
    being written (is_being_written), so no price is measured from it half
    copied. A failed copy removes what it wrote."""
    target = Path(target)
    try:
        os.link(source, target)
        return
    except FileExistsError:
        raise
    except OSError as exc:
        if exc.errno not in _NO_HARD_LINK:
            raise
    live = str(target.resolve())
    with _LIVE_RUN_DIRS_LOCK:
        _LIVE_RUN_DIRS.add(live)
    try:
        with open(target, "xb") as out:
            try:
                with open(source, "rb") as inp:
                    shutil.copyfileobj(inp, out)
                out.flush()
                os.fsync(out.fileno())
            except BaseException:
                out.close()
                target.unlink(missing_ok=True)
                raise
    finally:
        with _LIVE_RUN_DIRS_LOCK:
            _LIVE_RUN_DIRS.discard(live)


def write_new_file(path: Path | str, data: bytes) -> bool:
    """Write ``data`` to a new file at ``path`` that appears whole, never
    half-written, and never replaces a file already there.

    The bytes go to a dot-named temporary file in the same folder first,
    then a hard link puts it at ``path`` (which fails if something is
    there) and the temporary name goes. Returns False when ``path`` already
    existed (it is left as it was). A content-addressed caller (an upload's
    sha256 name) treats False as "already stored". On a volume with no
    hard links it is copied in exclusively instead (link_new)."""
    target = Path(path)
    temporary = target.with_name(f".{target.name}.{uuid4().hex}.part")
    with temporary.open("xb") as handle:
        handle.write(data)
    try:
        link_new(temporary, target)
    except FileExistsError:
        return False
    finally:
        temporary.unlink(missing_ok=True)
    return True


def get_run_dir() -> Path:
    """Return the bound graph-run directory or allocate a standalone one."""
    bound = execution_run_dir.get()
    return require_allowed_path(bound) if bound is not None else create_run_dir()


# ---------------------------------------------------------------------------
# F-31: media byte validation
# ---------------------------------------------------------------------------
#
# Every file-writing helper below validates the bytes it just wrote before
# returning, so a served ".png" is never actually a JPEG (or worse). Images
# and GLB meshes are identified by magic bytes; video containers are confirmed
# with ffprobe. Mismatches are corrected by renaming within the same
# directory; unknown content is left untouched (never misclassified); invalid
# video is rejected by raising.

_HEADER_READ_BYTES = 12  # enough for RIFF....WEBP and every other signature

# Extensions treated as interchangeable with each detected content type.
_EXTENSION_EQUIVALENTS: dict[str, set[str]] = {
    "jpg": {"jpg", "jpeg"},
    "png": {"png"},
    "webp": {"webp"},
    "gif": {"gif"},
    "glb": {"glb"},
}

# Extensions whose content is verified with ffprobe_video() instead of magic
# bytes (video containers carry their signature at a variable offset).
_VIDEO_EXTENSIONS = {"mp4", "webm", "mov", "m4v", "mkv", "avi"}


def _detect_media_extension(header: bytes) -> str | None:
    """Map magic bytes to a canonical extension, or None if unrecognized.

    Covers JPEG (FF D8), PNG (89 50 4E 47), WebP (RIFF....WEBP),
    GIF (47 49 46 38), and GLB meshes (67 6C 54 46 / "glTF").
    """
    if header[:2] == b"\xff\xd8":
        return "jpg"
    if header[:4] == b"\x89PNG":
        return "png"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "webp"
    if header[:4] == b"GIF8":
        return "gif"
    if header[:4] == b"glTF":
        return "glb"
    return None


def _validate_magic_bytes(path: Path) -> Path:
    """Validate *path* against known magic-byte signatures; rename on mismatch.

    Synchronous core shared by every write path. Returns the final path —
    renamed (same directory, warning logged) when the extension disagrees with
    the detected content, unchanged when content matches, is unknown, or has a
    video extension (those are adjudicated by ffprobe, not magic bytes).
    Never renames unrecognized content.
    """
    try:
        with path.open("rb") as fh:
            header = fh.read(_HEADER_READ_BYTES)
    except OSError as exc:
        logger.warning("[output] could not read %s for validation: %s", path, exc)
        return path

    detected = _detect_media_extension(header)
    suffix = path.suffix.lstrip(".").lower()

    if detected is None:
        if suffix not in _VIDEO_EXTENSIONS:
            logger.warning(
                "[output] %s: bytes match no known media signature; "
                "leaving extension unchanged",
                path.name,
            )
        return path

    if suffix in _EXTENSION_EQUIVALENTS[detected]:
        return path

    # with_suffix keeps the file in the same directory; the replacement
    # extension comes from our fixed detected set, never from caller input.
    new_path = path.with_suffix(f".{detected}")
    logger.warning(
        "[output] extension mismatch: %s contains %s bytes; renamed to %s",
        path.name,
        detected,
        new_path.name,
    )
    path.rename(new_path)
    return new_path


async def _validate_and_correct_extension(path: Path) -> Path:
    """Validate a freshly written media file; correct or reject as needed.

    - Images (JPEG/PNG/WebP/GIF) and GLB meshes: magic-byte check; a
      mismatched extension is corrected by renaming within the same directory
      and a warning is logged.
    - Video extensions: ffprobe_video() must confirm a video stream exists.
      Probe failure or a missing video stream raises RuntimeError — the
      output is rejected rather than served as valid (no false success).
    - Bytes matching no known signature are left untouched (never
      misclassified, nothing fabricated).

    Returns the final path (renamed when a correction was applied).
    """
    path = _validate_magic_bytes(path)
    if path.suffix.lstrip(".").lower() in _VIDEO_EXTENSIONS:
        try:
            await ffprobe_video(path)
        except Exception as exc:
            raise RuntimeError(
                f"output video failed validation ({path.name}): {exc}"
            ) from exc
    return path


def output_node_stem(node_id: str) -> str:
    """Keep ordinary IDs readable, disambiguate sanitized or shortened ones."""
    if re.fullmatch(r"[A-Za-z0-9_-]{1,120}", node_id):
        return node_id
    stem = re.sub(r"[^A-Za-z0-9_-]+", "-", node_id).strip("-")[:96] or "node"
    return f"{stem}-{hashlib.sha256(node_id.encode()).hexdigest()[:16]}"


def run_output_path(run_dir: Path, name: str, extension: str) -> Path:
    """Output names are single filenames, with no aliases to other targets."""
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,220}", name) or not re.fullmatch(r"[A-Za-z0-9]{1,16}", extension):
        raise ValueError("Invalid output filename")
    path = run_dir / f"{name}.{extension}"
    if path.is_symlink():
        raise ValueError("Output filenames cannot be symbolic links")
    candidate = require_allowed_path(path)
    candidate.resolve().relative_to(run_dir.resolve())
    return candidate


MAX_DATA_URI_HEADER_BYTES = 1024


def _inline_too_large(media_type: str, max_bytes: int) -> ValueError:
    return ValueError(f"{media_type} inline media exceeds the {max_bytes}-byte limit")


def _base64_encoded_limit(max_bytes: int) -> int:
    return 4 * ((max_bytes + 2) // 3)


def _decode_base64_bounded(
    value: str, *, media_type: str, max_bytes: int, validate: bool = False,
) -> bytes:
    """Decode only after the encoded representation is known to fit."""
    if len(value) > _base64_encoded_limit(max_bytes):
        raise _inline_too_large(media_type, max_bytes)
    try:
        payload = base64.b64decode(value, validate=validate)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("malformed base64 media data") from exc
    if len(payload) > max_bytes:
        raise _inline_too_large(media_type, max_bytes)
    return payload


def _utf8_size_over(value: str, limit: int, *, start: int = 0) -> bool:
    """Check a percent-encoded payload's byte size without copying it."""
    size = 0
    for index in range(start, len(value)):
        character = value[index]
        codepoint = ord(character)
        size += 1 if codepoint < 0x80 else 2 if codepoint < 0x800 else 3 if codepoint < 0x10000 else 4
        if size > limit:
            return True
    return False


def _percent_decoded_size_over(value: str, limit: int, *, start: int) -> bool:
    """Bound unquote_to_bytes' result before it allocates decoded storage."""
    hexdigits = frozenset("0123456789abcdefABCDEF")
    size = 0
    index = start
    while index < len(value):
        character = value[index]
        if (
            character == "%"
            and index + 2 < len(value)
            and value[index + 1] in hexdigits
            and value[index + 2] in hexdigits
        ):
            size += 1
            index += 3
        else:
            codepoint = ord(character)
            size += 1 if codepoint < 0x80 else 2 if codepoint < 0x800 else 3 if codepoint < 0x10000 else 4
            index += 1
        if size > limit:
            return True
    return False


def save_base64_image(b64_data: str, run_dir: Path, extension: str = "png") -> Path:
    image_bytes = _decode_base64_bounded(
        b64_data, media_type="Image", max_bytes=MAX_DOWNLOAD_BYTES["Image"])
    file_path = run_output_path(run_dir, uuid4().hex[:12], extension)
    file_path.write_bytes(image_bytes)
    # Sync write path: magic-byte validation only (ffprobe is async and image
    # bytes never need it).
    return _validate_magic_bytes(file_path)


def save_base64_image_named(
    b64_data: str, run_dir: Path, name: str, extension: str = "png"
) -> Path:
    file_path = run_output_path(run_dir, name, extension)
    image_bytes = _decode_base64_bounded(
        b64_data, media_type="Image", max_bytes=MAX_DOWNLOAD_BYTES["Image"])
    file_path.write_bytes(image_bytes)
    return _validate_magic_bytes(file_path)


# Download budgets in bytes. Large clips and meshes stream to disk.
MAX_DOWNLOAD_BYTES = {
    "Image": 100_000_000, "Video": 2_000_000_000, "Audio": 500_000_000,
    "Mesh": 500_000_000, "SVG": 20_000_000,
}


async def download_run_media(
    url: str, media_type: str, run_dir: Path, *, name: str | None = None, extension: str | None = None,
    auth: DeliveryAuth | None = None, max_bytes: int | None = None,
) -> Path:
    """Publish a complete provider asset only after the bounded stream closes."""
    limit = MAX_DOWNLOAD_BYTES[media_type]
    if max_bytes is not None:
        limit = min(limit, max_bytes)
    temp = run_output_path(run_dir, uuid4().hex, "part")
    try:
        with temp.open("xb") as stream:
            mime = await download_public_media(url, stream, max_bytes=limit, auth=auth)
            if not stream.tell():
                raise RuntimeError("provider returned an empty media artifact")
        suffix = extension or _media_extension(media_type, mime, url)
        if suffix not in MEDIA_EXTENSIONS[media_type]:
            raise ValueError("Invalid output media extension")
        target = run_output_path(run_dir, name or uuid4().hex[:12], suffix)
        temp.replace(target)
    finally:
        temp.unlink(missing_ok=True)
    if media_type in {"Image", "Video", "Mesh"}:
        try:
            return await _validate_and_correct_extension(target)
        except BaseException:
            target.unlink(missing_ok=True)
            raise
    return target


async def save_video_from_url(url: str, run_dir: Path, extension: str = "mp4") -> Path:
    return await download_run_media(url, "Video", run_dir, extension=extension)


async def save_mesh_from_url(url: str, run_dir: Path, extension: str = "glb") -> Path:
    return await download_run_media(url, "Mesh", run_dir, extension=extension)


# The one extension table (services/media_types.py): a Replicate port is typed
# from it before a run, and a saved file's extension is picked from it here.
_MEDIA_EXTENSIONS: dict[str, set[str]] = MEDIA_EXTENSIONS

_CONTENT_TYPE_EXTENSIONS: dict[str, str] = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/flac": "flac",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/aac": "aac",
    "model/gltf-binary": "glb",
    "model/gltf+json": "gltf",
}

_DEFAULT_MEDIA_EXTENSION: dict[str, str] = {
    "Image": "png",
    "Video": "mp4",
    "Audio": "mp3",
    "Mesh": "glb",
    "SVG": "svg",
}


def _media_extension(media_type: str, content_type: str, source: str) -> str:
    """Choose an allowlisted extension from response metadata or URL path."""
    allowed = _MEDIA_EXTENSIONS[media_type]
    mime = content_type.split(";", 1)[0].strip().lower()
    from_mime = _CONTENT_TYPE_EXTENSIONS.get(mime)
    if from_mime in allowed:
        return from_mime
    suffix = Path(urlsplit(source).path).suffix.lstrip(".").lower()
    if suffix in allowed:
        return suffix
    return _DEFAULT_MEDIA_EXTENSION[media_type]


async def materialize_media_value(value: str, media_type: str, run_dir: Path) -> Path:
    """Persist one remote/data media value inside the current execution directory.

    Provider CDN URLs are often signed and expire. A successful Nebula output must
    therefore point at bytes owned by the run, not at the provider's temporary URL.
    Only the fixed media-type extension allowlists above can influence filenames.
    """
    if media_type not in _MEDIA_EXTENSIONS:
        raise ValueError(f"unsupported media output type: {media_type}")

    content_type = ""
    if value.startswith(("http://", "https://")):
        return await download_run_media(value, media_type, run_dir)
    elif value.startswith("data:"):
        comma = value.find(",", 0, MAX_DATA_URI_HEADER_BYTES + 1)
        if comma < 0:
            raise ValueError("malformed media data URI")
        header = value[:comma]
        content_type = header[5:].split(";", 1)[0]
        limit = MAX_DOWNLOAD_BYTES[media_type]
        if ";base64" in header.lower():
            if len(value) - comma - 1 > _base64_encoded_limit(limit):
                raise _inline_too_large(media_type, limit)
            body = value[comma + 1:]
            payload = _decode_base64_bounded(
                body, media_type=media_type, max_bytes=limit, validate=True)
        else:
            if (
                _utf8_size_over(value, 3 * limit, start=comma + 1)
                or _percent_decoded_size_over(value, limit, start=comma + 1)
            ):
                raise _inline_too_large(media_type, limit)
            body = value[comma + 1:]
            payload = unquote_to_bytes(body)
            if len(payload) > limit:
                raise _inline_too_large(media_type, limit)
    else:
        return require_allowed_path(value)

    return await write_media_bytes(payload, content_type, media_type, run_dir, value)


async def write_media_bytes(payload: bytes, content_type: str, media_type: str, run_dir: Path, source: str = "") -> Path:
    """Write already-fetched media into the run directory. The extension comes
    only from the media type's allowlist, never from the provider's filename."""
    if media_type not in _MEDIA_EXTENSIONS:
        raise ValueError(f"unsupported media output type: {media_type}")
    if not payload:
        raise RuntimeError("provider returned an empty media artifact")
    if len(payload) > MAX_DOWNLOAD_BYTES[media_type]:
        raise _inline_too_large(media_type, MAX_DOWNLOAD_BYTES[media_type])

    extension = _media_extension(media_type, content_type, source)
    path = require_allowed_path(Path(run_dir) / f"{uuid4().hex[:12]}.{extension}")
    path.write_bytes(payload)

    if media_type in {"Image", "Video", "Mesh"}:
        return await _validate_and_correct_extension(path)
    return path


def resolve_output_ref(value: str) -> str:
    """Map a served '/api/outputs/<rel>' URL back to its absolute on-disk path.

    Local paths, http(s) URLs, and data: URIs pass through unchanged. Refuses
    (returns unchanged) any path that escapes OUTPUT_ROOT.
    """
    if not isinstance(value, str) or not value.startswith("/api/outputs/"):
        return value
    try:
        # Reuse canonical decoding and segment/containment checks. The served
        # reference escapes filenames (spaces, unicode and literal percent),
        # so treating its URL path as a filesystem path loses valid artwork.
        canonical = portable_output_ref(value)
        rel = unquote(canonical[len("/api/outputs/"):], errors="strict")
        candidate = (OUTPUT_ROOT / rel).resolve()
    except (ValueError, OSError, RuntimeError):
        return value  # malformed or escaping reference — refuse
    return str(candidate)


def _is_this_machine(host: str) -> bool:
    """A URL host that only ever means this machine.

    Covers every spelling a browser or the desktop shell may hand over:
    localhost (with a trailing dot or as a *.localhost name), the whole
    127.0.0.0/8 range, ::1, an IPv4-mapped loopback (::ffff:127.0.0.1) and
    the unspecified 0.0.0.0 / :: that browsers send to this machine. Short
    and numeric IPv4 forms (127.1, 2130706433) are read the way browsers do.
    """
    host = host.lower().rstrip(".")
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        if not host or not re.fullmatch(r"[0-9a-fx.]+", host):
            return False
        try:
            address = ipaddress.IPv4Address(socket.inet_aton(host))
        except OSError:
            return False
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        address = address.ipv4_mapped
    return address.is_loopback or address.is_unspecified


def is_local_output_url(value: str) -> bool:
    """An http(s) URL to this machine's own /api/outputs route."""
    try:
        parts = urlsplit(value)
        host = parts.hostname or ""
    except ValueError:
        return False
    return (parts.scheme in {"http", "https"} and _is_this_machine(host)
            and parts.path.startswith("/api/outputs/"))


def local_media_ref(value: str) -> str:
    """Turn a reference to one of Nebula's own outputs into its file path.

    Node outputs reach the next node in two spellings: an absolute path
    (most handlers) or a served ``/api/outputs/<rel>`` reference (Jev Box,
    the QC nodes, chat uploads, saved projects). A loopback URL to that
    route (``http://127.0.0.1:8000/api/outputs/...``) is the same file.
    Handlers that open their input as a file only understand the first, so
    this maps the other two to it. Its query and fragment are ignored: they
    don't change which file is served.

    Raises ValueError for a reference that escapes OUTPUT_ROOT, and runs the
    result through the allowed-path policy. Anything else (absolute paths,
    other URLs, data: URIs, text) comes back unchanged.
    """
    if not isinstance(value, str):
        return value
    ref = urlsplit(value).path if is_local_output_url(value) else value
    if not ref.startswith("/api/outputs/"):
        return value
    resolved = resolve_output_ref(ref)
    if resolved == ref:
        raise ValueError("A media reference escapes Nebula's output directory, so it wasn't read")
    return str(require_allowed_path(resolved))


def portable_output_ref(value: str, *, require_file: bool = False) -> str:
    """Canonicalize a contained output path to a strict portable asset URI.

    In-flight graph edges carry absolute paths, while persisted graphs carry
    ``/api/outputs/...`` URLs. Spatial contracts need one representation that
    works in either phase. This helper accepts only those two local forms and
    rejects provider/data URLs, signed query strings, traversal, and paths
    outside the configured output root.
    """

    if not isinstance(value, str) or not value or value != value.strip():
        raise ValueError("output reference must be a trimmed non-empty string")
    if any(ord(character) < 32 or ord(character) == 127 for character in value):
        raise ValueError("output reference contains control characters")
    if "\\" in value:
        raise ValueError("output reference cannot contain backslashes")

    if value.startswith("/api/outputs/"):
        parsed = urlsplit(value)
        if parsed.scheme or parsed.netloc or parsed.query or parsed.fragment:
            raise ValueError("output reference cannot contain a scheme, authority, query, or fragment")
        if re.search(r"%(?![0-9a-fA-F]{2})", parsed.path):
            raise ValueError("output reference contains malformed URL encoding")
        try:
            decoded_path = unquote(parsed.path, errors="strict")
        except (UnicodeDecodeError, ValueError) as exc:
            raise ValueError("output reference contains malformed URL encoding") from exc
        rel_text = decoded_path.removeprefix("/api/outputs/")
        if not rel_text:
            raise ValueError("output reference must identify a file under /api/outputs")
        raw_segments = parsed.path.removeprefix("/api/outputs/").split("/")
        decoded_segments = [unquote(segment) for segment in raw_segments]
        if any(
            not segment
            or segment in {".", ".."}
            or any(character in segment for character in ("/", "\\", "?", "#"))
            or any(ord(character) < 32 or ord(character) == 127 for character in segment)
            for segment in decoded_segments
        ):
            raise ValueError("output reference contains an unsafe encoded path segment")
        candidate = (OUTPUT_ROOT / rel_text).resolve()
    else:
        candidate_path = Path(value).expanduser()
        if not candidate_path.is_absolute():
            raise ValueError("output reference must be an absolute path or /api/outputs URL")
        candidate = candidate_path.resolve()

    output_root = OUTPUT_ROOT.resolve()
    try:
        relative = candidate.relative_to(output_root)
    except ValueError as exc:
        raise ValueError("output reference must stay inside the configured output root") from exc
    if not relative.parts or any(part in {"", ".", ".."} for part in relative.parts):
        raise ValueError("output reference contains an empty or traversing path segment")
    if require_file and not candidate.is_file():
        raise ValueError("output reference does not identify an available local file")
    return "/api/outputs/" + quote(relative.as_posix(), safe="/-._~")


def image_to_data_uri(file_path: Path, *, max_bytes: int | None = None) -> str:
    """A local image as a data URI, after the file policy and a size cap
    (the caller's provider limit, else services.image_input's default bound)."""
    from services.image_input import DEFAULT_MAX_IMAGE_BYTES
    from services.media_input import read_local_media

    file_path, image_bytes = read_local_media(
        file_path, label="Image input", max_bytes=max_bytes or DEFAULT_MAX_IMAGE_BYTES)
    b64 = base64.b64encode(image_bytes).decode("ascii")
    suffix = file_path.suffix.lstrip(".").lower()
    mime_map = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}
    mime = mime_map.get(suffix, "image/png")
    return f"data:{mime};base64,{b64}"


# ---------------------------------------------------------------------------
# F-21: per-execution metadata manifest
# ---------------------------------------------------------------------------
#
# Every completed graph run writes one manifest.json into its run directory:
# run-level metadata (run_id, started_at, completed_at) plus one record per
# generated file (node_id, node_type, model, endpoint, prompt, params,
# output_path, timestamp). output_path values are ALWAYS relative to the
# manifest's directory — manifests (and the /meta endpoint built on them)
# never expose absolute host paths.

MANIFEST_FILENAME = "manifest.json"

_MANIFEST_SECRET_KEY_PARTS = (
    "api_key",
    "apikey",
    "authorization",
    "credential",
    "password",
    "secret",
)
_MANIFEST_MAX_DEPTH = 8
_MANIFEST_MAX_ITEMS = 100
_MANIFEST_MAX_STRING = 8192


def _looks_like_embedded_data(value: str) -> bool:
    lowered = value.lstrip().lower()
    if lowered.startswith(("data:", "blob:")):
        return True
    # Long compact base64 values sometimes arrive without a data: prefix.
    if len(value) < 512 or any(ch.isspace() for ch in value):
        return False
    return re.fullmatch(r"[A-Za-z0-9+/=_-]+", value) is not None


def _is_manifest_secret_key(key: str) -> bool:
    lowered = key.lower()
    if any(part in lowered for part in _MANIFEST_SECRET_KEY_PARTS):
        return True
    compact = re.sub(r"[^a-z0-9]", "", lowered)
    return compact in {
        "token",
        "apitoken",
        "accesstoken",
        "authtoken",
        "bearertoken",
        "refreshtoken",
    }


def sanitize_manifest_params(params: Any, *, _depth: int = 0) -> Any:
    """Return bounded, JSON-safe provenance without secrets or binary data."""
    if _depth >= _MANIFEST_MAX_DEPTH:
        return "[truncated: depth]"
    if params is None or isinstance(params, (bool, int, float)):
        return params
    if isinstance(params, str):
        if _looks_like_embedded_data(params):
            return "[redacted: embedded data]"
        if len(params) > _MANIFEST_MAX_STRING:
            return params[:_MANIFEST_MAX_STRING] + "...[truncated]"
        return params
    if isinstance(params, bytes):
        return "[redacted: binary data]"
    if isinstance(params, dict):
        sanitized: dict[str, Any] = {}
        for index, (raw_key, value) in enumerate(params.items()):
            if index >= _MANIFEST_MAX_ITEMS:
                sanitized["__truncated__"] = f"{len(params) - _MANIFEST_MAX_ITEMS} fields omitted"
                break
            key = str(raw_key)
            if key.startswith("_"):
                continue
            if _is_manifest_secret_key(key):
                sanitized[key] = "[redacted: secret]"
                continue
            sanitized[key] = sanitize_manifest_params(value, _depth=_depth + 1)
        return sanitized
    if isinstance(params, (list, tuple, set)):
        values = list(params)
        sanitized = [
            sanitize_manifest_params(value, _depth=_depth + 1)
            for value in values[:_MANIFEST_MAX_ITEMS]
        ]
        if len(values) > _MANIFEST_MAX_ITEMS:
            sanitized.append(f"[truncated: {len(values) - _MANIFEST_MAX_ITEMS} items]")
        return sanitized
    return sanitize_manifest_params(str(params), _depth=_depth + 1)


class ManifestError(Exception):
    """A manifest.json exists but is malformed (bad JSON or wrong shape)."""


def _iso8601(value: datetime | str) -> str:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return str(value)


def _relative_output_path(value: Any, output_dir: Path) -> str:
    """Coerce a stored output_path to a relative POSIX path.

    Absolute paths inside *output_dir* are relativized; absolute paths outside
    it collapse to the bare file name. Whatever the caller hands us, the
    manifest never embeds an absolute host path.
    """
    raw = str(value)
    candidate = Path(raw)
    if candidate.is_absolute():
        try:
            return candidate.resolve().relative_to(output_dir.resolve()).as_posix()
        except (ValueError, OSError):
            return candidate.name
    return raw.replace(os.sep, "/")


def write_manifest(
    run_id: str,
    started_at: datetime | str,
    completed_at: datetime | str,
    outputs: list[dict[str, Any]],
    output_dir: Path,
) -> Path:
    """Write manifest.json for one execution run into *output_dir*.

    *started_at*/*completed_at* accept datetimes or ISO-8601 strings. Each
    record in *outputs* should carry node_id, node_type, model, endpoint,
    prompt, params, output_path, and timestamp; output_path is normalized to
    a relative path as a safety net. Returns the manifest path. Raises on
    write failure — callers (the engine) catch so a failed manifest never
    affects generated outputs.
    """
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    records: list[dict[str, Any]] = []
    for record in outputs:
        if not isinstance(record, dict):
            continue
        rec = dict(record)
        rec["params"] = sanitize_manifest_params(rec.get("params", {}))
        rec["prompt"] = sanitize_manifest_params(rec.get("prompt"))
        rec["output_path"] = _relative_output_path(rec.get("output_path", ""), output_dir)
        records.append(rec)

    manifest = {
        "run_id": str(run_id),
        "started_at": _iso8601(started_at),
        "completed_at": _iso8601(completed_at),
        "outputs": records,
    }
    manifest_path = output_dir / MANIFEST_FILENAME
    # ensure_ascii=False keeps prompts/params readable UTF-8; default=str
    # keeps exotic param values (datetime, Path, bytes) from breaking the write.
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2, default=str) + "\n",
        encoding="utf-8",
    )
    return manifest_path


def read_manifest(run_dir: Path) -> dict[str, Any]:
    """Load manifest.json from *run_dir*.

    Raises FileNotFoundError when no manifest exists, ManifestError when it
    exists but is malformed (unparseable JSON or wrong top-level shape).
    """
    manifest_path = Path(run_dir) / MANIFEST_FILENAME
    if not manifest_path.is_file():
        raise FileNotFoundError(f"no manifest in {run_dir}")
    try:
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ManifestError(f"malformed manifest: {exc}") from exc
    if not isinstance(data, dict) or not isinstance(data.get("outputs"), list):
        raise ManifestError("malformed manifest: missing run fields or outputs list")
    return data


_COMMONS_MANIFEST_LOCK = threading.Lock()


def append_commons_borrowing(run_dir: Path, record: dict[str, Any]) -> bool:
    """Record a commons borrowing in a run's manifest (smart-moodboard spec §7.4).

    Returns False when the run has no readable manifest; the borrowing row
    still exists in the commons, so nothing is lost."""
    # Borrow routes run in worker threads; the lock keeps two borrows into one
    # run from racing their read-modify-write (and their shared tmp file).
    with _COMMONS_MANIFEST_LOCK:
        try:
            manifest = read_manifest(run_dir)
        except (FileNotFoundError, ManifestError):
            return False
        manifest.setdefault("commons_borrowings", []).append(record)
        path = Path(run_dir) / MANIFEST_FILENAME
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(manifest, ensure_ascii=False, indent=2, default=str) + "\n", encoding="utf-8")
        tmp.replace(path)
        return True

def find_output_record(
    manifest: dict[str, Any], file_path: Path, run_dir: Path
) -> dict[str, Any] | None:
    """Return the manifest record for *file_path*, or None when unlisted.

    Matches on output_path relative to *run_dir* (the manifest's directory),
    so a record can never claim a file outside its own run.
    """
    try:
        rel = Path(file_path).resolve().relative_to(Path(run_dir).resolve()).as_posix()
    except (ValueError, OSError):
        return None
    for record in manifest.get("outputs", []):
        if isinstance(record, dict) and record.get("output_path") == rel:
            return record
    return None
