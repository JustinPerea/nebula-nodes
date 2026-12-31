"""Extract text from an uploaded document for the Document Input node.

PDF text via pypdf; plain-text formats read directly. Page-render-to-image is
intentionally out of scope (would need a heavier renderer). `classify_document`
is a pure helper for unit tests; `extract_text` does the filesystem read.
"""

from __future__ import annotations

import asyncio
import sys
from contextlib import suppress
from pathlib import Path

from execution.person_line import as_person_line, with_person_line
from services import pdf_worker
from services.child_env import scrubbed_env
from services.file_access import ProtectedPathError, require_allowed_path

PDF_EXTS = {".pdf"}
TEXT_EXTS = {".txt", ".md", ".markdown", ".csv", ".json", ".log", ".rst", ".tsv"}
MAX_DOCUMENT_BYTES = 20 * 1024 * 1024
MAX_PDF_PAGES = 200
MAX_PDF_CHARS = 2_000_000
PDF_TIMEOUT_SECONDS = 30
_PDF_WORKER = Path(__file__).with_name("pdf_worker.py")
_spawn_subprocess = getattr(asyncio, "create_subprocess_exec")


class UnsupportedDocumentError(ValueError):
    """The document type isn't supported for text extraction."""


def classify_document(ext: str) -> str:
    """Return 'pdf' | 'text' | 'unsupported' for a file extension. Pure."""
    e = (ext or "").lower()
    if e in PDF_EXTS:
        return "pdf"
    if e in TEXT_EXTS or e == "":
        return "text"
    return "unsupported"


async def _extract_pdf(data: bytes) -> str:
    """Keep parsing and page expansion in a process we can stop on a timeout or cancellation."""
    try:
        proc = await _spawn_subprocess(
            sys.executable, "-I", "-B", str(_PDF_WORKER),
            str(MAX_DOCUMENT_BYTES), str(MAX_PDF_PAGES), str(MAX_PDF_CHARS),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, env=scrubbed_env(),
        )
    except OSError:
        raise as_person_line(RuntimeError(
            "Couldn’t start the PDF reader. Run setup again and restart Nebula.")) from None

    transfer = asyncio.create_task(proc.communicate(data))
    try:
        async with asyncio.timeout(PDF_TIMEOUT_SECONDS):
            result, _ = await asyncio.shield(transfer)
    except TimeoutError:
        raise as_person_line(ValueError("Reading the PDF took too long. Upload a smaller section.")) from None
    finally:
        if proc.returncode is None:
            with suppress(ProcessLookupError):
                proc.kill()
            # Drain both pipes even if the parent was cancelled during a write.
            await asyncio.gather(transfer, return_exceptions=True)
            await proc.wait()

    if proc.returncode == pdf_worker.PAGE_LIMIT:
        raise as_person_line(ValueError(f"Split the PDF into files of up to {MAX_PDF_PAGES} pages and upload them separately."))
    if proc.returncode == pdf_worker.TEXT_LIMIT:
        raise as_person_line(ValueError(f"The PDF has more than {MAX_PDF_CHARS:,} characters. Upload a shorter section."))
    if proc.returncode != 0 or len(result) > MAX_PDF_CHARS * 4:
        raise as_person_line(ValueError(
            "Couldn’t read this PDF. Upload a smaller section or save it as plain text."))
    return result.decode("utf-8")


def _read_document(path: Path | str) -> tuple[str, bytes]:
    from services.output import OUTPUT_ROOT

    p = require_allowed_path(path)
    if not p.is_relative_to(OUTPUT_ROOT.resolve()):
        raise with_person_line(
            ProtectedPathError("Document Input requires a file in the output directory. Upload it through /api/uploads."),
            "Upload the document to the canvas, then run the node again.",
        )
    kind = classify_document(p.suffix)
    if kind == "unsupported":
        raise with_person_line(UnsupportedDocumentError(f"Unsupported document type: {p.suffix or '(none)'}"),
                               "Choose a PDF or a plain text file.")
    if not p.is_file():
        raise as_person_line(FileNotFoundError("The document is missing. Upload it again."))
    with p.open("rb") as stream:
        data = stream.read(MAX_DOCUMENT_BYTES + 1)
    if len(data) > MAX_DOCUMENT_BYTES:
        raise as_person_line(ValueError("The document is larger than 20 MB. Upload a smaller file."))
    return kind, data


def _plain_text(data: bytes) -> str:
    return data.decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")


async def extract_text_async(path: Path | str) -> str:
    """Cancellable graph entry point. Only the bounded file read uses a thread."""
    kind, data = await asyncio.to_thread(_read_document, path)
    return await _extract_pdf(data) if kind == "pdf" else _plain_text(data)


def extract_text(path: Path | str) -> str:
    """Synchronous caller outside the graph loop, using the same supervised PDF worker."""
    kind, data = _read_document(path)
    return asyncio.run(_extract_pdf(data)) if kind == "pdf" else _plain_text(data)
