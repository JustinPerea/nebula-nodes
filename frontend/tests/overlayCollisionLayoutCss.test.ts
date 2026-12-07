import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const stylesDir = join(__dirname, '../src/styles');
const layoutsCss = readFileSync(join(stylesDir, 'layouts.css'), 'utf8');
const railCss = readFileSync(join(stylesDir, 'workspace-rail.css'), 'utf8');
const headerCss = readFileSync(join(stylesDir, 'workspace-header.css'), 'utf8');
const canvasCss = readFileSync(join(stylesDir, 'canvas.css'), 'utf8');
const toolbarCss = readFileSync(join(stylesDir, 'canvas-toolbar.css'), 'utf8');
const slavaCss = readFileSync(join(stylesDir, 'slava-restraint.css'), 'utf8');
const canvasTsx = readFileSync(join(__dirname, '../src/components/Canvas.tsx'), 'utf8');
const selectionToolbarTsx = readFileSync(join(__dirname, '../src/components/SelectionToolbar.tsx'), 'utf8');

function mediaBlock(css: string, query: string): string {
  const start = css.indexOf(query);
  expect(start, `missing media block: ${query}`).toBeGreaterThan(-1);
  let depth = 0;
  let openIdx = -1;
  for (let i = start; i < css.length; i += 1) {
    if (css[i] === '{') {
      if (openIdx === -1) openIdx = i;
      depth += 1;
    } else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(openIdx, i + 1);
    }
  }
  throw new Error(`Unclosed media block: ${query}`);
}

describe('mobile canvas overlay clearance', () => {
  it('aligns the Updates chip with the compact canvas header top at <= 820px', () => {
    const narrow = mediaBlock(layoutsCss, '@media (max-width: 820px)');
    expect(narrow).toMatch(/--agent-notes-chip-top:\s*12px/);
  });

  it('starts the mobile left-dock drawer below the Updates chip and ends it above the bottom controls', () => {
    const mobile = mediaBlock(railCss, '@media (max-width: 700px)');
    expect(mobile).toMatch(/--workspace-dock-top:\s*calc\(var\(--agent-notes-chip-top,\s*12px\)\s*\+\s*var\(--agent-notes-chip-h,\s*40px\)\s*\+\s*8px\)/);
    expect(mobile).toMatch(/bottom:\s*calc\(var\(--chat-launcher-bottom,\s*24px\)\s*\+\s*var\(--chat-launcher-size,\s*48px\)\s*\+\s*12px\)\s*!important/);
  });

  it('left-aligns the canvas header and reserves space for the Updates chip on narrow viewports', () => {
    const mobile = mediaBlock(headerCss, '@media (max-width: 700px)');
    expect(mobile).toMatch(/body\.app-slava-restraint \.canvas-tabs-wrap\s*\{[\s\S]*left:\s*8px;[\s\S]*transform:\s*none;/);
    expect(mobile).toMatch(/body\.app-slava-restraint\.agent-notes-reserved \.canvas-tabs-wrap\s*\{[\s\S]*var\(--agent-notes-chip-w/);
  });

  it('tucks away the selection toolbar while a mobile dock drawer is open and centers it cleanly otherwise', () => {
    expect(canvasCss).toMatch(/@media \(max-width: 700px\)\s*\{\s*\.canvas-wrapper\[data-dock-open="true"\] \.selection-toolbar\s*\{\s*display:\s*none;\s*\}/);

    const mobileBar = mediaBlock(canvasCss, '@media (max-width: 640px)');
    expect(mobileBar).toMatch(/\.selection-toolbar-panel\.react-flow__panel\.center\s*\{[\s\S]*margin-top:\s*max\(60px,\s*var\(--top-notice-clearance,\s*0px\)\);[\s\S]*transform:\s*translateX\(-50%\);[\s\S]*margin-left:\s*0;[\s\S]*margin-right:\s*0;/);
  });

  it('keeps the bottom toolbar clear of the chat launcher at <= 640px and <= 520px', () => {
    const mobileToolbar = mediaBlock(toolbarCss, '@media (max-width: 640px)');
    expect(mobileToolbar).toMatch(/\.toolbar\s*\{[\s\S]*left:\s*var\(--sr-space-3,\s*12px\);[\s\S]*transform:\s*none;[\s\S]*var\(--chat-launcher-size/);

    const narrowSlava = mediaBlock(slavaCss, '@media (max-width: 520px)');
    expect(narrowSlava).toMatch(/body\.app-slava-restraint \.toolbar\s*\{[\s\S]*var\(--chat-launcher-size/);
  });
});

describe('desktop and compact left-dock clearance', () => {
  it('publishes the active left dock on .canvas-wrapper and recalculates selection toolbar placement on dock change', () => {
    expect(canvasTsx).toMatch(/data-dock=\{leftDock \?\? undefined\}/);
    expect(canvasTsx).toMatch(/data-dock-open=\{leftDock !== null\}/);
    expect(selectionToolbarTsx).toMatch(/const leftDock = useUIStore\(\(state\) => state\.leftDock\)/);
    expect(selectionToolbarTsx).toMatch(/\[nodes, offline, hasSelection, leftDock\]/);
  });

  it('computes --workspace-dock-clearance for standard docks and the wider Settings dock at >= 701px', () => {
    const desktop = mediaBlock(railCss, '@media (min-width: 701px)');
    expect(desktop).toMatch(/:root:has\(\.canvas-wrapper\[data-dock-open="true"\]\)\s*\{[\s\S]*--workspace-dock-clearance:\s*calc\(var\(--workspace-dock-left\)\s*\+\s*var\(--workspace-dock-width\)\s*\+\s*12px\)/);
    expect(desktop).toMatch(/:root:has\(\.canvas-wrapper\[data-dock="settings"\]\)\s*\{[\s\S]*--workspace-dock-clearance:\s*calc\(var\(--workspace-dock-left\)\s*\+\s*400px\s*\+\s*12px\)/);
  });

  it('shifts and clamps the canvas header, selection toolbar, and bottom toolbar away from an open left dock', () => {
    const desktopHeader = mediaBlock(headerCss, '@media (min-width: 701px)');
    expect(desktopHeader).toMatch(/:root:has\(\.canvas-wrapper\[data-dock-open="true"\]\) body\.app-slava-restraint \.canvas-tabs-wrap\s*\{[\s\S]*--workspace-dock-clearance[\s\S]*max-width:/);

    const desktopSelection = mediaBlock(canvasCss, '@media (min-width: 701px)');
    expect(desktopSelection).toMatch(/\.canvas-wrapper\[data-dock-open="true"\] \.selection-toolbar-panel\.react-flow__panel\s*\{[\s\S]*--workspace-dock-clearance[\s\S]*transform:\s*translateX\(-50%\);/);
    expect(desktopSelection).toMatch(/\.canvas-wrapper\[data-dock-open="true"\] \.selection-toolbar\s*\{[\s\S]*--workspace-dock-clearance/);

    const desktopToolbar = mediaBlock(toolbarCss, '@media (min-width: 701px)');
    expect(desktopToolbar).toMatch(/:root:has\(\.canvas-wrapper\[data-dock-open="true"\]\) body\.app-slava-restraint \.toolbar\s*\{[\s\S]*--workspace-dock-clearance[\s\S]*max-width:/);
  });
});
