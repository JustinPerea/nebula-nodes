---
name: qa-web
description: >
  QA tests for the Nebula Nodes web app (React + Vite frontend backed by FastAPI).
  Starts an isolated localhost dev instance on ports 8155/5275 with temp state and
  runs diff-selected UI, studio, and WCAG 2.1 AA accessibility checks via droid-control.
---

# QA Sub-Skill: Nebula Nodes Web (`qa-web`)

Invoke the `droid-control` skill before any browser interaction. Use its web route (`agent-browser`), Capture, and Verify stages for all browser mechanics, accessibility snapshots, and screenshots. Load Compose only when both `video_evidence: true` and `droid_control.compose: true` in `.factory/skills/qa/config.yaml`.

## Testing Target (Strategy 2: Isolated Local Dev Server)

Nebula Nodes is a local studio with no remote preview deployments. Always test the checked-out branch against a fresh, isolated local instance following `CONTRIBUTING.md#running-a-second-isolated-dev-instance`. Never fall back to any remote URL, and **never touch ports 8000-8010, `~/.nebula`, or the repo root `settings.json`**.

### Starting the Isolated Instance

1. Create temporary isolated state with an empty settings file (zero provider keys):
   ```bash
   QA_TMP=$(mktemp -d)
   mkdir -p "$QA_TMP/home" "$QA_TMP/state" "$QA_TMP/output"
   printf '{}\n' > "$QA_TMP/settings.json"
   ```
2. Start the backend on port `8155` pinned to UI origin `http://127.0.0.1:5275` with CI secrets stripped from its environment (`env -u FACTORY_API_KEY -u QA_EVIDENCE_TOKEN`):
   - For **verified `person` flows** (Settings, Chat, proposals, permanent trash purge), start `backend/devserver.py` attached to a PTY (for example via Python `pty` or `script`, wrapped in `env -u FACTORY_API_KEY -u QA_EVIDENCE_TOKEN`) so `stdout.isatty()` is true and it prints the one-time person link (`http://127.0.0.1:5275/#nebula-person=<token>&backend=http://127.0.0.1:8155`). Capture that URL in a shell variable in memory without writing the token to logs, reports, or artifacts.
   - For **unverified tab flows** (or when only read-only canvas checks are needed), plain background launch is fine:
     ```bash
     env -u FACTORY_API_KEY -u QA_EVIDENCE_TOKEN \
       HOME="$QA_TMP/home" NEBULA_SETTINGS_PATH="$QA_TMP/settings.json" \
       NEBULA_STATE_DIR="$QA_TMP/state" NEBULA_OUTPUT_ROOT="$QA_TMP/output" \
       backend/.venv/bin/python backend/devserver.py \
       --port 8155 --ui http://127.0.0.1:5275 --no-reload 2>"$QA_TMP/backend.stderr" &
     BACKEND_PID=$!
     ```
3. Poll the isolated backend health endpoint with a bounded retry loop so crashes fail fast:
   ```bash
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
4. Start Vite pinned strictly to port `8155` (this disables the 8000-8010 backend scan and locks `/api` and `/ws` proxies to `127.0.0.1:8155`) and poll with a bounded retry loop:
   ```bash
   env -u FACTORY_API_KEY -u QA_EVIDENCE_TOKEN VITE_NEBULA_BACKEND_PORT=8155 \
     npm --prefix frontend run dev -- --host 127.0.0.1 --port 5275 --strictPort 2>"$QA_TMP/vite.stderr" &
   VITE_PID=$!
   VITE_READY=0
   for _ in $(seq 1 30); do
     if curl -fsS --max-time 2 http://127.0.0.1:5275/ >/dev/null 2>&1; then
       VITE_READY=1
       break
     fi
     if ! kill -0 "$VITE_PID" 2>/dev/null; then
       echo "Isolated Vite server exited early:" >&2
       cat "$QA_TMP/vite.stderr" >&2 || true
       break
     fi
     sleep 1
   done
   [ "$VITE_READY" -eq 1 ] || { echo "Isolated Vite failed to become ready on 127.0.0.1:5275" >&2; exit 1; }
   ```
5. Verify no network requests target ports `8000-8010`. If either server fails to start or port `8155`/`5275` is unavailable, report web tests as `:no_entry: BLOCKED` with the startup error rather than falling back to another port.

### Authentication & Safety Rules

- Opening the devserver's `#nebula-person=...` URL connects the tab as the `person` persona (the app strips the fragment from the address bar immediately). Never log, print, or screenshot the raw token URL.
- Opening `http://127.0.0.1:5275` directly connects as `unverified_tab`, where person-only actions stay locked and `PersonRequiredBanner` / person-lock messages remain enforced.
- Never enter real API keys or trigger paid provider executions (`Run` / `Run all` on keyed nodes). With `settings.json` set to `{}`, keyed nodes stay safely key-locked.

