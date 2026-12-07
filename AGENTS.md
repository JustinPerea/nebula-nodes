# Nebula Nodes: agent guide

Nebula Nodes is a local AI creation studio: a node graph where typed ports wire
together AI model nodes (image, video, audio, text, 3D) that run with the
person's own provider keys. A FastAPI backend runs the graph; a React frontend
draws the canvas; a `nebula` CLI and MCP servers let agents drive the canvas.
How the parts connect and why: [ARCHITECTURE.md](ARCHITECTURE.md).

The desktop app is being rebuilt from scratch. The previous attempt is on the
`archive/desktop-v1` branch, for reference only; nothing on `main` depends on
it.

## Install

From a fresh clone on Linux or macOS. Needs Python 3.12, Node.js 22 or newer,
and FFmpeg. SVG rendering needs the Cairo library.

```bash
bash scripts/setup.sh
```

It makes `backend/.venv` (Python 3.12) with `backend/requirements.txt`, runs
`npm ci` in `frontend/`. It needs no API keys and is safe to run again. On
Debian or Ubuntu, run as root or with `NEBULA_SETUP_SYSTEM=1` and passwordless
sudo, it first installs whatever is missing of Python 3.12 (from the deadsnakes
PPA where Ubuntu doesn't ship it), Node.js 22, FFmpeg and Cairo. Otherwise it
changes nothing outside the repository and names what is missing. On a
Factory cloud machine, set the Environment's repository setup script to
`NEBULA_SETUP_SYSTEM=1 bash scripts/setup.sh`.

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

Never drive the person's live canvas with the `nebula` CLI, and never touch
their own Nebula instance, `~/.nebula` or ports 8000-8010.

On a machine where someone already runs Nebula, start a second instance on
other ports with a temp `HOME` and temp `NEBULA_SETTINGS_PATH`,
`NEBULA_STATE_DIR` and `NEBULA_OUTPUT_ROOT`.
Recipe: [CONTRIBUTING.md](CONTRIBUTING.md#running-a-second-isolated-dev-instance).

## Test

CI's checks (`.github/workflows/ci.yml`), plus `check:ratchets`, which CI
doesn't run. From the repository root:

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
- CI splits each suite in three: `NEBULA_TEST_SHARD=1/3` for the backend run,
  `npm --prefix frontend test -- --shard=1/3` for the frontend. Use the same to
  run a part.
- `npm run lint` compares the internal-id baseline with `origin/main` when the
  clone has it; run `git fetch origin main` first so that comparison runs.
- Run `check:ratchets` before pushing, docs-only changes included: it runs the
  wording, apostrophe, banned-phrase and similar scans that a changed-files run
  misses.
- On a machine shared with other agents (such as the maintainer's Mac), run
  focused tests only and leave the full suites to CI. Prefix backend runs
  there with `HOME=$(mktemp -d)`.
- On a cloud machine, run the suites one after another, not in parallel:
  tests that wait on timing fail when they compete for CPU.
- A cloud machine that runs as root ignores file permissions. A test that
  takes a file's permission away with chmod carries
  `@pytest.mark.unprivileged` and skips as root; CI runs it as a normal user,
  and `backend/tests/test_unprivileged_marker.py` fails on one left unmarked.
- A cloud session may have no GitHub write access (a 403 on a push or PR
  comment). Report results in the session itself.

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

## Generated files

Edit the source and rerun its generator; never edit the output by hand.

- `docs/MODEL_REFERENCE.md`: `node scripts/generate-model-reference.mjs`.
- Route tables: `backend/.venv/bin/python scripts/generate-route-tables.py`
  after changing a node's routes or params.
- Krea catalog nodes: `scripts/sync-krea-catalog.py`; never hand-edit them.
- The node catalog lives twice: `frontend/src/constants/nodeDefinitions.ts` and
  `backend/data/node_definitions.json`. Change both;
  `node scripts/check-node-contracts.mjs` checks that both list the same node
  ids, not that their params agree. `scripts/export-node-defs.ts` rewrites the
  JSON from the TypeScript; see ARCHITECTURE.md's pitfalls before running it.

## Rules

- Merges follow [RISK-TIERS.md](RISK-TIERS.md): the paths and kind of change
  set the reviews a PR needs. `.claude/high-tier-paths` lists the high-tier
  paths.
- [CONTRIBUTING.md](CONTRIBUTING.md) covers the checks, isolated instances and
  adding a node. [docs/CONVENTIONS.md](docs/CONVENTIONS.md) has the detailed
  code rules (provider routes, error copy, render scope, bundle budget).
- Each change writes its decisions and surprises to its own notes file,
  `docs/notes/<YYYY-MM-DD>-<branch>.md` (the date the branch starts, `/` in
  the branch name as `-`). The files in `docs/notes/legacy/` and the older
  per-feature `docs/*-notes.md` files take no new entries.
- A feature ships with agent access in the same PR: CLI and MCP tools, with
  propose or read-only tools for actions only the person may take.
- Verify a provider's request shape and price against its own documentation
  before changing a handler; record a price you can't confirm as unconfirmed.
- The repository is public. Never commit `settings.json`, `.env`, `*.db`,
  outputs or anything holding a key. Provider keys never go in `.env` or the
  environment: the backend ignores them there. The one exception is
  `NEBULA_INJECTED_KEYS`, a JSON object that tests and hand-started backends
  use.

## Before calling work done

Run the focused tests for what you changed, then `check:ratchets`, then push
and let CI run the full suites. Report any check you couldn't run as not run.
