import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TimelineRuler } from '../../src/components/editor/TimelineRuler';

function ruler(sourceDuration: number, totalOutputDuration: number) {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(
    <TimelineRuler
      sourceUrl="clip.mp4"
      sourceDuration={sourceDuration}
      totalOutputDuration={totalOutputDuration}
      sourceFps={24}
    />,
  );
  const ticks = Array.from(root.querySelectorAll<HTMLElement>('.editor-tl__ruler-tick'),
    tick => [tick.style.left, tick.textContent]);
  const thumbs = Array.from(root.querySelectorAll<HTMLElement>('.editor-tl__ruler-thumb'),
    thumb => thumb.style.left);
  return { ticks, thumbs };
}

describe('TimelineRuler', () => {
  const fourSeconds = [
    ['0%', '00:00:00:00'],
    ['50%', '00:00:02:00'],
    ['100%', '00:00:04:00'],
  ];

  it('stops at four seconds on a half-speed clip and keeps source thumbnails', () => {
    const { ticks, thumbs } = ruler(4, 8);
    expect(ticks).toEqual(fourSeconds);
    expect(thumbs).toEqual(['0%', '25%', '50%', '75%', '100%']);
  });

  it.each([4, 6.5, 120])('shows the visible scale for %s seconds of output', output => {
    expect(ruler(4, output).ticks).toEqual(fourSeconds);
  });

  it('ends sped-up output at its playback position with frame labels', () => {
    expect(ruler(8, 5).ticks).toEqual([
      ['0%', '00:00:00:00'],
      ['31.25%', '00:00:02:12'],
      ['62.5%', '00:00:05:00'],
    ]);
  });

  it('caps long scales at twelve intervals', () => {
    expect(ruler(60, 90).ticks).toHaveLength(13);
  });
});
