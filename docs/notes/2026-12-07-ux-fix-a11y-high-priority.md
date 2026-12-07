# 2026-12-07 ux/fix-a11y-high-priority

High-priority accessibility fixes across the canvas, Selection Toolbar, Creator Studio, Assets drawer, Command Palette, and Assistant chat.

- **Primary accent CTA contrast.** Switched `.selection-toolbar__button--primary` (and its hover rule so `.selection-toolbar__button:hover:not(:disabled)` cannot override it back to white) in `frontend/src/styles/canvas.css` and `body.app-slava-restraint .create-composer__generate` in `frontend/src/styles/create-studio.css` from `#fff` to `var(--sr-on-accent)` (`#0A0A0B`). Measured contrast on the `#FF5A1F` accent surface rose from 3.12:1 to 6.35:1 at rest and 6.98:1 on hover (`#FF6B34`).
- **Accessible names on visible text inputs.** Added `aria-label` to the five unlabeled controls across the app:
  - Inline text-surface node `<textarea>` in `frontend/src/components/nodes/ModelNode.tsx` (`<resolved node title> text`, falling back through `nodeData.label`, `canvasTitle(definition)`, and `definition.displayName`).
  - Assistant composer `<textarea>` in `frontend/src/components/panels/ChatPanel.tsx` (`"Message assistant"`).
  - Assets search `<input>` in `frontend/src/components/panels/AssetsPanel.tsx` (`` `Search ${tab}` ``).
  - Creator Studio prompt `<textarea>` in `frontend/src/components/create-studio/CreateComposer.tsx` (`"Prompt"`).
- **Text-surface node keyboard focus indicator.** Added a `:has(.model-node__textarea:focus-visible)` rule in `frontend/src/styles/slava-restraint.css` that paints `outline: var(--sr-focus-outline)` with `outline-offset: var(--sr-focus-offset)` onto `.model-node__card` while keeping the borderless inner textarea uncluttered. Registered the pair in `frontend/tests/focusRingCss.test.ts`.
- **Input placeholder contrast.** Raised placeholder color to `var(--sr-ink-light)` (`rgba(255, 255, 255, 0.55)`) with `opacity: 1` for `.create-composer__prompt::placeholder`, `.command-palette__input::placeholder` (removing the old `#6a6a6a` rule), and `.assets-panel__search::placeholder`. Measured contrast moved from 3.57:1-3.94:1 to 5.86:1-6.27:1.
- **Reduced motion on the Selection Toolbar.** Added `.selection-toolbar { animation: none; }` inside `@media (prefers-reduced-motion: reduce)` in `frontend/src/styles/canvas.css` so the `selection-toolbar-in` entrance keyframe stops under reduced motion.
- **Test updates.** Added `frontend/tests/a11yHighPriority.test.tsx` (accessible names across all affected controls) and `frontend/tests/a11yHighPriorityCss.test.ts` (CSS contrast, focus ring, placeholder, and reduced-motion contracts), and updated the prompt accessible-name matcher in `frontend/tests/round23Surfaces.test.tsx` to match `"Prompt"`.
