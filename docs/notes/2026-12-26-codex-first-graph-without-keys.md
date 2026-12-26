# First graph without keys

The Quickstart starts with Text Input → Preview so a fresh install can show
a result before anyone sets up billing. GPT Image 2 stays as an optional
paid example. The node catalog and the project, onboarding and provider
components supplied the labels and port names.

The regression reads the first node chain in the Quickstart and uses the
catalog’s first output and input for each connection. With empty keys,
validation on the original README failed on GPT Image 2 with
`Missing API key: OPENAI_API_KEY`. After the edit the in-process engine
delivered `Hello, Nebula!` to Preview with no provider handlers.

- `tests/test_readme_quickstart.py` passed.
- ProjectHome, OnboardingOverlay and PreviewStructuredGuards passed (86 tests).
- No browser session or paid run was needed.
- In the first two `npm --prefix frontend run check:ratchets` runs, the
  backend passed. The frontend reported failures in focusRingCss,
  nodeWaitShortLabel and staleParamsSpreadRatchet on the first run, then
  presenceRound9.commons and staleParamsSpreadRatchet on the second.
  All four files passed individually with default timeouts. The focus ring
  scan timed out at five seconds once in isolation before passing.
- The final ratchet run passed the backend and 8,429 of 8,431 frontend
  tests. The two failures, personLockSweep.ratchet and catalogRestore.fix6,
  passed separately (3 and 14 tests). The combined check remains red.
