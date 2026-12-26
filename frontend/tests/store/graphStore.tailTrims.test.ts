import { afterEach, describe, expect, it } from 'vitest';
import { useGraphStore } from '../../src/store/graphStore';
import { useUIStore } from '../../src/store/uiStore';

const graph = useGraphStore.getState;
const ui = useUIStore.getState;
const originalGraph = graph();
const originalUI = ui();

afterEach(() => {
  useGraphStore.setState(originalGraph, true);
  useUIStore.setState(originalUI, true);
});

function enter(duration?: number) {
  const nodes = ['video', 'other', 'preview'].map((id, index) => ({
    id, position: { x: index * 300, y: 0 },
    data: {
      definitionId: id === 'preview' ? 'preview' : 'video-input',
      label: id, state: 'idle' as const, outputs: {},
      params: id === 'video' && duration !== undefined ? { _sourceDuration: duration } : {},
    },
  }));
  const edges = [{ id: 'unrelated', source: 'other', target: 'preview' }];
  useGraphStore.setState({ nodes, edges });
  const before = structuredClone({ nodes, edges });
  ui().enterEditor('video');
  const id = ui().editorTargetNodeId!;
  expect(graph().nodes.find(n => n.id === id)?.data.definitionId).toBe('video-edit');
  return { id, before };
}

function clips(id: string) {
  return graph().nodes.find(n => n.id === id)?.data.params.clips as { id: string }[];
}

describe('video editor exit cleanup', () => {
  it.each(['trim the end', 'cut and remove the last piece'])('keeps the edit after reopening – %s', action => {
    const { id, before } = enter(10);
    const edge = graph().edges.find(e => e.target === id);
    expect(edge).toMatchObject({ source: 'video', sourceHandle: 'video', targetHandle: 'video_in' });
    const [clip] = clips(id);
    expect(clip).toMatchObject({ sourceOut: 10, duration: 10 });
    if (action === 'trim the end') {
      graph().updateEditNodeClip(id, clip.id, { sourceOut: 6, duration: 6 });
    } else {
      graph().cutEditNodeAtSource(id, 6);
      graph().removeEditNodeClip(id, clips(id)[1].id);
    }
    const shortened = [{ ...clip, sourceOut: 6, duration: 6 }];
    expect(clips(id)).toEqual(shortened);
    ui().exitEditor();
    expect(clips(id)).toEqual(shortened);
    ui().enterEditor('video');
    expect(ui().editorTargetNodeId).toBe(id);
    expect(clips(id)).toEqual(shortened);
    expect(graph().edges).toEqual([...before.edges, edge]);
    expect(graph().nodes.filter(n => n.id !== id)).toEqual(before.nodes);
  });

  it('keeps a populated edit when the source duration is unknown', () => {
    const { id } = enter();
    const populated = [{ id: 'c1', start: 0, sourceIn: 0, sourceOut: 6, duration: 6, volume: 1, mute: false }];
    useGraphStore.setState({
      nodes: graph().nodes.map(n => n.id === id
        ? { ...n, data: { ...n.data, params: { ...n.data.params, clips: populated } } }
        : n),
    });
    ui().exitEditor();
    expect(clips(id)).toEqual(populated);
  });

  it.each([10, undefined])('removes only the untouched edit for duration %s', duration => {
    const { before } = enter(duration);
    ui().exitEditor();
    expect(graph().nodes).toEqual(before.nodes);
    expect(graph().edges).toEqual(before.edges);
  });
});
