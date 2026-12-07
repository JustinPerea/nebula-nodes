# fix/pin-burst-lag

Fixes #201: a burst of note (pin) writes made the canvas tab fall behind
because every whole-set `canvasPins` push replaced every pin object, re-ran
`fitNote` on every pin, and re-rendered and resubscribed every `PinBadge`.

## What changed

- `frontend/src/store/canvasPinsStore.ts`:
  - Cache each pin's raw text alongside its fitted string and the Unicode-data
    loaded state (`pinTextIsLoaded()`). On whole-set pushes (`applyListing`),
    skip `fitNote` when a pin's raw text and Unicode-data state are unchanged,
    and skip pins currently marked `removing`.
  - Reuse the previous `Pin` object reference when every normalized field
    (`text`, `anchor`, `position`, `status`, `createdAt`, `detached`,
    `detachedFrom`, `reply`) matches, and return the previous store state
    unchanged when `projectId` and every pin reference match in order.
  - When `onPinTextLoaded` fires after a failed chunk retry, refit every pin
    from its cached raw text, mark each cache entry `loaded: true`, and replace
    every pin object so memoised badges redraw with the loaded Unicode table.
- `frontend/src/components/canvas/PinLayer.tsx`:
  - Wrap `PinBadge` in `React.memo`, memoise `pinDisplayText(pin.text)` on
    `pin`, and move the expanded note card (`useCanvasLock`, `usePersonLock`,
    `remove`) into `PinCard` so collapsed badges carry no lock or store
    subscriptions.
  - Keep `PIN_SHOW_EVENT` and React Flow `store.subscribe` listeners mounted
    once per pin instead of tearing them down and resubscribing on every push.
  - Track per-node stacking slots in a `PinSlotTracker` synced in `PinLayer`'s
    layout effect instead of passing `slot` as a prop. Because the backend
    returns pins newest-first, adding a note to a node shifts every older pin
    on that node by one slot; `slot` only sets the badge's CSS transform and
    never appears in JSX, so updating changed slots imperatively avoids
    re-rendering older badges on the same node.
- `frontend/tests/canvasPinsRenderScope.test.tsx`:
  - Tests object-reference stability, O(N) `fitNote` call count across a
    50-pin add/delete burst, partial updates when a reply arrives, zero
    re-renders/resubscriptions for unchanged spot and same-node pins (with
    synchronous slot transform updates), and `PIN_SHOW_EVENT` + Delete on
    shifted/resolved badges.

## Measurements (isolated dev build, headless Chrome, 4x CPU throttle)

100 notes posted back-to-back (215-char notes with emoji) followed immediately
by an agent `POST /api/graph/node`, then 100 deletes followed by another node:

| Scenario | Before (`main`) | After |
|---|---|---|
| 100 spot adds | 12,647 ms lag, 12,574 ms long tasks (99) | 858 ms lag, 1,983 ms long tasks (21) |
| 100 spot deletes | 11,882 ms lag, 12,461 ms long tasks (105) | 587 ms lag, 2,391 ms long tasks (18) |
| 100 node adds (same node) | 11,873 ms lag, 11,872 ms long tasks (91) | 941 ms lag, 1,937 ms long tasks (22) |
| 100 node deletes (same node) | 11,243 ms lag, 12,659 ms long tasks (102) | 657 ms lag, 2,072 ms long tasks (27) |

## Decisions

- Did not defer `apply()` to `requestAnimationFrame`: existing store tests
  (`canvasPinsStore.test.ts`, `canvasPinsStore.hydrateOrder.test.ts`) assert
  synchronously or within microtask ticks after `apply()`. Stable pin objects,
  skipped `fitNote` calls, memoised `PinBadge`, `PinCard` split, and
  imperative slot tracking already eliminate the O(N^2) work and cut the 4x
  burst lag by 12.6x to 20.2x without changing store timing semantics.
