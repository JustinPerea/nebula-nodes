---
id: nebula-worldlabs-marble
kind: project-model-integration
project: nebula_nodes
provider: worldlabs
model: marble
status: retired
verified: 2026-12-31
stale_after_days: 30
---

# World Labs Marble retirement

World Labs shuts down the Marble API on January 8, 2027. Nebula v0.2.1 retires
both Marble nodes a week ahead of that date.

In a saved graph, each Marble node opens as a sticky note. The note lists the
World ID and file links the node had saved, and tells the person to save the
files, because World Labs hosts them and says the links work through February
28, 2027.

The nodes are no longer registered to run, so a run that was in progress when
Nebula was updated can't be picked up again. The handler module stays in the
backend but nothing calls it.

Atlas has a different API, and v0.2.2 doesn't support it.
