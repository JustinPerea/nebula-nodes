import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import type { NodeData } from '../src/types';
import type { PricingTable } from '../src/lib/pricing';
import { useGraphStore, captureRunSnapshotForTest } from '../src/store/graphStore';
import { usePricingStore } from '../src/store/pricingStore';
import { useUIStore } from '../src/store/uiStore';
import { noteRunClock } from '../src/lib/runCostReview';
import table from '../../backend/data/model_pricing.json';

const send = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/backend', async (original) => ({ ...await original<typeof import('../src/lib/backend')>(),
  apiFetch: send, getCachedBackendBaseUrl: () => null }));
vi.mock('../src/lib/wsClient', () => ({ wsClient: { connect: vi.fn(), subscribe: vi.fn(), disconnect: vi.fn() } }));

const node = (id: string, definitionId: string, params: Record<string, unknown>): Node<NodeData> => ({
  id, position: { x: 0, y: 0 }, data: { label: id, definitionId, params, outputs: {}, state: 'idle' },
});
const prompt = node('n1', 'text-input', { value: 'Green field' });
const card = node('n2', 'kling-v4', { duration: 5, resolution: '1080p' });
const edge: Edge = { id: 'e1', source: 'n1', sourceHandle: 'text', target: 'n2', targetHandle: 'prompt' };
const get = useGraphStore.getState;
const initial = [get(), usePricingStore.getState(), useUIStore.getState()] as const;
const starts = () => send.mock.calls.filter(([url]) => url.startsWith('/api/execute')).map(([, opts]) => JSON.parse(opts.body));
const response = (value: object, status = 200) => new Response(JSON.stringify(value), { status });

beforeEach(() => {
  noteRunClock('before-click');
  get().resetExecution();
  const nodes = [prompt, card];
  const charges = [{ id: 'n2', provider: 'krea', routeId: 'krea', mode: 'fallback', billing: 'paid' as const, runs: 1,
    maximum: '0.94' }];
  const edges = [edge];
  useGraphStore.setState({ nodes, edges, isExecuting: false, isImportingGraph: false, providerRecoveries: [],
    providerStartAmbiguities: [], backendFreshStartPending: false, runHistory: [
      { id: 'old', startedAt: 1, status: 'complete', trigger: 'graph', charges, snapshot: captureRunSnapshotForTest(nodes, edges) },
      { id: 'failed', startedAt: 2, status: 'failed', trigger: 'graph', charges, snapshot: captureRunSnapshotForTest(nodes, edges) },
    ] });
  send.mockReset().mockImplementation(async (_url, options) => {
    const { costReviewId, runId } = JSON.parse(options.body);
    return response(costReviewId ? { status: 'started', runId } : { status: 'reviewed', costReviewId: 'once', runId });
  });
  useUIStore.setState({ runCostConfirmUsd: 1, settingsCache: { loaded: true, apiKeys: { KREA_API_TOKEN: 'set' } } });
  usePricingStore.setState({ table: table as unknown as PricingTable });
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  noteRunClock(null);
  get().resetExecution();
  useGraphStore.setState(initial[0]);
  usePricingStore.setState(initial[1]);
  useUIStore.setState(initial[2]);
  vi.restoreAllMocks();
});

it.each(['node', 'graph', 'cluster', 'concurrent', 'rerun', 'retry'] as const)(
  'binds a below-limit %s run to what the person saw, with a separate choice to replay history', async (kind) => {
    await ({
      node: () => get().executeNode('n2'), graph: () => get().executeGraph(),
      cluster: () => get().executeCluster(['n1', 'n2']), concurrent: () => get().executeClusterConcurrent(['n1', 'n2']),
      rerun: () => get().rerunHistoryRecord('old'), retry: () => get().retryFailedRun('failed'),
    }[kind])();
    expect(window.confirm).not.toHaveBeenCalled();
    const [first, second] = starts();
    expect(first.runReceipt).toMatchObject({ passes: 1, lines: [{
      id: 'n2', provider: 'krea', routeId: 'krea', mode: 'fallback', billing: 'paid', runs: 1, maximum: '0.94',
    }] });
    expect(first.runReceipt.clock).toBe('before-click');
    expect(first.runReceipt.scope === 'history').toBe(kind === 'rerun' || kind === 'retry');
    expect(second).toEqual({ ...first, costReviewId: 'once' });
  });

