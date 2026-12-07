# 2026-12-07 ux/fix-overlay-collisions

Fixes canvas overlay collisions on mobile (390x844, 390x667), compact desktop
(701px-1024px), and standard desktop (1440x980) viewports.

## Changes

- **Mobile top chrome and drawer clearance (`<= 700px` / `<= 820px`).** Aligned
  `--agent-notes-chip-top` with the 12 px compact canvas header top, left-aligned
  `.canvas-tabs-wrap` with right-edge clearance for `.agent-notes-chip` when
  `body.agent-notes-reserved` is active, and defined a shared
  `--workspace-dock-bottom` custom property (resolved under
  `body.app-slava-restraint` so `--chat-launcher-bottom` and
  `--chat-launcher-size` apply live). Both `.workspace-dock-panel` and
  `.node-library--home` (`clamp()` upper bound and `max-height`) read
  `--workspace-dock-top` and `--workspace-dock-bottom` so neither Settings nor
  the Add Nodes home drawer collides with the top chip or bottom controls.
- **Mobile bottom toolbar and selection toolbar (`<= 640px` / `<= 700px`).**
  Left-aligned `.toolbar` with right-edge clearance for `.panel-launcher--chat`
  (and kept the `<= 520px` rule in `slava-restraint.css` consistent with that
  clearance). Hid `.selection-toolbar` while a full-width mobile dock drawer is
  open, lowered its top clearance to `60px` below the compact header row, and
  reset React Flow's center-panel horizontal margin and `-15px` transform offset
  so the bar sits centered without colliding with the Updates chip.
- **Desktop and compact left-dock clearance (`>= 701px`).** Added
  `data-dock={leftDock ?? undefined}` on `.canvas-wrapper` and defined
  `--settings-dock-width: clamp(280px, 40vw, 400px)`,
  `--workspace-dock-clearance`, and `--canvas-top-right-clearance`. Shifted and
  clamped `.canvas-tabs-wrap`, `.selection-toolbar-panel`, and `.toolbar` within
  the unobstructed horizontal span when a left dock is open, and added `leftDock`
  to `SelectionToolbar`'s placement `useLayoutEffect` dependencies.
- **Compact desktop toolbar compaction (`701px-1120px`).** Scoped compact
  `.toolbar__button` padding with `:not(.toolbar__button--icon):not(.toolbar__zoom-level)`
  so zoom icon and readout padding stay intact, prevented `.toolbar__button--primary`
  from crushing the Play icon or `Run` label, progressively hid `.toolbar__zoom`
  at `<= 1020px` (Settings) and `<= 920px` (any open dock), visually hid the
  `Canvas actions` label (preserving its accessible name) at `701px-820px`, and
  prevented `.selection-toolbar__button` from shrinking below its content width.

## Verification

- Verified live in headless Chrome against an isolated backend + Vite instance
  across 14 scenarios: 390x844 (Node Library home, Settings, Canvas), 390x667
  (Node Library home), 701/750/800/900/921/965/1021/1024x768 (Settings and Node
  Library), and 1440x980 (Settings): 0x0 px intersection across all overlay
  pairs, 0 px horizontal overflow, uncrushed `Run` control, and intact zoom
  button padding.
- Updated `frontend/tests/overlayCollisionLayoutCss.test.ts` and ran focused
  Vitest layout/stacking tests, `lint`, `build`, and frontend `check:ratchets`.
