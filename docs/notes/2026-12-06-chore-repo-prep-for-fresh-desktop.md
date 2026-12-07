# 2026-12-06 chore/repo-prep-for-fresh-desktop

Prepares the repository for a fresh desktop app built by an agent on a cloud
machine (a Factory Environment).

- **Old desktop app archived.** Justin chose (item 225, 2026-12-06) to move it to
  a branch. `archive/desktop-v1` points at b8039ec6, main before this PR.
  `desktop/` is gone from main, with what only it used: the `build:desktop`
  script, the `NEBULA_DESKTOP_BUILD` branches in `vite.config.ts` and the build
  checks, the desktop option of `check-built-fonts.mjs` and its two tests,
  `presenceRound9.desktop.test.tsx` (it imported `desktop/person-token.mjs`),
  the `desktop/paths.mjs` pin test in `test_rehome_pairing.py`, and the desktop
  lines in `.claude/high-tier-paths`, `RISK-TIERS.md` and `.gitignore`. CI had
  no desktop job.
- **Kept on purpose.** The frontend's desktop-shell hooks (`nebula-desktop.d.ts`,
  `inDesktopShell()`, the build stamp `nebula-build.json`) and the backend's
  sidecar support (`backend_address.py`, `parent_watch.py`) stay: they are app
  code a new shell can reuse or remove, and removing them would change runtime
  behavior well beyond this cleanup. Code comments that name `desktop/*.mjs`
  files point at the archive branch; ARCHITECTURE.md says so.
- **Root tidied.** The four `implementation-notes*.md` files moved to
  `docs/notes/legacy/`, `themes/slava-restraint` to `docs/themes/`, and
  `videos/paper-linked-source` to `docs/demo/`. Links updated.
- **Docs.** AGENTS.md rewritten short and commands-first, as Factory's AGENTS.md
  guide asks; its detailed conventions moved verbatim to `docs/CONVENTIONS.md`.
  New ARCHITECTURE.md, distilled from the maintainer's local notes file.
  README's desktop section replaced.
- **Setup script.** `scripts/setup.sh` installs what CI installs from a fresh
  clone. Factory Environments run a repository setup script with no secrets,
  non-interactively, from the repo root, so it needs no keys, asks nothing and
  can rerun. On Debian or Ubuntu, as root or with passwordless sudo, it installs
  what is missing: Python 3.12 (deadsnakes PPA on Ubuntu releases without it),
  Node.js 22 (the nodejs.org build, pinned to 22.23.5 and checked against its
  SHA-256, into /usr/local), FFmpeg and Cairo. Elsewhere it says what is missing.
  The fresh reader found the first version's gaps: no Node install, no Python
  3.12 on 22.04, a Cairo check that `grep -q` under `pipefail` could fail, and a
  `DEBIAN_FRONTEND` that sudo dropped.
- **Node version.** README said Node 24; CI uses 22. The docs now say 22 or newer.
