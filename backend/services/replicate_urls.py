"""The same Replicate identifiers and transport destinations for discovery and execution."""
from __future__ import annotations

import re

REPLICATE_API_BASE = "https://api.replicate.com/v1"
_IDENTIFIER = re.compile(r"[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,127}")
_STREAM = re.compile(r"https://stream\.replicate\.com/v1/files/[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,255}")


def valid_identifier(value: object) -> bool:
    return isinstance(value, str) and bool(_IDENTIFIER.fullmatch(value))


def is_stream_url(value: object) -> bool:
    # The optional SSE route receives authorization. A prediction with a
    # different stream shape can still use the normal authenticated poll.
    return isinstance(value, str) and bool(_STREAM.fullmatch(value))
