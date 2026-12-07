# 2026-12-06 chore/weekly-ci-and-fixed-test-dates

Follow-ups to #319, which found main's tests failing with no new commit
because dates written into them had passed.

- **Weekly CI.** `ci.yml` also runs on a schedule, Mondays at 06:41 UTC, on
  main's latest commit, plus `workflow_dispatch` to run it by hand. Off the
  hour because GitHub delays or drops scheduled runs at the top of the hour.
  From GitHub's "Events that trigger workflows" page (read 2026-12-06): a
  failed scheduled run emails the person who last changed the cron line, and
  in a public repository schedules turn off after 60 days with no activity;
  re-enable them from the Actions tab. Weekly and by-hand runs get their own
  concurrency group; pushes and pull requests keep one group per ref, as
  before. Sharing main's group, a weekly or by-hand run on main would cancel a
  push's run (a cancelled check on that commit) or be cancelled by one. The
  finder review caught it for the schedule, the final review for
  `workflow_dispatch`.
- **Fixed day in tests.** `backend/tests/conftest.py`'s
  `fixed_day_for_route_retirement` now also pins `retired_nodes._today` (as a
  `date`) at 2026-11-30, beside `node_route._today`. Every retired-model
  shutdown date is before that day, so tests see what they saw on the real
  clock. The frontend's `todayIso()` in `lib/directRoute.ts` reads a hook that
  `tests/setup.ts` sets: 2026-11-30 while `Date` is real, and the faked day for
  a test that fakes `Date` (those tests choose their own day, as backend tests
  patch `_today`). The hook sits behind `import.meta.env.MODE === 'test'`, so
  the build drops it; `check-dev-only-code.mjs`, part of `npm run build`, now
  fails the build if `__nebulaRetirementDay` reaches a built asset. `idolRound12.test.ts` no longer fakes `Date` for this.
- **Guards.** `backend/tests/test_fixed_test_day.py` fails if the conftest pin
  stops covering either hook, or if `frontend/tests/setup.ts` fixes a
  different day. A `directRoute.test.ts` test checks the
  frontend's fixed day on the real clock and a faked day; with the setup pin
  removed it and `idolRound12` fail (checked).
- **Not pinned.** `handlers/veo.py`'s `previews_retired` reads the wall clock,
  but its date (2026-10-22) has passed, so its answer can't change again.
  The moodboard reader prices a read by today's price row
  (`moodboard_reader.py`); its tests pass `today=` (10 calls).
  `moodboard_adapters._is_date` only refuses a "checked" date in the future,
  which can't start failing as time passes.
- **Checks run.** The 68 backend test files that touch `node_route`,
  `retired_nodes` or the migrations pass (3,896 tests); the four frontend files
  that test route retirement pass (454 tests).
