# Risk tiers

How a pull request gets from open to merged. The change sets the tier, not who
wrote it: an agent's patch and a person's patch to the same file get the same
review. A PR that touches more than one tier takes the highest, and when it is
unclear which tier applies, take the one above. An agent's approval never
counts as Justin's.

## Low

Docs, notes in `docs/notes/`, test-only additions, internal tooling and scripts,
and code that sits behind a flag that is off.

Needs: CI green and one agent review in a fresh context. The agent merges
(auto-merge is fine).

## Medium

Features, UI and behavior changes, user-facing copy, and node additions.

Needs: CI green, a finder agent that reviews the diff, and a second agent that
tries to refute each of the finder's findings. Findings that survive are fixed
before merge. The agent merges, and Justin checks the result afterwards.

## High

The tier controls themselves are high tier: `RISK-TIERS.md`,
`.claude/high-tier-paths`, `.claude/settings.json`, `.claude/hooks/`,
`.factory/settings.json`, `.factory/skills/qa*` and `.github/workflows/`.
A change to them can weaken every other gate.

Needs: everything medium needs, then one final adversarial review of the whole
diff in a fresh context. Each finding is fixed, or answered in the PR
description with the reason it stands. The merging agent lists the reviews that
ran in the PR description, merges without asking Justin, and says afterwards
what it merged so he can check the result. In his words, 2026-11-20: "once a PR
has been checked and is okay to go, merge it into main without asking me. This
includes high-tier paths."

His word covers the merge. A change that is itself his decision needs his OK
before it is built: raising a spend or daily limit, changing what spends money,
building something he hasn't approved, or a destructive data migration. Once he
has given it, the merge follows the rule above. This rule covers merges;
deploys, releases and publishing are outside it. A merge that needs `--admin`
needs his OK for that PR, in his own words in his own message, with the date
and his words in the PR description.

These paths are high tier:

- Token, secret and credential files: any `backend/services/*token*`, `*secret*` or
  `credential*` module (today `app_tokens.py`, `app_token_file.py`, `agent_token_file.py`,
  `launch_secrets.py`, `credential_catalog.py`).
- Agent spend and process control: `backend/services/agent_spend.py`,
  `backend/services/agent_process.py`, `backend/services/agent_guardian.py`.
- Paid provider handlers: everything in `backend/handlers/` and
  `backend/routes/*_proxy.py`.
- Asset and project deletion: `backend/services/asset_trash.py`,
  `backend/services/project_asset_purge.py` and `backend/services/project_store.py`.
  The delete and purge routes themselves are in `backend/main.py`, which is too
  large to mark as a whole, so a change to `delete_saved_project` or the
  Recently deleted routes is high tier by hand.
- The desktop app, once it is rebuilt: its credential storage, packaging and
  data migration. Add their paths here and to `.claude/high-tier-paths` in the
  PR that creates them.

`.claude/high-tier-paths` holds the same list as globs (Python `fnmatch`, where
`*` also matches `/`), one per line, matched against repo-relative paths. A
guard hook on Justin's machine reads it before `gh pr merge`. On a diff that
touches one of these paths it refuses the merge unless GitHub shows the PR open,
not a draft, every check finished and passing, and the merge state clean. When
it can't read the PR's files or the path list, it lets the merge through; when
it can't read the PR's state or checks, it refuses. It sees CI and
mergeability, not the reviews above, and runs only on his machine, so the
reviews stay the merging agent's job. Keep the two lists in step when you change
either.

## Verification hooks

`.claude/settings.json` runs `.claude/hooks/verify.py` for Claude Code sessions
in this repo. After each edit it lints the edited file (eslint for frontend
files, ruff or `py_compile` for backend files). When a turn ends it runs the
tests related to the changed files (`vitest related`, the matching backend
pytest files, and `scripts/check-node-contracts.mjs` when node definitions
changed). A failure is sent back to the session; after two failed attempts in a
session the hook stops blocking and reports the failure instead. These checks
supplement CI and do not replace it.
