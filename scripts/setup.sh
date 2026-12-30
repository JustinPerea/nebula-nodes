#!/usr/bin/env bash
# Installs what CI installs, from a fresh clone, on Linux or macOS:
#   - backend/.venv with Python 3.12 and backend/requirements.txt
#   - frontend/node_modules from frontend/package-lock.json (npm ci)
# Run it from anywhere: bash scripts/setup.sh
#
# It is the repository setup script for a cloud machine (a Factory
# Environment's "Repository setup script" is
# `NEBULA_SETUP_SYSTEM=1 bash scripts/setup.sh`). It needs no API keys, asks
# nothing, and can run again safely: an existing Python 3.12 venv is reused,
# and npm ci reinstalls from the lockfile.
#
# System packages: on Debian or Ubuntu, run as root, or with
# NEBULA_SETUP_SYSTEM=1 and passwordless sudo, it also installs what is
# missing: Python 3.12 (from the deadsnakes PPA on Ubuntu releases that don't
# ship it), Node.js 22 (the official nodejs.org build, pinned and
# checksum-verified, into /usr/local), FFmpeg and the Cairo library (cairosvg
# needs it). Without that it changes nothing outside the repository: it names
# what to install and stops. So a developer's own machine is never changed
# unless they ask.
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
    { [ "$(id -u)" = "0" ] ||
      { [ "${NEBULA_SETUP_SYSTEM:-}" = "1" ] && sudo -n true 2>/dev/null; }; }
}
as_root() {
  if [ "$(id -u)" = "0" ]; then "$@"; else sudo -n "$@"; fi
}
apt_install() {
  say "installing $* with apt-get"
  as_root env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "$@" >/dev/null
}
py_version() { "$1" -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>/dev/null; }
has_cairo() {
  if [ "$(uname -s)" = "Darwin" ]; then
    # Homebrew's cairo; cairosvg finds it in Homebrew's lib. Without
    # --installed, brew --prefix succeeds for a formula that isn't installed.
    command -v brew >/dev/null 2>&1 && brew --prefix --installed cairo >/dev/null 2>&1
  else
    # Read the cache first: grep -q closing the pipe early would fail it under pipefail.
    local cache
    cache=$(/sbin/ldconfig -p 2>/dev/null || ldconfig -p 2>/dev/null || true)
    case $cache in *libcairo.so.2*) return 0 ;; *) return 1 ;; esac
  fi
}
node_ok() {
  command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ]
}

# Node.js 22 from nodejs.org, pinned and checked against its published SHA-256.
NODE_VERSION=22.23.5
install_node() {
  local arch sum tmp
  case $(uname -m) in
    x86_64) arch=x64; sum=cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8 ;;
    aarch64 | arm64) arch=arm64; sum=2babb9eb5264860d540849f4b064a6fbdebcdc323657d9d382ce23d313fd5e09 ;;
    *) say "no pinned Node.js build for $(uname -m)"; return 1 ;;
  esac
  if ! { command -v curl && command -v xz; } >/dev/null 2>&1; then
    apt_install curl ca-certificates xz-utils || return 1
  fi
  tmp=$(mktemp -d)
  say "installing Node.js $NODE_VERSION into /usr/local"
  curl -fsSL -o "$tmp/node.tar.xz" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$arch.tar.xz" &&
    echo "$sum  $tmp/node.tar.xz" | sha256sum -c --quiet - &&
    as_root tar -xJf "$tmp/node.tar.xz" -C /usr/local --strip-components=1 \
      --exclude CHANGELOG.md --exclude LICENSE --exclude README.md
  local rc=$?
  rm -rf "$tmp"
  hash -r
  return $rc
}

# --- System packages ---------------------------------------------------------

