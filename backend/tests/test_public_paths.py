"""The public checkout must work without a contributor's home or notes."""
from pathlib import Path
import re
import subprocess

import pytest


ROOT = Path(__file__).resolve().parents[2]
PRIVATE_REFERENCE = re.compile(
    r"/Users/[\w.~'%-]+|Obsidian\s+Vault|reviews\.justinperea\.com",
    re.IGNORECASE,
)


@pytest.mark.parametrize("name", ["sample", "Two Words", "一", ".hidden"])
def test_covers_home_names_and_private_notes(name):
    assert PRIVATE_REFERENCE.search("/Users/" + name + "/file")
    assert PRIVATE_REFERENCE.search("Obsidian" + " vault")
    assert not PRIVATE_REFERENCE.search("Use $HOME or a relative path.")


def test_tracked_text_has_no_personal_paths():
    # Inspect working copies so the check also works before committing.
    paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    violations = []
    for relative in paths.decode().split("\0"):
        if not relative:
            continue
        path = ROOT / relative
        if path.is_symlink() or not path.is_file():
            continue
        data = path.read_bytes()
        if b"\0" in data[:8192]:
            continue
        text = data.decode("utf-8", errors="replace")
        match = PRIVATE_REFERENCE.search(text)
        if match:
            violations.append(f"{relative}:{text.count(chr(10), 0, match.start()) + 1}")
    assert not violations, "Replace personal references in " + ", ".join(violations)