## Menu of Diff-Selectable Test Flows

Select only the flows relevant to the PR diff (plus adjacent integration flows and at least one negative/boundary check).

### Flow 1: Projects Home (`ProjectHome`, `projectStore`, `asset-trash`)
- **When to select:** Changes touching `frontend/src/components/projects/**`, `frontend/src/store/projectStore.ts`, `backend/services/project_store.py`, or project routes.
- **What to verify (`person`):**
  1. Projects Home renders cleanly with empty/initial project list and zero console errors.
  2. Create a new project, verify it opens or appears in the project list, rename it, return to Projects Home, and confirm the updated name persists across reload.
  3. Delete a project into Recently deleted, verify the undo/trash state appears, restore it or confirm trash listing updates accurately.
  4. Open and close the Home Settings dock from the Settings control.
  5. Verify keyboard navigation (`Tab`, `Enter`, `Escape`) and visible focus rings across project cards and dialogs.
- **Negative check (`unverified_tab`):** Confirm person-only actions (such as permanent trash deletion or Settings edits) display person-lock feedback and do not succeed without a verified person session.

### Flow 2: Canvas Workspace & Graph Interaction (`Canvas`, `NodeLibrary`, `NodeInspectorPopover`, `WorkspaceRail`, `Toolbar`, `CanvasTabs`)
- **When to select:** Changes touching `frontend/src/components/Canvas*`, `nodes/**`, `edges/**`, `panels/NodeLibrary*`, `panels/NodeInspector*`, `panels/Toolbar*`, `WorkspaceRail*`, `frontend/src/store/graphStore.ts`, or `backend/data/node_definitions.json`.
- **What to verify (`person`):**
  1. Open a project into the Canvas view and confirm `CanvasTabs` (`Workspace views` nav) marks `Canvas` with `aria-current="page"`.
  2. Use the `WorkspaceRail` (`Workspace navigation` nav) with keyboard arrows (`ArrowDown`, `ArrowUp`, `Home`, `End`) to traverse rail items (`Add nodes`, `Open assets`, `Open run history`, `Search commands and nodes`, `Open help and onboarding`, `Open settings`), open `Add nodes`, and press `Escape` to close the dock.
  3. Add a node from `NodeLibrary` onto the canvas, select it, and click its `Show node settings` action button (or toggle the inspector from the Command Palette) to verify `NodeInspectorPopover` opens with editable parameters and updates reflect cleanly.
  4. Exercise `Toolbar` controls (zoom in/out, fit view, actions menu) and verify a keyed model node shows its missing-key / run-scope lock cue without allowing a paid run when `settings.json` is `{}`.
  5. Toggle between `Canvas` and `Creator Studio` in `CanvasTabs` and return without losing graph state.

### Flow 3: Settings & Provider Readiness (`SettingsPanel`, `Providers`, `Preferences`, `Storage`)
- **When to select:** Changes touching `frontend/src/components/panels/settings/**`, `ProviderReadinessBadge`, `ProviderRecoveryStatus`, or settings endpoints.
- **What to verify (`person`):**
  1. Open Settings from Projects Home and from the Canvas `Open settings` rail item.
  2. Switch across all three tabs: `Providers`, `Preferences` (`Runs`, `Canvas`, `Agent`, `Personal agents`, `Agent spending`), and `Storage` (`Help & advanced`).
  3. Expand/collapse individual provider rows (`Add key`, `How to connect`) under `Providers`, verify empty-state behavior when `settings.json` is `{}`, and check `ProviderReadinessBadge` states in `NodeLibrary` or `CreateComposer` when readiness UI changed.
  4. Confirm no raw secret values, tokens, or unexpected credentials appear in the DOM, accessibility tree, console, or saved screenshots.
- **Negative check (`unverified_tab`):** Verify opening Settings without a person session preserves person-lock restrictions cleanly.

### Flow 4: Command Palette, Keyboard Shortcuts, Chat & Run History Drawers
- **When to select:** Changes touching `CommandPalette*`, `KeyboardShortcuts*`, `ChatLauncher*`, `ChatPanel*`, `RunHistoryPanel*`, `AgentLog*`, `AgentNotes*`, `DeferredPanels*`, or `ModalPortal*`.
- **What to verify (`person`):**
  1. Open the Command Palette (`Search commands and nodes` button or `Cmd/Ctrl+K`), search for a node or command, navigate results with arrow keys, and dismiss with `Escape`.
  2. Press `?` on the canvas (with focus outside text inputs) to open the Keyboard Shortcuts modal dialog; verify focus stays inside the dialog and `Escape` or `?` closes it cleanly without dismissing an underlying left dock.
  3. Open `Open run history` and the Chat drawer (`ChatLauncher`), confirming deferred lazy chunks load cleanly with no broken fallback and `Escape` respects modal-over-drawer precedence.
