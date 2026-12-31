from __future__ import annotations

import io
from pathlib import Path

import pytest

from services.document_extract import (
    classify_document,
    extract_text,
    UnsupportedDocumentError,
)


def _make_pdf(text: str = "Hello PDF") -> bytes:
    """Build a minimal valid single-page PDF whose content stream draws `text`."""
    objs = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length %d>>stream\nBT /F1 24 Tf 20 100 Td (%s) Tj ET\nendstream" % (len(text) + 26, text.encode()),
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objs, start=1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj" % i + body + b"endobj\n")
    xref_pos = out.tell()
    out.write(b"xref\n0 %d\n" % (len(objs) + 1))
    out.write(b"0000000000 65535 f \n")
    for off in offsets:
        out.write(b"%010d 00000 n \n" % off)
    out.write(b"trailer<</Root 1 0 R/Size %d>>\nstartxref\n%d\n%%%%EOF" % (len(objs) + 1, xref_pos))
    return out.getvalue()


class TestClassify:
    @pytest.mark.parametrize("ext,kind", [
        (".pdf", "pdf"), (".PDF", "pdf"),
        (".txt", "text"), (".md", "text"), (".markdown", "text"),
        (".csv", "text"), (".json", "text"), ("", "text"),
        (".png", "unsupported"), (".mp4", "unsupported"), (".exe", "unsupported"),
    ])
    def test_classify(self, ext: str, kind: str) -> None:
        assert classify_document(ext) == kind


class TestExtract:
    @pytest.fixture(autouse=True)
    def output_root(self, tmp_path, monkeypatch):
        monkeypatch.setattr("services.output.OUTPUT_ROOT", tmp_path)

    def test_pdf(self, tmp_path: Path) -> None:
        src = tmp_path / "doc.pdf"
        src.write_bytes(_make_pdf("Hello PDF"))
        assert "Hello PDF" in extract_text(src)

    def test_txt(self, tmp_path: Path) -> None:
        src = tmp_path / "notes.txt"
        src.write_text("plain text content", encoding="utf-8")
        assert extract_text(src) == "plain text content"

    def test_markdown(self, tmp_path: Path) -> None:
        src = tmp_path / "readme.md"
        src.write_text("# Title\n\nbody", encoding="utf-8")
        assert "# Title" in extract_text(src)

    def test_unsupported_raises(self, tmp_path: Path) -> None:
        src = tmp_path / "image.png"
        src.write_bytes(b"\x89PNG\r\n")
        with pytest.raises(UnsupportedDocumentError):
            extract_text(src)


@pytest.mark.parametrize("name", ["note.txt", "record.json", "report.pdf", "draft"])
def test_outside_files_require_upload(tmp_path, monkeypatch, name):
    from services.file_access import ProtectedPathError

    output = tmp_path / "outputs"
    output.mkdir()
    monkeypatch.setattr("services.output.OUTPUT_ROOT", output)
    original = tmp_path / name
    original.write_text("edit")
    alias = output / name
    alias.symlink_to(original)
    for path in (original, alias):
        with pytest.raises(ProtectedPathError, match="Upload"):
            extract_text(path)


def test_text_and_pdf_byte_limit(tmp_path, monkeypatch):
    monkeypatch.setattr("services.output.OUTPUT_ROOT", tmp_path)
    monkeypatch.setattr("services.document_extract.MAX_DOCUMENT_BYTES", 4)
    path = tmp_path / "note.txt"
    path.write_bytes(b"test")
    assert extract_text(path) == "test"
    for name in ["note.txt", "report.pdf"]:
        path = tmp_path / name
        path.write_bytes(b"12345")
        with pytest.raises(ValueError, match="larger"):
            extract_text(path)


def test_pdf_limits_reject_instead_of_truncating(tmp_path, monkeypatch):
    monkeypatch.setattr("services.output.OUTPUT_ROOT", tmp_path)
    src = tmp_path / "report.pdf"
    src.write_bytes(_make_pdf())
    monkeypatch.setattr("services.document_extract.MAX_PDF_CHARS", 4)
    with pytest.raises(ValueError, match="characters"):
        extract_text(src)
    monkeypatch.setattr("services.document_extract.MAX_PDF_PAGES", 0)
    with pytest.raises(ValueError, match="pages"):
        extract_text(src)


@pytest.mark.asyncio
async def test_document_run_accepts_only_uploaded_reference(tmp_path, monkeypatch):
    from execution.engine import execute_graph
    from models.graph import GraphNode

    output = tmp_path / "output"
    output.mkdir()
    monkeypatch.setattr("services.output.OUTPUT_ROOT", output)
    outside = tmp_path / "example.txt"
    outside.write_text("sample")
    (output / "example.txt").write_text("sample")
    for value, result in [(str(outside), "error"), ("/api/outputs/example.txt", "executed")]:
        events = []

        async def emit(event):
            events.append(event)

        await execute_graph(nodes=[GraphNode(id="doc", definitionId="document-input", params={"filePath": value})],
                            edges=[], api_keys={}, handler_registry={}, emit=emit)
        assert [e.type for e in events if e.type in ("executed", "error")] == [result]
        if result == "error":
            assert "Upload" in next(e for e in events if e.type == result).person


def test_pdf_character_limit_counts_only_retained_pages(monkeypatch):
    from types import SimpleNamespace
    import pypdf
    from services import pdf_worker

    def read(pages, limit):
        reader = SimpleNamespace(pages=[SimpleNamespace(extract_text=lambda text=text: text) for text in pages])
        monkeypatch.setattr(pypdf, "PdfReader", lambda stream: reader)
        return pdf_worker.extract_pdf(b"fixture", 10, limit)

    assert read(["abcd", "", "  ", None], 4) == (0, "abcd")
    assert read(["a", "", "b"], 4) == (0, "a\n\nb")
    assert read(["a", "", "b"], 3) == (pdf_worker.TEXT_LIMIT, "")


@pytest.mark.asyncio
@pytest.mark.parametrize("reason", ["cancel", "deadline"])
async def test_stalled_pdf_is_stopped_and_reaped(monkeypatch, tmp_path, reason):
    import asyncio
    from services import document_extract as documents

    script = tmp_path / "stall.py"
    script.write_text("import time\ntime.sleep(60)\n")
    path = tmp_path / "sample.pdf"
    path.write_bytes(_make_pdf())
    monkeypatch.setattr("services.output.OUTPUT_ROOT", tmp_path)
    monkeypatch.setattr(documents, "_PDF_WORKER", script)
    monkeypatch.setattr(documents, "PDF_TIMEOUT_SECONDS", 0.2 if reason == "deadline" else 10)
    monkeypatch.setenv("NEBULA_PERSON_TOKEN", "synthetic")
    ready = asyncio.Event()
    children = []
    spawn = documents._spawn_subprocess

    async def record(*args, **kwargs):
        assert "NEBULA_PERSON_TOKEN" not in kwargs["env"]
        child = await spawn(*args, **kwargs)
        children.append(child)
        ready.set()
        return child

    monkeypatch.setattr(documents, "_spawn_subprocess", record)
    task = asyncio.create_task(documents.extract_text_async(path))
    async with asyncio.timeout(10):
        await ready.wait()
        if reason == "cancel":
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        else:
            with pytest.raises(ValueError, match="took too long"):
                await task
    assert len(children) == 1 and children[0].returncode is not None
