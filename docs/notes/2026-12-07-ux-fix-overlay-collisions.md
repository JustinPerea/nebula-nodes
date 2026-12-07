# 2026-12-07 ux/fix-overlay-collisions

Fixes canvas overlay collisions on mobile (390x844), compact desktop (1024x768),
and standard desktop (1440x980) viewports.

## Changes

- **Mobile top chrome and drawer clearance (`<= 700px` / `<= 820px`).** Aligned
  `--agent-notes-chip-top` with the 12 px compact canvas header top, left-aligned
  `.canvas-tabs-wrap` with right-edge clearance for `.agent-notes-chip` when
  `body.agent-notes-reserved` is active, and started mobile `.workspace-dock-panel`
  drawers below the chip/header row (`--workspace-dock-top`) and above the bottom
  controls so the Settings close button is never covered.
- **Mobile bottom toolbar and selection toolbar (`<= 640px` / `<= 700px`).**
  Left-aligned `.toolbar` with right-edge clearance for `.panel-launcher--chat`
  (and kept the `<= 520px` rule in `slava-restraint.css` consistent with that
  clearance). Hid `.selection-toolbar` while a full-width mobile dock drawer is
  open, lowered its top clearance to `60px` below the compact header row, and
  reset React Flow's center-panel horizontal margin and `-15px` transform offset
  so the bar sits centered without colliding with the Updates chip.
- **Desktop and compact left-dock clearance (`>= 701px`).** Added
  `data-dock={leftDock ?? undefined}` on `.canvas-wrapper` and defined
  `--workspace-dock-clearance` (accounting for both standard docks and the 400 px
  Settings dock) plus `--canvas-top-right-clearance`. Shifted and clamped
  `.canvas-tabs-wrap`, `.selection-toolbar-panel`, and `.toolbar` within the
  unobstructed horizontal span when a left dock is open, and added `leftDock` to
  `SelectionToolbar`'s placement `useLayoutEffect` dependencies.

## Verification

- Verified live in headless Chrome against an isolated backend + Vite instance
  across 1440x980 (Settings, Node Library), 1024x768 (Settings, Node Library),
  and 390x844 (Settings, Canvas with selection): 0x0 px intersection across all
  tested overlay pairs and 0 px horizontal overflow.
- Added `frontend/tests/overlayCollisionLayoutCss.test.ts` and ran focused
  Vitest layout/stacking tests, `lint`, `build`, and `check:ratchets`.
