import { fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { TimelineClip } from '../../src/components/editor/TimelineClip';
import { useGraphStore } from '../../src/store/graphStore';
import type { EditClip } from '../../src/lib/editor/virtualPlayback';

const original = useGraphStore.getState();
afterEach(() => useGraphStore.setState(original, true));

function drag(edge: 'in' | 'out', x: number, width: number, fps: number, end: number, sourceIn = 0, sourceOut = end) {
  const clip = { id: 'c', start: 0, duration: sourceOut - sourceIn, sourceIn, sourceOut, volume: 1, mute: false };
  useGraphStore.setState({ nodes: [{
    id: 'edit', position: { x: 0, y: 0 },
    data: { definitionId: 'video-edit', label: 'Edit', state: 'idle', outputs: {}, params: { clips: [clip] } },
  }] });
  const view = render(
    <div className="editor-tl__track-body">
      <TimelineClip clip={clip} index={0} track="video" sourceDuration={end} sourceFps={fps} editNodeId="edit" />
    </div>,
  );
  const track = view.container.firstElementChild!;
  track.getBoundingClientRect = () => new DOMRect(0, 0, width, 20);
  fireEvent.pointerDown(track.querySelector(`.editor-tl__clip-handle--${edge}`)!);
  fireEvent.pointerMove(window, { clientX: x });
  fireEvent.pointerUp(window);
  return (useGraphStore.getState().nodes[0].data.params.clips as EditClip[])[0];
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
