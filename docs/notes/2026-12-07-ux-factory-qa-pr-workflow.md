# 2026-12-07 ux/factory-qa-pr-workflow

Added the modular Factory QA skill and an informational GitHub Actions PR
workflow so pull requests can run automated browser UI, accessibility, and CLI
QA against an isolated local Nebula Nodes instance.

- **Project plugin enablement (`.factory/settings.json` and `.gitignore`).**
  Registered the `factory-plugins` marketplace (`Factory-AI/factory-plugins`)
  and enabled `droid-control@factory-plugins` at project scope. Root
  `.gitignore` ignores `settings.json` globally, so `!/.factory/settings.json`
  was added right below `!/.claude/settings.json`, along with `/qa-results/` for
  local QA run output.
- **Modular QA skills (`.factory/skills/qa/`, `qa-web`, `qa-cli`).**
  - `qa/config.yaml` is the single runtime source of truth for `imagemagick`,
    `video_evidence`, `droid_control.compose`, diff path patterns, isolated
    localhost ports (`8155` backend, `5275` Vite), and `suggest_in_report`
    failure learning. Skill prose and the workflow read these flags at run time
    rather than hardcoding install-time values.
  - `qa-web/SKILL.md` uses Strategy 2 (isolated local dev server per
    `CONTRIBUTING.md#running-a-second-isolated-dev-instance`) with
    `VITE_NEBULA_BACKEND_PORT=8155`, temporary `HOME`/`NEBULA_SETTINGS_PATH`/
    `NEBULA_STATE_DIR`/`NEBULA_OUTPUT_ROOT`, and empty `{}` settings so QA never
    touches ports `8000-8010`, `~/.nebula`, or paid model keys. It also notes
    that `backend/devserver.py` only prints the `#nebula-person=...` link when
    `stdout.isatty()` is true, so verified `person` flows allocate a PTY while
    `unverified_tab` flows verify person-lock enforcement directly.
  - `qa-cli/SKILL.md` drives `backend/.venv/bin/python -m nebula` through
    `droid-control`'s `tuistory`/`tctl` route pinned to `--url http://127.0.0.1:8155`.
- **Informational PR workflow (`.github/workflows/qa.yml`).**
  - Triggers on `pull_request` and `workflow_dispatch`, uses PR-scoped
    concurrency cancellation, pins all GitHub Actions by commit SHA matching
    `.github/workflows/ci.yml`, uploads `qa-results/` with 14-day retention, and
    posts or updates a single sticky PR comment marked with `<!-- qa-report -->`.
  - Runs as informational (`continue-on-error: true` on the QA step) and skips
    `droid exec` cleanly with an actionable `BLOCKED` report when
    `FACTORY_API_KEY` is not yet configured or on read-only fork PRs.
- **Review follow-up fixes.**
  Piped `gh api --paginate --slurp` into `jq -r` (GitHub CLI forbids
  combining `--slurp` with `--jq`), switched `agg` installation to the
  SHA-256-verified `asciinema/agg` `v1.9.0` release binary, gated
  `QA_EVIDENCE_TOKEN` in workflow `env:` expressions on
  `video_evidence == 'true'`, expanded token scrubbing to walk all text files
  under `qa-results/`, updated Compose prerequisites in `qa/SKILL.md` to
  `droid-control`'s `fframes` toolchain, and replaced unbounded server
  readiness `until` loops with bounded 30-second PID-checked loops in
  `qa-web` and `qa-cli`.
- **Adversarial review follow-up fixes.**
  Added `continue-on-error: true` to external QA setup, artifact upload, and
  PR comment steps with an explicit `Record QA setup failure` fallback report
  and read-only token handling (`dependabot[bot]` skip plus HTTP 403 warning
  guard); hardened the token scrubber to unlink symlinks before walking with
  `followlinks=False` and apply byte-level redaction across non-binary files
  (always including `report.md` and `qa-output.txt`, plus `[ ! -L ]` guards on
  summary/comment reads); pinned `tuistory@0.12.0` and upgraded
  `actions/upload-artifact` to `v7.0.2` (Node 24); added
  `.factory/settings.json` and `.factory/skills/qa*` to both
  `.claude/high-tier-paths` and `RISK-TIERS.md`; and stripped
  `FACTORY_API_KEY` and `QA_EVIDENCE_TOKEN` from local `devserver.py` and Vite
  launches in `qa-web` and `qa-cli`.
- **High-tier notice (`RISK-TIERS.md`).**
  Touches `.github/workflows/qa.yml`, `.claude/high-tier-paths`, and
  `RISK-TIERS.md`, which are High tier under `RISK-TIERS.md`. Opened for review
  without merging; repository owner must also add the `FACTORY_API_KEY` GitHub
  Actions secret before live CI QA runs activate.