it('keeps the click’s server clock, the exact ceiling and provider above the preference', async () => {
  useGraphStore.setState({ nodes: [prompt, node('n2', 'kling-v4', { duration: 5, resolution: '4k' })] });
  const click = Date.now();
  vi.spyOn(Date, 'now').mockReturnValue(click);
  vi.mocked(window.confirm).mockImplementation(() => {
    vi.mocked(Date.now).mockReturnValue(click + 50_000);
    noteRunClock('during-confirm');
    return true;
  });
  await get().executeGraph();
  expect(window.confirm).toHaveBeenCalledOnce();
  expect(starts()[0].runReceipt).toMatchObject({ clock: 'before-click', lines: [{ maximum: '2.195', provider: 'krea' }] });
});

it.each(['new prompt', 'refusal'] as const)(
  'does not send a second request after a change or refusal (%s)', async (how) => {
    usePricingStore.setState({ table: null });
    send.mockImplementation(async (_url, options) => {
      const { runId } = JSON.parse(options.body);
      if (how === 'new prompt') useGraphStore.setState({ nodes: [node('n1', 'text-input', { value: 'Blue ocean' }), card] });
      if (how === 'refusal') return response({ detail: {
        code: 'run_cost_review_required', runId, reviewId: 'old', subtotal: null,
        items: [{ id: 'n2', provider: 'krea', name: 'n2', reason: 'the price table is unavailable' }],
        message: 'The canvas changed.',
      } }, 409);
      return response({ status: 'reviewed', runId, costReviewId: 'once' });
    });
    await get().executeGraph();
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(starts()).toHaveLength(1);
    expect(starts()[0].runReceipt.lines[0].maximum).toBe('unknown');
    expect(get().isExecuting).toBe(false);
    if (how === 'new prompt') expect(get().nodes[0].data.params.value).toBe('Blue ocean');
  });

it('shows the reason for a changed receipt and waits for another click', async () => {
  const message = 'Nothing ran. The provider or billing method changed. Refresh the page and check the provider before you run again.';
  const notice = vi.spyOn(get(), 'notify');
  send.mockImplementation(async () => response({ detail: { code: 'run_receipt_changed', message } }, 409));
  await get().executeGraph();
  expect(starts()).toHaveLength(1);
  expect(notice).toHaveBeenCalledWith(message, 'info');
  expect(window.confirm).not.toHaveBeenCalled();
  expect(get().isExecuting).toBe(false);
});

it.each(['graph', 'node', 'cluster', 'concurrent'] as const)(
  'keeps a click on %s tied to the original prompt while settings load', async (kind) => {
    const image = node('n2', 'krea-image-xai-grok-imagine-2', {});
    useGraphStore.setState({ nodes: [prompt, image] });
    useUIStore.setState({ settingsCache: { loaded: false, apiKeys: {} }, runCostConfirmUsd: null });
    send.mockImplementationOnce(async () => response({ apiKeys: { XAI_API_KEY: 'set' } }));
    const run = ({
      node: () => get().executeNode('n2'), graph: () => get().executeGraph(),
      cluster: () => get().executeCluster(['n1', 'n2']), concurrent: () => get().executeClusterConcurrent(['n1', 'n2']),
    }[kind])();
    expect(get().runStarting).toBe(true);
    useGraphStore.setState({ nodes: [node('n1', 'text-input', { value: 'Blue ocean' }), image] });
    await run;
    expect(starts()).toHaveLength(0);
    expect(get().runStarting).toBe(false);
    expect(get().nodes[0].data.params.value).toBe('Blue ocean');
  });

