import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// What an update changed in a project (a retired model moved, a node became a
// note) is shown whichever way the project loads, until the person closes it.

vi.mock('../src/lib/wsClient', () => ({
  wsClient: { setViewing: vi.fn(), notePersonAct: vi.fn(), connect: vi.fn(), subscribe: vi.fn(() => () => {}), subscribeFirst: vi.fn(() => () => {}), disconnect: vi.fn() },
}));
vi.mock('../src/lib/personSession', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/personSession')>()),
  holdsPersonCredential: vi.fn(() => true),
}));
vi.mock('../src/lib/projects', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/projects')>()),
  saveProject: vi.fn(), listProjects: vi.fn(), getProject: vi.fn(), openProject: vi.fn(),
  dismissUpdateNotice: vi.fn(),
}));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/lib/api')>()),
  fetchCLIGraph: vi.fn(),
}));

import * as api from '../src/lib/projects';
import type { SavedProject, UpdateNotice as Notice } from '../src/lib/projects';
import { fetchCLIGraph } from '../src/lib/api';
import { setProjectContext } from '../src/lib/projectContext';
import { GRAPH_PARAMS_VERSION } from '../src/lib/savedParamsUpgrades';
import { wsClient } from '../src/lib/wsClient';
import { resetProjectStoreForTests, subscribeProjectAutosave, useProjectStore } from '../src/store/projectStore';
import { useGraphStore } from '../src/store/graphStore';
import { UpdateNotice } from '../src/components/projects/UpdateNotice';

const NOTICE: Notice = {
  id: 'notice-1', copies: ['/state/projects/before-update/p1.nebula', '/state/projects/before-update/p1.2.nebula'],
  copyNote: 'Make a new project first, then open the copy there.',
  lines: ['“Harbor”: now uses Seedance 1.0 Pro, because Seedance 1.5 Pro is no longer available. It may cost more.',
    '“OpenAI TTS”: is now a note.'],
};
const project = (id: string, updateNotice?: Notice): SavedProject => ({
  id, name: id, createdAt: '', updatedAt: '', lastOpenedAt: null, nodeCount: 0, edgeCount: 0, thumbnail: null,
  snapshot: { nodes: [], edges: [], runHistory: [], viewport: null, createSessionId: null },
  ...(updateNotice ? { updateNotice } : {}),
});
const waiting = () => useProjectStore.getState().updateNotice;

function backendHas(open: SavedProject, listing: Record<string, unknown> = {}) {
  vi.mocked(api.listProjects).mockResolvedValue({
    projects: [open], trash: [], activeProjectId: open.id, workspaceRevision: 'r2', paramsVersion: GRAPH_PARAMS_VERSION, ...listing,
  } as never);
  vi.mocked(api.getProject).mockResolvedValue(open);
  vi.mocked(fetchCLIGraph).mockResolvedValue({ nodes: [], edges: [], empty: true, workspaceRevision: 'r2' } as never);
}

let unsubscribe: () => void = () => {};
beforeEach(() => {
  resetProjectStoreForTests();
  setProjectContext(null);
  useProjectStore.setState({ screen: 'home', initialized: false, activeProject: null, workspaceRevision: '', busy: false,
    updateNotice: null, dirty: false, saveStatus: 'saved', error: null });
  vi.mocked(api.dismissUpdateNotice).mockReset().mockResolvedValue({ dismissed: true });
  vi.mocked(api.saveProject).mockReset().mockImplementation(async (id, snapshot) => ({ ...project(id), snapshot }));
});
afterEach(() => { unsubscribe(); unsubscribe = () => {}; cleanup(); });

