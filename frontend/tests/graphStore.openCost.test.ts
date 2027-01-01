import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import type { NodeData } from '../src/types';
import type { PricingTable } from '../src/lib/pricing';
import { runChipLabel, runChipTitle, summarizeRunScope } from '../src/lib/runScope';
import { entryReason } from '../src/lib/canvasProposalsBar';
import { captureRunSnapshotForTest as captureRunSnapshot, useGraphStore } from '../src/store/graphStore';
import { usePricingStore } from '../src/store/pricingStore';
import { useUIStore } from '../src/store/uiStore';
import * as api from '../src/lib/api';
import table from '../../backend/data/model_pricing.json';

const send = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/backend', async (original) => ({ ...await original<typeof import('../src/lib/backend')>(),
  apiFetch: send, getCachedBackendBaseUrl: () => null }));
vi.mock('../src/lib/wsClient', () => ({ wsClient: {
  connect: vi.fn(), subscribe: vi.fn(), disconnect: vi.fn(),
} }));

const node = (id: string, definitionId: string, label: string, params: Record<string, unknown> = {}): Node<NodeData> => ({
  id, position: { x: 0, y: 0 }, data: { label, definitionId, params, outputs: {}, state: 'idle' },
});
const prompt = node('p', 'text-input', 'Prompt', { value: 'Morning' });
const image = node('i', 'krea-image-google-nano-banana-3', 'Book cover');
const wire: Edge = { id: 'w', source: 'p', sourceHandle: 'text', target: 'i', targetHandle: 'prompt' };
const get = useGraphStore.getState;
const initial = [get(), usePricingStore.getState(), useUIStore.getState()] as const;
beforeEach(() => {
  get().resetExecution();
  const snapshot = captureRunSnapshot([prompt, image], [wire]);
  useGraphStore.setState({ nodes: [prompt, image], edges: [wire], isExecuting: false, isImportingGraph: false,
    providerRecoveries: [], providerStartAmbiguities: [], backendFreshStartPending: false, runHistory: [
      { id: 'old', startedAt: 1000, status: 'complete', trigger: 'graph', snapshot },
      { id: 'failed', startedAt: 900, status: 'failed', trigger: 'graph', snapshot },
    ] });
  useUIStore.setState({ runCostConfirmUsd: null, settingsCache: { apiKeys: {
    FAL_KEY: 'set', KREA_API_TOKEN: 'set', BFL_API_KEY: 'set',
  }, loaded: true } });
  usePricingStore.setState({ table: table as unknown as PricingTable });
  send.mockReset().mockImplementation(async () => new Response(JSON.stringify({ status: 'started' })));
  vi.spyOn(window, 'confirm').mockReturnValue(false);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  get().resetExecution();
  useGraphStore.setState(initial[0]);
  usePricingStore.setState(initial[1]);
  useUIStore.setState(initial[2]);
  vi.restoreAllMocks();
});

it.each(['node', 'graph', 'cluster', 'concurrent', 'rerun', 'retry'] as const)(
  'asks on every %s for a card with no listed amount, even with the threshold off', async (scope) => {
    const run = {
      node: () => get().executeNode('i'), graph: () => get().executeGraph(),
      cluster: () => get().executeCluster(['p', 'i']), concurrent: () => get().executeClusterConcurrent(['p', 'i']),
      rerun: () => get().rerunHistoryRecord('old'), retry: () => get().retryFailedRun('failed'),
    }[scope];
    if (scope === 'rerun' || scope === 'retry') useGraphStore.setState({ nodes: [prompt], edges: [] });
    await run();
    await run();
    expect(window.confirm).toHaveBeenCalledTimes(2);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Book cover.*price/i));
    expect(send.mock.calls.filter(([url]) => String(url).startsWith('/api/execute'))).toHaveLength(0);
    expect(get().isExecuting).toBe(false);
  });

it('calls a partial amount a subtotal below and above the usual threshold', async () => {
  useUIStore.setState({ runCostConfirmUsd: 1 });
  for (const seconds of [3, 15]) {
    const movie = node('v', 'kling-v4', 'Opening', { duration: seconds });
    useGraphStore.setState({ nodes: [prompt, image, movie], edges: [wire, { ...wire, id: 'v', target: 'v' }] });
    await get().executeGraph();
    const message = vi.mocked(window.confirm).mock.calls.at(-1)?.[0] ?? '';
    expect(message).toMatch(/subtotal/i);
    expect(message).toContain('Book cover');
    expect(message).not.toContain('This run could cost up to');
  }
  expect(window.confirm).toHaveBeenCalledTimes(2);
});

it.each(['fal', 'krea'])('names the missing draft and source lengths on %s', async (_provider) => {
  const draft = node('i', 'kling-v4-5-preview', 'Finish', { _provider, duration: 5 });
  useGraphStore.setState({ nodes: [prompt, draft], edges: [{ ...wire, targetHandle: 'draft_job_id' }] });
  await get().executeNode('i');
  expect(window.confirm).toHaveBeenLastCalledWith(expect.stringMatching(/Finish.*draft.*length/i));
  const movie = node('i', 'happy-wan-prime', 'Retouch', { _provider, task: 'edit', resolution: '4k', dynamic_range: 'hdr' });
  useGraphStore.setState({ nodes: [prompt, movie, node('clip', 'video-input', 'Clip')],
    edges: [wire, { ...wire, id: 'edit', source: 'clip', sourceHandle: 'video', targetHandle: 'reference_videos' }] });
  await get().executeGraph();
  expect(window.confirm).toHaveBeenLastCalledWith(expect.stringMatching(/Retouch.*video.*length/i));
});

