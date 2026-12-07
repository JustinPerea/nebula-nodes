---
name: qa
description: >
  Run QA tests for Nebula Nodes. Analyzes git diff to determine affected areas,
  routes to app-specific sub-skills (qa-web, qa-cli), executes diff-targeted UI,
  CLI, and accessibility checks against an isolated localhost instance, and
  writes a concise QA report. Uses droid-control for interactive testing.
---

# QA Orchestrator

**SCOPE: This skill performs manual/functional QA only -- verifying that Nebula Nodes works by interacting with it as a real person would (browser UI, accessibility tree, keyboard navigation, and interactive terminal). Do NOT run or report on CI checks, linting, ESLint, typecheck, unit tests, or static analysis. Those are handled by separate workflows.**

## Step 1: Load Configuration

Read `.factory/skills/qa/config.yaml` for environment URLs, isolation rules, personas, and app definitions.

For every affected interactive app, invoke the `droid-control` skill before interacting with the app. Follow its routing tables:

- Load the target driver selected for the app (`agent-browser` for `web`, `tuistory` through `tctl` for `cli`).
- Use the Capture and Verify stages on every run.
- Load Compose only when both `video_evidence: true` and `droid_control.compose: true` in `.factory/skills/qa/config.yaml`.
- When `droid_control.compose: false`, never invoke Compose. Keep raw captures and text snapshots as evidence.

Treat `video_evidence` and `droid_control.compose` as runtime toggles. Read them from `.factory/skills/qa/config.yaml` on every run and keep all branch behavior conditional on those values.

## Step 2: Determine Target Environment

Use `default_target` from `.factory/skills/qa/config.yaml` (`local`) unless explicitly overridden.
Enforce every isolation restriction on every run:

- NEVER connect to or scan ports `8000-8010`.
- NEVER touch `~/.nebula`, the repository root `settings.json`, or any live user Nebula instance.
- NEVER start paid AI model generation runs or inject real provider API keys.
- NEVER print or embed a person-session token (`#nebula-person=...`) in `qa-results/report.md`, stdout logs, or artifacts.

## Step 3: Analyze Git Diff

Inspect the diff against the PR base branch (for example `git diff --name-only origin/<base>...HEAD`, or working tree + staged diff when running locally). Map changed file paths to apps using `apps.<name>.path_patterns` in `.factory/skills/qa/config.yaml`.

Files that do not match any app's `path_patterns` (such as `.factory/skills/**`, `docs/**`, `.github/**`, or root config files) are not associated with any app. Do NOT run app test flows for them.

For each affected app:

- Load ONLY that app's sub-skill (`.factory/skills/qa-<app-name>/SKILL.md`).
- Run only diff-relevant flows plus adjacent integration flows and targeted ad-hoc tests for the diff.

For apps NOT affected by the diff:

- Do NOT load or run their sub-skill, flows, or pre-flight checks.

If NO app is affected by the diff (for example, docs-only, CI-only, or QA-skill-only changes), write `./qa-results/report.md` reporting a single `:grey_question: INCONCLUSIVE` row: `"No app code changed -- QA not applicable for this diff."` Do NOT start servers or run app flows.

## Step 4: Pre-flight Checks (app-specific only)

Run pre-flight checks ONLY for apps affected by the diff:

- Verify `droid-control@factory-plugins` is active for any affected interactive app.
- For `web`: verify `backend/.venv/bin/python` (or `python3` with `backend/requirements.txt`) and `frontend/node_modules` are present, then start the isolated local backend on port `8155` and Vite on port `5275` per `.factory/skills/qa-web/SKILL.md`.
- For `cli`: verify `backend/.venv/bin/python -m nebula --help` runs and start the isolated local backend on port `8155` per `.factory/skills/qa-cli/SKILL.md`.
- Only when both `video_evidence: true` and `droid_control.compose: true` in `config.yaml`: verify `droid-control` Compose prerequisites (`${DROID_PLUGIN_ROOT}/fframes`, `cargo`, `clang`/`libclang`, `libx264`, `ffmpeg`/`ffprobe`, and `asciinema/agg` as invoked by `render-showcase.sh`). Never build `fframes` or install Compose prerequisites when Compose is off.

If a pre-flight check fails for an affected app, report that app's affected test case(s) as `:no_entry: BLOCKED` with the exact error and remediation steps, and still continue with any other affected app.

## Step 5: Execute Diff-Relevant Flows Only

For each affected app, read `.factory/skills/qa-<app-name>/SKILL.md` and treat its flows as a **menu**, not a blanket checklist:

1. Read the diff carefully and select the flows that exercise the changed screens, routes, components, or CLI commands.
2. Include adjacent integration checks that prove the change connects cleanly to surrounding workspace chrome or CLI behavior.
3. Include accessibility and visual consistency verification whenever UI markup, styling, focus handling, or keyboard navigation changed.
4. Skip completely unrelated flows.
5. Write targeted ad-hoc tests when no menu flow directly covers the new or modified behavior.
6. Do NOT run vitest, pytest, eslint, tsc, or any static analysis suite.

## Step 6: Evidence Capture