describe('what an update changed reaches the person', () => {
  it('when Nebula starts on the project', async () => {
    backendHas(project('p1', NOTICE));
    await useProjectStore.getState().initialize();
    expect(waiting()).toEqual(NOTICE);
  });

  it('when Nebula starts on a project made from the canvas of an older version', async () => {
    backendHas(project('p1', NOTICE), { migratedProjectId: 'p1' });
    // The save that adopts the browser's run history answers with the project, notice included.
    vi.mocked(api.saveProject).mockResolvedValue(project('p1', NOTICE));
    await useProjectStore.getState().initialize();
    expect(api.saveProject).toHaveBeenCalled();
    expect(waiting()).toEqual(NOTICE);
  });

  it('when the person opens it, with no timed notice beside it', async () => {
    backendHas(project('p0'));
    await useProjectStore.getState().initialize();
    useGraphStore.setState({ undoNotice: null });
    vi.mocked(api.openProject).mockResolvedValue({ project: project('p1', NOTICE), workspaceRevision: 'r3',
      warnings: NOTICE.lines, paramsVersion: GRAPH_PARAMS_VERSION } as never);
    await useProjectStore.getState().open('p1');
    expect(waiting()).toEqual(NOTICE);
    expect(useGraphStore.getState().undoNotice).toBeNull();
  });

  it('when an agent opens it, and leaves with the project', async () => {
    backendHas(project('p0'));
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    const follow = async (id: string, revision: string, leaving: string, previousRevision: string) => {
      vi.mocked(fetchCLIGraph).mockResolvedValue({ nodes: [], edges: [], empty: true, workspaceRevision: revision } as never);
      vi.mocked(wsClient.subscribeFirst).mock.calls.at(-1)![0]({
        type: 'graphSync', workspaceRevision: revision, activeProjectId: id, graphReplaced: true, paramsVersion: GRAPH_PARAMS_VERSION,
        projectSwitch: { actor: { kind: 'agent', name: 'Codex', color: '#fff' }, projectId: id, projectName: id,
          previousProjectId: leaving, previousProjectName: leaving, previousRevision, created: false } } as never);
      await vi.waitFor(() => expect(useProjectStore.getState().switchNotice?.projectName).toBe(id));
    };
    backendHas(project('p1', NOTICE), { workspaceRevision: 'r3' });
    await follow('p1', 'r3', 'p0', 'r2');
    expect(waiting()).toEqual(NOTICE);
    backendHas(project('p2'), { workspaceRevision: 'r4' });
    await follow('p2', 'r4', 'p1', 'r3');
    expect(waiting()).toBeUndefined();
  });
});

describe('the notice', () => {
  const show = () => {
    useProjectStore.setState({ activeProject: project('p1'), updateNotice: NOTICE });
    render(<UpdateNotice />);
  };

  it('lists each change, and says how to open the copies from before and where each is', () => {
    show();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(NOTICE.lines);
    const text = screen.getByRole('status').textContent!;
    for (const part of [NOTICE.copyNote!, ...NOTICE.copies!]) expect(text).toContain(part);
  });

  it('says so when no copy could be saved', () => {
    useProjectStore.setState({ activeProject: project('p1'),
      updateNotice: { id: 'n', lines: ['one'], copyNote: 'Nebula couldn’t save a copy.' } });
    render(<UpdateNotice />);
    expect(screen.getByRole('status').textContent).toContain('Nebula couldn’t save a copy.');
  });

  it('says nothing about a copy when there is none to name', () => {
    useProjectStore.setState({ activeProject: project('p1'), updateNotice: { id: 'n', lines: ['one'] } });
    const { container } = render(<UpdateNotice />);
    expect(container.querySelector('p')).toBeNull();
  });

  it('stays up until the person closes it, then tells the backend', () => {
    vi.useFakeTimers();
    try {
      show();
      act(() => { vi.advanceTimersByTime(10 * 60_000); });
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      expect(screen.queryByRole('status')).toBeNull();
      expect(api.dismissUpdateNotice).toHaveBeenCalledExactlyOnceWith('p1', 'notice-1');
    } finally { vi.useRealTimers(); }
  });

  it('isn’t shown with no project open', () => {
    show();
    act(() => { useProjectStore.setState({ activeProject: null }); });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