it('protects runs when the price table cannot load and leaves local nodes alone', async () => {
  usePricingStore.setState({ table: null });
  await get().executeGraph();
  expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Book cover.*price table/i));
  const local = vi.spyOn(api, 'executeNode');
  await get().executeNode('p');
  expect(local).toHaveBeenCalledOnce();
  expect(window.confirm).toHaveBeenCalledOnce();
});

it('checks the fully priced History snapshot against the usual threshold', async () => {
  const snapshot = captureRunSnapshot([prompt, node('i', 'kling-v4-5-preview', 'Opening')], [wire]);
  useGraphStore.setState({ runHistory: [{ id: 'priced', status: 'complete', trigger: 'graph', startedAt: 1, snapshot }] });
  useUIStore.setState({ runCostConfirmUsd: 1 });
  await get().rerunHistoryRecord('priced');
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('$2.46'));
  expect(get().isExecuting).toBe(false);
});

it('uses the backend review once for the exact run without asking twice', async () => {
  vi.mocked(window.confirm).mockReturnValue(true);
  const starts: Record<string, unknown>[] = [];
  send.mockImplementation(async (url, opts) => {
    if (url !== '/api/execute') return new Response('{}');
    const body = JSON.parse(opts.body);
    starts.push(body);
    if (body.costReviewId === 'scoped') return new Response(JSON.stringify({ status: 'started' }));
    return new Response(JSON.stringify({ detail: {
      code: 'run_cost_review_required', runId: body.runId, reviewId: 'scoped', subtotal: null,
      items: [{ id: 'i', provider: 'krea', name: 'Book cover', reason: 'there’s no list price for these settings' }],
    } }), { status: 409 });
  });
  await get().executeGraph();
  expect(starts).toHaveLength(2);
  expect(starts[1]).toEqual({ ...starts[0], costReviewId: 'scoped' });
  expect(window.confirm).toHaveBeenCalledOnce();
});

it('requires a new decision if the backend sees another cost or a missing table', async () => {
  vi.mocked(window.confirm).mockReturnValueOnce(true).mockReturnValue(false);
  send.mockImplementation(async (_url, opts) => new Response(JSON.stringify({ detail: {
    code: 'run_cost_review_required', runId: JSON.parse(opts.body).runId, reviewId: 'new', subtotal: 2.46,
    items: [{ id: 'i', provider: 'krea', name: 'Book cover', reason: 'the price table is unavailable' }],
    message: 'Listed subtotal is $2.46. “Book cover” needs a price table.',
  } }), { status: 409 }));
  await get().executeGraph();
  expect(window.confirm).toHaveBeenCalledTimes(2);
  expect(window.confirm).toHaveBeenLastCalledWith(expect.stringContaining('$2.46'));
  expect(send.mock.calls.filter(([url]) => url === '/api/execute')).toHaveLength(1);
});

it.each([
  [{ plus: 'input images' }, /Book cover.*input images/i],
  [{ unconfirmed: true }, /Book cover.*confirmed the rate/i],
] as const)('reviews an incomplete price even when spending limits are off (%j)', async (modifier, reason) => {
  usePricingStore.setState({ table: { currencies: {}, nodes: {
    'krea-image-google-nano-banana-3': { per: 'request', currency: 'usd', rows: [{ price: 0.17 }], ...modifier },
  } } });
  await get().executeGraph();
  expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(reason));
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining('subtotal'));
  expect(send.mock.calls.filter(([url]) => url === '/api/execute')).toHaveLength(0);
});

it('flags an unconfirmed rate in the Run and proposal tooltips before the cost question', () => {
  const pricing: PricingTable = { currencies: {}, nodes: {
    'krea-image-google-nano-banana-3': { per: 'request', currency: 'usd', rows: [{ price: 0.17, unconfirmed: true }] },
  } };
  const summary = summarizeRunScope([prompt, image], [wire], { kind: 'graph' },
    { pricing, apiKeys: useUIStore.getState().settingsCache.apiKeys });
  expect(runChipLabel(summary)).toBe('$0.17 + unpriced');
  expect(runChipTitle(summary)).toMatch(/“Book cover” has an unconfirmed rate/i);
  expect(entryReason({ kind: 'unconfirmed' })).toEqual({ kind: 'unconfirmed' });
});

it('shows draft provider advice before the cost question, including without pricing', async () => {
  const draft = node('d', 'kling-v4-5-preview', 'Original', { _provider: 'krea', duration: 13, resolution: '480p' });
  const finish = node('i', 'kling-v4-5-preview', 'Finish', { _provider: 'fal', duration: 5 });
  const notify = vi.spyOn(get(), 'notify');
  useGraphStore.setState({ nodes: [prompt, draft, finish], edges: [
    { ...wire, target: 'd' }, { id: 'via', source: 'd', sourceHandle: 'draft_job_id', target: 'i', targetHandle: 'draft_job_id' },
  ] });
  await get().executeGraph();
  usePricingStore.setState({ table: null });
  await get().executeNode('i');
  expect(window.confirm).not.toHaveBeenCalled();
  expect(notify.mock.calls.map(([line]) => line)).toEqual([
    expect.stringContaining('Krea made this draft'), expect.stringContaining('Krea made this draft'),
  ]);
  expect(send).not.toHaveBeenCalled();
});
