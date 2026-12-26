# Trim editor preview lifetime

On 43e72b89, six of the first seven component tests failed with deferred
preview responses. A volume change left a completed preview on screen.
An old response could replace a fresh one, even after the editor remounted.

The transport now tracks requests by edit, source URL and ordered clip
values. Comparing the serialized clips lets an unchanged copy keep its
preview. Layout cleanup retires the request before paint. A UI store
subscription catches an exit and reopen that React batches together.
Cleanup only clears the URL the transport installed for that edit.
The shared URL also drives the Re-render label. Obsolete requests may
finish on the backend, but their results cannot update the controls.

## Checks

- The ten preview tests passed with the real stores and a mocked render API.
- The editor and VideoPreview suites passed together (57 tests in six files).
- ESLint passed on the transport and the new test.
- `npm --prefix frontend run check:ratchets` passed on the unchanged
  rerun (8,431 frontend tests and 102 backend files). The first run had
  one failure in staleParamsSpreadRatchet. All five tests in that file
  passed in isolation before the rerun.

## Batched clip changes

On 2c7316e4, changing volume from 1 to 0.5 and back to 1 in one React
batch left both pending and completed previews valid. The two new tests
failed and the existing ten passed. The original ten tests also reproduced
the earlier issue on main at 37594dce (nine failed, one passed).

The transport now observes graph changes between renders. It compares
the active edit’s clips by value only when the node list changes. Copies
with equal values and edits to other nodes keep the preview. Both store
listeners unsubscribe together. The media assertions read the mounted
video after each source change.

All 12 preview tests passed, including a fresh render after each batched
undo. The focused run passed 107 tests in eight files. ESLint and a
TypeScript check of the transport passed. A temporary Strict Mode check
found no clip serialization or resubscription during 40 playhead updates
and confirmed that each listener was released once.
