import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactFlowProvider } from '@xyflow/react';
import type { Node, NodeProps } from '@xyflow/react';
import type { NodeData } from '../src/types';

const apiMocks = vi.hoisted(() => ({
  fetchCharacters: vi.fn(),
  fetchMoodboards: vi.fn(),
  fetchPresets: vi.fn(),
  fetchClaudeStatus: vi.fn(),
  fetchCodexStatus: vi.fn(),
  fetchChatModels: vi.fn(),
  fetchPersonalAgents: vi.fn(),
  apiFetch: vi.fn(),
}));

vi.mock('../src/lib/api', async (original) => ({
  ...await original<typeof import('../src/lib/api')>(),
  fetchCharacters: apiMocks.fetchCharacters,
  fetchMoodboards: apiMocks.fetchMoodboards,
  fetchClaudeStatus: apiMocks.fetchClaudeStatus,
  fetchCodexStatus: apiMocks.fetchCodexStatus,
  fetchChatModels: apiMocks.fetchChatModels,
  fetchPersonalAgents: apiMocks.fetchPersonalAgents,
}));

vi.mock('../src/lib/createPresets', async (original) => ({
  ...await original<typeof import('../src/lib/createPresets')>(),
  fetchPresets: apiMocks.fetchPresets,
}));

vi.mock('../src/lib/backend', async (original) => ({
  ...await original<typeof import('../src/lib/backend')>(),
  apiFetch: apiMocks.apiFetch,
  backendWebSocketUrl: vi.fn().mockResolvedValue('ws://127.0.0.1/test-chat'),
}));

vi.mock('../src/lib/wsClient', () => ({
  wsClient: { connect: vi.fn(), subscribe: vi.fn(), disconnect: vi.fn() },
}));

vi.mock('@xyflow/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xyflow/react')>(),
  Handle: ({ id, type }: { id?: string; type: string }) => <span data-testid={`handle-${type}-${id}`} />,
}));

import { ModelNode } from '../src/components/nodes/ModelNode';
import { CreateComposer } from '../src/components/create-studio/CreateComposer';
import { AssetsPanel } from '../src/components/panels/AssetsPanel';
import { ChatPanel } from '../src/components/panels/ChatPanel';
import { NODE_DEFINITIONS } from '../src/constants/nodeDefinitions';
import { useGraphStore } from '../src/store/graphStore';
import { useUIStore } from '../src/store/uiStore';
import { publishOpenProject } from '../src/lib/currentProject';

const initialUI = useUIStore.getState();

class FakeWebSocket extends WebSocket {
  static instances: FakeWebSocket[] = [];
  constructor(url: string | URL) {
    super(url);
    FakeWebSocket.instances.push(this);
  }
  open() {
    Object.defineProperty(this, 'readyState', { value: WebSocket.OPEN, writable: true, configurable: true });
    this.onopen?.call(this, new Event('open'));
  }
  send() {}
  close() {
    if (this.readyState === WebSocket.CLOSED) return;
    Object.defineProperty(this, 'readyState', { value: WebSocket.CLOSED, writable: true, configurable: true });
    this.onclose?.call(this, new CloseEvent('close'));
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  localStorage.clear();
  sessionStorage.clear();
  useUIStore.setState(initialUI, true);
  apiMocks.fetchCharacters.mockResolvedValue([]);
  apiMocks.fetchMoodboards.mockResolvedValue([]);
  apiMocks.fetchPresets.mockResolvedValue([]);
  apiMocks.fetchClaudeStatus.mockResolvedValue({ installed: true, loggedIn: true });
  apiMocks.fetchCodexStatus.mockResolvedValue({ installed: true, loggedIn: true, mode: 'chatgpt' });
  apiMocks.fetchChatModels.mockResolvedValue({
    agent: 'claude',
    status: 'ready',
    auth: { mode: 'claudeai' },
    catalog: { source: 'test', runtimeVersion: 'test', fetchedAt: '2026-10-26T12:00:00Z' },
    models: [{ id: 'sonnet', label: 'Sonnet', isDefault: true, defaultEffort: 'medium', supportedEfforts: [{ id: 'medium', label: 'Medium' }] }],
  });
  apiMocks.fetchPersonalAgents.mockResolvedValue({ warningAcknowledged: true, agents: [] });
  apiMocks.apiFetch.mockResolvedValue(new Response('{}'));
  publishOpenProject({ id: 'project-one', name: 'Test Project' });
});

afterEach(() => {
  cleanup();
  useUIStore.setState(initialUI, true);
  vi.unstubAllGlobals();
});

function renderInlineNode(definitionId: 'text-input' | 'sticky-note', label: string) {
  const node: Node<NodeData> = {
    id: 'n1',
    type: 'model-node',
    position: { x: 0, y: 0 },
    data: {
      definitionId,
      label,
      params: definitionId === 'text-input' ? { value: '' } : { content: '' },
      state: 'idle',
      outputs: {},
    },
  };
  useGraphStore.setState({ nodes: [node], edges: [] });
  return render(<ModelNode {...({ id: node.id, data: node.data, selected: false } as NodeProps)} />);
}

describe('Accessible names on visible text controls', () => {
  it('gives the Prompt (text-input) inline textarea an accessible name', () => {
    renderInlineNode('text-input', 'Prompt');
    expect(screen.getByRole('textbox', { name: 'Prompt text' })).toBeInTheDocument();
  });

  it('gives the Sticky Note inline textarea an accessible name under Slava skin', () => {
    renderInlineNode('sticky-note', 'Sticky Note');
    expect(screen.getByRole('textbox', { name: 'Sticky Note text' })).toBeInTheDocument();
  });

  it('falls back to the node definition display name when label is blank', () => {
    renderInlineNode('text-input', '   ');
    expect(screen.getByRole('textbox', { name: 'Text Input text' })).toBeInTheDocument();
  });

  it('gives the Creator Studio prompt textarea an accessible name', () => {
    render(
      <CreateComposer
        modelDef={NODE_DEFINITIONS['krea-image-openai-gpt-image-2']}
        prompt=""
        params={{}}
        activeCount={0}
        maxConcurrent={2}
        quantity={1}
        onPromptChange={vi.fn()}
        onSelectModel={vi.fn()}
        onParamsChange={vi.fn()}
        onGenerate={vi.fn()}
        onAttach={vi.fn()}
        onQuantityChange={vi.fn()}
        onOpenStyles={vi.fn()}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Prompt' })).toBeInTheDocument();
  });

  it('gives the Assets panel search input a dynamic accessible name per active tab', async () => {
    render(<ReactFlowProvider><AssetsPanel /></ReactFlowProvider>);
    expect(await screen.findByRole('textbox', { name: 'Search characters' })).toBeInTheDocument();

    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Moodboards' })); });
    expect(screen.getByRole('textbox', { name: 'Search moodboards' })).toBeInTheDocument();

    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Styles' })); });
    expect(screen.getByRole('textbox', { name: 'Search styles' })).toBeInTheDocument();
  });

  it('gives the Chat composer textarea an accessible name', async () => {
    useUIStore.setState((state) => ({
      panels: { ...state.panels, chat: { ...state.panels.chat, visible: true } },
    }));
    render(<ChatPanel />);
    await waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    await act(async () => FakeWebSocket.instances[0].open());
    expect(screen.getByRole('textbox', { name: 'Message assistant' })).toBeInTheDocument();
  });
});
