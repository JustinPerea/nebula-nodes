import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { useProjectStore, captureProjectSnapshot, subscribeProjectAutosave } from '../src/store/projectStore';
import { useGraphStore } from '../src/store/graphStore';
import { useUIStore } from '../src/store/uiStore';
import { useCreateDraftStore } from '../src/store/createDraftStore';
import { useArrangeStore } from '../src/store/arrangeStore';
import { getProjectContext, setProjectContext } from '../src/lib/projectContext';
import * as projects from '../src/lib/projects';
import * as transport from '../src/lib/apiRequest';
import type { SavedProject } from '../src/lib/projects';
import * as execution from '../src/lib/api';
import { MAX_RUN_HISTORY, openRunRecord, RUN_HISTORY_STORAGE_KEY, type RunRecord } from '../src/lib/runHistory';
import { wsClient, type ExecutionEvent } from '../src/lib/wsClient';
import { GRAPH_PARAMS_VERSION } from '../src/lib/savedParamsUpgrades';
import { registerCardPreloads } from '../src/store/projectFlowsLoader';

// These tests are the person's own tab, whose zoom and pan are the project's
// saved view (a tab without the person link saves edits only, gap 19).
vi.mock('../src/lib/personSession', async (original) => ({
  ...await original<typeof import('../src/lib/personSession')>(),
  holdsPersonCredential: () => true,
}));
vi.mock('../src/lib/projects', async (original) => ({
  ...await original<typeof import('../src/lib/projects')>(),
  listProjects: vi.fn(), getProject: vi.fn(), saveProject: vi.fn(),
  openProject: vi.fn(), createProject: vi.fn(), renameProject: vi.fn(), recoverProject: vi.fn(),
  deleteProject: vi.fn(), restoreProject: vi.fn(), purgeTrashedProject: vi.fn(), emptyProjectTrash: vi.fn(),
}));

const initial = useProjectStore.getState();
const trashed = (id: string) => ({ id, name: id, createdAt: '2026-10-09T10:00:00Z', updatedAt: '2026-10-09T10:00:00Z',
  lastOpenedAt: null, nodeCount: 1, edgeCount: 0, thumbnail: null,
  deletedAt: '2026-10-10T10:00:00Z', purgeAt: '2026-11-09T10:00:00Z' });
function project(id = 'alpha'): SavedProject {
  return {
    id, name: id, createdAt: '2026-10-09T10:00:00Z', updatedAt: '2026-10-09T10:00:00Z',
    lastOpenedAt: null, nodeCount: 1, edgeCount: 0, thumbnail: null,
    snapshot: { nodes: [{ id: 'n1', type: 'model-node', position: { x: 10, y: 20 },
      data: { definitionId: 'text-input', label: 'Text', params: { value: id }, state: 'idle', outputs: {} } }],
    edges: [], runHistory: [], viewport: { x: 20, y: 30, zoom: 0.8 }, createSessionId: null },
  };
}
let unsubscribe: (() => void) | null = null;

const run = (id: string, startedAt: number): RunRecord => ({
  id, startedAt, trigger: 'graph', status: 'complete', snapshot: { nodes: [], edges: [] },
});