it('ignores a wall clock correction after the first response', async () => {
  send.mockImplementationOnce(async (_url, options) => {
    const { runId } = JSON.parse(options.body);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 303_500);
    return response({ status: 'reviewed', runId, costReviewId: 'once' });
  });
  await get().executeGraph();
  const [first, second] = starts();
  expect(second).toEqual({ ...first, costReviewId: 'once' });
  expect(first.runReceipt).not.toHaveProperty('decidedAt');
});

it.each(['rerun', 'retry'] as const)('asks before History sends a saved image to a new recipient on %s', async (action) => {
  const { persistRunHistory, loadRunHistory } = await import('../src/lib/runHistory');
  const image = node('frame', 'image-input', { filePath: '/api/outputs/green.png' });
  const auto = node('n2', 'kling-v4', { duration: 3, resolution: '1080p', _provider: 'auto' });
  const inputs = [edge, { id: 'img', source: 'frame', sourceHandle: 'image', target: 'n2', targetHandle: 'start_image' }];
  useGraphStore.setState({ nodes: [prompt, image, auto], edges: inputs });
  if (action === 'retry') await get().executeNode('n2');
  else await get().executeGraph();
  expect(starts()[0].runReceipt.lines).toMatchObject([{ provider: 'krea', maximum: '0.564' }]);
  const [record] = get().runHistory;
  get().resetExecution();
  persistRunHistory([{ ...record, status: action === 'retry' ? 'failed' : 'complete' }], localStorage);
  const saved = loadRunHistory(localStorage);
  expect(saved[0]?.snapshot).toEqual(record.snapshot);
  useGraphStore.setState({ nodes: [prompt, image, node('n2', 'kling-v4', { ...auto.data.params, _provider: 'krea' })],
    runHistory: saved });
  useUIStore.setState({ settingsCache: { loaded: true, apiKeys: { KREA_API_TOKEN: 'set', FAL_KEY: 'set' } } });
  send.mockClear();
  vi.mocked(window.confirm).mockReturnValue(false);
  const replay = () => action === 'retry' ? get().retryFailedRun(record.id) : get().rerunHistoryRecord(record.id);
  await replay();
  expect(window.confirm).toHaveBeenCalledOnce();
  expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/fal\.ai.*\$0\.71/));
  expect(starts()).toHaveLength(0);
  expect(get().isExecuting).toBe(false);
  vi.mocked(window.confirm).mockReturnValue(true);
  await replay();
  expect(starts()).toHaveLength(2);
  expect(starts()[0].runReceipt).toMatchObject({ scope: 'history', lines: [{ maximum: '0.705', provider: 'fal' }] });
  expect(get().nodes.find((n) => n.id === 'n2')?.data.params._provider).toBe('krea');
  expect(JSON.stringify(saved)).not.toContain('before-click');
});

it.each(['higher', 'billing', 'lower', 'same', 'legacy'] as const)(
  'compares the exact saved price and billing on History (%s)', async (change) => {
    const saved = get().runHistory[0];
    const charges = [{ id: 'n2', provider: 'krea', routeId: 'krea', mode: 'fallback', runs: 1,
      maximum: change === 'higher' ? '0.9399' : change === 'lower' ? '0.95' : '0.94',
      billing: change === 'billing' ? 'plan' as const : 'paid' as const }];
    useGraphStore.setState({ runHistory: [{ ...saved, charges: change === 'legacy' ? undefined : charges }] });
    vi.mocked(window.confirm).mockReturnValue(false);
    await get().rerunHistoryRecord(saved.id);
    if (change === 'same' || change === 'lower') {
      expect(window.confirm).not.toHaveBeenCalled();
      expect(starts()).toHaveLength(2);
    } else {
      expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Krea.*\$0\.94/));
      expect(starts()).toHaveLength(0);
    }
  });
