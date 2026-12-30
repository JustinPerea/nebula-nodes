"""Extract text from an uploaded document for the Document Input node.

PDF text via pypdf; plain-text formats read directly. Page-render-to-image is
intentionally out of scope (would need a heavier renderer). `classify_document`
is a pure helper for unit tests; `extract_text` does the filesystem read.
"""

from __future__ import annotations

from io import BytesIO
from pathlib import Path

from execution.person_line import as_person_line, with_person_line
from services.file_access import ProtectedPathError, require_allowed_path

PDF_EXTS = {".pdf"}
TEXT_EXTS = {".txt", ".md", ".markdown", ".csv", ".json", ".log", ".rst", ".tsv"}
MAX_DOCUMENT_BYTES = 20 * 1024 * 1024
MAX_PDF_PAGES = 200
MAX_PDF_CHARS = 2_000_000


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


def _extract_pdf(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(data))
    if len(reader.pages) > MAX_PDF_PAGES:
        raise as_person_line(ValueError(f"Split the PDF into files of up to {MAX_PDF_PAGES} pages and upload them separately."))
    parts: list[str] = []
    count = 0
    for page in reader.pages:
        text = page.extract_text() or ""
        count += len(text) + (2 if parts else 0)
        if count > MAX_PDF_CHARS:
            raise as_person_line(ValueError(f"The PDF has more than {MAX_PDF_CHARS:,} characters. Upload a shorter section."))
        if text.strip():
            parts.append(text)
    return "\n\n".join(parts).strip()


def extract_text(path: Path | str) -> str:
    """Extract text from a document file. Raises UnsupportedDocumentError for
    unknown types; pypdf/IO errors propagate to the caller."""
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
    if kind == "pdf":
        return _extract_pdf(data)
    return data.decode("utf-8", errors="replace").replace("\r\n", "\n").replace("\r", "\n")