Generate a unique `RUN_ID` (for example `${RUN_ID:-qa-$(date +%Y%m%d-%H%M%S)}`) and store artifacts under `./qa-results/$RUN_ID/`.
Use **text and accessibility-tree snapshots as primary evidence** so evidence renders inline in PR comments without external hosting dependencies.

For CLI/TUI (`qa-cli`):

- Use the `droid-control` terminal route and its `tctl` wrapper with a run-scoped session name. Never launch raw `tuistory` directly.
- Capture terminal state as labeled fenced code blocks; wait for output to change between captures so each snapshot proves a distinct step.
- When `video_evidence: true`, let `droid-control` Capture record a `.cast` file alongside text snapshots. Keep raw `.cast` files as workflow artifacts; only upload playable MP4 output if `droid_control.compose: true` renders one.

For web UI (`qa-web`):

- Use the `droid-control` web route (`agent-browser`), Capture, and Verify atoms.
- Capture accessibility-tree snapshots as primary text evidence and save `.png` screenshots under `./qa-results/$RUN_ID/` for workflow artifact upload.
- When `video_evidence: false` (or when any upload fails): do NOT embed `![image](url)` markdown in `report.md`; reference the saved screenshot filenames under `./qa-results/$RUN_ID/` and note they are in the downloadable workflow artifacts.

**Video evidence (conditional on `video_evidence: true` in `config.yaml`):**

1. Use `droid-control` Capture to record one video per interactive flow (never one recording for the whole run).
2. When `droid_control.compose: false`, keep the driver's verified raw output (WebM for browser flows; `.cast` for terminal flows in artifacts only).
3. When `droid_control.compose: true`, hand each raw recording to `droid-control` Compose to render `./qa-results/$RUN_ID/<flow-slug>.mp4` using a `single` layout and the literal `"preset": "factory"` (60 seconds or less, trimmed dead time, concise title card). Never offer or select any other Compose preset.
4. Verify the output file exists and is non-empty. If Capture or Compose fails, retry once; if it still fails, fall back to text snapshots and retain raw captures in artifacts.
5. Upload verified playable recordings (`.webm` or `.mp4`, never `.cast`) to GitHub's user-attachments endpoint using `QA_EVIDENCE_TOKEN` (classic PAT with `repo` scope) and `REPO_ID`, checking the live HTTP response with `jq -e '.url'`.
6. Place each verified video URL on its own bare line in the Evidence section (never wrapped in `![...](...)`); screenshots uploaded the same way use `![name](asset-url)`. If upload fails or `QA_EVIDENCE_TOKEN` is absent, fall back to text snapshots and artifact filenames.

Never include raw person tokens, environment secrets, or local file paths containing credentials in any snapshot, screenshot, or report.

## Step 7: Test Quality Gate

1. **Change-specific first:** at least half the test rows must directly exercise the PR's behavioral change.
2. **Integration checks:** verify the change integrates cleanly with adjacent UI or CLI surfaces.
3. **No unrelated flows:** stay scoped to the diff.
4. **No automated test suites:** manual/functional interaction only.
5. **Negative testing:** include at least one negative or boundary test related to the change (for example, empty/missing key state, person-locked tab refusal, invalid CLI argument).
6. **Interactive execution:** drive the real running app through `droid-control`.
7. **Inconclusive if unsure:** report `:grey_question: INCONCLUSIVE` rather than a false `:white_check_mark: PASS`.

## Step 8: Handle Failures & Cleanup

**Never silently skip a flow.** If a flow cannot complete, report it as `:no_entry: BLOCKED` with what was attempted and how to fix it, then continue to the remaining flows.

Always clean up at the end of the run (even on failure): stop the isolated backend (`8155`) and Vite (`5275`) processes and delete the temporary `HOME`/state/output directory.

## Step 9: Generate Report

Write `./qa-results/report.md` following `.factory/skills/qa/REPORT-TEMPLATE.md`:

- Start with `## QA Report` followed immediately by the results table.
- Use exact result markers: `:white_check_mark: PASS`, `:x: FAIL`, `:no_entry: BLOCKED`, `:warning: FLAKY`, `:grey_question: INCONCLUSIVE`.
- Keep it concise: table + `### Action Required` (only when failures/blockers exist) + a single collapsed `<details><summary>Screenshots & Evidence</summary>` block.
- Do NOT include setup/startup steps as test rows, verbose diff summaries, or metadata tables.

## Step 10: Suggest Skill Updates (Failure Learning)

Read `failure_learning` from `.factory/skills/qa/config.yaml`.
When `failure_learning: suggest_in_report`, check if any `:no_entry: BLOCKED` or `:x: FAIL` result uncovered a genuinely new **testing environment insight** not already documented under Known Failure Modes (do NOT suggest fixes for expected PR changes or bad selectors). If so, append:

```markdown
## Suggested Skill Updates (N issues found)

| # | Severity | File | Issue | Fix Prompt |
| --- | --- | --- | --- | --- |
| 1 | <emoji> <level> | `<file>` | <short description> | <details><summary>Copy</summary><br>`<self-contained prompt>`</details> |
```

Severity levels: `🔴 Breaking`, `🟡 Degraded`, `🔵 Info`. Omit this section completely when no new environment insight was found, and never write `qa-results/skill-updates.json` when `failure_learning` is `suggest_in_report`.
