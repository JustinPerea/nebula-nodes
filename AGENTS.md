# Nebula Nodes: agent guide

Nebula Nodes is a local AI creation studio: a node graph where typed ports wire
together AI model nodes (image, video, audio, text, 3D) that run with the
person's own provider keys. A FastAPI backend runs the graph; a React frontend
draws the canvas; a `nebula` CLI and MCP servers let agents drive the canvas.
How the parts connect and why: [ARCHITECTURE.md](ARCHITECTURE.md).

The desktop app is being rebuilt from scratch. The previous attempt is on the
`archive/desktop-v1` branch, for reference only; nothing on `main` depends on
it.

## Install (fresh clone, Linux or macOS)

Needs Python 3.12, Node.js 22 or newer, and FFmpeg. SVG rendering needs the
Cairo library.

```bash
bash scripts/setup.sh
```

It makes `backend/.venv` (Python 3.12) with `backend/requirements.txt`, runs
`npm ci` in `frontend/`, and on Debian or Ubuntu with passwordless sudo installs
missing Python 3.12, FFmpeg and Cairo. It needs no API keys and is safe to run
again. On a Factory cloud machine, set the Environment's repository setup
script to `bash scripts/setup.sh`.

By hand, the same steps:

```bash
python3.12 -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
```

On macOS, install the system parts with `brew install python@3.12 node ffmpeg cairo`.

## Run

Two terminals, from the repository root:

```bash
backend/.venv/bin/python backend/devserver.py --port 8000
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173
```

The backend prints a link with a person token; open that link. Tests need no
keys and no running servers. Paid generation needs the person's keys in
`settings.json` (copy `settings.example.json`); don't start paid runs unless
the person asks.

On a machine where someone already runs Nebula, start a second instance on
other ports with a temp `HOME` and temp `NEBULA_SETTINGS_PATH`,
`NEBULA_STATE_DIR` and `NEBULA_OUTPUT_ROOT`, and never touch ports 8000-8010.
Recipe: [CONTRIBUTING.md](CONTRIBUTING.md#running-a-second-isolated-dev-instance).

## Test

The same checks CI runs (`.github/workflows/ci.yml`), from the repository root:

```bash
(cd backend && .venv/bin/python -m pytest)          # backend
npm --prefix frontend test                          # frontend (vitest)
npm --prefix frontend run lint
npm --prefix frontend run build                     # includes the bundle budget
node scripts/check-node-contracts.mjs               # node and provider contracts
node scripts/contract-inventory.mjs
node scripts/generate-model-reference.mjs --check
npm --prefix frontend run check:ratchets            # tests that read source and docs from disk
```

- Focused runs: `(cd backend && .venv/bin/python -m pytest tests/test_x.py)` and
  `npm --prefix frontend test -- tests/x.test.ts`.
- Run `check:ratchets` before pushing, docs-only changes included: it runs the
  wording, apostrophe, banned-phrase and similar scans that a changed-files run
  misses.
- On a machine shared with other agents (such as the maintainer's Mac), run
  focused tests only and leave the full suites to CI. Prefix backend runs
  there with `HOME=$(mktemp -d)`.
- On a cloud machine, run the suites one after another, not in parallel:
  tests that wait on timing fail when they compete for CPU.
- A cloud machine that runs as root ignores file permissions; tests marked
  `@pytest.mark.unprivileged` skip there.

## Layout

- `backend/`: `main.py` (the FastAPI app and routes), `execution/` (engine,
  runners, error copy), `handlers/` (one file per provider family),
  `services/`, `cli/` (the `nebula` CLI), `mcp_server.py`, `tests/`.
- `frontend/`: `src/components`, `src/store` (Zustand), `src/lib`,
  `src/constants/nodeDefinitions.ts`, `tests/`, `scripts/` (lint and build
  checks).
- `nebula/`: the `python -m nebula` entry point; it loads `backend/cli`.
- `contracts/fixtures/` and `docs/contracts/`: provider request fixtures and
  platform-neutral specs.
- `scripts/`: generators and contract checks. `docs/`: guides, plans and
  per-change notes.
- `.agents/skills/` (skills for Nebula's own chats) and `skills/nebula/` (the
  CLI skill for outside agents).

## Generated files: edit the source, then regenerate

- `docs/MODEL_REFERENCE.md`: `node scripts/generate-model-reference.mjs`.
- Route tables: `backend/.venv/bin/python scripts/generate-route-tables.py`
  after changing a node's routes or params.
- Krea catalog nodes: `scripts/sync-krea-catalog.py`; never hand-edit them.
- The node catalog lives twice: `frontend/src/constants/nodeDefinitions.ts` and
  `backend/data/node_definitions.json`. Change both;
  `node scripts/check-node-contracts.mjs` checks they agree.

## Rules

- Merges follow [RISK-TIERS.md](RISK-TIERS.md): the paths and kind of change
  set the reviews a PR needs. `.claude/high-tier-paths` lists the high-tier
  paths.
- [CONTRIBUTING.md](CONTRIBUTING.md) covers the checks, isolated instances and
  adding a node. [docs/CONVENTIONS.md](docs/CONVENTIONS.md) has the detailed
  code rules (provider routes, error copy, render scope, bundle budget).
- Each change writes its decisions and surprises to its own notes file,
  `docs/notes/<YYYY-MM-DD>-<branch>.md` (the date the branch starts, `/` in
  the branch name as `-`). The files in `docs/notes/legacy/` take no new
  entries.
- A feature ships with agent access in the same PR: CLI and MCP tools, with
  propose or read-only tools for actions only the person may take.
- Verify a provider's request shape and price against its own documentation
  before changing a handler; record a price you can't confirm as unconfirmed.
- The repository is public. Never commit `settings.json`, `.env`, `*.db`,
  outputs or anything holding a key. Provider keys never go in `.env` or the
  environment: the backend ignores them there.

## Before calling work done

Run the focused tests for what you changed, then `check:ratchets`, then push
and let CI run the full suites. Report any check you couldn't run as not run.
