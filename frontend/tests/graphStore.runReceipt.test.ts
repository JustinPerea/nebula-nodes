import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import type { NodeData } from '../src/types';
import type { PricingTable } from '../src/lib/pricing';
import { useGraphStore, captureRunSnapshotForTest, resetDeletedSceneEditsForTests } from '../src/store/graphStore';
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
  resetDeletedSceneEditsForTests();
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

it.each(['price', 'unchanged', 'deferred', 'multi', 'missing approval'] as const)(
  'keeps the quote and server time from Accept and run through %s', async (change) => {
    const { useCanvasProposalsStore } = await import('../src/store/canvasProposalsStore');
    const { resetPersonSessionForTests } = await import('../src/lib/personSession');
    resetPersonSessionForTests();
    const proposals = useCanvasProposalsStore.getState;
    const notice = vi.spyOn(get(), 'notify');
    const image = node('frame', 'image-input', { filePath: '/api/outputs/green.png' });
    const auto = node('n2', 'kling-v4', { duration: 3, resolution: '1080p', _provider: 'auto' });
    const inputs = [edge, { id: 'img', source: 'frame', sourceHandle: 'image', target: 'n2', targetHandle: 'start_image' }];
    useGraphStore.setState({ nodes: [prompt, image, auto], edges: inputs });
    const targets = change === 'multi' ? ['n1', 'n2'] : ['n2'];
    const lines = [{ id: 'n2', provider: 'krea', routeId: 'krea', mode: 'fallback', billing: 'paid', runs: 1,
      maximum: '0.564' }];
    const id = `run-${change}`;
    proposals().open({ id, status: 'open', nodes: [], edges: [], params: [], references: targets,
      agent: { name: 'Jev' }, run: targets, cost: { paidRuns: 1, freeRuns: 2, lines, nodes: [],
        estimate: { low: 0.564, high: 0.564 } } } as unknown as import('../src/lib/wsClient').ProposalView, 'offer');
    send.mockImplementation(async (path, options) => {
      if (path.endsWith('/accept')) {
        noteRunClock('after-accept');
        if (change === 'price') useUIStore.setState({ settingsCache: { loaded: true,
          apiKeys: { KREA_API_TOKEN: 'set', FAL_KEY: 'set' } } });
        if (change === 'deferred') useGraphStore.setState({ isExecuting: true });
        return response({ idMap: {}, runNodeIds: targets, approvalId: change === 'missing approval' ? null : 'accepted',
          nodes: [], edges: [] });
      }
      if (options.method === 'DELETE') return response({ status: 'released' });
      const { costReviewId, runId } = JSON.parse(options.body);
      return response(costReviewId ? { status: 'started', runId } : { status: 'reviewed', costReviewId: 'once', runId });
    });
    await proposals().accept(id);
    if (change === 'deferred') {
      expect(proposals().deferredRun).toBeTruthy();
      useGraphStore.setState({ isExecuting: false });
      noteRunClock('after-queue');
      await proposals().runDeferred();
    }
    const receipt = { lines, clock: 'before-click', scope: change === 'multi' ? 'cluster' : 'node', passes: 1 };
    if (change === 'price') {
      expect(starts()).toHaveLength(0);
      expect(notice).toHaveBeenCalledWith(expect.stringMatching(/fal.*\$0\.71/i), 'info');
    } else if (change === 'missing approval') {
      expect(starts()).toHaveLength(0);
      expect(notice).toHaveBeenCalledWith(expect.stringMatching(/refresh the page/i), 'info');
    } else {
      expect(starts()).toHaveLength(2);
      expect(starts()[0].runReceipt).toEqual(receipt);
      expect(starts()[1].runReceipt).toEqual(receipt);
    }
    expect(JSON.parse(send.mock.calls.find(([path]) => path.endsWith('/accept'))![1].body).runReceipt).toEqual(receipt);
    expect(window.confirm).not.toHaveBeenCalled();
  });

