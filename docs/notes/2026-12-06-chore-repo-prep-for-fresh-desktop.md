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
  can rerun. On Debian or Ubuntu, run as root or with `NEBULA_SETUP_SYSTEM=1`
  and passwordless sudo, it installs what is missing: Python 3.12 (deadsnakes
  PPA on Ubuntu releases without it), Node.js 22 (the nodejs.org build, pinned
  to 22.23.5 and checked against its SHA-256, into /usr/local), FFmpeg and
  Cairo. Otherwise it changes nothing outside the repository and says what is
  missing. Factory's machine runs as a sudo user, not root, so its setup script
  is `NEBULA_SETUP_SYSTEM=1 bash scripts/setup.sh`.
  The fresh reader found the first version's gaps: no Node install, no Python
  3.12 on 22.04, a Cairo check that `grep -q` under `pipefail` could fail, and a
  `DEBIAN_FRONTEND` that sudo dropped. The final review found that any sudo
  user's own Ubuntu machine would get system packages without asking (hence
  the variable) and that `brew --prefix cairo` succeeds when Cairo isn't
  installed (now `--installed`).
- **Final review, other fixes.** AGENTS.md again says never to drive the
  person's live canvas or touch `~/.nebula` and ports 8000-8010, names the
  unprivileged-marker test and a cloud session without GitHub write access,
  keeps the older `docs/*-notes.md` files closed to new entries, names
  `NEBULA_INJECTED_KEYS` as the one environment key path, and says
  check-node-contracts compares node ids only. CONTRIBUTING has the hand-run
  cloud hook. Four pointers at removed desktop files or at rules that moved to
  docs/CONVENTIONS.md are fixed.
- **Node version.** README said Node 24; CI uses 22. The docs now say 22 or newer.
