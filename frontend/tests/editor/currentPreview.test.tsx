import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Node } from '@xyflow/react';
import { EditorTransport } from '../../src/components/editor/EditorTransport';
import { VideoPreview } from '../../src/components/editor/VideoPreview';
import { renderPreview } from '../../src/lib/editor/api';
import { useGraphStore } from '../../src/store/graphStore';
import { useUIStore } from '../../src/store/uiStore';
import type { NodeData } from '../../src/types';

vi.mock('../../src/lib/editor/api', () => ({ renderPreview: vi.fn() }));

const initialGraph = useGraphStore.getState();
const ui = useUIStore.getState;
const initialUI = ui();

function edit(id: string): Node<NodeData> {
  return {
    id, position: { x: 0, y: 0 },
    data: {
      label: 'Edit', definitionId: 'video-edit', state: 'idle', outputs: {},
      params: { clips: [{ id: 'clip', start: 0, duration: 5, sourceIn: 0, sourceOut: 5, volume: 1, mute: false }] },
    },
  };
}

beforeEach(() => {
  useGraphStore.setState({ nodes: [edit('a'), edit('b')] });
  ui().openEditNode('a');
});

afterEach(() => {
  cleanup();
  useUIStore.setState(initialUI, true);
  useGraphStore.setState(initialGraph, true);
  vi.mocked(renderPreview).mockReset();
});

function Editor({ id = 'a', sourceUrl = '/source.mp4' }) {
  const editNode = useGraphStore((s) => s.nodes.find((node) => node.id === id)!);
  return <>
    <VideoPreview editNode={editNode} sourceUrl={sourceUrl} />
    <EditorTransport editNode={editNode} sourceUrl={sourceUrl} />
  </>;
}

function start(name = 'Render preview') {
  let finish!: (url: string) => void;
  vi.mocked(renderPreview).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name }));
  expect(screen.getByText('Rendering…')).toBeTruthy();
  return async (url: string) => { await act(async () => finish(url)); };
}

function changeVolume(volume: number) {
  act(() => useGraphStore.getState().updateEditNodeClip('a', 'clip', { volume }));
}

it('returns to source playback as soon as a rendered clip changes', async () => {
  const { container } = render(<Editor />);
  const video = () => container.querySelector('video')!;
  await start()('/preview.mp4');
  expect(video().getAttribute('src')).toBe('/preview.mp4');
  expect(video().controls).toBe(true);
  changeVolume(0.5);
  expect(ui().renderedPreviewUrl).toBeNull();
  expect(video().getAttribute('src')).toBe('/source.mp4');
  expect(video().controls).toBe(false);
  expect(screen.queryByText('Rendered')).toBeNull();
  expect(screen.getByText('Render preview')).toBeTruthy();
});

it('discards a late render after a clip edit, even after undoing the edit', async () => {
  render(<Editor />);
  const finish = start();
  changeVolume(0.5);
  changeVolume(1);
  await finish('/old.mp4');
  expect(ui().renderedPreviewUrl).toBeNull();
});

it.each(['pending', 'completed'])('retires a %s preview when a clip edit and undo share one batch', async (state) => {
  render(<Editor />);
  const finish = start();
  if (state === 'completed') {
    await finish('/old.mp4');
    expect(ui().renderedPreviewUrl).toBe('/old.mp4');
  }

  const { updateEditNodeClip } = useGraphStore.getState();
  act(() => {
    updateEditNodeClip('a', 'clip', { volume: 0.5 });
    updateEditNodeClip('a', 'clip', { volume: 1 });
  });
  if (state === 'pending') await finish('/old.mp4');
  expect(ui().renderedPreviewUrl).toBeNull();
  expect(screen.queryByText('Rendered')).toBeNull();
  await start()('/fresh.mp4');
  expect(ui().renderedPreviewUrl).toBe('/fresh.mp4');
});

it('allows a new source to render immediately and keeps its result', async () => {
  const view = render(<Editor />);
  const finish = start();
  view.rerender(<Editor sourceUrl="/other.mp4" />);
  await start()('/new.mp4');
  await finish('/old.mp4');
  expect(ui().renderedPreviewUrl).toBe('/new.mp4');
  expect(screen.getByText('Re-render')).toBeTruthy();
});

it('keeps a fresh render busy when an earlier response arrives first', async () => {
  render(<Editor />);
  const finish = start();
  changeVolume(0.5);
  const fresh = start();
  await finish('/old.mp4');
  expect(ui().renderedPreviewUrl).toBeNull();
  expect(screen.getByRole('button', { name: 'Rendering…' })).toBeDisabled();
  await fresh('/fresh.mp4');
  expect(ui().renderedPreviewUrl).toBe('/fresh.mp4');
});

it('can replace a current preview and drops it when the source changes', async () => {
  const view = render(<Editor />);
  await start()('/first.mp4');
  await start('Re-render')('/second.mp4');
  expect(ui().renderedPreviewUrl).toBe('/second.mp4');
  view.rerender(<Editor sourceUrl="/other.mp4" />);
  expect(ui().renderedPreviewUrl).toBeNull();
});

it('cannot overwrite another edit while the old transport is still mounted', async () => {
  const view = render(<Editor />);
  const finish = start();
  act(() => {
    ui().openEditNode('b');
    ui().setRenderedPreviewUrl('/other.mp4');
  });
  await finish('/old.mp4');
  view.unmount();
  expect(ui().renderedPreviewUrl).toBe('/other.mp4');
});

it('observes exit and reopen even when React batches both actions', async () => {
  render(<Editor />);
  const finish = start();
  act(() => {
    ui().exitEditor();
    ui().openEditNode('a');
  });
  await finish('/old.mp4');
  expect(ui().renderedPreviewUrl).toBeNull();
  await start()('/fresh.mp4');
  expect(ui().renderedPreviewUrl).toBe('/fresh.mp4');
});

it('ignores an unmounted transport after the same edit remounts', async () => {
  const view = render(<Editor />);
  const finish = start();
  view.unmount();
  render(<Editor />);
  await start()('/fresh.mp4');
  await finish('/old.mp4');
  expect(ui().renderedPreviewUrl).toBe('/fresh.mp4');
});

it('keeps pending and completed previews through unrelated updates', async () => {
  render(<Editor />);
  const finish = start();
  const { updateEditNodeClip } = useGraphStore.getState();
  act(() => {
    ui().setPlayheadOutputTime(1);
    updateEditNodeClip('b', 'clip', { volume: 0.5 });
  });
  changeVolume(1);
  await finish('/current.mp4');
  expect(ui().renderedPreviewUrl).toBe('/current.mp4');
  changeVolume(1);
  act(() => {
    updateEditNodeClip('b', 'clip', { volume: 1 });
    ui().zoomTimelineIn();
    ui().setSelectedClip('clip');
  });
  expect(ui().renderedPreviewUrl).toBe('/current.mp4');
  expect(screen.getByText('Re-render')).toBeTruthy();
});

it('leaves a newer shared preview alone on completion and cleanup', async () => {
  const view = render(<Editor />);
  await start()('/first.mp4');
  const finish = start('Re-render');
  act(() => ui().setRenderedPreviewUrl('/newer.mp4'));
  await finish('/old.mp4');
  view.unmount();
  expect(ui().renderedPreviewUrl).toBe('/newer.mp4');
});
