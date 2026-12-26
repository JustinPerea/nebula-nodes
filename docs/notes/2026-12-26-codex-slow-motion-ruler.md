# Slow-motion ruler

The timeline width represents the source duration (a57f3c12). On a four-second
source slowed to eight seconds, the ruler put the four-, six- and eight-second
labels at the same right edge.

Space ticks across the shorter of the source and output durations. This keeps
intermediate labels even when a single interval of the full edit would exceed
the visible range. Faster edits still end partway across the ruler. Keep the
twelve-interval cap and sample thumbnails across the source at the original
density based on the full output.

## Checks

- Before the fix, three of six rendered ruler tests failed for outputs of 6.5,
  8 and 120 seconds. After the fix all six passed.
- All 40 tests in `frontend/tests/editor` passed.
- ESLint passed on both changed TypeScript files.
- `npm --prefix frontend run check:ratchets` passed (8,431 frontend tests
  and 102 backend files). The first run inherited the dev server port pin,
  which affected two mocked connection suites. All 35 tests in those suites
  passed with the pin unset, followed by the full ratchet run.
