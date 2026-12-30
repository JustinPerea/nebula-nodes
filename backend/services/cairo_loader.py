"""Locate Homebrew's Cairo for Python distributions without a Homebrew rpath."""
from __future__ import annotations

import os
import sys
from pathlib import Path

_HOMEBREW_LIBS = (Path("/opt/homebrew/lib"), Path("/usr/local/lib"))


def configure_cairo() -> None:
    if sys.platform != "darwin":
        return
    # Set this before spawning a reload worker. ctypes also consults it
    # during find_library in the current interpreter (tests and --no-reload).
    key = "DYLD_FALLBACK_LIBRARY_PATH"
    paths = os.environ.get(key, "").split(os.pathsep) if os.environ.get(key) else []
    for folder in _HOMEBREW_LIBS:
        if (folder / "libcairo.2.dylib").is_file() and str(folder) not in paths:
            paths.append(str(folder))
    if paths:
        os.environ[key] = os.pathsep.join(paths)


def load_cairosvg():
    configure_cairo()
    import cairosvg

    return cairosvg