if can_apt; then
  as_root apt-get update -qq || say "apt-get update failed; installs below may fail"
  need=()
  if ! command -v python3.12 >/dev/null 2>&1; then
    if ! apt-cache show python3.12 >/dev/null 2>&1 && grep -qi '^ID=ubuntu' /etc/os-release 2>/dev/null; then
      say "adding the deadsnakes PPA for Python 3.12"
      if ! { apt_install software-properties-common gpg-agent &&
             as_root add-apt-repository -y ppa:deadsnakes/ppa >/dev/null &&
             as_root apt-get update -qq; }; then
        say "couldn't add the deadsnakes PPA"
      fi
    fi
    need+=(python3.12 python3.12-venv)
  elif ! python3.12 -c 'import ensurepip, venv' >/dev/null 2>&1; then
    need+=(python3.12-venv)
  fi
  command -v ffmpeg >/dev/null 2>&1 || need+=(ffmpeg)
  has_cairo || need+=(libcairo2)
  if [ ${#need[@]} -gt 0 ]; then
    apt_install "${need[@]}" || say "apt-get couldn't install ${need[*]}; the checks below say what is still missing"
  fi
  node_ok || install_node || say "couldn't install Node.js $NODE_VERSION"
fi

python=""
for candidate in python3.12 python3; do
  if command -v "$candidate" >/dev/null 2>&1 && [ "$(py_version "$candidate")" = "3.12" ]; then
    python=$candidate
    break
  fi
done
sys_hint=""
if [ "$(uname -s)" = "Linux" ] && ! can_apt; then
  sys_hint=" Or run this again with NEBULA_SETUP_SYSTEM=1 to let it install system packages with sudo."
fi
[ -n "$python" ] || fail "Python 3.12 is required (CI uses 3.12). Install it (macOS: brew install python@3.12; Ubuntu: apt-get install python3.12 python3.12-venv) and run this again.$sys_hint"

if ! node_ok; then
  first=$(command -v node 2>/dev/null || true)
  if [ -n "$first" ] && [ "$first" != /usr/local/bin/node ] && [ -x /usr/local/bin/node ]; then
    fail "Node.js 22 or newer is required (CI uses 22). $first is $(node --version) and comes before /usr/local/bin/node on PATH; put Node 22 first and run this again."
  fi
  fail "Node.js 22 or newer is required (CI uses 22); this machine has $(node --version 2>/dev/null || echo none). Install it and run this again.$sys_hint"
fi

command -v ffmpeg >/dev/null 2>&1 || say "warning: ffmpeg isn't on PATH. Video nodes and some backend tests need ffmpeg and ffprobe (macOS: brew install ffmpeg)."
has_cairo || say "warning: the Cairo library wasn't found. SVG rendering (cairosvg) needs it (macOS: brew install cairo; Ubuntu: apt-get install libcairo2)."

# --- Backend -----------------------------------------------------------------

venv=backend/.venv
if [ -x "$venv/bin/python" ] && [ "$(py_version "$venv/bin/python")" != "3.12" ]; then
  say "$venv isn't Python 3.12; making a new one"
  rm -rf "$venv"
fi
if [ ! -x "$venv/bin/python" ]; then
  say "making $venv with $python"
  "$python" -m venv "$venv"
fi
say "installing backend/requirements.txt"
"$venv/bin/python" -m pip install --quiet --disable-pip-version-check --requirement backend/requirements.txt
if ! (cd backend && .venv/bin/python -c 'from services.cairo_loader import load_cairosvg; load_cairosvg()') >/dev/null 2>&1; then
  say "warning: Python could not load CairoSVG. Install Cairo (macOS: brew install cairo, Ubuntu: apt-get install libcairo2), then run setup again to enable SVG rendering."
fi

# --- Frontend ----------------------------------------------------------------

say "installing frontend dependencies (npm ci)"
npm --prefix frontend ci --no-audit --no-fund --loglevel=error

say "ready. Backend tests: (cd backend && .venv/bin/python -m pytest). Frontend: npm --prefix frontend test. AGENTS.md lists every check."