it.each(['unchanged', 'settings', 'second-tab provider', 'second-tab prompt', 'outside edit'] as const)(
  'keeps Generate tied to the FLUX inputs and provider before authoring with %s', async (change) => {
    const notice = vi.spyOn(get(), 'notify');
    useUIStore.setState({ settingsCache: { loaded: true, apiKeys: { BFL_API_KEY: 'set', KREA_API_TOKEN: 'set' } } });
    const genId = 'launch';
    const promptText = 'Blue sky and a yellow boat';
    expect(get().reserveCreateGeneration(genId)).toBe(true);
    send.mockImplementationOnce(async (path, options) => {
      expect(path).toBe('/api/graph/cluster');
      const spec = JSON.parse(options.body);
      const idMap = Object.fromEntries(spec.nodes.map(({ tempId }: { tempId: string }, i: number) => [tempId, `n${i + 5}`]));
      const authored: Node<NodeData>[] = spec.nodes.map((n: { tempId: string; definitionId: string; params: Record<string, unknown> }) =>
        node(idMap[n.tempId], n.definitionId, n.params));
      const wires = spec.edges.map((wire: Edge, i: number) =>
        ({ ...wire, id: `wire-${i}`, source: idMap[wire.source], target: idMap[wire.target] }));
      noteRunClock('after-authoring');
      if (change === 'settings') useUIStore.setState({ settingsCache: { loaded: true, apiKeys: { KREA_API_TOKEN: 'set' } } });
      if (change.startsWith('second-tab')) {
        const later = authored.map((n) => {
          if (change === 'second-tab prompt' && n.data.definitionId === 'text-input') {
            return node(n.id, 'text-input', { value: 'The second tab chose a storm at sea' });
          }
          if (change === 'second-tab provider' && n.data.definitionId === 'flux-3-1-image') {
            return node(n.id, n.data.definitionId, { ...n.data.params, _provider: 'krea' });
          }
          return n;
        });
        useGraphStore.setState({ nodes: [...get().nodes, ...later], edges: [...get().edges, ...wires] });
      }
      if (change === 'outside edit') useGraphStore.setState({ nodes: [node('n1', 'text-input', { value: 'Outside' }), card] });
      return response({ idMap, nodes: authored, edges: wires });
    });
    try {
      const { press, ...cluster } = await get().authorGenerationCluster({ definitionId: 'flux-3-1-image', prompt: promptText,
        params: { _provider: 'auto', resolution: '1MP' }, refPaths: ['/api/outputs/green.png'], quantity: 1,
        sessionId: 'studio', genId, layoutOrigin: { x: 80, y: 80 } });
      await get().executeClusterConcurrent(cluster.allNodeIds, { ...cluster, genId, prompt: promptText, ts: 1, sessionId: 'studio' }, press);
      if (change === 'unchanged' || change === 'outside edit') {
        expect(starts()).toHaveLength(2);
        expect(starts()[0].runReceipt).toMatchObject({ clock: 'before-click',
          lines: [{ id: 'n7', provider: 'bfl', maximum: '0.03' }] });
        expect(starts()[1].runReceipt).toEqual(starts()[0].runReceipt);
      } else {
        expect(starts()).toHaveLength(0);
        if (change === 'second-tab prompt') {
          expect(get().nodes.find((n) => n.id === 'n5')?.data.params.value).toContain('storm at sea');
          expect(notice).toHaveBeenCalledWith(expect.stringMatching(/inputs/), 'info');
        } else {
          expect(notice).toHaveBeenCalledWith(expect.stringMatching(/Krea.*\$0\.03/), 'info');
        }
      }
      expect(window.confirm).not.toHaveBeenCalled();
    } finally {
      get().releaseCreateGeneration(genId);
    }
  });

it('exercises every paid store action through the same two requests with one pre-press clock', async () => {
  const actions = {
    executeGraph: () => get().executeGraph(),
    executeNode: () => get().executeNode('n2'),
    executeCluster: () => get().executeCluster(['n1', 'n2']),
    executeClusterConcurrent: () => get().executeClusterConcurrent(['n1', 'n2']),
    executeShot: () => get().executeShot('scene', 'shot', 101, 2),
    rerunHistoryRecord: () => get().rerunHistoryRecord('old'),
    rerunHistoryWithLatestPaperSource: () => get().rerunHistoryWithLatestPaperSource('paper'),
    retryFailedRun: () => get().retryFailedRun('failed'),
  };
  // When another entry point is added, it needs a real exercise above.
  const starts = Object.keys(get()).filter((name) => /^(execute|rerunHistory|retryFailedRun)/.test(name));
  expect(starts.sort()).toEqual(Object.keys(actions).sort());
  const paper = node('reference', 'paper-source', { _paperSource: { id: 'original', state: 'current',
    snapshot: { identity: { objectId: 'painting' }, id: 'still', hash: 'green', filePath: '/api/outputs/green.png' } } });
  const paperGraph = [prompt, card, paper];
  const paperEdges = [edge, { id: 'input', source: paper.id, sourceHandle: 'image', target: 'n2', targetHandle: 'start_image' }];
  const history = get().runHistory;
  const record = { ...history[0], id: 'paper', snapshot: captureRunSnapshotForTest(paperGraph, paperEdges) };
  for (const [name, launch] of Object.entries(actions)) {
    get().resetExecution();
    const cinema = node('scene', 'cinema-scene', { scene: { base: { model: 'seedream-4-5' },
      shots: [{ id: 'shot', prompt: 'A green field', output: null }] } });
    useGraphStore.setState({ nodes: name === 'executeShot' ? [cinema] : paperGraph,
      edges: name === 'executeShot' ? [] : paperEdges, runHistory: [record, ...history] });
    noteRunClock(name);
    send.mockClear();
    send.mockImplementation(async (_path, options) => {
      noteRunClock('after-first-request');
      const { costReviewId, runId } = JSON.parse(options.body);
      return response(costReviewId ? { status: 'started', runId } : { status: 'reviewed', costReviewId: 'once', runId });
    });
    await launch();
    const requests = send.mock.calls.filter(([path]) => /^\/api\/(execute|cinema\/generate-shot)/.test(path))
      .map(([, options]) => JSON.parse(options.body));
    expect(requests, name).toHaveLength(2);
    expect(requests[0].runReceipt?.clock, name).toBe(name);
    expect(requests[0].runReceipt.lines, name).toHaveLength(1);
    expect(requests[1], name).toEqual({ ...requests[0], costReviewId: 'once' });
    expect(window.confirm, name).not.toHaveBeenCalled();
  }
});

it.each(['accepted node', 'accepted cluster', 'authored cluster'] as const)(
  'never makes a replacement decision for an orphaned %s', async (way) => {
    const notice = vi.spyOn(get(), 'notify');
    const ids = ['n1', 'n2'];
    if (way === 'accepted node') await get().executeNode('n2', { approvalId: 'old' });
    if (way === 'accepted cluster') await get().executeCluster(ids, { approvalId: 'old' });
    if (way === 'authored cluster') {
      expect(get().reserveCreateGeneration('old')).toBe(true);
      try {
        await get().executeClusterConcurrent(ids, { genId: 'old', sessionId: 's', prompt: 'Old',
          ts: 1, modelNodeIds: ['n2'], allNodeIds: ids });
      } finally {
        get().releaseCreateGeneration('old');
      }
    }
    expect(starts()).toHaveLength(0);
    expect(notice).toHaveBeenCalledWith(expect.stringMatching(/refresh the page/i), 'info');
  });
