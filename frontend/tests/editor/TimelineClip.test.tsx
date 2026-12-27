import { fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { TimelineClip } from '../../src/components/editor/TimelineClip';
import { useGraphStore } from '../../src/store/graphStore';
import type { EditClip } from '../../src/lib/editor/virtualPlayback';

const original = useGraphStore.getState();
afterEach(() => useGraphStore.setState(original, true));

function mountClip(fps: number, end: number, left = 0, width = 600, sourceIn = 0, sourceOut = end) {
  const clip = { id: 'c', start: 0, duration: sourceOut - sourceIn, sourceIn, sourceOut, volume: 1, mute: false };
  useGraphStore.setState({ nodes: [{
    id: 'edit', position: { x: 0, y: 0 },
    data: { definitionId: 'video-edit', label: 'Edit', state: 'idle', outputs: {}, params: { clips: [clip] } },
  }] });
  const trackWith = (current: EditClip) => (
    <div className="editor-tl__track-body">
      <TimelineClip clip={current} index={0} track="video" sourceDuration={end} sourceFps={fps} editNodeId="edit" />
    </div>
  );
  const view = render(trackWith(clip));
  const track = view.container.firstElementChild!;
  track.getBoundingClientRect = () => new DOMRect(left, 0, width, 20);
  return (edge: 'in' | 'out', x: number) => {
    fireEvent.pointerDown(track.querySelector(`.editor-tl__clip-handle--${edge}`)!);
    fireEvent.pointerMove(window, { clientX: left + x });
    fireEvent.pointerUp(window);
    const updated = (useGraphStore.getState().nodes[0].data.params.clips as EditClip[])[0];
    view.rerender(trackWith(updated));
    return updated;
  };
}

function drag(edge: 'in' | 'out', x: number, width: number, fps: number, end: number, sourceIn = 0, sourceOut = end) {
  return mountClip(fps, end, 0, width, sourceIn, sourceOut)(edge, x);
}

it('keeps the picture under an IN handle on a frame boundary', () => {
  expect(drag('in', 530, 2400, 24, 10).sourceIn).toBe(53 / 24);
});

it('extends a shorter clip to the source end only when OUT reaches it', () => {
  const fps = 30000 / 1001;
  const extend = (x: number) => drag('out', x, 2100, fps, 7.007, 1 / fps, 14 / fps);
  expect(extend(2089).sourceOut).toBe(209 / fps);
  expect(extend(2090)).toMatchObject({ sourceIn: 1 / fps, sourceOut: 7.007, duration: 7.007 - 1 / fps });
});

it('keeps a partial last frame at the probed end', () => {
  expect(drag('out', 1000, 1000, 24, 5.083333).sourceOut).toBe(5.083333);
});

it('distinguishes an exact OUT pixel from a slightly earlier drag', () => {
  const drag = mountClip(25, 1.2, 34);
  expect(drag('out', 140).sourceOut).toBe(0.28);
  expect(drag('out', 140 - 1e-8).sourceOut).toBe(0.24);
});

it('keeps an exact OUT cut after moving IN', () => {
  const drag = mountClip(30, 6, 100);
  drag('in', 40);
  expect(drag('out', 140)).toMatchObject({ sourceIn: 0.4, sourceOut: 1.8 });
});

it('keeps the same frame when OUT moves back onto its boundary', () => {
  const drag = mountClip(25, 6, 34);
  drag('in', 36);
  expect(drag('out', 141).sourceOut).toBe(1.76);
  expect(drag('out', 140).sourceOut).toBe(1.76);
  expect(drag('out', 139).sourceOut).toBe(1.72);
});

it('reaches the true end from a shortened clip on an offset track', () => {
  const drag = mountClip(25, 3.6, 100);
  drag('in', 201);
  expect(drag('out', 34)).toMatchObject({ sourceIn: 1.2, sourceOut: 1.4 });
  expect(drag('out', 400)).toMatchObject({ sourceIn: 1.2, sourceOut: 3.6 });
  expect(drag('out', 399).sourceOut).toBe(3.56);
  expect(drag('out', 401).sourceOut).toBe(3.6);
});
