import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLES = join(__dirname, '../src/styles');
const readStyle = (name: string) => readFileSync(join(STYLES, name), 'utf8');

function hexToRgb(hex: string): [number, number, number] {
  const m = hex.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) throw new Error(`Expected 6-digit hex color, got: ${hex}`);
  return [
    parseInt(m[1].slice(0, 2), 16),
    parseInt(m[1].slice(2, 4), 16),
    parseInt(m[1].slice(4, 6), 16),
  ];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(hexToRgb(a)), luminance(hexToRgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('High-priority accessibility CSS contracts', () => {
  const slavaCss = readStyle('slava-restraint.css');
  const canvasCss = readStyle('canvas.css');
  const createStudioCss = readStyle('create-studio.css');
  const commandPaletteCss = readStyle('command-palette.css');
  const characterStudioCss = readStyle('character-studio.css');

  it('uses var(--sr-on-accent) on primary accent CTAs and clears WCAG AA 4.5:1 (6.37:1)', () => {
    const accent = slavaCss.match(/--sr-accent:\s*(#[0-9a-fA-F]{6});/)?.[1];
    const accentHover = slavaCss.match(/--sr-accent-hover:\s*(#[0-9a-fA-F]{6});/)?.[1];
    const onAccent = slavaCss.match(/--sr-on-accent:\s*(#[0-9a-fA-F]{6});/)?.[1];
    expect(accent).toBeTruthy();
    expect(accentHover).toBeTruthy();
    expect(onAccent).toBeTruthy();
    expect(contrastRatio(onAccent!, accent!)).toBeGreaterThanOrEqual(6.0);
    expect(contrastRatio(onAccent!, accentHover!)).toBeGreaterThanOrEqual(6.0);

    expect(canvasCss).toMatch(/\.selection-toolbar__button--primary\s*\{[^}]*background:\s*var\(--sr-accent\);[^}]*color:\s*var\(--sr-on-accent\);/s);
    expect(canvasCss).toMatch(/\.selection-toolbar__button--primary:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--sr-accent-hover\);[^}]*color:\s*var\(--sr-on-accent\);/s);
    expect(createStudioCss).toMatch(/body\.app-slava-restraint\s+\.create-composer__generate\s*\{[^}]*background:\s*var\(--sr-accent\);[^}]*color:\s*var\(--sr-on-accent\);/s);
  });

  it('draws the Slava focus ring on text-surface node cards when their textarea has :focus-visible', () => {
    expect(slavaCss).toMatch(
      /body\.app-slava-restraint\s+\.model-node--text-surface\s+\.model-node__card:has\(\.model-node__textarea:focus-visible\)\s*\{[^}]*outline:\s*var\(--sr-focus-outline\);[^}]*outline-offset:\s*var\(--sr-focus-offset\);/s,
    );
  });

  it('uses var(--sr-ink-light) with opacity: 1 on Create prompt, Command Palette, and Assets search placeholders', () => {
    expect(createStudioCss).toMatch(
      /body\.app-slava-restraint\s+\.create-composer__prompt::placeholder\s*\{[^}]*color:\s*var\(--sr-ink-light\);[^}]*opacity:\s*1;/s,
    );
    expect(commandPaletteCss).toMatch(
      /body\.app-slava-restraint\s+\.command-palette__input::placeholder\s*\{[^}]*color:\s*var\(--sr-ink-light\);[^}]*opacity:\s*1;/s,
    );
    expect(commandPaletteCss).not.toMatch(/color:\s*#6a6a6a/i);
    expect(characterStudioCss).toMatch(
      /body\.app-slava-restraint\s+\.assets-panel__search::placeholder\s*\{[^}]*color:\s*var\(--sr-ink-light\);[^}]*opacity:\s*1;/s,
    );
  });

  it('disables the .selection-toolbar entrance animation under prefers-reduced-motion: reduce', () => {
    const reducedBlock = canvasCss.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';
    expect(reducedBlock).toMatch(/\.selection-toolbar\s*\{[^}]*animation:\s*none;/s);
  });
});
