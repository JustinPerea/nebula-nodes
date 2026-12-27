import { describe, it, expect } from 'vitest';
import { snapToFrameGrid, hasRequestVideoFrameCallback } from '../../src/lib/editor/frameAccurate';

describe('snapToFrameGrid', () => {
  it('snaps 1.05 at 30fps to 31/30', () => {
    expect(snapToFrameGrid(1.05, 30)).toBeCloseTo(31 / 30, 5);
  });
  it('preserves frame-aligned times', () => {
    expect(snapToFrameGrid(2.0, 30)).toBe(2.0);
  });
  it.each([[25, 29], [30, 123], [30000 / 1001, 61]])(
    'keeps a snapped cut at %s fps and floors earlier requests',
    (fps, frame) => {
      const cut = snapToFrameGrid((frame + 0.5) / fps, fps);
      expect(cut).toBe(frame / fps);
      expect(snapToFrameGrid(cut, fps)).toBe(cut);
      expect(snapToFrameGrid(cut - Number.EPSILON * cut, fps)).toBe((frame - 1) / fps);
    },
  );
  it('handles 0 fps gracefully', () => {
    expect(snapToFrameGrid(1.05, 0)).toBe(1.05);
  });
});

describe('hasRequestVideoFrameCallback', () => {
  it('is a boolean', () => {
    expect(typeof hasRequestVideoFrameCallback()).toBe('boolean');
  });
});
