# Number new projects

Only an omitted name asks for a default. The create route chooses it under
the catalog lock just before making the row. It shares the recovered canvas
numbering rule, starting with `Untitled project`, then trying 2, 3 and so on.
A name is free when no exact match exists in the project list or Recently
deleted. Explicit names occupy the same slots. The first gap wins, even
after a rename. Existing rows and duplicate names stay as they are.

Creation checks the full supplied string for length and control characters
and rejects blank names. It keeps valid spaces. Rename and recovery keep
their previous trimming rules. Both home buttons already omit the name.
The CLI and MCP now do the same when called without one. Graph loads send
a usable file stem, including `Untitled project`, and omit a missing stem.

## Evidence

Before the fix, two concurrent bare requests both returned `Untitled project`.
The CLI and MCP required a name, and stemless loads sent the literal base.
The new regressions failed in 12 backend and 5 frontend cases.

Ten isolated repeats of the two-request race each saved both IDs with the
base and suffix 2, verified by reopening the catalog. In a separate in-process
check both home buttons sent only the workspace revision and opened the
name returned by the server. Focused tests also cover stale revisions,
replacement guards, gaps, Recently deleted, explicit names, CLI parsing,
MCP tool calls, graph loads and the Quickstart graph.

The final focused runs passed 273 backend and 320 frontend tests.
Python compilation, frontend lint and TypeScript passed.

All four `check:ratchets` runs passed the 102-file backend group. The
frontend group ran 8,431 tests in 295 files each time. The earlier failures
exceeded the original timeouts under CPU contention.

| Run | Passed | Failed | Affected frontend files |
| --- | ---: | ---: | --- |
| 1 | 8,427 | 4 | focusRingCss, lineRegistration.ratchet, searchShellFocus, staleParamsSpreadRatchet |
| 2 | 8,427 | 4 | flagParensCopy.ratchet, focusRingCss, personLockSweep.ratchet, staleParamsSpreadRatchet |
| 3 | 8,424 | 7 | flagParensCopy.ratchet, focusRingCss, lineRegistration.ratchet, personLockSweep.ratchet (two), presenceRound9.trace, searchShellFocus |
| 4 | 8,431 | 0 | None |

Each affected file also passed on its own with the original timeouts
(123 tests across seven files). The final combined run used CPU affinity
for that command only. Both groups passed without changing test settings.

## Recovery after exact-name creation

Recovering `Shot ` twice saved two copies named `Recovered Shot`, even
when the first was in Recently deleted. The availability check included
a trailing space that saving the copy removed. The backend and the tab
now remove trailing `CUT_SPACES` from the generated recovery name before
checking availability. The original name stays exactly as typed.

Before the correction, six backend cases and two frontend cases failed.
Afterward, 350 focused backend tests and 106 frontend tests passed.
Reopening the catalog showed distinct IDs for `Recovered Shot` and
`Recovered Shot copy` with the first copy either listed or in Recently
deleted. The source retained its trailing space.

For this correction, the single ratchet run passed the 102-file backend
group and 8,432 of 8,433 frontend tests. The tabindex scan in
`focusRingCss.test.ts` took 6.24 seconds against a five-second limit.
After further timeouts under CPU contention, all 55 tests in that file
passed in isolation with the original limit.