// Send the serialized PUT body through the real merge and disk transaction
// before the test delivers or drops the reply.
function diskHistory(dir: string, body = ''): RunRecord[] {
  return JSON.parse(execFileSync('python3', ['-IBS', join(__dirname, 'projectHistoryStore.py'), dir],
    { input: body, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: dir } }));
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  setProjectContext(null);
  window.localStorage.clear();
  useGraphStore.getState().resetExecution();
  useGraphStore.setState({ nodes: [], edges: [], runHistory: [], providerRecoveries: [], providerStartAmbiguities: [],
    isExecuting: false, isImportingGraph: false, createLaunchingIds: [], uncertainWorldLabsRunId: null });
  useProjectStore.setState(initial, true);
  useUIStore.setState({ viewMode: 'canvas', createSessionId: null, canvasViewport: null });
  useCreateDraftStore.setState({ drafts: {} });
  vi.spyOn(execution, 'fetchCLIGraph').mockResolvedValue({ nodes: [], edges: [], empty: true });
  vi.spyOn(execution, 'executeGraph').mockResolvedValue({ status: 'complete' } as never);
  vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project()], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION });
  vi.mocked(projects.getProject).mockImplementation(async (id) => project(id));
  vi.mocked(projects.saveProject).mockImplementation(async (id, snapshot) => ({ ...project(id), snapshot }));
  vi.mocked(projects.openProject).mockResolvedValue({ project: project('beta'), workspaceRevision: 'rev-b', paramsVersion: GRAPH_PARAMS_VERSION });
  vi.mocked(projects.createProject).mockResolvedValue({ project: { ...project('beta'), nodeCount: 0,
    snapshot: { nodes: [], edges: [], runHistory: [], viewport: null, createSessionId: null } }, workspaceRevision: 'rev-b', paramsVersion: GRAPH_PARAMS_VERSION });
});
afterEach(async () => {
  unsubscribe?.(); unsubscribe = null;
  await Promise.resolve();
  vi.useRealTimers();
  setProjectContext(null);
});

