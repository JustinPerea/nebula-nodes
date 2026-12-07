# 2026-12-06 fix/tests-past-their-dates

Main failed CI on 2026-12-06 with no new commits since its last green run
(b8039ec6, 2026-11-24). The failing tests had dates written into them that are
now in the past.

- **gpt-image-1.5.** OpenAI retires the model on its API on 2026-12-01, and
  `node_route.DIRECT_RETIRES` moves the node to fal from that day. Five tests
  in `test_maker_routes_openai.py` and one in `idolRound12.test.ts` check the
  OpenAI route and its price, so after the date they saw the fal route. They
  now pin the day before (2026-11-30): an autouse fixture on
  `node_route._today` in the backend file, fake `Date` in the frontend test. The
  test of the shutdown itself still sets 2026-12-01.
- **Recently deleted.** Three tests in `test_world_labs_stamp_fix23.py` put a
  project in the trash with `deletedAt` 2026-10-31. The window is 30 days, so
  from 2026-11-30 the trash sweep removed it and the deletes failed. They now
  use yesterday's date.
- **Not done here.** CI runs only on pushes and PRs, so main can rot for weeks
  unseen. A weekly scheduled run of ci.yml would catch the next one; that's a
  workflow change (high tier) and is left for Justin to decide.
