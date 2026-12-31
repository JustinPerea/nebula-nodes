"""Resolve the configured state folder consistently, including in CLI processes."""
from __future__ import annotations

import os
from pathlib import Path


def configured_state_dir() -> Path:
    # Older example configurations assigned empty overrides. Treat them as
    # unset, keeping the working directory available for projects and outputs.
    raw = os.environ.get("NEBULA_STATE_DIR", "")
    path = Path(raw).expanduser() if raw.strip() else Path.home() / ".nebula"
    return path.absolute()