- **Negative check:** Pressing `?` while typing inside a text input or search box must NOT open the Keyboard Shortcuts dialog.

### Flow 5: Studios (`CreateView`, `CinemaStudioView`, `CharacterStudioView`, `MoodboardStudioView`)
- **When to select:** Changes touching `create-studio/**`, `cinema-studio/**`, `character-studio/**`, `moodboard-studio/**`, `editor/**`, `video-editor/**`, `StudioBoundary*`, or studio backend endpoints.
- **What to verify (`person`):**
  1. **Creator Studio:** Switch to `Creator Studio` via `CanvasTabs`, inspect the composer, style/gallery controls, and empty states, then return to `Canvas`.
  2. **Character Studio & Moodboard Studio:** Open `Open assets` from `WorkspaceRail`, create or open a character or moodboard into its studio view (or navigate via `#moodboard/<id>`), verify interactive controls and empty states render inside `StudioBoundary`, and return cleanly to `Canvas`.
  3. **Cinema Studio:** When Cinema Studio code changed, enter from a cinema node / shot flow and verify shot controls and framing UI render without errors.
- **Negative check:** Confirm studio views with missing/unconfigured provider keys stay safely non-executing and display clear readiness messaging instead of throwing runtime errors.

### Flow 6: Accessibility & Visual Consistency Gate (WCAG 2.1 AA + Responsive)
- **When to select:** Any change touching frontend layout, CSS (`frontend/src/styles/**`), components, typography, color tokens, modals, focus management, or interactive controls.
- **What to verify:**
  1. **Accessible names & semantics:** Inspect the accessibility tree for every changed screen; verify icon-only buttons have meaningful `aria-label` names, navigation landmarks have `aria-label`, modals use `role="dialog"` / `role="alertdialog"` and `aria-modal="true"`, and active tabs expose `aria-current="page"` or `aria-selected`.
  2. **Keyboard & focus:** Tab through primary interactive controls on the changed screen; confirm no keyboard traps, logical tab order, visible focus outlines, and working `Escape` dismissal.
  3. **Contrast & visual restraint:** Check text, badges, borders, and disabled buttons (`disabled-buttons.css`) for WCAG 2.1 AA readability and adherence to `slava-restraint` (`frontend/src/styles/slava-restraint.css`) styling.
  4. **Responsive viewports:** Capture accessibility snapshots and screenshots at desktop (`1440x980`) and mobile/narrow (`390x844`) viewports; confirm no horizontal overflow, clipped dialogs, or overlapping chrome.

## Cleanup

After all selected flows finish (even if a flow failed or blocked):

```bash
kill "$VITE_PID" "$BACKEND_PID" 2>/dev/null || true
wait "$VITE_PID" "$BACKEND_PID" 2>/dev/null || true
rm -rf "$QA_TMP"
```

## Known Failure Modes

1. **Accidental connection to ports 8000-8010.** Starting Vite without `VITE_NEBULA_BACKEND_PORT=8155` causes `/api` proxying to default to `8000` and triggers port scanning across `8000-8010`. Always export `VITE_NEBULA_BACKEND_PORT=8155` and confirm `/api/health` on `8155` first.
2. **Backend runs unverified without a TTY.** `backend/devserver.py` only prints the `#nebula-person=<token>` link when `stdout.isatty()` is true. Launching it with plain output redirection leaves Settings, proposals, and chats locked; allocate a PTY when testing `person` flows.
3. **Deferred lazy chunks on cold open.** Panels such as `SettingsPanel`, `CommandPalette`, `RunHistoryPanel`, `ChatPanel`, `NodeInspectorPopover`, and `KeyboardShortcutsDialog` preload after first paint (`frontend/src/lib/deferredChunks.ts`). Wait for idle preload or the panel's visible landmark before asserting controls.
4. **Never trigger paid provider runs.** Keep `NEBULA_SETTINGS_PATH` pointing to an empty `{}` file; keyed nodes intentionally lock `Run` when keys are absent, which is expected safe behavior in QA.
5. **Port conflict on 8155 or 5275.** Stale background processes from an interrupted run can occupy `8155` or `5275`. Verify both ports are free before launch and always stop PIDs in cleanup.
