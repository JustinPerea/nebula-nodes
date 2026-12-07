#!/usr/bin/env bash
# Installs what CI installs, from a fresh clone, on Linux or macOS:
#   - backend/.venv with Python 3.12 and backend/requirements.txt
#   - frontend/node_modules from frontend/package-lock.json (npm ci)
# Run it from anywhere: bash scripts/setup.sh
#
# It is the repository setup script for a cloud machine (a Factory
# Environment's "Repository setup script" is `bash scripts/setup.sh`). It
# needs no API keys, asks nothing, and can run again safely: an existing
# Python 3.12 venv is reused, and npm ci reinstalls from the lockfile.
#
# On Debian or Ubuntu with passwordless sudo it also installs what is missing
# of Python 3.12, FFmpeg and the Cairo library (cairosvg needs it). Elsewhere it
# names what to install and stops.
#
# Don't run it under a running dev server: npm ci empties
# frontend/node_modules first.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$root"

say() { printf 'setup: %s\n' "$*"; }
fail() { printf 'setup: %s\n' "$*" >&2; exit 1; }

can_apt() {
  [ "$(uname -s)" = "Linux" ] && command -v apt-get >/dev/null 2>&1 &&
    { [ "$(id -u)" = "0" ] || sudo -n true 2>/dev/null; }
}
apt_install() {
  local sudo=""
  [ "$(id -u)" = "0" ] || sudo="sudo -n"
  say "installing $* with apt-get"
  $sudo apt-get update -qq
  DEBIAN_FRONTEND=noninteractive $sudo apt-get install -y -qq "$@" >/dev/null
}
has_cairo() {
  if [ "$(uname -s)" = "Darwin" ]; then
    # Homebrew's cairo; cairosvg finds it through DYLD paths or Homebrew's lib.
    command -v brew >/dev/null 2>&1 && brew --prefix cairo >/dev/null 2>&1
  else
    ldconfig -p 2>/dev/null | grep -q 'libcairo\.so\.2'
  fi
}

# --- System packages ---------------------------------------------------------

missing_apt=()
command -v python3.12 >/dev/null 2>&1 || missing_apt+=(python3.12 python3.12-venv)
command -v ffmpeg >/dev/null 2>&1 || missing_apt+=(ffmpeg)
has_cairo || missing_apt+=(libcairo2)
if [ ${#missing_apt[@]} -gt 0 ] && can_apt; then
  apt_install "${missing_apt[@]}" || say "apt-get couldn't install ${missing_apt[*]}; the checks below say what is still missing"
fi

python=""
for candidate in python3.12 python3; do
  if command -v "$candidate" >/dev/null 2>&1 &&
     [ "$("$candidate" -c 'import sys; print("%d.%d" % sys.version_info[:2])')" = "3.12" ]; then
    python=$candidate
    break
  fi
done
[ -n "$python" ] || fail "Python 3.12 is required (CI uses 3.12). Install it (macOS: brew install python@3.12; Ubuntu: apt-get install python3.12 python3.12-venv) and run this again."

command -v node >/dev/null 2>&1 || fail "Node.js 22 or newer is required (CI uses 22). Install it and run this again."
node_major=$(node -p 'process.versions.node.split(".")[0]')
[ "$node_major" -ge 22 ] || fail "Node.js 22 or newer is required (CI uses 22); this machine has $(node --version)."

command -v ffmpeg >/dev/null 2>&1 || say "warning: ffmpeg isn't on PATH. Video nodes and some backend tests need ffmpeg and ffprobe (macOS: brew install ffmpeg)."
has_cairo || say "warning: the Cairo library wasn't found. SVG rendering (cairosvg) needs it (macOS: brew install cairo; Ubuntu: apt-get install libcairo2)."

# --- Backend -----------------------------------------------------------------

venv=backend/.venv
if [ -x "$venv/bin/python" ] &&
   [ "$("$venv/bin/python" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null)" != "3.12" ]; then
  say "$venv isn't Python 3.12; making a new one"
  rm -rf "$venv"
fi
if [ ! -x "$venv/bin/python" ]; then
  say "making $venv with $python"
  "$python" -m venv "$venv"
fi
say "installing backend/requirements.txt"
"$venv/bin/python" -m pip install --quiet --disable-pip-version-check --requirement backend/requirements.txt

# --- Frontend ----------------------------------------------------------------

say "installing frontend dependencies (npm ci)"
npm --prefix frontend ci --no-audit --no-fund --loglevel=error

say "ready. Backend tests: (cd backend && .venv/bin/python -m pytest). Frontend: npm --prefix frontend test. AGENTS.md lists every check."
