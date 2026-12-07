---
name: qa-cli
description: >
  QA tests for the Nebula Nodes CLI (`python -m nebula`). Runs interactive
  terminal flows through droid-control (tuistory/tctl) against an isolated
  localhost backend on port 8155 without touching ports 8000-8010 or ~/.nebula.
---

# QA Sub-Skill: Nebula Nodes CLI (`qa-cli`)

Use the `droid-control` skill for all terminal interactions. Route commands through `droid-control`'s `tuistory` backend and `tctl` wrapper with a unique run-scoped session name (`--cols 110 --rows 36`). Never launch raw `tuistory` directly. Use Capture and Verify on every run, and load Compose only when both `video_evidence: true` and `droid_control.compose: true` in `.factory/skills/qa/config.yaml`.

## Testing Target & Isolation

Always run the CLI from the checked-out repository against an isolated backend on port `8155` with temporary state directories. **Never point at ports 8000-8010, `~/.nebula`, or a user's live canvas, and never start paid model runs.**

1. Start the isolated backend before running backend-connected CLI flows:
   ```bash
   QA_TMP=$(mktemp -d)
   mkdir -p "$QA_TMP/home" "$QA_TMP/state" "$QA_TMP/output"
   printf '{}\n' > "$QA_TMP/settings.json"
   env -u FACTORY_API_KEY -u QA_EVIDENCE_TOKEN \
     HOME="$QA_TMP/home" NEBULA_SETTINGS_PATH="$QA_TMP/settings.json" \
     NEBULA_STATE_DIR="$QA_TMP/state" NEBULA_OUTPUT_ROOT="$QA_TMP/output" \
     backend/.venv/bin/python backend/devserver.py \
     --port 8155 --ui http://127.0.0.1:5275 --no-reload 2>"$QA_TMP/backend.stderr" &
   BACKEND_PID=$!
   BACKEND_READY=0
   for _ in $(seq 1 30); do
     if curl -fsS --max-time 2 http://127.0.0.1:8155/api/health >/dev/null 2>&1; then
       BACKEND_READY=1
       break
     fi
     if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
       echo "Isolated backend exited early:" >&2
       cat "$QA_TMP/backend.stderr" >&2 || true
       break
     fi
     sleep 1
   done
   [ "$BACKEND_READY" -eq 1 ] || { echo "Isolated backend failed to become ready on 127.0.0.1:8155" >&2; exit 1; }
   ```
2. Invoke every CLI command with explicit backend targeting and isolated `HOME`:
   - Set `HOME="$QA_TMP/home"` and `NEBULA_URL="http://127.0.0.1:8155"`, and pass `--url http://127.0.0.1:8155` to `backend/.venv/bin/python -m nebula`.
   - In CI, unset `CI` (`env -u CI`) when launching interactive terminal sessions if terminal formatting depends on TTY detection.
3. Capture terminal snapshots via `droid-control` after each distinct command completes, verifying output changed between snapshots.

## Menu of Diff-Selectable Test Flows

Select only the flows relevant to the PR diff (plus at least one negative/boundary test).

### Flow 1: CLI Help & Command Discovery (`nebula/__main__.py`, `backend/cli/parser.py`)
- **When to select:** Any change to `nebula/**`, `backend/cli/__main__.py`, or `backend/cli/parser.py`.
- **What to verify:**
  1. Run `backend/.venv/bin/python -m nebula --help` inside the routed terminal session.
  2. Confirm exit status `0`, the start-hint line (`New here? Start with \`nebula context\``), `--url URL`, and the expected command list (including any newly added command).
  3. Run `<subcommand> --help` for each subcommand touched in the diff and verify clean usage formatting.

### Flow 2: Read-Only Canvas, Catalog & Status Inspection
- **When to select:** Changes touching read-only CLI commands, `backend/cli/client.py`, or `backend/cli/formatter.py`.
- **What to verify (all targeting `--url http://127.0.0.1:8155`):**
  1. Run `context`, `nodes --all`, `info text-input`, `keys`, `providers`, `projects`, `graph`, `look`, `spend`, `status`, `agents`, and `trash list` (pick the subset matching the diff plus `context`).
  2. Confirm output renders cleanly in the 110x36 terminal with zero tracebacks, reflects the isolated empty `settings.json` state (no leaked keys), and matches expected formatting for the diff.

### Flow 3: Non-Paid Isolated Canvas Mutations (Diff-Targeted Only)
- **When to select:** Only when the diff modifies graph-editing or project-management CLI commands (`project`, `create`, `set`, `connect`, `disconnect`, `rename`, `move`, `delete`, `apply`, `undo`, `moodboard`, `character`, `style`).
- **What to verify (against `--url http://127.0.0.1:8155` only):**
  1. Exercise the modified command(s) on a local non-paid node (for example `text-input`) in the isolated backend.
  2. Confirm `graph` or `look` reflects the change accurately, and verify `undo` or `delete` cleans it up when applicable.
  3. **NEVER** execute `run`, `run-all`, or `quick` against paid provider nodes.

### Flow 4: Argument Parsing & Error Handling (Negative Tests)
- **When to select:** Always include at least one negative test for every `qa-cli` run.
- **What to verify:**
  1. Invoke a mistyped subcommand (for example `backend/.venv/bin/python -m nebula nodez`) and verify `NebulaArgumentParser` exits non-zero (status 2) with concise usage and a `"Did you mean nodes?"` suggestion.
  2. Invoke a mistyped flag on a changed subcommand and confirm command-scoped usage plus option suggestion.
  3. Point `--url` at an unused loopback port (outside `8000-8010`, for example `http://127.0.0.1:8199`) and confirm a clear connection error message with no unhandled traceback.

## Cleanup

Always stop the isolated backend and remove temporary directories after running CLI flows:

```bash
kill "$BACKEND_PID" 2>/dev/null || true
wait "$BACKEND_PID" 2>/dev/null || true
rm -rf "$QA_TMP"
```

## Known Failure Modes

1. **Defaulting to port 8000.** Omitting `--url http://127.0.0.1:8155` and `NEBULA_URL` causes the CLI to target `http://localhost:8000` (a live Nebula instance). Always set both `NEBULA_URL` and `--url`.
2. **Missing Python virtual environment.** `backend/.venv/bin/python` must exist with `backend/requirements.txt` installed; if missing in a fresh checkout, report as `:no_entry: BLOCKED` and instruct running `bash scripts/setup.sh` (or creating `backend/.venv` in CI).
3. **Hidden command aliases.** `describe` aliases `info` and `find` aliases `nodes` in `backend/cli/parser.py`; they are intentionally omitted from `--help` output.
4. **Paid execution commands.** Commands like `run`, `run-all`, and `quick` invoke model execution; never run them with provider keys during QA.