describe('saved project coordinator', () => {
  it('starts at Home while restoring the active project without generation', async () => {
    await useProjectStore.getState().initialize();
    expect(useProjectStore.getState().screen).toBe('home');
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('alpha');
    expect(getProjectContext()).toEqual({ id: 'alpha', revision: 'rev-a' });
    expect(useUIStore.getState().createSessionId).toBe('project:alpha:create');
    expect(useUIStore.getState().canvasViewport).toEqual({ x: 20, y: 30, zoom: 0.8 });
    expect(execution.executeGraph).not.toHaveBeenCalled();
    expect(projects.openProject).not.toHaveBeenCalled();
  });
  it('asks for the node-card chunks as a restore reaches a canvas and as a project open starts, before either fetch', async () => {
    const preload = vi.fn(async () => undefined);
    registerCardPreloads([preload]);
    try {
      await useProjectStore.getState().initialize();
      expect(preload).toHaveBeenCalledTimes(1);
      expect(preload.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(projects.getProject).mock.invocationCallOrder[0]);

      await useProjectStore.getState().open('beta');
      expect(preload).toHaveBeenCalledTimes(2);
      expect(preload.mock.invocationCallOrder[1]).toBeLessThan(vi.mocked(projects.openProject).mock.invocationCallOrder[0]);
    } finally { registerCardPreloads([]); }
  });
  it('picks up an agent arrange that waited for a canvas, which the connect-time graphSync can\'t deliver', async () => {
    useArrangeStore.setState({ pending: [] });
    vi.mocked(execution.fetchCLIGraph).mockResolvedValueOnce({ nodes: [], edges: [], empty: false,
      arrange: [{ id: 'a_1', nodeIds: ['n1'], direction: 'down', gap: 60 }] });
    await useProjectStore.getState().initialize();
    expect(useArrangeStore.getState().pending).toEqual([{ id: 'a_1', nodeIds: ['n1'], direction: 'down', gap: 60 }]);
  });
  it('saves outgoing edits before opening another project with independent history and draft identity', async () => {
    await useProjectStore.getState().initialize();
    useGraphStore.setState({ nodes: [project().snapshot.nodes[0], { ...project().snapshot.nodes[0], id: 'n2' }] });
    await useProjectStore.getState().open('beta');
    expect(projects.saveProject).toHaveBeenCalledWith('alpha', expect.objectContaining({ nodes: expect.arrayContaining([expect.objectContaining({ id: 'n2' })]) }), 'rev-a');
    expect(vi.mocked(projects.saveProject).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(projects.openProject).mock.invocationCallOrder[0]);
    expect(useGraphStore.getState().nodes).toHaveLength(1);
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('beta');
    expect(useUIStore.getState().createSessionId).toBe('project:beta:create');
    expect(useProjectStore.getState().screen).toBe('workspace');
    expect(execution.executeGraph).not.toHaveBeenCalled();
  });
  it('keeps the current canvas if the outgoing save fails', async () => {
    await useProjectStore.getState().initialize();
    useGraphStore.setState({ edges: [] });
    useUIStore.setState({ canvasViewport: { x: 900, y: 400, zoom: 2 } });
    vi.mocked(projects.saveProject).mockRejectedValueOnce(new Error('Disk full'));
    await useProjectStore.getState().open('beta');
    expect(projects.openProject).not.toHaveBeenCalled();
    expect(useProjectStore.getState().activeProject?.id).toBe('alpha');
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('alpha');
    // Error copy: a plain Error's own words never show; the action's heading and design's general line do.
    expect(useProjectStore.getState().error).toBe("Nebula couldn’t open the project because the server didn’t accept it. Try again, or reload the page if it keeps happening.");
  });
  it('creates a blank canvas without replaying a recipe or clearing the outgoing saved project', async () => {
    await useProjectStore.getState().initialize();
    await useProjectStore.getState().createProject();
    expect(projects.createProject).toHaveBeenCalledWith(undefined, 'rev-a');
    expect(useGraphStore.getState().nodes).toEqual([]);
    expect(useGraphStore.getState().runHistory).toEqual([]);
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual(expect.arrayContaining(['alpha', 'beta']));
    expect(execution.executeGraph).not.toHaveBeenCalled();
  });
  it('deletes another project without touching or saving the open canvas', async () => {
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project(), project('beta')], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION });
    vi.mocked(projects.deleteProject).mockResolvedValue({ deletedProjectId: 'beta', trashedProject: trashed('beta'), activeProjectId: 'alpha', workspaceRevision: 'rev-a' });
    await useProjectStore.getState().initialize();
    await useProjectStore.getState().remove('beta');
    expect(projects.deleteProject).toHaveBeenCalledWith('beta', 'rev-a');
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual(['alpha']);
    expect(useProjectStore.getState().trash.map((p) => p.id)).toEqual(['beta']);
    expect(useProjectStore.getState().lastDeleted).toEqual({ id: 'beta', name: 'beta' });
    expect(useProjectStore.getState().activeProject?.id).toBe('alpha');
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('alpha');
    expect(getProjectContext()).toEqual({ id: 'alpha', revision: 'rev-a' });
    expect(useProjectStore.getState().busy).toBe(false);
  });
  it('deleting the open project empties the canvas without saving it first', async () => {
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project(), project('beta')], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION });
    vi.mocked(projects.deleteProject).mockResolvedValue({ deletedProjectId: 'alpha', trashedProject: trashed('alpha'), activeProjectId: null, workspaceRevision: 'rev-gone' });
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    useCreateDraftStore.setState({ drafts: { 'project:alpha:create': { prompt: 'old draft' } as never } });
    useGraphStore.setState({ nodes: [{ ...project().snapshot.nodes[0], id: 'unsaved' }] });
    await useProjectStore.getState().remove('alpha');
    expect(projects.saveProject).not.toHaveBeenCalled();
    expect(projects.deleteProject).toHaveBeenCalledWith('alpha', 'rev-a');
    expect(useGraphStore.getState().nodes).toEqual([]);
    expect(getProjectContext()).toBeNull();
    const state = useProjectStore.getState();
    expect(state.activeProject).toBeNull();
    expect(state.projects.map((p) => p.id)).toEqual(['beta']);
    expect(state.workspaceRevision).toBe('rev-gone');
    expect(state.dirty).toBe(false);
    expect(state.error).toBeNull();
    expect(useCreateDraftStore.getState().drafts['project:alpha:create']).toBeUndefined();
    // Opening another project afterwards uses the new revision.
    await useProjectStore.getState().open('beta');
    expect(projects.openProject).toHaveBeenCalledWith('beta', 'rev-gone');
  });
  it('restores from the trash into the list, closed, and clears the Undo offer', async () => {
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project()], trash: [trashed('beta')], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION });
    vi.mocked(projects.restoreProject).mockResolvedValue({ ...trashed('beta'), updatedAt: '2026-10-10T09:00:00Z' });
    await useProjectStore.getState().initialize();
    expect(useProjectStore.getState().trash.map((p) => p.id)).toEqual(['beta']);
    useProjectStore.setState({ lastDeleted: { id: 'beta', name: 'beta' } });
    await useProjectStore.getState().restore('beta');
    const state = useProjectStore.getState();
    expect(state.projects.map((p) => p.id)).toEqual(['beta', 'alpha']);
    expect(state.trash).toEqual([]);
    expect(state.lastDeleted).toBeNull();
    expect(state.activeProject?.id).toBe('alpha');
    expect(projects.openProject).not.toHaveBeenCalled();
  });
  it('drops a trash entry that expired elsewhere when restore 404s', async () => {
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project()], trash: [trashed('beta')], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION });
    vi.mocked(projects.restoreProject).mockRejectedValue(new projects.ProjectRequestError('That project is no longer in Recently deleted', 404));
    await useProjectStore.getState().initialize();
    useProjectStore.setState({ lastDeleted: { id: 'beta', name: 'beta' } });
    await useProjectStore.getState().restore('beta');
    expect(useProjectStore.getState().trash).toEqual([]);
    expect(useProjectStore.getState().lastDeleted).toBeNull();
    // The action's heading leads a reason the request carried without one.
    expect(useProjectStore.getState().error).toBe("Nebula couldn’t restore the project because that project is no longer in Recently deleted.");
  });
  it('purges one trashed project or empties the trash', async () => {
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project()], trash: [trashed('beta'), trashed('gamma')], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION });
    vi.mocked(projects.purgeTrashedProject).mockResolvedValue([trashed('gamma')]);
    vi.mocked(projects.emptyProjectTrash).mockResolvedValue([]);
    await useProjectStore.getState().initialize();
    useProjectStore.setState({ lastDeleted: { id: 'beta', name: 'beta' } });
    await useProjectStore.getState().purge('beta');
    expect(projects.purgeTrashedProject).toHaveBeenCalledWith('beta');
    expect(useProjectStore.getState().trash.map((p) => p.id)).toEqual(['gamma']);
    expect(useProjectStore.getState().lastDeleted).toBeNull();
    await useProjectStore.getState().emptyTrash();
    // Only what the list showed, so a project an agent deleted since stays.
    expect(projects.emptyProjectTrash).toHaveBeenCalledWith(['gamma']);
    expect(useProjectStore.getState().trash).toEqual([]);
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual(['alpha']);
  });
  it('keeps the open project when its delete is refused or a run is active', async () => {
    await useProjectStore.getState().initialize();
    vi.mocked(projects.deleteProject).mockRejectedValueOnce(new projects.ProjectRequestError('This project view is out of date.', 409));
    await useProjectStore.getState().remove('alpha');
    expect(useProjectStore.getState().activeProject?.id).toBe('alpha');
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('alpha');
    expect(useGraphStore.getState().isImportingGraph).toBe(false);
    expect(useProjectStore.getState().error).toBe("Nebula couldn’t delete the project because this project view is out of date.");
    vi.mocked(projects.deleteProject).mockClear();
    useGraphStore.setState({ isExecuting: true });
    await useProjectStore.getState().remove('alpha');
    expect(projects.deleteProject).not.toHaveBeenCalled();
    // Error copy (design): every "Finish or stop …" variant reads this way.
    expect(useProjectStore.getState().error).toBe("Nebula couldn’t delete the project because a run is still going. Let it finish or stop it.");
  });
  it('can return Home and resume the active canvas during a run, but rejects changing projects', async () => {
    await useProjectStore.getState().initialize();
    useGraphStore.setState({ isExecuting: true });
    await useProjectStore.getState().goHome();
    expect(useProjectStore.getState().screen).toBe('home');
    await useProjectStore.getState().open('beta');
    expect(projects.openProject).not.toHaveBeenCalled();
    await useProjectStore.getState().open('alpha');
    expect(useProjectStore.getState().screen).toBe('workspace');
  });
  it('autosaves changes made on Home and keeps an immutable copy of draft and graph', async () => {
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    vi.useFakeTimers();
    useGraphStore.setState({ nodes: [{ ...project().snapshot.nodes[0], data: { ...project().snapshot.nodes[0].data,
      params: { value: 'changed' }, keyStatus: 'missing', progress: 50 } }] });
    await vi.advanceTimersByTimeAsync(600);
    expect(projects.saveProject).toHaveBeenCalledWith('alpha', expect.objectContaining({ nodes: [expect.objectContaining({ data: expect.objectContaining({ params: { value: 'changed' } }) })] }), 'rev-a');
    const snapshot = captureProjectSnapshot();
    expect(snapshot.nodes[0].data.keyStatus).toBeUndefined();
    expect(snapshot.nodes[0].data.progress).toBeUndefined();
    snapshot.nodes[0].data.params.value = 'mutated copy';
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('changed');
    expect(useProjectStore.getState().saveStatus).toBe('saved');
  });
  it('saves only this tab’s History edits and keeps Clear scoped to the records it saw', async () => {
    const record = (id: string) => ({ id, trigger: 'graph' as const, status: 'complete' as const,
      startedAt: 1, snapshot: { nodes: [], edges: [] } });
    const saved = project();
    saved.snapshot.runHistory = [record('old')];
    vi.mocked(projects.getProject).mockResolvedValueOnce(saved);
    const save = vi.mocked(projects.saveProject);
    save.mockImplementation(async (id, snapshot) => ({ ...project(id), snapshot: {
      ...snapshot, runHistory: [record('other-tab'), ...snapshot.runHistory],
    } }));
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    vi.useFakeTimers();
    const commit = async () => {
      await vi.advanceTimersByTimeAsync(600);
      return save.mock.calls.at(-1)?.[3]?.runHistoryChanges;
    };
    const [old] = useGraphStore.getState().runHistory;
    const mine = record('mine');
    useGraphStore.setState({ runHistory: [mine, old] });
    expect(await commit()).toEqual({ added: ['mine'], updated: [], removed: [] });
    useGraphStore.setState({ runHistory: [{ ...mine, durationSec: 4 }, old] });
    expect(await commit()).toEqual({ added: [], updated: ['mine'], removed: [] });
    useGraphStore.setState({ runHistory: [old] });
    expect(await commit()).toEqual({ added: [], updated: [], removed: ['mine'] });
    useGraphStore.getState().clearRunHistory();
    expect(await commit()).toEqual({ added: [], updated: [], removed: ['old'] });
    expect(useProjectStore.getState().saveStatus).toBe('saved');
  });

  it.each(['lost before Clear', 'lost after Clear', 'delivered after Clear'])(
    'reopens only the other tab’s unseen runs when the first save reply is %s', async (timing) => {
      const dir = mkdtempSync(join(tmpdir(), 'history-save-'));
      let respond!: () => void;
      const hold = new Promise<void>((resolve) => { respond = resolve; });
      try {
        const old = { ...run('old', 1), paramsVersion: 2, behaviourVersion: 1 };
        const mine: RunRecord = { ...run('new-visible-run', 2),
          charges: [{ id: 'n1', provider: 'fal', billing: 'paid', mode: 'fallback', routeId: null, runs: 1, maximum: '0.04' }],
          resultOutputs: { n1: { image: { type: 'Image', value: 'green.png' } } } };
        const other = run('unseen', 3);
        const saved = project();
        const saveB = (records: RunRecord[]) => diskHistory(dir, JSON.stringify({
          workspaceRevision: 'rev-a', snapshot: { ...saved.snapshot, runHistory: records },
        }));
        saved.snapshot.runHistory = saveB([old]);
        vi.mocked(projects.getProject).mockResolvedValueOnce(saved);
        await useProjectStore.getState().initialize();
        unsubscribe = subscribeProjectAutosave();
        vi.useFakeTimers();
        const real = await vi.importActual<typeof projects>('../src/lib/projects');
        vi.mocked(projects.saveProject).mockImplementation(real.saveProject);
        const puts = vi.spyOn(transport, 'apiRequest').mockImplementation(async (_, path, init) => {
          expect([path, init?.method]).toEqual(['/api/projects/alpha', 'PUT']);
          const runHistory = diskHistory(dir, String(init?.body));
          const reply = Response.json({ project: { ...saved, snapshot: { ...saved.snapshot, runHistory } } });
          if (puts.mock.calls.length === 1) {
            await hold;
            if (timing !== 'delivered after Clear') throw new Error('Reply lost');
          }
          return reply;
        });
        useGraphStore.setState({ runHistory: [mine, ...useGraphStore.getState().runHistory] });
        const writing = useProjectStore.getState().flush().then(() => 'delivered', () => 'lost');
        await vi.advanceTimersByTimeAsync(0);
        const beforeClear = diskHistory(dir);
        expect(beforeClear).toEqual([mine, old]);
        const pending = timing !== 'lost before Clear';
        if (!pending) {
          respond();
          expect(await writing).toBe('lost');
        }
        useGraphStore.getState().clearRunHistory();
        const stale = pending ? [other, old] : beforeClear;
        if (pending) {
          expect(saveB(stale)).toEqual([other, mine, old]);
          respond();
          expect(await writing).toBe(timing === 'delivered after Clear' ? 'delivered' : 'lost');
        }
        await vi.advanceTimersByTimeAsync(600);
        expect(puts).toHaveBeenCalledTimes(2);
        expect(useProjectStore.getState()).toMatchObject({ saveStatus: 'saved', dirty: false });
        expect(useGraphStore.getState().runHistory).toEqual([]);
        saveB(stale);
        expect(diskHistory(dir)).toEqual(pending ? [other] : []);
      } finally {
        respond();
        rmSync(dir, { recursive: true, force: true });
      }
    });

  it.each(['lost', 'delivered'])('keeps a second Clear when the first Clear reply is %s', async (reply) => {
    const saved = project();
    saved.snapshot.runHistory = [run('old', 1)];
    vi.mocked(projects.getProject).mockResolvedValueOnce(saved);
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    vi.useFakeTimers();
    let finish!: () => void;
    const save = vi.mocked(projects.saveProject);
    save.mockImplementationOnce((id, snapshot) => new Promise((resolve, reject) => {
      finish = () => reply === 'lost' ? reject(new Error('Reply lost')) : resolve({ ...project(id), snapshot });
    }));
    useGraphStore.getState().clearRunHistory();
    useGraphStore.setState({ runHistory: [run('new', 2)] });
    const saving = useProjectStore.getState().flush();
    await vi.advanceTimersByTimeAsync(0);
    useGraphStore.getState().clearRunHistory();
    finish();
    if (reply === 'lost') await expect(saving).rejects.toThrow('Reply lost');
    else await saving;
    await vi.advanceTimersByTimeAsync(600);
    expect(save.mock.calls.map((call) => call[3]?.runHistoryChanges?.removed))
      .toEqual([['old'], reply === 'lost' ? ['old', 'new'] : ['new']]);
  });

  it('retries a lost Clear even when History returns to its original empty state', async () => {
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    vi.useFakeTimers();
    const save = vi.mocked(projects.saveProject);
    save.mockImplementation(async (id, snapshot) => {
      if (save.mock.calls.length === 1) throw new Error('First save reply lost');
      if (save.mock.calls.length === 2) throw new Error('Clear reply lost');
      return { ...project(id), snapshot };
    });
    useGraphStore.setState({ runHistory: [run('first', 1)] });
    await expect(useProjectStore.getState().flush()).rejects.toThrow('First save reply lost');
    useGraphStore.getState().clearRunHistory();
    await vi.advanceTimersByTimeAsync(600);
    expect(save.mock.calls[1]?.[3]?.runHistoryChanges?.removed).toEqual(['first']);
    expect(useProjectStore.getState().saveStatus).toBe('error');
    await useProjectStore.getState().retrySave();
    expect(save.mock.calls[2]?.[3]?.runHistoryChanges?.removed).toEqual(['first']);
    expect(useProjectStore.getState().saveStatus).toBe('saved');
    useGraphStore.setState({ runHistory: [run('next', 2)] });
    await useProjectStore.getState().flush();
    expect(save.mock.calls[3]?.[3]?.runHistoryChanges?.removed).toEqual([]);
  });

  it('does not clear a run already trimmed out of view before autosave', async () => {
    const saved = project();
    saved.snapshot.runHistory = Array.from({ length: MAX_RUN_HISTORY }, (_, i) => run(String(i), MAX_RUN_HISTORY - i));
    vi.mocked(projects.getProject).mockResolvedValueOnce(saved);
    await useProjectStore.getState().initialize();
    unsubscribe = subscribeProjectAutosave();
    const visible = openRunRecord(useGraphStore.getState().runHistory, run('recent', MAX_RUN_HISTORY + 1));
    useGraphStore.setState({ runHistory: [{ ...visible[0], status: 'complete' }, ...visible.slice(1)] });
    useGraphStore.getState().clearRunHistory();
    await useProjectStore.getState().flush();
    const change = vi.mocked(projects.saveProject).mock.calls.at(-1)?.[3]?.runHistoryChanges;
    expect(new Set(change?.removed)).toEqual(new Set(visible.map((item) => item.id)));
  });

  it('migrates browser history once into the recovered project', async () => {
    const history = [{ id: 'old-run', trigger: 'graph', status: 'complete', startedAt: 1,
      snapshot: { nodes: [], edges: [] } }];
    window.localStorage.setItem(RUN_HISTORY_STORAGE_KEY, JSON.stringify({ version: 1, records: history }));
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project()], activeProjectId: 'alpha', workspaceRevision: 'rev-a', paramsVersion: GRAPH_PARAMS_VERSION, migratedProjectId: 'alpha' });
    await useProjectStore.getState().initialize();
    expect(projects.saveProject).toHaveBeenCalledWith('alpha', expect.objectContaining({ runHistory: history }), 'rev-a');
    expect(useGraphStore.getState().runHistory[0].id).toBe('old-run');
    expect(window.localStorage.getItem(RUN_HISTORY_STORAGE_KEY)).toBeNull();
    expect(execution.executeGraph).not.toHaveBeenCalled();
    expect(useProjectStore.getState().screen).toBe('home');
  });
  it('opens a different project on Canvas when leaving Creator Studio', async () => {
    await useProjectStore.getState().initialize();
    useUIStore.setState({ viewMode: 'create' });
    await useProjectStore.getState().goHome();
    await useProjectStore.getState().open('beta');
    expect(useUIStore.getState().viewMode).toBe('canvas');
  });
  it('turns persisted incomplete uploads into explicit interrupted drafts', async () => {
    const saved = project();
    saved.snapshot.createDraft = { revision: 'draft-a', modelId: 'nano-banana', prompt: 'Keep this draft',
      params: {}, refs: [], quantity: 1, uploads: [{ id: 'upload-a', name: 'ref.png', attempt: 'attempt-a', status: 'uploading' }] };
    vi.mocked(projects.getProject).mockResolvedValue(saved);
    await useProjectStore.getState().initialize();
    const draft = useCreateDraftStore.getState().drafts['project:alpha:create'];
    expect(draft.prompt).toBe('Keep this draft');
    expect(draft.uploads[0].status).toBe('error');
    expect(useGraphStore.getState().canSwitchProject()).toBe(true);
  });
  it('uses read-only recovery after a lost project-activation reply rather than creating twice', async () => {
    await useProjectStore.getState().initialize();
    vi.mocked(projects.createProject).mockRejectedValueOnce(new Error('Response lost after commit'));
    await useProjectStore.getState().createProject();
    expect(useProjectStore.getState().initialized).toBe(false);
    expect(useProjectStore.getState().screen).toBe('home');
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('alpha');
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project(), project('beta')],
      activeProjectId: 'beta', workspaceRevision: 'rev-b', paramsVersion: GRAPH_PARAMS_VERSION });
    await useProjectStore.getState().retry();
    expect(projects.createProject).toHaveBeenCalledTimes(1);
    expect(useProjectStore.getState().activeProject?.id).toBe('beta');
    expect(useProjectStore.getState().screen).toBe('home');
  });
  it('rejects bootstrap data if another tab changes identity during loading', async () => {
    vi.mocked(execution.fetchCLIGraph).mockResolvedValueOnce({ nodes: [], edges: [], empty: true, workspaceRevision: 'rev-b' });
    await useProjectStore.getState().initialize();
    expect(useProjectStore.getState().initialized).toBe(false);
    expect(useGraphStore.getState().nodes).toEqual([]);
    expect(getProjectContext()).toBeNull();
  });
  it('recovers dirty work durably before reloading a workspace changed in another tab', async () => {
    await useProjectStore.getState().initialize();
    let socketHandler!: (event: ExecutionEvent) => void;
    vi.spyOn(wsClient, 'subscribeFirst').mockImplementation((handler) => { socketHandler = handler; return () => {}; });
    unsubscribe = subscribeProjectAutosave();
    useGraphStore.setState({ nodes: [{ ...project().snapshot.nodes[0], data: { ...project().snapshot.nodes[0].data,
      params: { value: 'Unsaved alpha edits' } } }] });
    socketHandler({ type: 'graphSync', paramsVersion: GRAPH_PARAMS_VERSION, workspaceRevision: 'rev-b', nodes: [], edges: [], empty: true });
    expect(useProjectStore.getState().initialized).toBe(false);
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('Unsaved alpha edits');
    vi.mocked(projects.recoverProject).mockRejectedValueOnce(new Error('Recovery disk full'));
    await useProjectStore.getState().retry();
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('Unsaved alpha edits');
    // Error copy: never the error's own message, and not design's
    // general line either while these edits wait (it says "reload").
    expect(useProjectStore.getState().error).toBe("Nebula couldn’t load your projects.");
    const firstRecovery = vi.mocked(projects.recoverProject).mock.calls[0];
    vi.mocked(projects.recoverProject).mockResolvedValueOnce(project('recovered-alpha'));
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project('beta'), project('recovered-alpha')],
      activeProjectId: 'beta', workspaceRevision: 'rev-b', paramsVersion: GRAPH_PARAMS_VERSION });
    await useProjectStore.getState().retry();
    expect(vi.mocked(projects.recoverProject).mock.calls[1]).toEqual(firstRecovery);
    expect(firstRecovery[0]).toBe('alpha');
    expect(firstRecovery[1].nodes[0].data.params.value).toBe('Unsaved alpha edits');
    // The canvas was loaded from an upgraded project, so the copy keeps its values.
    expect(firstRecovery[3]).toBe(GRAPH_PARAMS_VERSION);
    expect(vi.mocked(projects.recoverProject).mock.invocationCallOrder.at(-1)).toBeLessThan(vi.mocked(projects.listProjects).mock.invocationCallOrder.at(-1)!);
    expect(useGraphStore.getState().nodes[0].data.params.value).toBe('beta');
    expect(useProjectStore.getState().screen).toBe('home');
  });
  it('opens the former project through the backend after Try again found no active project', async () => {
    // A conflict keeps the old canvas; Try again while the
    // backend has no active project must also forget activeProject, or Open of
    // the same id shortcuts to a canvas with no project context.
    await useProjectStore.getState().initialize();
    let socketHandler!: (event: ExecutionEvent) => void;
    vi.spyOn(wsClient, 'subscribeFirst').mockImplementation((handler) => { socketHandler = handler; return () => {}; });
    unsubscribe = subscribeProjectAutosave();
    socketHandler({ type: 'graphSync', paramsVersion: GRAPH_PARAMS_VERSION, workspaceRevision: 'rev-b', nodes: [], edges: [], empty: true });
    vi.mocked(projects.listProjects).mockResolvedValue({ projects: [project()], activeProjectId: null,
      workspaceRevision: 'rev-none', paramsVersion: GRAPH_PARAMS_VERSION });
    await useProjectStore.getState().retry();
    expect(getProjectContext()).toBeNull();
    expect(useProjectStore.getState().activeProject).toBeNull();
    vi.mocked(projects.openProject).mockResolvedValue({ project: project('alpha'), workspaceRevision: 'rev-c',
      paramsVersion: GRAPH_PARAMS_VERSION });
    await useProjectStore.getState().open('alpha');
    expect(projects.openProject).toHaveBeenCalledWith('alpha', 'rev-none');
    expect(getProjectContext()).toEqual({ id: 'alpha', revision: 'rev-c' });
    expect(useProjectStore.getState().screen).toBe('workspace');
  });
});
