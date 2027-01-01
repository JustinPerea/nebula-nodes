import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { NodeProps } from '@xyflow/react';
import { Inspector } from '../../src/components/panels/Inspector';
import { ModelNode } from '../../src/components/nodes/ModelNode';
import { useGraphStore } from '../../src/store/graphStore';
import { usePricingStore } from '../../src/store/pricingStore';
import { useUIStore } from '../../src/store/uiStore';

vi.mock('@xyflow/react', async (original) => ({
  ...await original<typeof import('@xyflow/react')>(), Handle: () => null,
}));
vi.mock('../../src/lib/api', async (original) => ({
  ...await original<typeof import('../../src/lib/api')>(), getSettings: vi.fn(async () => ({ favorites: {} })),
}));

const prices = usePricingStore.getState();
const graph = useGraphStore.getState();
const ui = useUIStore.getState();
beforeEach(() => {
  usePricingStore.setState({ table: { currencies: {}, nodes: {} } });
  useUIStore.setState({ selectedNodeId: 'n1', settingsCache: { loaded: true, apiKeys: {
    FAL_KEY: 'set', IDEOGRAM_API_KEY: 'set', KREA_API_TOKEN: 'set', BFL_API_KEY: 'set',
  } } });
});
afterEach(() => {
  cleanup();
  usePricingStore.setState(prices, true);
  useGraphStore.setState(graph, true);
  useUIStore.setState(ui, true);
});

it.each([
  ['ideogram-4-6-remix', 'ideogram', /Ideogram saves the source image to your account/],
  ['ideogram-4-6-layerize', 'ideogram', /Ideogram keeps the result private to your account/],
  ['happy-wan-prime', 'fal', /anyone with a fal file link can open it/i],
  ['kling-v4', 'auto', /inputs and results.*90 days/i],
  ['flux-3-1-video', 'bfl', /BFL.*link expires.*hour/],
  ['flux-3-1-image', 'krea', /Krea.*public links.*default/],
  ['krea-image-google-nano-banana-3', 'auto', /Krea.*public links.*default/],
] as const)('explains file access on reopening %s on %s without editing it', async (definitionId, provider, notice) => {
  const params = Object.freeze({ _provider: provider });
  const data = { definitionId, label: 'Harbor', params, outputs: {}, state: 'idle' as const };
  useGraphStore.setState({ nodes: [{ id: 'n1', position: { x: 0, y: 0 }, data }], edges: [] });
  const card = render(<ModelNode {...({ id: 'n1', data, selected: false } as NodeProps)} />);
  expect(card.getByText(notice)).toBeVisible();
  card.unmount();
  await act(async () => { render(<Inspector embedded />); });
  expect(screen.getByText(notice)).toBeVisible();
  expect(useGraphStore.getState().nodes[0].data.params).toEqual(params);
});

it('changes the file notice with the active route and distinguishes a workspace upload', async () => {
  const data = { definitionId: 'kling-v4', label: 'Opening', params: { _provider: 'fal' }, outputs: {}, state: 'idle' as const };
  const pick = (params: Record<string, unknown>) => useGraphStore.setState({
    nodes: [{ id: 'n1', position: { x: 0, y: 0 }, data: { ...data, params } }], edges: [],
  });
  pick(data.params);
  await act(async () => { render(<Inspector embedded />); });
  expect(screen.getByText(/anyone with a fal file link/i)).toBeVisible();
  act(() => pick({ _provider: 'krea', _kreaAuth: 'api-token' }));
  expect(screen.queryByText(/anyone with a fal file link/i)).toBeNull();
  expect(screen.getByText(/private input/i)).toBeVisible();
  act(() => pick({ _provider: 'krea', _kreaAuth: 'mcp' }));
  expect(screen.getByText(/Krea saves uploads to your workspace/)).toBeVisible();
  expect(screen.queryByText(/public links/)).toBeNull();
});

it.each([
  ['kling-v4', 'fal', 'reference_videos', 'generate', /3–30 s.*30 s total.*23.9–60.05 fps/],
  ['kling-v4-flash', 'fal', 'edit_video', 'generate', /3–20 s.*20 s total/],
  ['happy-wan-prime', 'fal', 'reference_videos', 'generate', /2–45 s.*45 s total.*24–60 fps/],
  ['happy-wan', 'fal', 'reference_audios', 'edit', /Audio.*2–45 s.*45 s total/],
  ['happy-wan', 'fal', 'reference_videos', 'extend', /45 s total.*source/i],
  ['flux-3-1-video', 'bfl', 'reference_images', 'generate', /20 MB.*50 MB.*first 20 s/],
] as const)('gives the limits for %s on %s with linked %s', async (definitionId, provider, port, task, text) => {
  const data = { definitionId, label: 'Harbor', params: { _provider: provider, task }, outputs: {}, state: 'idle' as const };
  useGraphStore.setState({
    nodes: [{ id: 'n1', position: { x: 0, y: 0 }, data }],
    edges: [{ id: 'e', source: 'source', target: 'n1', targetHandle: port }],
  });
  await act(async () => { render(<Inspector embedded />); });
  expect(screen.getByText(text)).toBeVisible();
  // A wrapped access notice and the reference limits need separate rows.
  const notices = screen.getAllByRole('note').filter((el) => el.classList.contains('inspector__notice'));
  expect(notices.length).toBeGreaterThanOrEqual(2);
  expect(notices.slice(0, 2).map((el) => getComputedStyle(el).display)).toEqual(['block', 'block']);
});

it.each([true, false])('explains which length applies when finishing a draft (known length %s)', async (known) => {
  const definitionId = 'kling-v4-5-preview';
  const params = Object.freeze({ duration: 5, _provider: 'auto' });
  const finish = { definitionId, label: 'Final', params, outputs: {}, state: 'idle' as const };
  const source = { ...finish, label: 'Draft', definitionId: known ? definitionId : 'text-input',
    params: known ? { duration: 13, resolution: '480p', _provider: 'krea' } : { value: 'pasted' } };
  useGraphStore.setState({
    nodes: [{ id: 'n1', position: { x: 0, y: 0 }, data: finish }, { id: 'n2', position: { x: 0, y: 0 }, data: source }],
    edges: [{ id: 'e', source: 'n2', target: 'n1', sourceHandle: known ? 'draft_job_id' : 'text', targetHandle: 'draft_job_id' }],
  });
  await act(async () => { render(<Inspector embedded />); });
  const note = screen.getByText(/settings below apply only to new videos/);
  expect(note).toHaveTextContent(known ? 'all 13 seconds' : 'full length');
  expect(note).not.toHaveTextContent('5 seconds');
  act(() => useGraphStore.setState({ edges: [] }));
  expect(screen.queryByText(/settings below apply only to new videos/)).toBeNull();
  expect(useGraphStore.getState().nodes[0].data.params).toEqual(params);
});
