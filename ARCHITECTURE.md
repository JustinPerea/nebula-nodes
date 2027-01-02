# Architecture

How Nebula Nodes fits together, why it is built this way, and the mistakes that
keep coming back. Read [AGENTS.md](AGENTS.md) first for commands and rules.

## Overview

Nebula Nodes is a local AI creation studio. You place nodes on a canvas, wire
typed ports together (Text, Image, Video, Audio, SVG, 3D, Moodboard and more),
and run the graph. Each model node calls a provider (OpenAI, Google, fal,
Replicate, Krea, Runway and dozens more) with the person's own API keys.
Nothing is hosted: the backend runs on the person's machine, keys sit in a local
`settings.json`, and outputs are written to a local folder.

The desktop app is being rebuilt from scratch. The previous attempt (Electron
plus a managed backend process) is on the
[`archive/desktop-v1`](https://github.com/JustinPerea/nebula-nodes/tree/archive/desktop-v1)
branch, for reference only. Some code comments still name its files
(`desktop/sidecar.mjs`, `desktop/preload.cjs`, `desktop/paths.mjs`); those
files are on that branch. Docs that describe "the desktop app", "the packaged
app" or Nebula.app (parts of `docs/MCP-SETUP.md`, `docs/macos-desktop/`)
describe that attempt.

## The parts

| Part | Where | What it does |
| --- | --- | --- |
| Backend | `backend/` | FastAPI app (`main.py`), the execution engine (`execution/`), one handler per provider family (`handlers/`), and services for projects, assets, settings, agents and spend (`services/`). |
| Frontend | `frontend/` | React 19 + Vite single-page app. The canvas is React Flow (`@xyflow/react`); state lives in Zustand stores (`src/store/`). |
| `nebula` CLI | `nebula/` → `backend/cli/` | `python -m nebula` from the repo root. A client of the backend's HTTP API, for agents and scripts. |
| MCP servers | `backend/mcp_server.py`, `backend/krea_mcp_server.py` | Expose the same canvas operations to MCP clients (Claude Desktop, Cursor, Claude Code, Codex). |
| Node catalog | `frontend/src/constants/nodeDefinitions.ts`, `backend/data/node_definitions.json` | The [340 node definitions](docs/MODEL_REFERENCE.md) describe ports, settings and routes. `scripts/check-node-contracts.mjs` compares the IDs. The prices live in `backend/data/model_pricing.json`. |
| Contracts | `docs/contracts/`, `contracts/fixtures/` | Platform-neutral specs of the node shape, handler patterns and studio APIs, plus golden request and response bytes that backend tests compare against. |
| Agent skills | `.agents/skills/`, `skills/nebula/` | Provider skills for Nebula's in-app chats, and the `nebula` CLI skill for agents outside Nebula. |

### How a run executes

1. The frontend serializes the graph and POSTs it to `/api/execute` (or
   `/api/execute-node` for one node).
2. The backend validates it: required ports connected, keys present, routes
   available. Validation errors come back on that request, before anything
   runs.
3. `execution/engine.py` sorts the graph topologically and walks it. For each
   node it looks up the handler by `definitionId` and runs it through one of
   the runners: `sync_runner.py`, `stream_runner.py` (partial previews) or
   `async_poll_runner.py` (submit, then poll).
4. Progress goes out over the WebSocket at `/ws`: queued, executing, progress,
   executed, error, and `graphComplete` last. The frontend writes each event
   into the node's `data` (state, outputs, streaming text), and React Flow
   re-renders only that card.
5. Outputs are files under the output root (default `output/`), with run
   history and a cache that lets a partial run skip unchanged upstream nodes.

### Person and agent access

The backend prints a link with a person token when it starts
(`backend/devserver.py`). Only a tab opened from that link counts as the
person: it can change settings and keys, accept agent proposals and start
agent chats. Everything else (the CLI, MCP clients, in-app agents, personal
agents) uses the same HTTP doors as the canvas without that token. Agents work
under spending limits, propose paid or large changes as ghost nodes the person
accepts or rejects, and get their own cursor on the canvas. The person's own
runs are never capped.

## Key decisions and why

- **Local and bring-your-own-keys.** No platform fee and no middle layer; the
  person's provider accounts are billed directly. Keys are read from
  `settings.json` (or Settings in the app), never from the shell environment:
  `devserver.py` drops provider key variables such as `OPENAI_API_KEY` from the
  backend's environment so a stray export can't spend money. Tests and
  hand-started backends can pass keys in `NEBULA_INJECTED_KEYS`, a JSON object;
  that variable is the only exception.
- **React Flow and Zustand, with node state in `node.data`.** The canvas library
  handles drag, connect, pan and zoom. Keeping each node's runtime state with
  the node makes saving a graph a plain JSON write and keeps re-renders to the
  card that changed. Cards select primitives through `lib/graphIndex.ts` and
  `cardSelectors.ts` rather than subscribing to whole arrays.
- **A generic engine with a handler registry.** The engine knows nothing about
  any model. Adding a model is a node definition, a handler and tests.
- **REST to start, WebSocket to stream.** REST gives a clear answer for
  validation errors; the socket carries progress only.
- **One node per model, with a `routes` table.** A model sold by several
  providers is one node with a provider switcher, the maker's own API first.
  Auto never switches providers on its own; the run stops and names the routes
  that could run it. See `docs/PROVIDER-ROUTES.md`.
- **Agents use the canvas's own doors.** The CLI and MCP tools call the same
  HTTP API the frontend does, so what an agent can do and what the person sees
  never drift apart.
- **Two texts per error.** An exception keeps its exact text for agents; the
  card shows a short line written for a person (`execution/person_line.py`,
  `frontend/src/lib/errorCopy.ts`). Tests count the raises without a line.
- **Notes per change.** Each branch writes its decisions to
  `docs/notes/<date>-<branch>.md`. One shared notes file made every open PR
  conflict whenever another merged. The old shared files are in
  `docs/notes/legacy/`, and the older per-feature `docs/*-notes.md` files stay
  where they are; neither takes new entries.

## Pitfalls that keep biting

- **Two node registries.** The TypeScript and JSON catalogs must change
  together; `check-node-contracts.mjs` compares only their node ids.
  `scripts/export-node-defs.ts` regenerates the JSON from the
  TypeScript but undoes JSON-only fixes on four nodes (`gemini-tts`, `veo-3`,
  `gemini-omni-flash`, `quiver-arrow-generate`), so read its diff.
- **Generated files.** `docs/MODEL_REFERENCE.md`, the route tables and the Krea
  catalog nodes are generated. Edit the source and rerun the generator.
- **Provider docs, read literally.** Most provider bugs came from guessing an
  endpoint path or a parameter name from a neighbouring API, or from a model
  that was retired in release notes. Check each route's request shape and price
  against the provider's own pages, and record unconfirmed prices as such.
- **Real data on a dev machine.** Importing the backend or running it with
  defaults writes to `~/.nebula`, the real `settings.json` and `output/`. Tests
  and second instances use a temp `HOME` plus `NEBULA_SETTINGS_PATH`,
  `NEBULA_STATE_DIR` and `NEBULA_OUTPUT_ROOT`, and keep off ports 8000-8010,
  where the person's own backend runs. Recipe: CONTRIBUTING.md.
- **Tests that read the repo from disk.** Wording, apostrophe, banned-phrase,
  internal-id and bidi scans read source files and docs, so a docs-only change
  can fail them. `npm --prefix frontend run check:ratchets` runs just those.
- **The startup bundle budget.** `frontend/scripts/check-build-budget.mjs` fails
  the build when the entry or startup set exceeds its limit. The project list
  loads the catalog and stores first. The canvas, library, Run toolbar and
  keyboard shortcuts load together in `CanvasWorkspace` on idle or when a
  project opens. New panels and modals load lazily through `lib/deferredChunks.ts`.
- **Terminal events at reconnect.** A WebSocket reconnect can drop
  `graphComplete`. Anything waiting on a final event needs a reset path.
- **Root-only behaviour in cloud machines.** Cloud sessions often run as root,
  which ignores file permissions; tests that remove read or write permission
  carry `@pytest.mark.unprivileged` and skip there.

## Where to read more

- [README.md](README.md): features and the quickstart.
- [CONTRIBUTING.md](CONTRIBUTING.md): checks, isolated instances, adding a node.
- [docs/CONVENTIONS.md](docs/CONVENTIONS.md): the detailed coding rules.
- [RISK-TIERS.md](RISK-TIERS.md): what review a change needs before merge.
- [docs/MCP-SETUP.md](docs/MCP-SETUP.md): the agent surface (CLI, MCP, limits,
  proposals).
- [docs/contracts/README.md](docs/contracts/README.md): the contracts.
