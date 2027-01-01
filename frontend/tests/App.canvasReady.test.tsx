import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { regionNoticesReady } from './helpers/regionNoticesReady';
import { useGraphStore } from '../src/store/graphStore';
import { useUIStore } from '../src/store/uiStore';
import { usePricingStore } from '../src/store/pricingStore';
import { useProjectStore } from '../src/store/projectStore';
import { executeGraph } from '../src/lib/api';
import App from '../src/App';

const load = vi.hoisted(() => vi.fn<() => Promise<typeof import('../src/components/CanvasWorkspace')>>());
vi.mock('../src/lib/deferredChunks', async (original) => {
  const { lazyWithPreload } = await import('../src/lib/lazyWithPreload');
  return {
    ...await original<typeof import('../src/lib/deferredChunks')>(),
    DEFERRED_PRELOADS: [],
    DeferredCanvasWorkspace: lazyWithPreload(load, (module) => module.CanvasWorkspace),
  };
});
vi.mock('../src/lib/api', async (original) => ({
  ...await original<typeof import('../src/lib/api')>(),
  getSettings: vi.fn().mockResolvedValue({ apiKeys: {}, runCostConfirmUsd: 1 }),
  fetchClaudeStatus: vi.fn().mockResolvedValue({ available: false }),
  executeGraph: vi.fn().mockResolvedValue({ status: 'started' }),
}));
vi.mock('../src/lib/kreaConnection', async (original) => ({
  ...await original<typeof import('../src/lib/kreaConnection')>(),
  getKreaConnection: vi.fn().mockResolvedValue({ status: 'disconnected' }),
}));
vi.mock('../src/hooks/useZoomManifest', () => ({ useZoomManifest: vi.fn() }));
vi.mock('../src/hooks/useCommonsCapability', () => ({ useCommonsCapability: vi.fn() }));
vi.mock('../src/components/projects/ProjectCoordinator', () => ({ ProjectCoordinator: () => null }));
vi.mock('../src/components/BackendConnectionStatus', () => ({ BackendConnectionStatus: () => null }));
vi.mock('../src/components/ChatLauncher', () => ({ ChatLauncher: () => null }));
vi.mock('../src/components/agent-notes/AgentNotesCorner', () => ({ AppAgentNotes: () => null }));
vi.mock('../src/components/Canvas', () => ({ Canvas: () => <div>Canvas ready</div> }));
vi.mock('../src/components/KeyboardShortcuts', () => ({ KeyboardShortcuts: () => null }));
vi.mock('../src/components/panels/NodeLibrary', () => ({ NodeLibrary: () => null }));
vi.mock('../src/components/panels/Toolbar', () => ({ Toolbar: () => <button>Toolbar run</button> }));

const graph = useGraphStore.getState();
const ui = useUIStore.getState();
const projects = useProjectStore.getState();
const prices = usePricingStore.getState();
beforeAll(regionNoticesReady);
afterEach(() => {
  cleanup();
  useGraphStore.getState().resetExecution();
  useGraphStore.setState(graph, true);
  useUIStore.setState(ui, true);
  useProjectStore.setState(projects, true);
  usePricingStore.setState(prices, true);
  vi.restoreAllMocks();
});

async function checkCommands(ready: boolean) {
  const rerun = await screen.findByRole('button', { name: 'Rerun Full canvas' });
  const retry = screen.getByRole('button', { name: /^Run failed nodes again/ });
  for (const button of [rerun, retry]) {
    if (ready) expect(button).toBeEnabled();
    else {
      expect(button).toBeDisabled();
      fireEvent.click(button);
    }
  }
  act(() => { window.dispatchEvent(new CustomEvent('nebula:command-palette-open')); });
  const search = await screen.findByRole('combobox', { name: 'Search commands and nodes' });
  fireEvent.change(search, { target: { value: 'Run canvas' } });
  const command = screen.getByRole('option', { name: /Run canvas/ });
  if (ready) expect(command).not.toHaveAttribute('aria-disabled', 'true');
  else expect(command).toHaveAttribute('aria-disabled', 'true');
  fireEvent.keyDown(search, { key: 'Enter' });
  fireEvent.keyDown(search, { key: 'Escape' });
  if (!ready) {
    await act(async () => { await useGraphStore.getState().executeGraph(); });
    expect(executeGraph).not.toHaveBeenCalled();
  }
}

it('locks real Search and History while the canvas import waits or fails, then runs after Try again', async () => {
  const source = { id: 'a', definitionId: 'text-input', params: { value: 'Harbor' }, outputs: {} };
  const snapshot = { nodes: [source], edges: [] };
  useProjectStore.setState({ screen: 'workspace', initialized: true, loading: false });
  useUIStore.setState({ viewMode: 'canvas', hasOnboarded: true, panels: { ...ui.panels, history: { ...ui.panels.history, visible: true } } });
  useGraphStore.setState({ nodes: [{ id: source.id, position: { x: 0, y: 0 }, data: { ...source, state: 'idle', label: 'Text' } }],
    edges: [], runHistory: (['complete', 'failed'] as const).map((status) => ({
      id: status, status, trigger: 'graph', startedAt: Date.now(), snapshot,
    })) });
  usePricingStore.setState({ table: { currencies: {}, nodes: {} }, loading: false });
  let fail!: (reason: Error) => void;
  load.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
  load.mockRejectedValue(new Error('Canvas unavailable'));
  render(<App />);
  expect(screen.getByText('Loading workspace…')).toBeInTheDocument();
  await checkCommands(false);
  await act(async () => { fail(new Error('Canvas unavailable')); });
  const retry = await screen.findByRole('button', { name: 'Try again' });
  await checkCommands(false);
  load.mockImplementation(() => import('../src/components/CanvasWorkspace'));
  fireEvent.click(retry);
  await screen.findByText('Canvas ready');
  await checkCommands(true);
  expect(executeGraph).toHaveBeenCalledOnce();
});
