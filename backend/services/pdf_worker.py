"""Read one bounded PDF from stdin. No filenames or application state enter the parser."""
from __future__ import annotations

import sys
from io import BytesIO

PAGE_LIMIT = 2
TEXT_LIMIT = 3
UNREADABLE = 4


def extract_pdf(data: bytes, max_pages: int, max_chars: int) -> tuple[int, str]:
    from pypdf import PdfReader

    reader = PdfReader(BytesIO(data))
    if len(reader.pages) > max_pages:
        return PAGE_LIMIT, ""
    parts: list[str] = []
    count = 0
    for page in reader.pages:
        text = page.extract_text() or ""
        if not text.strip():
            continue
        count += len(text) + (2 if parts else 0)
        if count > max_chars:
            return TEXT_LIMIT, ""
        parts.append(text)
    return 0, "\n\n".join(parts).strip()


def _set_limits() -> None:
    # All platforms have a parent-enforced wall timeout. On Unix, impose a
    # CPU budget too. Linux also enforces a virtual address space ceiling.
    if sys.platform not in ("darwin", "linux"):
        return
    import resource

    limits = [(resource.RLIMIT_CPU, 25)]
    if sys.platform == "linux":
        limits.append((resource.RLIMIT_AS, 512 * 1024**2))
    for kind, maximum in limits:
        soft, hard = resource.getrlimit(kind)
        limit = min(value for value in (soft, hard, maximum) if value != resource.RLIM_INFINITY)
        resource.setrlimit(kind, (limit, hard))


if __name__ == "__main__":
    _set_limits()
    byte_limit, pages, chars = map(int, sys.argv[1:])
    payload = sys.stdin.buffer.read(byte_limit + 1)
    if len(payload) > byte_limit:
        sys.exit(UNREADABLE)
    try:
        status, result = extract_pdf(payload, pages, chars)
        sys.stdout.buffer.write(result.encode("utf-8", errors="replace"))
    except Exception:
        sys.exit(UNREADABLE)
    sys.exit(status)
