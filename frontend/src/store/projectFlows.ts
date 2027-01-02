
import { groupedCount } from '../lib/groupedCount';
import { adoptRenumberedSelection, nodeCardTitle, releaseKeptCanvas, useGraphStore, hasUnsavedSceneEdits, isTabLocalNode, keepCanvasLocally, runsThatNeverStarted } from './graphStore';
import { isCanvasKept, pulseKeptCanvas, setKeptCanvasSaving } from '../lib/keptCanvas';
import { useUIStore } from './uiStore';
import { useCreateDraftStore, readDraft } from './createDraftStore';
import { BrowserStringLimitError, saveEditsToFile, saveProjectCopyToFile, type SavedEditsFile } from '../lib/graphFileShared';
import { PROJECT_SAVE_LIMIT_BYTES, projectSizeBytes } from '../lib/projectSize';
import { loadedNotice, pausedNotice, savingAgainNotice } from '../lib/savePausedCopy';
import { GRAPH_PARAMS_VERSION } from '../lib/savedParamsUpgrades';
import { getProjectContext, setProjectContext } from '../lib/projectContext';
import { backendParamsVersion, reloadPage } from '../lib/paramsOutdated';
import * as api from '../lib/projects';
export { listCoverChoices } from '../lib/projects';
import { recoveredCopyFallbackName } from '../lib/recoveredNames';
import { wsClient } from '../lib/wsClient';
import type { CutOffSave } from '../lib/savingCutOff';
import { droppedConnectionsLine } from '../lib/keptWires';
import { followingSwitch as followingNow, setFollowingSwitch } from '../lib/canvasFollow';
import { refuseWhileCommonsUnsaved } from '../lib/commonsUnsaved';
import { showNotice } from '../lib/canvasNotice';
import { focusCanvasSoon } from '../lib/canvasFocus';
import { isBackendOffline, isOfflineRefusal, waitUntilOnline } from '../lib/backendConnection';
import { RequestFailedError, becauseLine, clauseFor, failedWhat, failureMessage, failureUnder, FailureNotice, PERSON_REQUIRED_CODE, isRefusedFallback, canTryAgain, actionFailedLine, couldntLine, failureCopy, FIRST_LOAD_RETRYING_COPY, isBackendUnreachable, isNoAnswer, nodeNameList, OPEN_TIMEOUT_MS, openTimedOutLine, notConnectedBecause, oneLine } from '../lib/errorCopy';
import { clearLineOnPromote, isPersonRefusal, retryOnPromote } from '../lib/clearsOnPromote';
import { REOPEN_HOLD_PLACES, readOpenHold } from '../lib/reopenHold';
import type { ReopenHold, ReopenHoldPlace, OpenHold } from '../lib/reopenHold';
import { useCinemaUploadStore } from './cinemaUploadStore';
import type { ProjectList, CatalogRestore, ProjectSnapshot, ProjectSummary, SavedProject } from '../lib/projects';
import { editsRecoveredToast, filedCopyLine, KEPT_SOURCE_DELETE_LINE, keptLimitLine, keptStorageFullLine, agentClosedLine, LATEST_EDITS_KEPT, RELOAD_TO_CONTINUE } from '../components/projects/restoreCopyCore';
import { useArrangeStore } from './arrangeStore';
import { fetchCLIGraph } from '../lib/api';
import { canonicalBackendAssetUrls, rewriteBackendAssetUrls } from '../lib/backend';
import { holdsPersonCredential } from '../lib/personSession';
import { preloadCardChunks } from './projectFlowsLoader';
import { clearPersistedRunHistory, loadRunHistory, MAX_RUN_HISTORY } from '../lib/runHistory';
import type { ProjectSwitch } from '../lib/wsClient';
import type { HandoffPending } from './graphStore';
import { sameValue, type EditOrigin } from '../lib/canvasUndo';
import { TAB_ID } from '../lib/tabId';
import { WORLD_LABS_NEEDS_CHECK, deleteRefusalText } from '../lib/worldLabsWaiting';
import { withRestoreCopy } from '../components/projects/restoreCopyLoader';
import { applyingSync, cancelPendingSaves, captureProjectSnapshot, core, detailsFor, dismissedHeldNotes, dismissedRestores, type FiledCopy, FIRST_LOAD_TRIES, firstLoadDelay, type GraphSyncEvent, heldLine, type OpenInDoubt, KEPT_UPDATE_LINE, KEPT_UPDATE_RELOAD_LINE, type KeptEdits, type KeptStudio, type ListingNotices, loggedRestores, markDirty, measured, PARAMS_UPDATED, type PendingRecovery, type ProjectRetry, type ProjectState, type ProjectSwitchNotice, relistIfStale, type ReopenSaid, RESTORED_LIST_UNSAVED, type SavedUnderNote, summary, TAB, typingInStudioField, type UIStateNow, useProjectStore, viewingOf } from './projectStore';

const set = useProjectStore.setState;
const get = useProjectStore.getState;

/** The store's methods that run here; projectStore.ts's stubs call them. */

/** After "Couldn’t confirm …" and its short reason (design): what the
 * Try again beside it does, since it only re-reads. */
const TRY_AGAIN_CHECKS = '“Try again” checks your saved projects and won’t make the change twice.';


/** A refusal the same request would get again (a 4xx other than 408/429:
 * World Labs state on the canvas, a stale revision, a project that's gone):
 * Try again can't redo it, so it isn't offered (design: hide it). A refusal
 * because this tab isn't connected as the person (`code: person_required`:
 * no person token, or one from before Nebula restarted) isn't: once the
 * person opens the launch link in this tab, the same request passes, so Try
 * again stays and a held copy isn't held for it. */
/** A 413 for the project limit (the backend's `limit: "projects"`): the same
 * save passes once the person has deleted projects. */
function isProjectLimitRefusal(error: unknown): boolean {
  return error instanceof RequestFailedError && error.status === 413 && error.storageLimit === 'projects';
}

/** The storage cap (the catalog may not grow): the person can make room, so a
 * kept save it refused keeps the kept edits too (design, PR #199). */
function isStorageCapRefusal(error: unknown): boolean {
  return error instanceof RequestFailedError && error.status === 413 && error.storageLimit === 'storage';
}

function worldLabsHold(heading: string): WorldLabsHold | null {
  const graph = useGraphStore.getState();
  return graph.providerStartAmbiguities.length > 0 || graph.uncertainWorldLabsRunId !== null
    ? new WorldLabsHold(heading) : null;
}


/** The person chose (downloaded the edits, or continued without them): the
 * tab lets go of the copy, and the canvas it came from counts as handled, so
 * a later stop doesn't copy it again. */
function letGoOfHeldEdits(recovery: PendingRecovery, savedAs: SavedEditsFile | null = null): void {
  if (core.pendingRecovery === recovery) core.pendingRecovery = null;
  core.lastSaved = JSON.stringify(recovery.snapshot);
  // One update: the screen trades the notice for the saved line at once, so
  // focus can move to it (ProjectHome).
  useProjectStore.setState({ unsavedEdits: null, dirty: false, editsSavedAs: savedAs });
}


/** After the choice: load the projects, then the open Try again was finishing. */
async function loadAfterHeldEdits(): Promise<void> {
  const reopen = core.heldEditsReopen;
  const create = core.heldEditsCreate;
  core.heldEditsReopen = undefined;
  core.heldEditsCreate = undefined;
  const store = useProjectStore.getState();
  await store.initialize();
  const state = useProjectStore.getState();
  if (state.error || !state.initialized || state.unsavedEdits) return;
  if (create) { await state.createProject(create.name, create.then); return; }
  if (!reopen) return;
  if (state.activeProject?.id === reopen && getProjectContext()) useProjectStore.setState({ screen: 'workspace' });
  else await state.open(reopen);
}


/** The kept canvas is filed (or held for the person's choice): the tab
 * stops keeping it. */
function stopKeepingEdits(): void {
  releaseKeptCanvas();
  core.keptRecovery = null;
  useProjectStore.setState({ keptEdits: null });
}


/** Set while [Save as a project] or [Discard edits] replaces the kept canvas
 * itself: the only routes off a kept canvas (design). */
let leavingKept = false;


/**
 * PR #199 (design): the person stays on a kept canvas. Every route that
 * would replace it (Back to projects, opening another project, a new one,
 * Load and Import) is refused, and the kept line pulses as for any kept
 * refusal; the controls show the kept line for their verb. True when refused.
 */
function refuseLeavingKeptCanvas(): boolean {
  if (!isCanvasKept() || leavingKept) return false;
  pulseKeptCanvas();
  return true;
}


/** Design, verbatim: the past-tense toast after [Discard edits]. */
export const DISCARDED_KEPT_EDITS = 'Discarded the kept edits.';


/** What blocks [Save as a project] and [Discard edits] (design: each
 * names its own blocker): a run, then offline. Null when neither. */
export function keptExitBlocker(): 'run' | 'following' | 'offline' | null {
  if (!useGraphStore.getState().canSwitchProject({ exceptSaves: true })) return 'run';
  // Kept, then the run, following and offline,
  // as every control kept leaves on takes them.
  if (followingNow()) return 'following';
  if (isBackendOffline()) return 'offline';
  return null;
}


/** Design: the saved copy of the kept canvas that [Discard edits]
 * opens: the project it was, else the copy the restore filed of the canvas
 * (the live canvas saved as its own project, "Recovered canvas" or "Recovered
 * <name>"), when the restored list holds it. Null when neither exists
 * (the canvas couldn't be saved at the limit): Projects home. */
export function keptDiscardTarget(kept: Pick<KeptEdits, 'sourceId'>, list: Pick<ProjectList, 'projects' | 'catalogRestore'>): string | null {
  const listed = (id: string | null | undefined) => typeof id === 'string' && list.projects.some((project) => project.id === id);
  if (listed(kept.sourceId)) return kept.sourceId;
  const restore = list.catalogRestore;
  const copy = restore?.recoveredCanvas?.id;
  // The restore's copy is of the canvas that was open: this one, unless it
  // names another project as the one it was.
  if (listed(copy) && (!restore?.openProjectMissing || restore.openProjectMissing === kept.sourceId)) return copy!;
  return null;
}


/** The kept canvas is about to go for good (Save filed it, or Discard was
 * chosen) while Nebula was updated: no copy of it is made, the canvas goes,
 * and the update is handled as for any tab (it reloads, or says how). */
function leaveKeptForUpdate(version: number | null, copy?: FiledCopy): void {
  core.keptUpdate = null;
  stopKeepingEdits();
  if (copy) rememberCopyForUpdate(copy);
  releaseLoadedProject();
  useProjectStore.setState({ dirty: false, saveStatus: 'saved', saveError: null, error: null, errorRetry: null,
    ...(copy ? { editsRecoveredAs: copy } : {}) });
  void handleParamsVersionChange(version);
}


/** The update a listing read while kept says, if any. */
function listedUpdate(list: Pick<ProjectList, 'paramsVersion'>): { version: number | null } | null {
  if (core.keptUpdate) return core.keptUpdate;
  const version = backendParamsVersion(list.paramsVersion);
  return version !== GRAPH_PARAMS_VERSION ? { version } : null;
}


/**
 * [Discard edits] on the kept line, once its confirm said so (design): the
 * project's saved state comes back here. The project the edits were made in
 * is opened as the restored list now holds it; when that list doesn't hold
 * it (left out at the limit, or not in the copy), there is no saved state to
 * load, so the tab goes to Projects home, whose restore notice says where it
 * is. Either way kept mode and its Undo end, and the toast says it (no Undo:
 * the confirm was the guard). Agents can't do this: it is the person's.
 */
async function discardKeptEdits(): Promise<void> {
  const kept = useProjectStore.getState().keptEdits;
  if (!kept || kept.saving || kept.discarding || !isCanvasKept() || keptExitBlocker()) return;
  // One busy state for both buttons.
  useProjectStore.setState({ keptEdits: { ...kept, discarding: true, error: null } });
  const settle = (error: string | null) => {
    const current = useProjectStore.getState().keptEdits;
    if (current && isCanvasKept()) useProjectStore.setState({ keptEdits: { ...current, discarding: false, error } });
  };
  let list: ProjectList | null = null;
  try {
    core.listingGeneration += 1;
    list = await api.listProjects();
    useProjectStore.setState({ projects: list.projects, trash: list.trash ?? [], ...listingNotices(list),
      workspaceRevision: list.workspaceRevision });
  } catch (error) {
    settle(isOfflineRefusal(error) ? null : failureUnder(error, "Nebula couldn’t discard the kept edits."));
    return;
  }
  if (!isCanvasKept()) return;
  // Design: Nebula was updated meanwhile. The person chose to drop the
  // edits, so the tab leaves kept mode and reloads (no open in this bundle).
  const update = listedUpdate(list);
  if (update) { leaveKeptForUpdate(update.version); return; }
  const target = keptDiscardTarget(kept, list);
  if (!target) {
    // Kept mode first (its param pushes go with it), then the canvas.
    stopKeepingEdits();
    releaseLoadedProject();
    // The home's own notice (its notice stack, ×): the canvas notice region
    // isn't on the home, so a canvas notice would never show.
    useProjectStore.setState({ screen: 'home', error: null, errorRetry: null,
      copyNotice: { line: DISCARDED_KEPT_EDITS, restore: null } });
    void relistProjects();
    return;
  }
  // The canvas is being dropped, so a save
  // pause it carried (over the save limit) holds nothing: activate skips
  // the held-edits screen while leavingKept.
  leavingKept = true;
  core.discardOpening = true;
  core.leavingFailure = null;
  let opened = false;
  try {
    opened = await activate(() => api.openProject(target, useProjectStore.getState().workspaceRevision),
      { action: 'open', id: target });
  } finally { leavingKept = false; core.discardOpening = false; }
  if (opened && !isCanvasKept()) {
    useProjectStore.setState({ dirty: false, saveStatus: 'saved', saveError: null });
    showNotice(DISCARDED_KEPT_EDITS, 'info');
    return;
  }
  // The open found the update (activate saw another params version).
  if (core.keptUpdate && isCanvasKept()) { leaveKeptForUpdate(core.keptUpdate.version); return; }
  // Not opened: the canvas stays kept, and the line says why (the open's
  // own reason).
  const after = useProjectStore.getState();
  if (after.keptEdits && isCanvasKept()) {
    const reason = core.leavingFailure ?? after.error ?? "Nebula couldn’t discard the kept edits.";
    core.leavingFailure = null;
    useProjectStore.setState({ keptEdits: { ...after.keptEdits, discarding: false, error: reason }, error: null, errorRetry: null });
  }
}


/**
 * [Save as a project] on the kept line (design): everything typed up
 * to the click goes into its own project, "Recovered <name>", that
 * project opens in this tab, and the saved toast names it. Typing waits
 * while the save is on its way (it would be lost when the project opens). A
 * failure keeps the canvas and says why on the line; a refusal for good (too
 * large) goes to the held edits' screen with its download.
 */
async function saveKeptEdits(): Promise<void> {
  const kept = useProjectStore.getState().keptEdits;
  if (!kept || kept.saving || kept.discarding || !isCanvasKept()) return;
  // Design: a run holds it, as its button says, so
  // the copy isn't made only for its open to be refused; so do following
  // and offline, in that order, as Discard.
  if (keptExitBlocker()) return;
  const snapshot = captureProjectSnapshot();
  const fingerprint = JSON.stringify(snapshot);
  if (projectSizeBytes(snapshot) > PROJECT_SAVE_LIMIT_BYTES) {
    stopKeepingEdits();
    holdOverLimitEdits(kept.sourceId, snapshot);
    return;
  }
  if (core.keptRecovery?.fingerprint !== fingerprint) {
    core.keptRecovery = { fingerprint, recoveryId: crypto.randomUUID().replaceAll('-', '') };
  }
  const recoveryId = core.keptRecovery.recoveryId;
  setKeptCanvasSaving(true);
  useProjectStore.setState({ keptEdits: { ...kept, saving: true, error: null } });
  let copy: FiledCopy;
  let renumbered: Record<string, string> = {};
  // The tab's names for its nodes, for the left-out connections' line.
  const namesBefore = new Map(useGraphStore.getState().nodes.map((node) => [node.id, nodeCardTitle(node)]));
  try {
    // At the project limit the backend lets the person's kept save through
    // by one project, from a tab it knows keeps edits (Justin, 2026-10-31);
    // past that it is refused like a new project (below).
    const saved = await api.recoverProject(kept.sourceId, snapshot, recoveryId, core.canvasParamsVersion, kept.sourceName, true);
    renumbered = saved?.renumbered ?? {};
    const byCopyId = new Map(Object.entries(renumbered).map(([was, now]) => [now, was]));
    const dropped = droppedConnectionsLine(saved?.droppedWires ?? [],
      (id) => namesBefore.get(id) || namesBefore.get(byCopyId.get(id) ?? '') || null);
    copy = { id: saved?.id ?? recoveryId, name: typeof saved?.name === 'string' ? saved.name : recoveredCopyFallbackName(kept.sourceName, namesInUse()),
      ...(dropped ? { dropped } : {}) };
  } catch (error) {
    setKeptCanvasSaving(false);
    // Over the project limit: the person can make room and save again, so
    // the kept edits stay on the canvas with the over-limit line (not held
    // and dropped from kept mode as a refusal for good).
    // The storage cap likewise (design): kept edits are the only copy, so a
    // refusal the person can fix never drops them.
    if (refusedForGood(error) && !isOfflineRefusal(error) && !isProjectLimitRefusal(error) && !isStorageCapRefusal(error)) {
      stopKeepingEdits();
      const recovery = pendingRecoveryOf(kept.sourceId, snapshot);
      recovery.projectName = kept.sourceName;
      core.pendingRecovery = recovery;
      holdRefusedEdits(recovery, error);
      return;
    }
    const current = useProjectStore.getState().keptEdits;
    if (current) {
      // Design: the three refusals the person can fix by deleting each say
      // so in the same words, and the notice offers [Choose a project to delete].
      const counts = isProjectLimitRefusal(error) ? (error as RequestFailedError).projectCounts : null;
      const choose = isOfflineRefusal(error) ? null : isStorageCapRefusal(error) ? 'storage' : counts ? 'projects' : null;
      const line = isOfflineRefusal(error) ? null
        : isStorageCapRefusal(error) ? keptStorageFullLine()
        : counts ? keptLimitLine(counts.count, counts.limit, counts.deletes)
        : failureUnder(error, "Nebula couldn’t save your edits.");
      useProjectStore.setState({ keptEdits: { ...current, saving: false, error: line, chooseToDelete: choose, limitCounts: counts } });
      // The chooser lists what is there now (this tab's list may be older).
      if (choose) void relistProjects();
      // PR #204 (design): a refusal only because this tab isn't connected as the person goes on the
      // promote.
      if (line) {
        clearLineOnPromote(error, () => useProjectStore.getState().keptEdits?.error, line, // clears-on-promote: project.kept-save
          () => { const now = useProjectStore.getState().keptEdits; if (now) useProjectStore.setState({ keptEdits: { ...now, error: null } }); });
      }
    }
    return;
  }
  // Filed: nothing is only in this tab now. The canvas stays kept (typing
  // refused, nothing sent, no save of the gone project waited for) until the
  // saved project is open here, so nothing typed meanwhile is put back.
  core.lastSaved = core.lastSeen = fingerprint;
  // The open is checked against the list as it is now (the tab's own
  // revision went with the restore).
  let update: { version: number | null } | null = core.keptUpdate;
  try {
    core.listingGeneration += 1;
    const list = await api.listProjects();
    useProjectStore.setState({ projects: list.projects, trash: list.trash ?? [], ...listingNotices(list),
      workspaceRevision: list.workspaceRevision });
    update = listedUpdate(list);
  } catch { /* The open says it if the revision is stale. */ }
  // Design: Nebula was updated while kept. The copy is filed, so the
  // tab reloads by itself and opens it after (openCopyAfterUpdate); when it
  // can't reload, the update's own line says so.
  if (update) { leaveKeptForUpdate(update.version, copy); return; }
  // What the person had selected, to select again by the copy's ids.
  const selectedBefore = useGraphStore.getState().nodes.filter((node) => node.selected).map((node) => node.id);
  const inspectedBefore = useUIStore.getState().selectedNodeId;
  leavingKept = true;
  try { await useProjectStore.getState().open(copy.id); } finally { leavingKept = false; }
  if (core.keptUpdate && isCanvasKept()) { leaveKeptForUpdate(core.keptUpdate.version, copy); return; }
  stopKeepingEdits();
  const after = useProjectStore.getState();
  if (after.screen === 'workspace' && after.activeProject?.id === copy.id) {
    useProjectStore.setState({ dirty: false, saveStatus: 'saved', saveError: null });
    adoptRenumberedSelection(renumbered, selectedBefore, inspectedBefore);
    showNotice(filedCopyLine(editsRecoveredToast(copy.name), copy), 'info');
    return;
  }
  // Saved, but it didn't open: Projects home says where the edits went.
  useProjectStore.setState({ dirty: false, saveStatus: 'saved', saveError: null });
  if (getProjectContext()?.id === kept.sourceId) releaseLoadedProject();
  useProjectStore.setState({ screen: 'home', editsRecoveredAs: copy });
  void relistProjects();
}


/** PR #198 (design), verbatim but for “X”: Try again saved a stale tab's
 * unsaved edits as a recovered project (the active project changed in
 * another window). Shown in the banner's place, with [Open] and ×. */
export function editsSavedAsProjectLine(copy: string): string {
  return `Your latest edits were saved as their own project, “${copy}”.`;
}

/** The line for `hold`: only once the table has loaded (see above). */
export function reopenHoldLine(project: string, openId: string, hold: ReopenHold): string {
  const line = heldLine(project, openId, hold);
  if (line === null) throw new Error('The reopen-hold lines are not loaded yet: await loadReopenHoldLines().');
  return line;
}

/** Takes the verdict a refused open carried (its 409's `hold`): Nebula's reason for that refusal,
 * already in hand, so the line needs no second read. False when the answer had none. */
function noteRefusalHold(raw: unknown): boolean {
  const verdict = readOpenHold(raw);
  if (!verdict) return false;
  holdArrived();
  core.openHoldSeq += 1;
  core.openHoldBasis = holdBasisNow();
  useProjectStore.setState({ openHold: verdict });
  return true;
}

/** Reads Nebula's verdict now; a newer listing's wins. */
export async function refreshOpenHold(): Promise<void> {
  const seq = ++core.openHoldSeq;
  const basis = holdBasisNow();
  try {
    const answer = await api.getOpenHold();
    if (seq !== core.openHoldSeq) return;
    core.openHoldBasis = basis;
    const next = readOpenHold(answer?.hold);
    if (next) holdArrived();
    if (JSON.stringify(next) !== JSON.stringify(useProjectStore.getState().openHold)) useProjectStore.setState({ openHold: next });
  } catch { /* Offline or refused: the last verdict stands until the next read. */ }
}

/** Design: how long the read of Nebula's verdict behind a second refusal waits (a quarter of the open's wait). */
const OPEN_HOLD_READ_TIMEOUT_MS = 5_000;

/** Reads Nebula's verdict now, 5 s at most, and keeps it as the verdict whatever a newer read
 * does meanwhile: the caller decides from this value. Null when the read failed or got no answer
 * (the stored verdict is then left as it was, and never trusted by the caller). */
async function readOpenHoldWithin(ms: number): Promise<{ hold: OpenHold | null } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      api.getOpenHold(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('The hold read got no answer in time.')), ms); }),
    ]);
    const hold = readOpenHold(answer?.hold);
    core.openHoldSeq += 1;
    core.openHoldBasis = holdBasisNow();
    if (hold) holdArrived();
    useProjectStore.setState({ openHold: hold });
    return { hold };
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function watchOpenHold(): () => void {
  core.holdWatchers += 1;
  if (core.holdWatchers === 1) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const relevant = () => { const graph = useGraphStore.getState();
      return [graph.isExecuting, graph.providerStartAmbiguities.length, graph.providerRecoveries.length,
        graph.uncertainWorldLabsRunId, graph.nodes, useProjectStore.getState().activeProject?.id]; };
    let last = relevant();
    const soon = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; const id = useProjectStore.getState().activeProject?.id;
        if (id && reopenGivesIds(id)) void refreshOpenHold(); }, 120);
    };
    const onChange = () => { const now = relevant(); if (now.some((value, index) => value !== last[index])) { last = now; soon(); } };
    const stops = [useGraphStore.subscribe(onChange), useProjectStore.subscribe(onChange)];
    const poll = setInterval(soon, 4000);
    soon();
    core.stopHoldWatch = () => { for (const stop of stops) stop(); clearInterval(poll); if (timer !== null) clearTimeout(timer); };
  }
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    core.holdWatchers -= 1;
    if (core.holdWatchers === 0) { core.stopHoldWatch?.(); core.stopHoldWatch = null; }
  };
}


/** Calls `listener` on every change that can start or end a held reopen: the
 * canvas and its runs (graph store), uploads (Create's and Cinema's), the
 * Create session, the open project and Nebula's verdict. */
export function subscribeReopenHold(listener: () => void): () => void {
  const stops = [useGraphStore.subscribe(listener), useCinemaUploadStore.subscribe(listener),
    useCreateDraftStore.subscribe(listener), useUIStore.subscribe(listener), useProjectStore.subscribe(listener)];
  return () => { for (const stop of stops) stop(); };
}

function sayReopenHeld(id: string, project: string, hold: ReopenHold): Promise<ReopenSaid> | ReopenSaid {
  if (core.holdLines) return sayReopenHeldNow(id, project, hold);
  // The table of lines isn't here yet: nothing is said until it is, and only
  // if this project is still the one open then, with the hold as it is then
  // (one that ended meanwhile says nothing). If it can't load, the press
  // still answers: the caller shows the open's failure (reopenLinesFailed).
  return loadReopenHoldLines().then(() => {
    if (useProjectStore.getState().activeProject?.id !== id) return;
    const now = reopenHold(id, true);
    if (now) sayReopenHeldNow(id, project, now);
  }, (lines: unknown) => ({ lines }));
}

/** PR #199 (design): a press always answers. The table of lines couldn't
 * load, so the press says what failed, under the heading the entry code
 * shares for an open ("Nebula couldn’t open the project."), with a real Try
 * again: it loads the chunk again, then reopens. While the canvas is kept,
 * the kept line stays as it is (the full kept sentence; the error never
 * replaces it and never suggests a reload). */
function reopenLinesFailed(id: string, lines: unknown): void {
  if (isCanvasKept() || isOfflineRefusal(lines)) return;
  useProjectStore.setState({ screen: 'home' });
  showError(lines, { action: 'open', id }, failureUnder(lines, RETRY_HEADINGS.openFollowed));
}

function sayReopenHeldNow(id: string, project: string, hold: ReopenHold): void {
  core.shownReopen?.stop();
  clearShownReopenSurface();
  // Watched only while it shows (no import-time subscription).
  const stopWatch = watchOpenHold();
  const stopFollow = subscribeReopenHold(followReopenLine);
  core.shownReopen = { id, line: reopenHoldLine(project, id, hold), place: REOPEN_HOLD_PLACES[hold.state],
    stop: () => { stopFollow(); stopWatch(); } };
  showReopenLine(core.shownReopen);
}

function showReopenLine(shown: { id: string; line: string; place: ReopenHoldPlace }): void {
  if (shown.place === 'stop') {
    useGraphStore.getState().notify(shown.line, 'info');
    if (useProjectStore.getState().heldReopenLine) useProjectStore.setState({ heldReopenLine: null });
  } else {
    useProjectStore.setState({ heldReopenLine: { id: shown.id, line: shown.line, place: shown.place } });
  }
}

/** Takes the shown line off its surface (the canvas notice, or the callout). */
function clearShownReopenSurface(): void {
  if (!core.shownReopen) return;
  const graph = useGraphStore.getState();
  if (graph.undoNotice?.text === core.shownReopen.line) useGraphStore.setState({ undoNotice: null });
  if (graph.messageNotice?.text === core.shownReopen.line) useGraphStore.setState({ messageNotice: null });
  if (useProjectStore.getState().heldReopenLine?.line === core.shownReopen.line) useProjectStore.setState({ heldReopenLine: null });
}

let followingReopen = false;

function followReopenLine(): void {
  // Its own clearing sets the stores it watches: not again from inside.
  if (core.shownReopen === null || followingReopen) return;
  followingReopen = true;
  try {
    followReopenLineNow(core.shownReopen);
  } finally {
    followingReopen = false;
  }
}

function followReopenLineNow(current: NonNullable<typeof core.shownReopen>): void {
  core.shownReopen = current;
  const active = useProjectStore.getState().activeProject;
  const graph = useGraphStore.getState();
  const showing = core.shownReopen.place === 'stop'
    ? graph.undoNotice?.text === core.shownReopen.line || graph.messageNotice?.text === core.shownReopen.line
    : useProjectStore.getState().heldReopenLine?.line === core.shownReopen.line;
  const hold = showing && active?.id === core.shownReopen.id ? reopenHold(core.shownReopen.id, true) : null;
  const line = hold && active ? heldLine(active.name, active.id, hold) : null;
  if (hold && line === core.shownReopen.line) return;
  if (hold && line) {
    // Another hold now: its line, in its place.
    clearShownReopenSurface();
    core.shownReopen = { ...core.shownReopen, line, place: REOPEN_HOLD_PLACES[hold.state] };
    showReopenLine(core.shownReopen);
    return;
  }
  const shown = core.shownReopen;
  clearShownReopenSurface();
  core.shownReopen = null;
  shown.stop();
}

/** Design: the person's open waited 20 s with no answer. */
class OpenTimedOut extends Error {
  constructor() { super('The open got no answer in time.'); this.name = 'OpenTimedOut'; }
}

/** Waits for the open's answer, 20 s at most. Whichever comes first settles it; an answer that
 * arrives after the timeout is ignored, not applied: the person was told the open failed, may
 * have gone on to something else, and the switch would replace the canvas under them. */
function withinOpenTimeout<T>(pending: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new OpenTimedOut()), OPEN_TIMEOUT_MS);
    pending.then((value) => { clearTimeout(timer); resolve(value); }, (error) => { clearTimeout(timer); reject(error); });
  });
}

/** Design: whether `event` is the commit of the person's open of `id` sent with revision `sent`:
 * the graph replaced, that project open, the revision moved on, and nobody else's switch (the
 * person's open of another project carries no switch notice; a reopen in place carries this
 * tab's own). */
function commitOf(event: GraphSyncEvent, revision: string, id: string, sent: string): boolean {
  const notice = event.projectSwitch;
  return event.graphReplaced === true && event.activeProjectId === id && revision !== sent
    && (!notice || (byPerson(notice) && notice.actor.tab === TAB_ID));
}

/** Design: a refusal (409) of an open or create sent while an earlier open was in doubt. The
 * projects are read again; when the revision moved on from the one it was sent with (that open
 * landed meanwhile, or anything else did), the action goes once more with the new one: the stale
 * view came from this tab's own open. Returns that revision, or null to keep the refusal. */
async function revisionAfterRefusal(error: unknown, sent: string): Promise<string | null> {
  if (!(error instanceof api.ProjectRequestError && error.status === 409)) return null;
  const generation = ++core.listingGeneration;
  const list = await api.listProjects();
  if (generation === core.listingGeneration) {
    useProjectStore.setState({ projects: list.projects, trash: list.trash ?? [], ...listingNotices(list) });
  }
  if (list.workspaceRevision === sent) return null;
  useProjectStore.setState({ workspaceRevision: list.workspaceRevision });
  return list.workspaceRevision;
}

/** Design: an open timed out. It stays in doubt until a sync shows it landed or that it no
 * longer can (workspaceSync); a sync of its commit seen while it waited is handled at once. */
function noteOpenInDoubt(id: string): void {
  const flight = core.openInFlight;
  if (!flight || flight.id !== id) return;
  const name = useProjectStore.getState().projects.find((project) => project.id === id)?.name ?? 'the project';
  const doubt: OpenInDoubt = { id, name, sent: flight.sent, newer: null, held: flight.synced };
  core.opensInDoubt = [...core.opensInDoubt.filter((item) => item.id !== id), doubt];
  if (doubt.held) replayWhenIdle();
}

async function activate(action: () => Promise<api.ProjectActivation>, retry: { action: 'open'; id: string } | { action: 'create'; name?: string },
  then?: () => Promise<void>, inPlace = false, quiet = false): Promise<boolean> {
  const state = useProjectStore.getState();
  // The canvas holds a graph back until its card chunks are in (lib/cardHold.ts):
  // ask for them now, so that wait is no longer than the project's own fetch.
  if (retry.action === 'open') preloadCardChunks();
  // PR #199 (design): nothing replaces a kept canvas.
  if (refuseLeavingKeptCanvas()) return false;
  if (!state.initialized || state.busy) return false;
  const heading = retry.action === 'open' ? "Couldn’t open the project." : "Couldn’t create the project.";
  // A create's Try again keeps what was to follow it (the file loads).
  const offered: ProjectRetry = retry.action === 'create' && then ? { ...retry, then } : retry;
  const held = worldLabsHold(heading);
  if (held) { showError(held, offered); return false; }
  // Graph writes on their way don't hold it: they're waited for below.
  if (!useGraphStore.getState().canSwitchProject({ exceptSaves: true })) {
    showError(runStillGoing(heading), offered);
    return false;
  }
  useProjectStore.setState({ busy: true, error: null, errorRetry: null, editsSavedAs: null });
  // Design: the opens in doubt when this action began: it is newer than each (going back to the
  // project already loaded sends nothing and never gets here, so it isn't).
  const before = [...core.opensInDoubt];
  for (const doubt of before) doubt.newer = 'pending';
  let landed = false;
  let resent = false;
  let reserved = false;
  // Design: new graph writes wait from here; those on their way go
  // first, 15 s at most, with "Saving…" on the project bar. One that failed
  // or didn't land in time doesn't hold the switch: the new canvas says it.
  const leaving = state.activeProject?.name ?? null;
  let draining = false;
  let cutOff: CutOffSave[] = [];
  // What the project bar said before the drain's "Saving…": a switch that
  // doesn't go puts it back (it stayed "Saving…").
  const statusBefore = state.saveStatus;
  try {
    // Design: after an open timed out, read the projects and the revision first, so this
    // open or create isn't refused as stale; a failed read says so with this action's Try again.
    if (core.relistBeforeAction) await listNow();
    if (getProjectContext()) {
      draining = true;
      useProjectStore.setState({ saveStatus: 'saving' });
      cutOff = await useGraphStore.getState().drainGraphWrites('switch');
    }
    // The outgoing snapshot must be durable before the backend can replace it.
    await useProjectStore.getState().flush();
    // Saving is paused with edits the backend would refuse: they go to
    // #178's screen instead of being dropped, and the open or create runs
    // once the person has chosen (loadAfterHeldEdits).
    const context = getProjectContext();
    if (useProjectStore.getState().savePaused && useProjectStore.getState().dirty && context && !leavingKept) {
      holdOverLimitEdits(context.id, captureProjectSnapshot(), true);
      // One action waits behind the screen: the latest the person asked for.
      if (retry.action === 'open') { core.heldEditsReopen = retry.id; core.heldEditsCreate = undefined; }
      else { core.heldEditsCreate = { name: retry.name, then }; core.heldEditsReopen = undefined; }
      return false;
    }
    const heldNow = worldLabsHold(heading);
    if (heldNow) throw heldNow;
    if (!useGraphStore.getState().canSwitchProject({ exceptSaves: true })) {
      throw runStillGoing(heading);
    }
    reserved = useGraphStore.getState().reserveGraphImport();
    if (!reserved) throw runStillGoing(heading);
    const send = () => (retry.action === 'open' ? withinOpenTimeout(action()) : action());
    // The action reads the revision when it runs: the one it goes with.
    const sent = useProjectStore.getState().workspaceRevision;
    if (retry.action === 'open') core.openInFlight = { id: retry.id, sent, synced: null };
    let result: api.ProjectActivation;
    try {
      result = await send();
    } catch (error) {
      if (before.length === 0) throw error;
      let fresh: string | null;
      try {
        fresh = await revisionAfterRefusal(error, sent);
      } catch {
        // The read failed: the refusal stands, and the next action reads first.
        resent = true;
        throw error;
      }
      if (fresh === null) throw error;
      // Once only: a second refusal says so, with Try again.
      resent = true;
      if (core.openInFlight) core.openInFlight.sent = fresh;
      result = await send();
    }
    useGraphStore.getState().releaseGraphImport({ discardSuspended: true });
    reserved = false;
    const backendVersion = backendParamsVersion(result.paramsVersion);
    if (backendVersion !== GRAPH_PARAMS_VERSION) {
      // Not loaded: its values may be from before an upgrade (a backend that
      // sends no version predates the gate). The flush above saved the canvas.
      void handleParamsVersionChange(backendVersion);
      return false;
    }
    applyProject(result.project, result.workspaceRevision, false, heading, result.canvasRevision);
    landed = true;
    if (draining) {
      draining = false;
      useGraphStore.getState().finishCanvasReplacement({ kind: 'switch', project: leaving ?? '', cutOff, show: leaving !== null });
    }
    updateSummary(result.project);
    // The person's own open or create, from this tab (design).
    core.personOpenedId = result.project.id;
    core.personInputSaidFor = null;
    useProjectStore.setState({ screen: 'workspace' });
    // Focus goes to the canvas it lands on (the reopen in place too, not only the held and
    // no-request ways).
    focusCanvasSoon();
    return true;
  } catch (error) {
    // The person's reopen in place refused after the press (a run or a World
    // Labs hold that began meanwhile, or Nebula's own 409): back to the
    // canvas, where Stop and the World Labs notice are, with the line
    // (design). Nothing was replaced.
    // (A second refusal after the one resend has its own line below, for an in-place reopen too.)
    // A second stale-revision 409 only: when the resend's 409 is Nebula's own hold (its carried
    // verdict, or the one read now: the test the branch below uses), the hold handling stays.
    let refusedAgain = resent && error instanceof api.ProjectRequestError && error.status === 409;
    if (refusedAgain && inPlace && retry.action === 'open' && getProjectContext()?.id === retry.id) {
      // The open's own reservation isn't a hold: let it go before asking (as the branch does).
      if (reserved) { useGraphStore.getState().releaseGraphImport(); reserved = false; }
      // Design: a second refusal is read fresh and decided from that read alone: a stored verdict
      // can name a run that has just ended, and a second stale 409 is when that happens. A read that
      // fails or gets no answer in time leaves the out-of-date line with Try again.
      const carried = noteRefusalHold((error as api.ProjectRequestError).hold);
      if (carried) refusedAgain = false;
      else {
        const fresh = await readOpenHoldWithin(OPEN_HOLD_READ_TIMEOUT_MS);
        if (fresh) refusedAgain = !reopenHold(retry.id, true);
      }
    }
    if (inPlace && retry.action === 'open' && getProjectContext()?.id === retry.id && !(error instanceof OpenTimedOut) && !refusedAgain
      && !(reserved && !(error instanceof api.ProjectRequestError && error.status < 500))) {
      const project = useProjectStore.getState().activeProject?.name ?? '';
      // The open's own reservation isn't a hold: let it go before asking.
      if (reserved) { useGraphStore.getState().releaseGraphImport(); reserved = false; }
      const refused = error instanceof api.ProjectRequestError && error.status === 409;
      let hold = reopenHold(retry.id, refused);
      useProjectStore.setState({ screen: 'workspace', error: null, errorRetry: null, errorDetails: null });
      focusCanvasSoon();
      if (refused) {
        // Nebula's own refusal: the verdict its 409
        // carried names the hold (never the refusal's text,
        // which named the node by its id on this canvas); without one, the
        // verdict read now. Either way only while this project is still the
        // one open here (reopenHold is null for any other: reopenGivesIds).
        const carried = noteRefusalHold(error.hold);
        // Bounded like the second refusal's read: a read that never answers must not hold busy.
        if (!carried && !hold) await readOpenHoldWithin(OPEN_HOLD_READ_TIMEOUT_MS);
        if (carried || !hold) hold = reopenHold(retry.id, true);
      }
      if (hold) {
        const said = await sayReopenHeld(retry.id, project, hold);
        if (said) reopenLinesFailed(retry.id, said.lines);
      } else if (refused) {
        // Nothing holds it now (the run ended in between, or another tab's
        // reopen moved the revision): one more try, quietly; a second
        // refusal with nothing holding says nothing, and the tab follows
        // whatever reopened it (never a false line).
        if (!quiet) {
          core.quietReopenOf = retry.id;
          setTimeout(() => { void useProjectStore.getState().open(retry.id); }, 0);
        }
      } else if (!isOfflineRefusal(error)) {
        // The headings this PR added lead their lines whatever the request's
        // own heading (design: they say who); the reason stays.
        useGraphStore.getState().notify(failureUnder(error, 'Nebula couldn’t reopen the project.'));
      }
      return false;
    }
    // Leaving kept mode (Discard's open): the canvas stays kept, and the
    // kept line says the open's own reason.
    if (core.discardOpening && isCanvasKept()) {
      core.leavingFailure = isOfflineRefusal(error) ? null : failureUnder(error, "Nebula couldn’t discard the kept edits.");
      return false;
    }
    // A lost activation reply can follow a successful server commit. Re-read
    // on Retry instead of sending a second create/open or saving under an old
    // identity. Definite validation rejections retain the current workspace.
    //
    // An open is safe to finish, so its Try again reloads the saved
    // projects and then opens that project unless the first open already
    // landed (the reason line is the open's own: Try again redoes it). A
    // create isn't: a second one could make a second project, so its Try
    // again only reloads, and says so.
    if (error instanceof OpenTimedOut && retry.action === 'open') {
      // Design: no answer in 20 s. Nothing was applied, and the answer, if it comes later, is
      // dropped (see withinOpenTimeout). The open is in doubt, not failed: the server may still
      // commit it, and its sync then decides (workspaceSync, noteOpenInDoubt). The tab stays
      // initialized, so the other cards' Open and New project work at once; the next action
      // re-reads the projects and their revision first (relistBeforeAction). Try again does the
      // same read and then opens it unless that already landed (the lost-reply path). A quiet
      // reopen (activate's own second try) says nothing, as its refusal doesn't.
      noteOpenInDoubt(retry.id);
      core.relistBeforeAction = true;
      if (!quiet) {
        const name = useProjectStore.getState().projects.find((project) => project.id === retry.id)?.name ?? 'the project';
        const line = openTimedOutLine(name);
        useProjectStore.setState({ screen: 'home', error: line, errorDetails: null, errorRetry: { action: 'load', reopen: retry.id } });
      }
    } else if (resent && error instanceof api.ProjectRequestError && error.status === 409) {
      // Design: refused again after it went once more with the new revision (or the read for it
      // failed): its line, and Try again reads the projects first (then opens it, for an open).
      core.relistBeforeAction = true;
      showError(error, offered);
      useProjectStore.setState({ errorRetry: retry.action === 'open' ? { action: 'load', reopen: retry.id } : { action: 'load' } });
    } else if (reserved && !(error instanceof api.ProjectRequestError && error.status < 500)) {
      if (retry.action === 'open') {
        preserveWorkspaceConflict(failureMessage(error, "Couldn’t open the project."), undefined, undefined,
          { action: 'load', reopen: retry.id });
      } else preserveWorkspaceConflict(becauseThen("Couldn’t confirm the project change.", error, TRY_AGAIN_CHECKS));
    } else showError(error, offered);
    return false;
  }
  finally {
    // Design: set before busy clears, which is when a held sync of an earlier open is handled.
    for (const doubt of before) doubt.newer = landed ? 'landed' : 'failed';
    if (retry.action === 'open') core.openInFlight = null;
    if (reserved) useGraphStore.getState().releaseGraphImport();
    // Not switched: the writes that waited go to the project still open,
    // and the bar says what it said before the drain.
    if (draining) {
      useGraphStore.getState().finishCanvasReplacement(null);
      if (useProjectStore.getState().saveStatus === 'saving') useProjectStore.setState({ saveStatus: statusBefore === 'saving' ? 'unsaved' : statusBefore });
    }
    useProjectStore.setState({ busy: false });
    markDirty(true);
  }
}


/** The switch toast's way back, as the list has it now: renamed, or gone
 * when that project was deleted. */
/** Every name the tab knows is in use (the project list and Recently
 * deleted), for a name the tab makes as Nebula would. */
function namesInUse(): string[] {
  const { projects, trash } = useProjectStore.getState();
  return [...projects.map((project) => project.name), ...trash.map((entry) => entry.name)];
}


/** List the saved projects now (Try again's own listing): counted with the
 * relists, so a quiet retry still out can't replace it. Throws on failure. */
async function listNow(): Promise<void> {
  const generation = ++core.listingGeneration;
  const list = await api.listProjects();
  if (generation === core.listingGeneration) {
    // Design: while an open is in doubt the tab's revision is unconfirmed (that open may have
    // landed), so the listed one is taken with a project loaded too; an open the listing shows
    // can no longer land (the revision moved on, to something else) is settled.
    const unconfirmed = core.relistBeforeAction || core.opensInDoubt.length > 0;
    core.opensInDoubt = core.opensInDoubt.filter((doubt) => doubt.held || doubt.typing
      || list.workspaceRevision === doubt.sent || list.activeProjectId === doubt.id);
    useProjectStore.setState((state) => ({ projects: list.projects, trash: list.trash ?? [], ...listingNotices(list),
      ...(!state.activeProject || unconfirmed ? { workspaceRevision: list.workspaceRevision } : {}) }));
    // Design: read, so an open that timed out no longer makes the next action re-read first.
    core.relistBeforeAction = false;
  }
}


/** Delete for good exactly `ids` (what the person saw in Recently deleted). */
async function emptyTrashOf(ids: string[]): Promise<void> {
  const set = useProjectStore.setState;
  if (useProjectStore.getState().busy) return;
  set({ busy: true, error: null, errorRetry: null });
  try {
    const trash = await api.emptyProjectTrash(ids);
    set({ trash, lastDeleted: null });
  } catch (error) { showError(error, { action: 'emptyTrash', ids }); }
  finally { set({ busy: false }); }
}


export function byRecentEdit(a: ProjectSummary, b: ProjectSummary): number { return b.updatedAt.localeCompare(a.updatedAt); }

export function updateSummary(project: SavedProject): void {
  const metadata = summary(project);
  useProjectStore.setState((state) => ({
    projects: [...state.projects.filter((item) => item.id !== project.id), metadata]
      .sort(byRecentEdit),
    ...(state.activeProject?.id === project.id ? { activeProject: metadata } : {}),
  }));
}

/** A full disk is the one cause a person can fix, so it has its own line (design). */
const LOAD_DISK_FULL = 'Your disk is full. Free up some space, then try again.';


/** It saved again at `bytes` (design): "Saving again. …", and the panel closes
 * by itself. The caller sets the header's status from what the save found. */
function resumeSaving(bytes: number): void {
  core.resumePending = false;
  useProjectStore.setState({ savePaused: null, sizePanelOpen: false,
    sizeNotice: { id: ++core.sizeNoticeId, text: savingAgainNotice(bytes), action: false } });
}

export const LOAD_HEADING = "Couldn’t load your projects.";

/** The heading each Projects action's failure reads under: the same words
 * as its request (lib/projects.ts), so a failure that isn't a request's
 * (a plain Error) names the action too. */
export const RETRY_HEADINGS: Record<ProjectRetry['action'], string> = {
  load: LOAD_HEADING, list: LOAD_HEADING, save: "Couldn’t save the project.", open: "Couldn’t open the project.",
  create: "Couldn’t create the project.", rename: "Couldn’t rename the project.", delete: "Couldn’t delete the project.",
  restore: "Couldn’t restore the project.", purge: "Couldn’t delete the project for good.",
  emptyTrash: "Couldn’t empty Recently deleted.", cover: "Couldn’t set the cover.", saveRecovered: "Nebula couldn’t save your edits as a project.",
  reloadForUpdate: LOAD_HEADING, openFollowed: "Nebula couldn’t open the project.", part: "Nebula couldn’t open the project.",
};

/** A request's failure beside a Try again button, whatever its reason: "Nebula couldn’t open the
 * project because ‹reason›. Try again.", or the fix with no "Try again." where retrying cannot help
 * (copy sweep, the three Try again outliers). Null for anything else (a plain Error, a refusal
 * the same request would get again, which keeps its own words and has no Try again, a refusal this tab's person lock owns, a failure that says nothing), which keeps the heading-and-reason line. */
function retryActionLine(heading: string, error: unknown): string | null {
  if (error instanceof RequestFailedError) {
    // A refusal the same request would get again (refusedForGood) keeps its own words and has no Try again.
    if (error.code === PERSON_REQUIRED_CODE || !canTryAgain(error.status)) return null;
  } else if (!isNoAnswer(error)) return null;
  const what = failedWhat(heading);
  return what === null ? null : actionFailedLine(what, error).line || null;
}

/** Show `error` with what Try again does for it: `retry`, unless the backend
 * refused for good (then no Try again). The line is the design mapping (error
 * copy): a written failure keeps its heading and reason, anything else
 * reads the action's heading over the design general line, never its own message. */
export function showError(error: unknown, retry: ProjectRetry | null = null, written?: string): void {
  // Refused while offline: nothing was sent and nothing is said;
  // the banner pulsed.
  if (isOfflineRefusal(error)) return;
  // `written`: a line the caller worded (the design's "because" form for what retries on the promote).
  const heading = RETRY_HEADINGS[retry?.action ?? 'save'];
  const line = written ?? (retry ? retryActionLine(heading, error) : null) ?? failureMessage(error, heading);
  useProjectStore.setState({ error: line, errorDetails: detailsFor(line, error),
    errorRetry: refusedForGood(error) ? null : retry });
  // PR #204 (design): refused only because this tab isn't connected as the person
  // (a cover pin, Delete for good): the line and its Try again go on the promote.
  clearLineOnPromote(error, () => useProjectStore.getState().error, line, // clears-on-promote: project.error
    () => useProjectStore.setState({ error: null, errorDetails: null, errorRetry: null }));
}

function takeCopyForUpdate(): FiledCopy | null {
  try {
    const raw = window.sessionStorage.getItem(RECOVERED_FOR_UPDATE_KEY);
    window.sessionStorage.removeItem(RECOVERED_FOR_UPDATE_KEY);
    const copy = raw ? JSON.parse(raw) as { id?: unknown; name?: unknown; dropped?: unknown } : null;
    return copy && typeof copy.id === 'string' && typeof copy.name === 'string'
      ? { id: copy.id, name: copy.name, ...(typeof copy.dropped === 'string' && copy.dropped ? { dropped: copy.dropped } : {}) } : null;
  } catch { return null; }
}

export function openedAfterUpdateLine(copy: string): string {
  return `These are the changes Nebula couldn’t save before it updated. They’re in “${copy}”.`;
}

/** The design wording, verbatim but for “X”: the copy was deleted before the
 * reload opened it. */
export function copyDeletedAfterUpdateLine(copy: string, permanently: boolean): string {
  return `Nebula couldn’t save some changes before it updated. They were kept in “${copy}”, which ${
    permanently ? "was permanently deleted, so they can’t be brought back" : 'is in Recently deleted'}.`;
}


/** After a reload for an update: the copy the edits went to opens, with the design
 * notice. A copy in Recently deleted says so with [Restore] and ×; one
 * deleted for good says so with × only: the reload left this tab none of the
 * edits (sessionStorage keeps the copy's id and name), so there is nothing
 * to apply (the permanent case in the design). Both are neutral notices (design). A copy that won't open
 * says the notice anyway. */
async function openCopyAfterUpdate(): Promise<void> {
  const copy = takeCopyForUpdate();
  if (!copy) return;
  const store = useProjectStore.getState();
  if (!store.projects.some((project) => project.id === copy.id)) {
    const trashed = store.trash.find((entry) => entry.id === copy.id);
    const name = trashed?.name || copy.name;
    useProjectStore.setState({ screen: 'home', copyNotice: { line: filedCopyLine(copyDeletedAfterUpdateLine(name, !trashed), copy),
      restore: trashed ? { id: copy.id, name } : null } });
    return;
  }
  await store.open(copy.id);
  const opened = useProjectStore.getState();
  // Its name now, if it was renamed before the reload (design): as it
  // opened, or as listed when it didn't open.
  const nameNow = opened.activeProject?.id === copy.id ? opened.activeProject.name
    : store.projects.find((project) => project.id === copy.id)?.name;
  if (nameNow) copy.name = nameNow;
  if (opened.activeProject?.id === copy.id && opened.screen === 'workspace') {
    useGraphStore.getState().notify(filedCopyLine(openedAfterUpdateLine(copy.name), copy), 'info');
  } else if (opened.screen !== 'workspace') {
    // The open's failure is the person's to retry from the
    // copy's card; the notice says where the changes are first.
    if (opened.error) {
      useProjectStore.setState({ error: sentences(filedCopyLine(openedAfterUpdateLine(copy.name), copy), opened.error) });
    } else {
      useProjectStore.setState({ copyNotice: { line: filedCopyLine(openedAfterUpdateLine(copy.name), copy), restore: null } });
    }
  }
}


/** The backend version this tab already reloaded for (sessionStorage), so a
 * window whose frontend build is still older after a reload stops instead of
 * reloading again. */
const PARAMS_RELOAD_KEY = 'nebula:paramsReloadedFor';

/** Design: the recovered copy an update's stop saved the edits to
 * ({id, name}), kept across the reload, so the reloaded tab opens it with
 * the design notice instead of landing on Projects silently. Written as soon as the
 * copy exists, so any reload (the button, the person's own, a forced one)
 * finds it. */
export const RECOVERED_FOR_UPDATE_KEY = 'nebula:recoveredForUpdate';

let listing: Promise<void> | null = null;

let listAgain = false;


/** Design, error copy: the older lines that asked the person
 * to finish or stop the current run become "A run is still going. Let it
 * finish or stop it.", every variant (opening, creating, deleting the open
 * project, a canvas that turned busy on the way). It sits under the action's
 * own heading, as the World Labs hold beside it does, and keeps its Try
 * again: that one can work once the run ends. Every one sits beside that
 * button, so the line drops its "then try again" (design: "drop the "try again"
 * ending, per the WRAP rule ... Keep the full line wherever there's no Try
 * again button"). */
const RUN_STILL_GOING = 'A run is still going. Let it finish or stop it.';


export const runStillGoing = (heading: string) => new FailureNotice(heading, RUN_STILL_GOING);


/** A failure's bare reason, never an error's own message. A failure with no
 * reason of its own says none: the general line says "reload", which the held
 * edits' lines warn would lose the unsaved edits. */
export function reasonSentence(error: unknown): string {
  const { cause: reason = '' } = failureCopy(error);
  return isRefusedFallback(reason) ? '' : reason;
}

/** The clause after "because" for a request's failure, with the button's own "Try again." taken off, for a
 * line that goes on to say what Try again does. Null when the failure says no reason (a refusal with
 * nothing readable, a write refused offline). */
function clauseBeforeTryAgain(error: unknown): string | null {
  const { cause, status } = failureCopy(error);
  if (!cause || isRefusedFallback(cause)) return null;
  return clauseFor({ reason: cause, status }, 'button')?.replace(/ Try again\.$/, '') ?? null;
}

/** "Nebula couldn’t ‹what› because ‹reason›." with `then` after it, for a line whose Try again does something else
 * than the request again. */
function becauseThen(heading: string, error: unknown, ...then: string[]): string {
  const what = failedWhat(heading) ?? heading.replace(/\.$/, '');
  const clause = clauseBeforeTryAgain(error);
  return sentences(clause === null ? couldntLine(what) : `Nebula couldn’t ${what} because ${clause}`, ...then);
}

/** The follow-failed line: what happened, then that the page could not follow it, then because and the reason (no because when no reason is known). */
function followFailedLine(stem: string, error: unknown): string {
  const clause = clauseBeforeTryAgain(error);
  return clause === null ? `${stem}.` : `${stem} because ${clause}`;
}

export const sentences = (...parts: string[]) => parts.filter(Boolean).join(' ');


/** Saving pauses: nothing is sent until the project is at the limit
 * or under. Entering shows one notice (`notice`, or the design "Saving paused.
 * …"); while paused only the size is kept current. */
export function pauseSaving(bytes: number, dirty: boolean, notice?: string): void {
  core.resumePending = false;
  const state = useProjectStore.getState();
  // A Load graph still under way says it with its own line (noteLoadedGraph)
  // once its answer is in: the graph it imports can reach this tab first (its
  // graphSync) and fire an autosave, and that one stays quiet.
  if (!state.savePaused && !notice && useGraphStore.getState().isImportingGraph) {
    useProjectStore.setState({ savePaused: { bytes }, saveStatus: 'paused', dirty, saveError: null });
    return;
  }
  if (!state.savePaused || notice) {
    useProjectStore.setState({
      savePaused: { bytes }, saveStatus: 'paused', dirty, saveError: null,
      sizeNotice: { id: ++core.sizeNoticeId, text: notice ?? pausedNotice(bytes), action: true },
    });
    return;
  }
  useProjectStore.setState({ saveStatus: 'paused', dirty,
    ...(state.savePaused.bytes !== bytes ? { savePaused: { bytes } } : {}) });
}


/** A project was loaded or let go of: no pause carried over from another. */
function clearSavePause(): void {
  core.sizeOffset = 0;
  core.resumePending = false;
  const state = useProjectStore.getState();
  if (state.savePaused || state.sizePanelOpen || state.sizeNotice) {
    useProjectStore.setState({ savePaused: null, sizePanelOpen: false, sizeNotice: null });
  }
}

function keptStudioNow(): KeptStudio {
  const ui = useUIStore.getState();
  return { viewMode: ui.viewMode, editorTargetNodeId: ui.editorTargetNodeId, remotionEditorTargetNodeId: ui.remotionEditorTargetNodeId,
    cinemaEditorNodeId: ui.cinemaEditorNodeId, cinemaSelectedShotIds: ui.cinemaSelectedShotIds,
    characterEditorId: ui.characterEditorId, moodboardEditorId: ui.moodboardEditorId, canvasViewport: ui.canvasViewport };
}

/** The studio and view `kept` carried onto the loaded canvas: each studio's
 * node by its new id when it still exists (as adoptRenumberedSelection
 * does for the selection), Cinema's shot selection with it, the Character
 * and Moodboard studios' assets as they were, and the viewport the canvas
 * still shows. A studio whose node is gone goes to the canvas. `before` is
 * the window just before the load (which clears the studios' nodes and the
 * view): a window the person moved to another view during the follow, or a
 * pan they made meanwhile, is theirs, carried the same way. */
function carriedStudio(kept: KeptStudio, before: KeptStudio, renumbered: Record<string, string>): Partial<UIStateNow> {
  const present = new Set(useGraphStore.getState().nodes.map((node) => node.id));
  const carry = (id: string | null) => {
    const next = id ? renumbered[id] ?? id : null;
    return next && present.has(next) ? next : null;
  };
  // The graph-replace sync cleared the view: a view since is the person's.
  const canvasViewport = before.canvasViewport ?? kept.canvasViewport;
  const viewport = canvasViewport ? { canvasViewport } : {};
  const studioKeys = ['viewMode', 'editorTargetNodeId', 'remotionEditorTargetNodeId', 'cinemaEditorNodeId',
    'characterEditorId', 'moodboardEditorId'] as const;
  if (studioKeys.some((key) => before[key] !== kept[key])) kept = before;
  const editorTargetNodeId = carry(kept.editorTargetNodeId);
  const remotionEditorTargetNodeId = carry(kept.remotionEditorTargetNodeId);
  const cinemaEditorNodeId = carry(kept.cinemaEditorNodeId);
  const cinemaSelectedShotIds: Record<string, string> = {};
  for (const [nodeId, shotId] of Object.entries(kept.cinemaSelectedShotIds)) {
    const next = carry(nodeId);
    if (next) cinemaSelectedShotIds[next] = shotId;
  }
  const lost = (kept.viewMode === 'editor' && !editorTargetNodeId)
    || (kept.viewMode === 'remotion-editor' && !remotionEditorTargetNodeId)
    || (kept.viewMode === 'cinema-editor' && !cinemaEditorNodeId);
  return { ...viewport, editorTargetNodeId, remotionEditorTargetNodeId, cinemaEditorNodeId, cinemaSelectedShotIds,
    characterEditorId: kept.characterEditorId, moodboardEditorId: kept.moodboardEditorId,
    ...(lost ? { viewMode: 'canvas' as const } : {}) };
}

/** `heading` names the action that loads it, for the busy line. */
export function applyProject(project: SavedProject, revision: string, bootstrap = false,
  heading = "Couldn’t load the project.", canvas?: string): void {
  core.applying = true;
  const previous = getProjectContext();
  try {
    setProjectContext({ id: project.id, revision, ...(canvas !== undefined ? { canvas } : {}) });
    core.canvasParamsVersion = GRAPH_PARAMS_VERSION;
    const snapshot = rewriteBackendAssetUrls(project.snapshot);
    // The window as the load finds it (carriedStudio): the load clears it.
    const windowBefore = core.keepWindowView ? keptStudioNow() : null;
    if (!useGraphStore.getState().loadProjectGraph(snapshot.nodes, snapshot.edges, snapshot.runHistory, { bootstrap })) {
      setProjectContext(previous);
      throw runStillGoing(heading);
    }
    // A loaded project moves past any params-version stop, as Retry does: a
    // stop whose recovered copy is still unanswered (the tab followed an
    // agent's switch on a backend restarted at this version) is superseded,
    // so its late answer can't stop, mark clean or relabel this tab, and a
    // later version change starts a handling of its own (the stale promise
    // would otherwise swallow it). Its copy is dropped here, after its one
    // send has already gone out, and leaving it would make a later stop send
    // that old canvas instead of this project's edits. The canvas it holds was
    // saved on the way: followProjectSwitch saves it to the project it came
    // from (or recovers it), and an Open that a stop interrupted saved it
    // before asking (edits made while the request was out are replaced by
    // any load, stop or not). Retry's initialize recovers it before loading.
    if (!core.reloadingForParams) {
      core.paramsVersionChange = null;
      core.paramsHandling += 1;
    }
    // Held edits are let go of the same way: only following an
    // agent's switch gets here while they show, after saving the canvas.
    core.pendingRecovery = null;
    core.heldEditsReopen = undefined;
    core.heldEditsCreate = undefined;
    core.editsDownloaded = false;
    if (useProjectStore.getState().unsavedEdits) useProjectStore.setState({ unsavedEdits: null });
    const sessionId = snapshot.createSessionId ?? `project:${project.id}:create`;
    const draft = readDraft(snapshot.createDraft);
    if (draft) {
      useCreateDraftStore.setState((state) => ({ drafts: {
        ...state.drafts, [sessionId]: structuredClone(draft),
      } }));
    }
    // A reopen this window follows keeps the window as it is (followProjectSwitch's `keep`): no
    // panel reset, no view change.
    if (core.keepWindowView && windowBefore) {
      useUIStore.setState({ createSessionId: sessionId,
        ...carriedStudio(core.keepWindowView.studio, windowBefore, core.keepWindowView.renumbered) });
    } else {
      useUIStore.getState().resetPanelsForFreshCanvas({ canvasEmpty: snapshot.nodes.length === 0 });
      core.projectViewport = snapshot.viewport ?? null;
      useUIStore.setState({ viewMode: 'canvas', createSessionId: sessionId, canvasViewport: snapshot.viewport,
        commonsReturnView: 'canvas' });
    }
    useProjectStore.setState({
      activeProject: summary(project), workspaceRevision: revision, updateNotice: project.updateNotice,
      initialized: true, dirty: false, saveStatus: 'saved', error: null, errorRetry: null, saveError: null,
    });
    core.lastSaved = JSON.stringify(captureProjectSnapshot());
    core.savedHistory = useGraphStore.getState().runHistory;
    core.lastSeen = core.lastSaved;
    core.savedPersonChanges = core.personChanges;
    core.savedForeignEdits = core.foreignEdits;
    // A project stored over the save limit opens (the backend's open
    // doesn't refuse it), with saving paused until it is trimmed.
    clearSavePause();
    const bytes = measured(core.lastSaved);
    if (bytes > PROJECT_SAVE_LIMIT_BYTES) pauseSaving(bytes, false);
  } finally { core.applying = false; }
}

export function refusedForGood(error: unknown): boolean {
  return error instanceof WorldLabsHold || (error instanceof RequestFailedError && !canTryAgain(error.status)
    && error.code !== PERSON_REQUIRED_CODE);
}

/** The canvas holds World Labs state that only the person can clear (a start
 * Nebula couldn't confirm, or a run it couldn't confirm): switching or
 * deleting the open project is refused in the browser until they press the
 * status bar's "I’ve checked Marble". Redoing it fails the same check, so it
 * offers no Try again, and the line is the backend's refusal for the same
 * state (the design line for it since PR #114, in
 * place of "Open Run history…", which named the wrong place). A
 * run that is only going keeps the busy line and its Try again: that one can
 * succeed once the run ends. */
export class WorldLabsHold extends FailureNotice {
  constructor(heading: string) { super(heading, WORLD_LABS_NEEDS_CHECK); }
}

/** Design: a load screen whose load was refused only because this tab isn't
 * connected as the person says so in the "because" form, shows no Try again
 * (the promote is the way on, not a click), and loads again on the promote,
 * as Try again's 'load' does. Anything else returns false and the caller's own
 * line (with its Try again) stays. `extra` is the rest of the caller's state. */
export function showNotConnectedLoad(error: unknown, what: 'load your work' | 'save your unsaved edits' | 'switch projects',
  extra: Partial<ProjectState> = {}): boolean {
  if (!isPersonRefusal(error)) return false;
  const line = notConnectedBecause(what);
  useProjectStore.setState({ ...extra, error: line, errorDetails: detailsFor(line, error), errorRetry: null });
  retryOnPromote(error, 'project.load', () => { // clears-on-promote: project.load-retry
    // Only while the screen still hasn't loaded: a load that got on by another
    // way (a Try again elsewhere, a switch) isn't run twice. By
    // the screen's state, not its line, which another refusal may have replaced.
    if (useProjectStore.getState().initialized) return;
    void useProjectStore.getState().retry();
  });
  return true;
}

/** What counts as unsaved work when the tab stops for a params version: run
 * records that never ran are left out, and so is node run state (queued,
 * error), which a refused start leaves behind and which isn't authoring. */
function paramsStopWork(snapshot: ProjectSnapshot, neverRan: Set<string>): string {
  return JSON.stringify({
    ...snapshot,
    nodes: snapshot.nodes.map((node) => {
      const { state: _state, error: _error, ...data } = node.data;
      void _state; void _error;
      return { ...node, data };
    }),
    runHistory: snapshot.runHistory.filter((record) => !neverRan.has(record.id)),
  });
}

/** `neverRan` is given for a params-version stop (handleParamsVersionChange). */
export function preserveWorkspaceConflict(message: string, neverRan?: Set<string>, captured?: ProjectSnapshot,
  retry: ProjectRetry = { action: 'load', full: true }): void {
  cancelPendingSaves();
  // Edits held for the person's choice keep their screen: another stop
  // (another window, an update) doesn't replace it or capture them again.
  // So does the canvas kept in this tab: its line is the person's choice.
  if (core.pendingRecovery?.held || isCanvasKept()) return;
  const context = getProjectContext();
  let snapshot = captureProjectSnapshot();
  if (captured) snapshot = captured;
  let dirty: boolean;
  if (neverRan) {
    snapshot = { ...snapshot, runHistory: snapshot.runHistory.filter((record) => !neverRan.has(record.id)) };
    let saved: ProjectSnapshot | null = null;
    try { saved = core.lastSaved ? JSON.parse(core.lastSaved) as ProjectSnapshot : null; } catch { saved = null; }
    dirty = Boolean(context) && (!saved || paramsStopWork(snapshot, neverRan) !== paramsStopWork(saved, new Set()));
  } else dirty = Boolean(context) && JSON.stringify(snapshot) !== core.lastSaved;
  // A scene card's edits Nebula doesn't have count too, even
  // when the autosave already sent a snapshot with them (the switch then
  // saved Nebula's own canvas, without them). They are in the snapshot: the
  // card shows them.
  if (!dirty && context && hasUnsavedSceneEdits()) dirty = true;
  if (dirty && context) core.pendingRecovery = pendingRecoveryOf(context.id, snapshot);
  // Try again reloads the saved projects (initialize), as these lines say.
  useProjectStore.setState({ screen: 'home', initialized: false, loading: false, dirty, error: message, errorRetry: retry });
}

/** recoverPendingWork's refusal for good: the held edits are on the Projects
 * screen (holdRefusedEdits), so a caller stops here and shows nothing else. */
export class EditsRefused extends Error {
  constructor() { super('The recovered copy was refused for good.'); this.name = 'EditsRefused'; }
}


/** Design: the second sentence of every reason on the held
 * edits' screen, and the reason for a copy that is itself too large. */
const KEEP_OR_CONTINUE = 'Download them so nothing is lost, or continue without them.';

const EDITS_TOO_LARGE = 'These edits are too large for Nebula to save.';

const asSentence = (line: string) => (!line || /[.!?”"]$/.test(line) ? line : `${line}.`);


/** The held edits' reason (design): too large for a copy the backend found too
 * big (a 413 that names no store limit: the snapshot's size, its node or
 * value count); else the mapped reason the screen used before (a reason with
 * none of its own says nothing, since the design general line says "reload"),
 * then the design second sentence. Read from the status and the answer's `limit`,
 * never from its words. */
function heldEditsReason(error: unknown): string {
  if (error instanceof RequestFailedError && error.status === 413 && error.storageLimit === null) {
    return sentences(EDITS_TOO_LARGE, KEEP_OR_CONTINUE);
  }
  return sentences(asSentence(reasonSentence(error)), KEEP_OR_CONTINUE);
}


/** The backend refused `recovery` for good: hold it and show the person the
 * choice. The tab stays stopped (no project, nothing saves) and the unload
 * prompt stays armed until they choose. */
export function holdRefusedEdits(recovery: PendingRecovery, error: unknown, reason = heldEditsReason(error),
  keptIn?: string): void {
  recovery.held = true;
  core.heldEditsReopen = undefined;
  // A create that loads a file is the person's own ask: it still
  // runs after their choice when an agent's switch brings the screen back.
  if (!core.heldEditsCreate?.then) core.heldEditsCreate = undefined;
  useProjectStore.setState({ screen: 'home', initialized: false, loading: false, dirty: true, error: null,
    errorRetry: null, unsavedEdits: { reason, ...(keptIn ? { keptIn } : {}) }, editsSavedAs: null, sizePanelOpen: false });
}


/** The held edits' reason for a copy over the save limit (design). */
const EDITS_OVER_LIMIT = sentences(EDITS_TOO_LARGE, KEEP_OR_CONTINUE);


/** Edits over the save limit that are about to leave the canvas (the person
 * opening or making another project, an agent's switch, a stale tab's copy):
 * the backend would refuse them, so nothing is sent; they are held on #178's
 * screen for "Download your edits" or "Continue without them". `liveKept`:
 * they are the backend's live canvas too (the person's switch, an agent's),
 * which the backend's switch keeps in the project it leaves (the screen's
 * confirm names it); a stale tab's copy is not. */
export function holdOverLimitEdits(sourceProjectId: string, snapshot: ProjectSnapshot, liveKept = false): void {
  const recovery = pendingRecoveryOf(sourceProjectId, snapshot);
  core.pendingRecovery = recovery;
  holdRefusedEdits(recovery, null, EDITS_OVER_LIMIT, liveKept ? recovery.projectName : undefined);
}


/** The project a stale tab's copy comes from, by name, for the download. */
function projectNameOf(id: string): string {
  const state = useProjectStore.getState();
  return (state.activeProject?.id === id ? state.activeProject.name : state.projects.find((item) => item.id === id)?.name)
    ?? 'Untitled project';
}


export function pendingRecoveryOf(sourceProjectId: string, snapshot: ProjectSnapshot): PendingRecovery {
  return { sourceProjectId, snapshot, recoveryId: crypto.randomUUID().replaceAll('-', ''),
    paramsVersion: core.canvasParamsVersion, projectName: projectNameOf(sourceProjectId), held: false };
}


export async function recoverPendingWork(): Promise<boolean> {
  const recovery = core.pendingRecovery;
  if (!recovery) return false;
  if (recovery.held) throw new EditsRefused();
  // A copy over the save limit would be refused (413): held without sending.
  if (projectSizeBytes(recovery.snapshot) > PROJECT_SAVE_LIMIT_BYTES) {
    holdRefusedEdits(recovery, null, EDITS_OVER_LIMIT);
    throw new EditsRefused();
  }
  try {
    const copy = await api.recoverProject(recovery.sourceProjectId, recovery.snapshot, recovery.recoveryId, recovery.paramsVersion);
    // The project it was made from (design, PR #199: the reload line
    // names what was actually recovered): the name Nebula stored with the
    // copy, else the name this tab listed that same project under. Never
    // read back out of the copy's own name.
    const sourceName = copy?.sourceName
      ?? useProjectStore.getState().projects.find((item) => item.id === recovery.sourceProjectId)?.name;
    core.lastRecoveredCopy = copy && typeof copy.name === 'string'
      ? { id: copy.id ?? recovery.recoveryId, name: copy.name, ...(sourceName ? { sourceName } : {}) } : null;
  } catch (error) {
    if (core.pendingRecovery === recovery && refusedForGood(error)) {
      holdRefusedEdits(recovery, error);
      throw new EditsRefused();
    }
    throw error;
  }
  // Another send of the same copy (Retry) already finished it, and the tab
  // may have loaded a project since: "saved" is what that project holds now,
  // not this older canvas, so a late answer leaves it alone.
  if (core.pendingRecovery !== recovery) return true;
  core.pendingRecovery = null;
  core.lastSaved = JSON.stringify(recovery.snapshot);
  return true;
}


/**
 * Design (2026-10-27): the canvas a sync with no agent
 * behind it is about to replace (the reconnect after a gap, a restart that
 * brought another canvas) held edits it cuts off: they go into a recovered
 * copy of the open project, as a failed handoff's do, so the design line can say
 * "Your edits were saved as a copy, “<name>”." The snapshot is read now,
 * before the canvas changes. Not the pending recovery (a copy of its own,
 * idempotent by its id); one over the save limit isn't sent. Null when no
 * project is open; the promise is null when no copy was made.
 */
export function keepReplacedCanvasAsCopy(): (() => Promise<{ id: string; name: string } | null>) | null {
  const context = getProjectContext();
  if (!context) return null;
  // The canvas as it is now, before the replacement changes it; the copy is
  // sent when graphStore calls back (at once, or once a save on its way is
  // refused: follow-up to PR #195).
  const snapshot = captureProjectSnapshot();
  if (projectSizeBytes(snapshot) > PROJECT_SAVE_LIMIT_BYTES) return null;
  const recovery = pendingRecoveryOf(context.id, snapshot);
  // A request that throws before it is sent is a copy not made, never a
  // replacement left half done.
  return () => new Promise<Awaited<ReturnType<typeof api.recoverProject>>>((resolve) => {
    resolve(api.recoverProject(recovery.sourceProjectId, recovery.snapshot, recovery.recoveryId, recovery.paramsVersion));
  })
    .then((copy) => (copy && typeof copy.name === 'string' ? { id: copy.id ?? recovery.recoveryId, name: copy.name } : null))
    .catch(() => null);
}


/**
 * PR #199 (design): the canvas stays where the
 * person is, with the kept line in the canvas notice region, instead of
 * going to Projects home. Nothing is sent and nothing typed is put back
 * (graphStore keepCanvasLocally); the unload warning holds (dirty).
 */
function keepEditsInTab(lead: string | null): void {
  const context = getProjectContext();
  if (!context) return;
  cancelPendingSaves();
  keepCanvasLocally();
  core.keptRecovery = null;
  const state = useProjectStore.getState();
  const sourceName = state.activeProject?.id === context.id ? state.activeProject.name : projectNameOf(context.id);
  useProjectStore.setState({ keptEdits: { sourceId: context.id, sourceName, lead, saving: false, error: null },
    dirty: true, saveStatus: 'unsaved', saveError: null,
    ...(state.errorRetry?.action === 'save' ? { error: null, errorRetry: null } : {}) });
}


function setPersonOpened(projectId: string | null): void {
  core.personOpenedId = projectId;
  core.personInputSaidFor = null;
  wsClient.setViewing(viewingOf(useProjectStore.getState()));
}


/** 'reload': first time for this version, marked. 'reloaded': the mark says
 * this tab already reloaded for it, so its build is older than the backend.
 * 'unmarked': sessionStorage is blocked, so a reload couldn't be told from a
 * repeat; the tab asks for one instead. */
export function reloadOnceFor(backendVersion: number | null): 'reload' | 'reloaded' | 'unmarked' {
  try {
    const mark = String(backendVersion ?? 'unknown');
    if (window.sessionStorage.getItem(PARAMS_RELOAD_KEY) === mark) return 'reloaded';
    window.sessionStorage.setItem(PARAMS_RELOAD_KEY, mark);
    return 'reload';
  } catch { return 'unmarked'; }
}

function clearParamsReloadMark(): void {
  try { window.sessionStorage.removeItem(PARAMS_RELOAD_KEY); } catch { /* Nothing to clear. */ }
}

/** Whether this tab already reloaded for `backendVersion` (reloadOnceFor
 * without marking it): 'reload' when it hasn't. */
function reloadDueFor(backendVersion: number | null): 'reload' | 'reloaded' | 'unmarked' {
  try {
    return window.sessionStorage.getItem(PARAMS_RELOAD_KEY) === String(backendVersion ?? 'unknown') ? 'reloaded' : 'reload';
  } catch { return 'unmarked'; }
}

export function rememberCopyForUpdate(copy: FiledCopy): boolean {
  try {
    // Only what the reload needs (the copy's own fields, not lastRecoveredCopy's sourceName).
    window.sessionStorage.setItem(RECOVERED_FOR_UPDATE_KEY, JSON.stringify({ id: copy.id, name: copy.name,
      ...(copy.dropped ? { dropped: copy.dropped } : {}) }));
    return true;
  } catch { return false; }
}


/** The design line beside [Reload Nebula] and in the notice
 * after the reload, with its subject (PR #199): "Nebula couldn’t
 * save your changes because it was updated. Reload Nebula and they’ll open
 * in a recovered copy of “Shot 7”." The stop keeps a whole project's edits,
 * so the builder's form drops the scene's name. */
const RELOAD_FOR_UPDATE_START = 'Nebula couldn’t save your changes because it was updated. Reload Nebula and they’ll open in';

export function reloadForUpdateLine(project: string): string {
  return `${RELOAD_FOR_UPDATE_START} a recovered copy of “${project}”.`;
}

/** The same line when the project the copy was made from isn't known
 * (design, PR #199: say only what's true): it names the copy, which
 * the reload opens. The builder's form of the design line. */
export function reloadForUpdateIntoLine(copy: string): string {
  return `${RELOAD_FOR_UPDATE_START} “${copy}”.`;
}

/** PR #199 (design): when the copy's name can't be given (it left the
 * list before the reload), the line ends there. */
export const RELOAD_FOR_UPDATE_UNNAMED = `${RELOAD_FOR_UPDATE_START} a recovered copy.`;

function reloadLineFor(copy: { name: string; sourceName?: string }, listed: boolean): string {
  if (copy.sourceName) return reloadForUpdateLine(copy.sourceName);
  return listed ? reloadForUpdateIntoLine(copy.name) : RELOAD_FOR_UPDATE_UNNAMED;
}

function showReloadLine(copy: { id: string; name: string; sourceName?: string }, version: number | null): void {
  // Nebula filed it under this name just now (its answer came first); the
  // listing may not have it yet, so only a later listing can say it left.
  const line = reloadLineFor(copy, true);
  core.reloadLineCopy?.stop();
  useProjectStore.setState({ error: line, errorRetry: { action: 'reloadForUpdate', version } });
  // Watched only while it shows (no import-time subscription).
  core.reloadLineCopy = { id: copy.id, name: copy.name, ...(copy.sourceName ? { sourceName: copy.sourceName } : {}), line,
    stop: useProjectStore.subscribe(followReloadLineCopy) };
}

/** The listing moved on: keep the reload line true (a rename, or the copy gone). */
function followReloadLineCopy(state: ProjectState, previous: ProjectState): void {
  if (!core.reloadLineCopy) return;
  if (state.error !== core.reloadLineCopy.line) { core.reloadLineCopy.stop(); core.reloadLineCopy = null; return; }
  if (state.projects === previous.projects) return;
  // Gone only from a listing that had it before: one that never had it yet
  // (read before the recovery landed) says nothing of it.
  const listed = state.projects.find((project) => project.id === core.reloadLineCopy!.id)
    ?? (previous.projects.some((project) => project.id === core.reloadLineCopy!.id) ? undefined : core.reloadLineCopy);
  const copy = listed ? { ...core.reloadLineCopy, name: listed.name } : core.reloadLineCopy;
  const line = reloadLineFor(copy, Boolean(listed));
  if (line === core.reloadLineCopy.line) return;
  core.reloadLineCopy = { ...copy, line };
  useProjectStore.setState({ error: line });
}

/** The kept update line for `backendVersion`: whether the tab can reload by itself. */
export function keptUpdateLine(backendVersion: number | null): string {
  const newer = backendVersion === null || backendVersion > GRAPH_PARAMS_VERSION;
  return newer && reloadDueFor(backendVersion) === 'reload' ? KEPT_UPDATE_LINE : KEPT_UPDATE_RELOAD_LINE;
}


/** The backend runs another params version than this bundle (graphSync, the
 * project listing or a 409 params_outdated said so). The tab's values may be
 * from before a one-time upgrade, and the backend refuses its saves and runs,
 * so: stop saving, save unsaved work once as a recovered copy (from the
 * version this canvas was loaded at), then reload to get the bundle that
 * matches. Never applies a project in this bundle: only a reload brings the
 * new definitions and upgrade rules. */
export function handleParamsVersionChange(backendVersion: number | null): Promise<void> {
  // PR #199 (design): a reload would drop a kept canvas (its edits are only
  // in this tab), so it waits for [Save as a project] or [Discard edits];
  // the next listing or sync after that handles the update.
  if (isCanvasKept()) {
    core.keptUpdate = { version: backendVersion };
    useProjectStore.setState({ error: keptUpdateLine(backendVersion), errorRetry: null });
    return Promise.resolve();
  }
  if (core.paramsVersionChange) return core.paramsVersionChange;
  const handling = ++core.paramsHandling;
  const superseded = () => handling !== core.paramsHandling;
  core.paramsVersionChange = (async () => {
    // A refused Run isn't unsaved work. A backend that reported a version (or
    // refused with params_outdated: null) has the gate and refuses every start
    // from this bundle, so starts still waiting for an answer are left out
    // too; version 0 has no gate, so those may really run.
    if (!core.pendingRecovery) preserveWorkspaceConflict(PARAMS_UPDATED, runsThatNeverStarted(backendVersion !== 0));
    let recovered: boolean;
    try {
      recovered = await recoverPendingWork();
    } catch (error) {
      if (superseded()) return;
      core.paramsVersionChange = null;
      // Refused for good: the held edits' screen says it (holdRefusedEdits).
      if (error instanceof EditsRefused) return;
      // Design: refused only because this tab isn't connected as the person. The verb fits
      // what this screen was doing: saving the unsaved edits as a recovered copy.
      if (showNotConnectedLoad(error, 'save your unsaved edits')) return;
      // Try again sends the same recovered copy again (initialize does it first).
      // The update is why this screen is up at all, so it leads; then the failure, in the because form.
      const line = sentences(`Nebula was updated while this ${TAB} was open.`,
        becauseThen('Couldn’t save your edits as a project.', error, 'Try again before you reload, or they’ll be lost.'));
      useProjectStore.setState({ error: line, errorDetails: detailsFor(line, error), errorRetry: { action: 'load' } });
      return;
    }
    if (superseded()) return;
    const kept = recovered ? ' Your unsaved edits were saved as a recovered project.' : ' Your saved work is kept.';
    useProjectStore.setState({ dirty: false });
    const newer = backendVersion === null || backendVersion > GRAPH_PARAMS_VERSION;
    // Design: with edits kept in a recovered copy, Nebula never
    // reloads by itself; the design line and [Reload Nebula] wait for the person,
    // and the reload opens the copy (openCopyAfterUpdate). The copy is
    // remembered first, so a reload that comes anyway still opens it.
    const copy = recovered ? core.lastRecoveredCopy : null;
    if (copy && newer && !core.editsDownloaded && reloadDueFor(backendVersion) === 'reload' && rememberCopyForUpdate(copy)) {
      // The project the copy was made from, as the recovery recorded it; when
      // that isn't known, the line names the copy itself, which the reload
      // opens (design: a line that can be false is replaced).
      showReloadLine(copy, backendVersion);
      return;
    }
    const marked = newer ? reloadOnceFor(backendVersion) : null;
    // After a download the tab asks for the reload it would make (the
    // 'unmarked' line; the mark counts the person's reload): reloading now
    // would take away the design line saying where the file went.
    const reload = marked === 'reload' && core.editsDownloaded ? 'unmarked' : marked;
    if (reload === 'reload') {
      core.reloadingForParams = true;
      useProjectStore.setState({ error: `${PARAMS_UPDATED} Reloading it so it uses the update.${kept}`, errorRetry: null });
      reloadPage();
      return;
    }
    if (reload === 'unmarked') {
      // These lines ask for a reload (or a rebuild, a restart): Try again
      // would only check the versions again and show the same line.
      useProjectStore.setState({ error: `${PARAMS_UPDATED} Reload the ${TAB} to use the update.${kept}`, errorRetry: null });
      return;
    }
    useProjectStore.setState({ errorRetry: null, error: newer
      ? `Nebula was updated, but this ${TAB} still has the frontend from before the update, so it can’t save or run. Rebuild the frontend or restart the dev server, then reload.${kept}`
      : `This ${TAB}’s frontend is newer than the Nebula backend it’s connected to, so it can’t save or run. Restart the backend, then reload.${kept}` });
  })();
  return core.paramsVersionChange;
}


/** `retry` is what Try again redoes when this fails before an answer could
 * have changed anything: the same open or create. */
/** True once the project is open; `then` (a create's) waits with the held
 * edits when saving is paused with unsaved edits. */
/** Whether the person's open of the project already loaded should go to
 * Nebula: the canvas holds a node by a tab-local id (Duplicate, Paste), and
 * nothing holds the canvas in this tab (kept). STOPGAP with the lines it
 * makes true: the bulk-create PR gives such nodes their ids at once. */
export function reopenGivesIds(id: string): boolean {
  return getProjectContext()?.id === id && !isCanvasKept()
    && useGraphStore.getState().nodes.some((node) => isTabLocalNode(node.id));
}

export function reopenHold(id: string, afterPress = false): ReopenHold | null {
  if (!reopenGivesIds(id)) return null;
  const graph = useGraphStore.getState();
  const verdict = verdictStillTrue(useProjectStore.getState().openHold, graph);
  // `bootstrap` locks nothing before the press (design):
  // the press retries saving the safeguards and usually goes, so it is sent,
  // and the line shows only on its 409 (`afterPress`), and while it shows.
  if (verdict && (verdict.state !== 'bootstrap' || afterPress)) { holdArrived(); return verdict; }
  if (graph.uncertainWorldLabsRunId !== null) { holdArrived(); return { state: 'uncertain' }; }
  if (graph.providerStartAmbiguities.length > 0) {
    // One this tab lists and Nebula's verdict doesn't name (not read yet, or
    // another tab's press cleared it): this tab won't switch until its own
    // notice's press either (canSwitchProject). Whose run it is isn't known
    // here, so the line names no project.
    holdArrived();
    return { state: 'ambiguity', nodeId: null, nodeName: null, projectId: null, projectName: null,
      count: graph.providerStartAmbiguities.length, fields: [] };
  }
  if (graph.canSwitchProject({ exceptSaves: true })) return null;
  holdArrived();
  return { state: 'tabRun' };
}

/** The verdict, unless this tab has just seen what it named end (it was
 * read while this tab held the ambiguity, recovery ID or run, and now
 * holds none): the line goes at once, and the next read confirms it. Only
 * ever ends a hold, never makes one. */
function verdictStillTrue(verdict: OpenHold | null, graph: ReturnType<typeof useGraphStore.getState>): OpenHold | null {
  if (!verdict || !core.openHoldBasis) return verdict;
  if (verdict.state === 'ambiguity' && core.openHoldBasis.ambiguities > 0 && graph.providerStartAmbiguities.length === 0) return null;
  if (verdict.state === 'recovery' && core.openHoldBasis.recoveries > 0 && graph.providerRecoveries.length === 0) return null;
  if ((verdict.state === 'run' || verdict.state === 'active') && core.openHoldBasis.executing && !graph.isExecuting) return null;
  return verdict;
}

let loadingHoldLines: Promise<void> | null = null;

export function loadReopenHoldLines(): Promise<void> {
  loadingHoldLines ??= import('../lib/reopenHoldLines').then((module) => {
    core.holdLines = module;
    // The Projects card reads its line through the store's subscription: a
    // change wakes it now that the lines are here.
    useProjectStore.setState({});
  }, (error: unknown) => { loadingHoldLines = null; throw error; });
  return loadingHoldLines;
}

/** A hold arrived (a verdict, or this tab's own): start loading the lines. */
export function holdArrived(): void { if (!core.holdLines) loadReopenHoldLines().catch(() => {}); }

export function holdBasisNow() {
  const graph = useGraphStore.getState();
  return { ambiguities: graph.providerStartAmbiguities.length, recoveries: graph.providerRecoveries.length,
    executing: graph.isExecuting };
}

/** Takes a verdict a listing carried (listingNotices). */
function noteListedOpenHold(raw: unknown): OpenHold | null {
  core.openHoldSeq += 1;
  core.openHoldBasis = holdBasisNow();
  const verdict = readOpenHold(raw);
  if (verdict) holdArrived();
  return verdict;
}

/** Nodes this tab deleted that Nebula kept, because another window saved
 * them last (`deletesKept` on the handoff's answer): they stay on this
 * canvas, named by their card titles. */
export function deletesKeptLine(names: string[]): string {
  const them = names.length === 1 ? 'it' : 'them';
  // Design: what the person can check ("changed it"), and "gone", not "remove".
  return `Nebula kept ${nodeNameList(names)} because another ${TAB} changed ${them}. `
    + `Delete ${them} again if you still want ${them} gone.`;
}

function sayDeletesKept(ids: string[]): void {
  const graph = useGraphStore.getState();
  const names = ids.map((id) => graph.nodes.find((node) => node.id === id)).filter((node) => node !== undefined)
    .map((node) => nodeCardTitle(node));
  if (names.length > 0) graph.notify(deletesKeptLine(names), 'info');
}


/** The person closed the line's callout. */
export function dismissHeldReopenLine(): void {
  if (core.shownReopen && core.shownReopen.place !== 'stop') {
    const shown = core.shownReopen;
    core.shownReopen = null;
    shown.stop();
  }
  useProjectStore.setState({ heldReopenLine: null });
}


/** The listing's restore notice, unless the person closed it here already
 * (the backend lists it until its dismiss lands). The first time this tab
 * sees a restore, the Agent log gets its source and the damaged file's path
 * (source "system"), which the notice leaves out. */
function restoreFrom(list: ProjectList): CatalogRestore | null {
  const restore = list.catalogRestore;
  if (!restore || typeof restore.id !== 'string' || dismissedRestores.has(restore.id)) return null;
  if (!loggedRestores.has(restore.id) && typeof window !== 'undefined') {
    loggedRestores.add(restore.id);
    withRestoreCopy((copy) => window.dispatchEvent(new CustomEvent('nebula:agent-log-entry',
      { detail: { source: 'system', message: copy.catalogRestoreLogLine(restore) } })));
  }
  return restore;
}


/** Saved canvases this tab showed the design toast for. */
const toastedCanvases = new Set<string>();


export function listingNotices(list: ProjectList): ListingNotices {
  const waiting = list.canvasNotFiled;
  const saved = list.canvasSaved;
  const unreadable = list.canvasHeldUnreadable;
  const notices: ListingNotices = {
    catalogRestore: restoreFrom(list),
    // Nebula's verdict on a reopen, when the listing carries one.
    ...('openHold' in list ? { openHold: noteListedOpenHold(list.openHold) } : {}),
    ...(typeof list.projectLimit === 'number' && Number.isFinite(list.projectLimit) && list.projectLimit > 0
      ? { projectLimit: list.projectLimit } : {}),
    canvasNotFiled: waiting && (waiting.reason === 'projects' || waiting.reason === 'storage')
      ? { reason: waiting.reason, projectLimit: waiting.projectLimit,
        ...(Array.isArray(waiting.canvases) ? { canvases: waiting.canvases.map((canvas) => ({
          name: typeof canvas?.name === 'string' ? canvas.name : null,
          ...(canvas?.agentCopy && typeof canvas.agentCopy === 'object'
            ? { agentCopy: { agent: typeof canvas.agentCopy.agent === 'string' ? canvas.agentCopy.agent : null } } : {}),
          // Each line's own count (design: past the limit too).
          ...(typeof canvas?.deletes === 'number' && canvas.deletes > 0 ? { deletes: canvas.deletes } : {}) })) } : {}),
        ...(typeof waiting.deletes === 'number' && waiting.deletes > 0 ? { deletes: waiting.deletes } : {}) }
      : null,
    canvasHeldUnreadable: unreadable && typeof unreadable === 'object'
      && !(typeof unreadable.at === 'string' && dismissedHeldNotes.has(unreadable.at))
      ? { count: typeof unreadable.count === 'number' ? unreadable.count : null,
        ...(typeof unreadable.at === 'string' ? { at: unreadable.at } : {}) } : null,
  };
  if (saved && typeof saved.id === 'string' && !toastedCanvases.has(saved.id)) {
    toastedCanvases.add(saved.id);
    const all = Array.isArray(saved.filed) && saved.filed.length > 0
      ? saved.filed.filter((row) => typeof row?.id === 'string' && typeof row?.name === 'string')
      : [{ id: saved.id, name: saved.name, ...(saved.overSaveLimit === true ? { overSaveLimit: true } : {}),
        ...(saved.agentCopy ? { agentCopy: saved.agentCopy } : {}) }];
    // Design: the saved line shows once. A
    // filing the restore notice says (its canvas lines, on screen now) gets
    // no toast; the toast is for a filing the notice doesn't say. A canvas
    // is named once (design).
    const restore = notices.catalogRestore;
    const said = new Set([restore?.recoveredCanvas?.id, ...(restore?.alsoFiled ?? []).map((row) => row?.id),
      ...(restore?.agentCopies ?? []).map((row) => row?.id)]
      .filter((id): id is string => typeof id === 'string'));
    const seen = new Set<string>();
    const filed = all.filter((row) => !said.has(row.id) && !seen.has(row.id) && (seen.add(row.id), true))
      .map((row) => ({ id: row.id, name: row.name, ...(row.overSaveLimit === true ? { overSaveLimit: true } : {}),
        ...(typeof row.filedAt === 'string' ? { filedAt: row.filedAt } : {}),
        ...(row.agentCopy && typeof row.agentCopy === 'object'
          ? { agentCopy: { agent: typeof row.agentCopy.agent === 'string' ? row.agentCopy.agent : null } } : {}) }));
    if (filed.length > 0) {
      const last = filed[filed.length - 1];
      notices.canvasSaved = { id: last.id, name: last.name, ...(last.overSaveLimit ? { overSaveLimit: true } : {}),
        ...(last.agentCopy ? { agentCopy: last.agentCopy } : {}),
        ...(saved.another === true ? { another: true } : {}), ...(filed.length > 1 ? { filed } : {}) };
    }
  }
  return notices;
}


/** List the saved projects again, keeping whatever this tab has open. One
 * request at a time; changes that land meanwhile get one more. A tab with no
 * project open also takes the new workspace revision, so its next create or
 * open isn't refused as stale. */
export function relistProjects(): Promise<void> {
  if (listing) { listAgain = true; return listing; }
  clearTimeout(core.relistTimer);
  listing = (async () => {
    try {
      do {
        listAgain = false;
        const generation = ++core.listingGeneration;
        const list = await api.listProjects();
        // The graphSync's own check handles a backend on another params version.
        if (generation !== core.listingGeneration || backendParamsVersion(list.paramsVersion) !== GRAPH_PARAMS_VERSION) continue;
        useProjectStore.setState((state) => {
          // The open project's card as listed now (a rename made elsewhere).
          const open = state.activeProject ? list.projects.find((project) => project.id === state.activeProject?.id) : undefined;
          return {
            projects: list.projects, trash: list.trash ?? [], ...listingNotices(list),
            ...(open ? { activeProject: open } : {}),
            // A kept canvas (its project is gone from the list) files and frees nothing
            // by itself: its Delete in the chooser (design) needs the revision as listed now.
            ...(state.keptEdits || (!state.activeProject && !getProjectContext()) ? { workspaceRevision: list.workspaceRevision } : {}),
            ...(state.switchNotice ? { switchNotice: wayBackIn(state.switchNotice, list.projects) } : {}),
          };
        });
      } while (listAgain);
      core.relistFailures = 0;
    } catch {
      core.listingStale = true;
      if (core.relistFailures < 5 && useProjectStore.getState().screen === 'home') core.relistTimer = setTimeout(relistIfStale, 1000 * 2 ** core.relistFailures++);
    } finally { listing = null; }
  })();
  return listing;
}


function wayBackIn(notice: ProjectSwitchNotice, projects: ProjectSummary[]): ProjectSwitchNotice {
  if (!notice.previousProjectId) return notice;
  const previous = projects.find((project) => project.id === notice.previousProjectId);
  // The same notice when nothing changed: a new one restarts the toast's timer.
  if (previous?.name === notice.previousProjectName) return notice;
  return previous ? { ...notice, previousProjectName: previous.name }
    : { ...notice, previousProjectId: null, previousProjectName: null };
}


/** Let go of the loaded project: no context, an empty canvas, no Create
 * draft. Its saved copy is untouched; opening it again loads that. */
export function releaseLoadedProject(): void {
  const sessionId = useUIStore.getState().createSessionId;
  core.applying = true;
  try {
    setProjectContext(null);
    useGraphStore.getState().loadProjectGraph([], [], []);
    useUIStore.getState().resetPanelsForFreshCanvas();
    core.projectViewport = null;
    useUIStore.setState({ createSessionId: null, canvasViewport: null });
  } finally { core.applying = false; }
  core.lastSaved = '';
  core.savedHistory = [];
  if (sessionId) useCreateDraftStore.setState((drafts) => {
    const { [sessionId]: _removed, ...rest } = drafts.drafts;
    void _removed;
    return { drafts: rest };
  });
  useProjectStore.setState({ activeProject: null, dirty: false, saveStatus: 'saved' });
  clearSavePause();
}

export async function loadWorkspace(): Promise<void> {
  core.backendParamsCurrent = false;
  const set = useProjectStore.setState;
  // Whatever it loads, the tab didn't get there by the person's own open.
  setPersonOpened(null);
  const generation = ++core.listingGeneration;
  const list = await api.listProjects();
  // A listing without a version is from a backend older than the gate (0).
  const backendVersion = backendParamsVersion(list.paramsVersion);
  if (backendVersion !== GRAPH_PARAMS_VERSION) {
    await handleParamsVersionChange(backendVersion);
    return;
  }
  clearParamsReloadMark();
  core.backendParamsCurrent = true;
  if (generation === core.listingGeneration) set({ projects: list.projects, trash: list.trash ?? [], ...listingNotices(list) });
  set({ workspaceRevision: list.workspaceRevision });
  if (list.activeProjectId) {
    // Restoring into a canvas: its card chunks load beside the project's own fetch (lib/cardHold.ts).
    preloadCardChunks();
    let project = await api.getProject(list.activeProjectId);
    // Adopt browser-only legacy run records exactly once during migration.
    // The backend's recovered graph is the authority for canvas contents.
    if (list.migratedProjectId === project.id) {
      const legacyHistory = loadRunHistory(window.localStorage);
      const sessionId = useUIStore.getState().createSessionId;
      project = await api.saveProject(project.id, {
        ...project.snapshot,
        runHistory: project.snapshot.runHistory.length ? project.snapshot.runHistory : legacyHistory,
        createSessionId: sessionId,
        createDraft: sessionId ? useCreateDraftStore.getState().drafts[sessionId] ?? null : null,
      }, list.workspaceRevision);
      // The project document is now durable; retire the global key so
      // reload cannot recreate an obsolete pre-project running owner.
      clearPersistedRunHistory(window.localStorage);
    }
    const graph = await fetchCLIGraph();
    if (graph.workspaceRevision && graph.workspaceRevision !== list.workspaceRevision) {
      // Try again sits beside the line and reloads the projects (WRAP).
      throw new FailureNotice(LOAD_HEADING, 'The active project changed while loading.');
    }
    applyProject(project, list.workspaceRevision, true, undefined, graph.canvasRevision);
    useGraphStore.getState().hydrateProviderRecoveries(graph.providerRecoveries ?? []);
    useGraphStore.getState().hydrateProviderStartAmbiguities(graph.providerStartAmbiguities ?? []);
    if (graph.executionStatuses) useGraphStore.getState().hydrateExecutionStatuses(graph.executionStatuses);
    // The graphSync a socket gets on connect arrives before this tab has a
    // project, so it's dropped; without this an agent's arrange made while
    // no canvas was open would wait for the next unrelated sync.
    useArrangeStore.getState().setPending(graph.arrange);
    void useGraphStore.getState().reconcilePersistedWorldLabsRun();
  } else {
    setProjectContext(null);
    // Forget the project a conflict left loaded, so Open of it goes
    // through the backend and applyProject instead of open()'s shortcut
    // to a canvas with no project context.
    set({ initialized: true, activeProject: null });
  }
}


/** The held edits' screen came up because an agent's switch left the project
 * (followProjectSwitch): the design line above it names the agent and the project
 * it opens (2026-10-24). A switch with no agent's name (a script) adds
 * nothing, and neither does one that found the screen already up for another
 * cause (the copy it held then is still the one on screen). */
function noteAgentOpening(notice: ProjectSwitch, alreadyHeld: boolean): void {
  const agent = notice.actor?.kind === 'agent' && typeof notice.actor.name === 'string' ? notice.actor.name : null;
  const held = useProjectStore.getState().unsavedEdits;
  if (!agent || !held || alreadyHeld) return;
  useProjectStore.setState({ unsavedEdits: { ...held, agentOpening: { agent, projectName: notice.projectName } } });
}


/** True when a graphSync's projectSwitch is the switch away from the project
 * this tab holds: an agent (or script) opened or made a project. */
function switchedAwayFrom(notice: ProjectSwitch | undefined, context: { id: string; revision: string }): notice is ProjectSwitch {
  return Boolean(notice && typeof notice.projectId === 'string' && typeof notice.projectName === 'string'
    && notice.previousRevision === context.revision && notice.previousProjectId === context.id);
}


function isSwitchNotice(notice: ProjectSwitch | undefined): notice is ProjectSwitch {
  return Boolean(notice && typeof notice.projectId === 'string' && typeof notice.projectName === 'string');
}


const agentNameOf = (notice: ProjectSwitch) =>
  (notice.actor?.kind === 'agent' && typeof notice.actor.name === 'string' ? notice.actor.name : null);


/** Whether the project's saved copy already holds everything in `held`, a
 * snapshot whose save into it was refused (an agent
 * opened that project again, so its handoff ended). Every node with the same
 * kind, place, name and settings (a key only the saved copy has is the
 * backend's own), every wire, every run record and the Create draft; the
 * view isn't work. Anything missing means work only this tab has. */
function savedCopyHolds(saved: ProjectSnapshot, held: ProjectSnapshot): boolean {
  const copy = canonicalBackendAssetUrls(saved);
  const nodes = new Map(copy.nodes.map((node) => [node.id, node]));
  for (const node of held.nodes) {
    const other = nodes.get(node.id);
    if (!other || other.type !== node.type || other.data.definitionId !== node.data.definitionId
      || other.data.label !== node.data.label || !sameValue(other.position, node.position)) return false;
    const params = (other.data.params ?? {}) as Record<string, unknown>;
    for (const [key, value] of Object.entries(node.data.params ?? {})) {
      if (!sameValue(params[key], value)) return false;
    }
  }
  const wire = (edge: ProjectSnapshot['edges'][number]) =>
    `${edge.source}:${edge.sourceHandle ?? ''}->${edge.target}:${edge.targetHandle ?? ''}`;
  const wires = new Set(copy.edges.map(wire));
  if (held.edges.some((edge) => !wires.has(wire(edge)))) return false;
  const runs = new Map((copy.runHistory ?? []).map((record) => [record.id, record]));
  if ((held.runHistory ?? []).some((record) => !sameValue(runs.get(record.id), record))) return false;
  return !held.createDraft || sameValue(copy.createDraft, held.createDraft);
}


/** Whether nothing in `held` would be lost by dropping it: the project's
 * saved copy already holds it, or, when that copy can't be read (an agent
 * deleted the project while Nebula was offline), what this tab
 * last saved or loaded for that project does. The view isn't work either
 * way, so a pan alone never makes a recovered copy. */
async function projectAlreadyHolds(projectId: string, held: ProjectSnapshot, lastSavedThere: string): Promise<boolean> {
  try {
    return savedCopyHolds((await api.getProject(projectId)).snapshot, held);
  } catch {
    let saved: ProjectSnapshot | null = null;
    try { saved = lastSavedThere ? JSON.parse(lastSavedThere) as ProjectSnapshot : null; } catch { saved = null; }
    return saved ? savedCopyHolds(saved, held) : false;
  }
}


/** Follow an agent's project switch instead of stopping the tab as if
 * another window took over. `snapshot` was captured before the graph
 * store replaced the canvas; if it has changes the backend never saw (a pan,
 * a run record, a node only this tab has), they go into the project that was
 * open (the backend's handoff, open until the next switch), or into a
 * recovered copy if that fails. `context` is null for a tab on Projects with
 * no project open: nothing to save.
 * Then the tab loads what's open now, shows its canvas (from Projects too:
 * new_project and open_project say the person's canvas follows), and says
 * who switched it. */
/** A sync's `renumbered` ({old: new}: the ids an open gave tab-local
 * nodes), cleaned; {} when it has none. */
function renumberedOf(event: unknown): Record<string, string> {
  const raw = (event as { renumbered?: unknown } | null)?.renumbered;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[0] !== entry[1]));
}


/** The snapshot with renumbered nodes under their new ids, the
 * connections' ends and the run history with them, as Nebula's own `_apply_node_renumbering` moves
 * them: a run record names a node by id anywhere in it (its target, its snapshot, the
 * keys of its outputs), and a tab-local id is a uuid nothing else equals. */
export function remapSnapshotIds(snapshot: ProjectSnapshot, renumbered: Record<string, string>): ProjectSnapshot {
  if (Object.keys(renumbered).length === 0) return snapshot;
  const to = (id: string) => renumbered[id] ?? id;
  const moved = (value: unknown): unknown => {
    if (typeof value === 'string') return to(value);
    if (Array.isArray(value)) return value.map(moved);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [to(key), moved(item)]));
    }
    return value;
  };
  return {
    ...snapshot,
    nodes: snapshot.nodes.map((node) => (renumbered[node.id] ? { ...node, id: to(node.id) } : node)),
    edges: snapshot.edges.map((edge) => (renumbered[edge.source] || renumbered[edge.target]
      ? { ...edge, source: to(edge.source), target: to(edge.target) } : edge)),
    ...(Array.isArray(snapshot.runHistory) ? { runHistory: moved(snapshot.runHistory) as ProjectSnapshot['runHistory'] } : {}),
  };
}


/** Design: following the commit of the person's own open that timed out (OpenInDoubt). 'open':
 * nothing newer since, so it lands as the open would have (the canvas shows, the timed-out line
 * goes). 'quiet': a newer open or create didn't land, so the tab only keeps in step with the
 * server, and the newer action's line stays. */
interface OwnOpenFollow { mode: 'open' | 'quiet'; name: string }

async function followProjectSwitch(notice: ProjectSwitch, context: { id: string; revision: string } | null,
  snapshot: ProjectSnapshot | null, unsaved: boolean, cutOff: CutOffSave[] = [], pending?: HandoffPending,
  renumbered: Record<string, string> = {}, own?: OwnOpenFollow): Promise<void> {
  // Read-only from the moment the tab sees the switch until
  // the new canvas is loaded (the caller set it before the snapshot).
  // A reopen of the project this window holds that no agent made (the
  // person's in another window, or Nebula's own): the window follows the
  // ids and the revision but keeps where it is and what it shows, its view
  // mode (the Commons, Create, Cinema), panels, selection and view (design). Only an agent's switch
  // or an open of another project resets them.
  const sameProject = context !== null && notice.projectId === context.id;
  const keep = sameProject && quietSwitch(notice)
    ? { renumbered, selected: useGraphStore.getState().nodes.filter((node) => node.selected).map((node) => node.id),
      inspected: useUIStore.getState().selectedNodeId, studio: keptStudioNow() }
    : null;
  startFollowing(notice);
  // Where an agent's switch takes the tab is never a screen the person
  // opened (PR #199): its `viewing` is null.
  setPersonOpened(null);
  // No graph write goes out from here until the new
  // canvas is loaded (the caller has already stopped them when it captured
  // the snapshot; a tab with no project open stops them here).
  if (!context) useGraphStore.getState().beginAgentSwitch();
  cancelPendingSaves();
  // Nothing else may save under the old project from here on.
  setProjectContext(null);
  const agent = notice.actor?.kind === 'agent' && typeof notice.actor.name === 'string' ? notice.actor.name : null;
  let handoffFailed = false;
  let followed = false;
  // The held edits' screen already up (the person's own switch, say) keeps
  // its cause: this switch adds no agent line to it.
  const alreadyHeld = Boolean(useProjectStore.getState().unsavedEdits);
  useProjectStore.setState(own?.mode === 'quiet' ? { busy: true } : { busy: true, error: null, errorRetry: null });
  // The newer action's line, put back after the load (which clears the line).
  const { error: keptError, errorDetails: keptDetails, errorRetry: keptRetry } = useProjectStore.getState();
  const following = { notices: [notice] };
  core.followingSwitch = following;
  const latest = () => following.notices[following.notices.length - 1];
  // What this tab last saved or loaded for the project it is leaving.
  const lastSavedThere = core.lastSaved;
  const history = useGraphStore.getState().runHistory;
  let keptCopy = false;
  let savingCopy = false;
  let copy: { id: string; name: string } | null = null;
  let deletesKept: string[] = [];
  let deletesHeld: string[] = [];
  try {
    await core.saveQueue.catch(() => {});
    // Offline (PR #114): the switch is followed
    // once Nebula answers again, as an online switch is. Nothing is sent
    // meanwhile, nothing fails, and no recovered copy is made for a write
    // that wasn't sent.
    await waitUntilOnline();
    // Edits over the save limit can't go into the project they came
    // from, nor into a recovered copy: held for the person's choice, unsent.
    if (unsaved && context && snapshot && projectSizeBytes(snapshot) + core.sizeOffset > PROJECT_SAVE_LIMIT_BYTES) {
      // The backend's switch already kept its live canvas in the project left.
      holdOverLimitEdits(context.id, snapshot, true);
      noteAgentOpening(latest(), alreadyHeld);
      return;
    }
    if (unsaved && context && snapshot) {
      try {
        // The handoff: by the project's id, never the live canvas (Nebula
        // has already switched it), so no canvas header and no fence. Still
        // addressed to the project it came from (the backend keeps a handoff
        // for each project an agent's switches left).
        const saved = await whenSent(() => saveSnapshot(context, snapshot, history, pending));
        // The deletes Nebula kept (another window saved those nodes last).
        deletesKept = Array.isArray(saved?.deletesKept) ? saved.deletesKept : [];
        // The deletes a guard refused, each with its line.
        deletesHeld = Array.isArray(saved?.deletesHeld) ? saved.deletesHeld : [];
      } catch {
        // Refused (that project was opened again since, say): a copy only
        // when its saved copy lacks something this tab holds (PR #114), or a write
        // was cut off (a delete still out isn't in the snapshot as something held
        // after the merge); then the design line says the handoff failed.
        if (cutOff.length > 0 || !(await projectAlreadyHolds(context.id, snapshot, lastSavedThere))) {
          handoffFailed = true;
          core.pendingRecovery = pendingRecoveryOf(context.id, snapshot);
          core.lastRecoveredCopy = null;
          savingCopy = true;
          await whenSent(() => recoverPendingWork());
          savingCopy = false;
          keptCopy = true;
          copy = core.lastRecoveredCopy;
        }
      }
    }
    core.lastSaved = '';
    // Reads go while offline; one that found no answer waits for Nebula.
    core.keepWindowView = keep;
    try { await whenSent(() => loadWorkspace(), { waitOnNoAnswer: true }); } finally { core.keepWindowView = null; }
    if (keep && getProjectContext()) adoptRenumberedSelection(keep.renumbered, keep.selected, keep.inspected);
    if (own?.mode === 'quiet' && keptError && !useProjectStore.getState().error) {
      useProjectStore.setState({ error: keptError, errorDetails: keptDetails, errorRetry: keptRetry });
    }
    // Design: the line only when the handoff failed, naming who switched.
    followed = true;
    const show = handoffFailed && typeof notice.previousProjectName === 'string';
    useGraphStore.getState().finishCanvasReplacement({ kind: 'agent', agent, project: notice.previousProjectName ?? '',
      // An agent's switch, named or not ("an agent"); only a switch Nebula
      // or the person made says the design no-agent form.
      cutOff, show, copy, byAgent: notice.actor?.kind !== 'person' && notice.actor?.kind !== 'system' });
    // Design: "as one line, not two": when the canvas
    // line names the copy, the toast says only who opened what.
    if (show && copy && cutOff.length > 0) keptCopy = false;
    // Loaded unless the backend is on another params version (that reloads).
    // A window on Projects isn't showing that canvas: the person's reopen in
    // another window leaves it there, its project state followed (design). One on the canvas
    // follows onto the canvas. Where the
    // window is now, not where it was when the follow began (one that left Projects meanwhile isn't
    // put back).
    const onProjects = useProjectStore.getState().screen === 'home';
    // Design: the person's own open that landed late shows its canvas, as its answer would have.
    const ownOpened = own?.mode === 'open' && useProjectStore.getState().activeProject?.id === notice.projectId;
    if (getProjectContext()) useProjectStore.setState({ screen: !ownOpened && onProjects && byPerson(latest()) ? 'home' : 'workspace' });
    if (ownOpened && getProjectContext()) {
      core.personOpenedId = notice.projectId;
      core.personInputSaidFor = null;
      focusCanvasSoon();
    }
    // A delete this tab said that Nebula kept is never silent: the node is back on the canvas, and
    // the line says why.
    if (deletesKept.length > 0 && getProjectContext()) sayDeletesKept(deletesKept);
    if (deletesHeld.length > 0 && getProjectContext()) {
      // Never silent: "Couldn’t delete “X”. It has a saved World Labs …", as
      // the canvas says a refused delete.
      useGraphStore.getState().notify(deleteRefusalText(deletesHeld.length === 1 ? "Couldn’t delete the node."
        : `Couldn’t delete ${groupedCount(deletesHeld.length)} nodes.`, deletesHeld.length, deletesHeld), 'info');
    }
    // The toast names the project the tab landed on, from the newest switch to it; the way back is
    // the project this tab was showing. An agent that reopened that project reloaded it from
    // what was saved: there's no other project to go back to.
    const loaded = useProjectStore.getState().activeProject;
    const landed = [...following.notices].reverse().find((item) => item.projectId === loaded?.id) ?? latest();
    const left = notice.previousProjectId;
    const reopened = (loaded?.id ?? landed.projectId) === left;
    // The project loaded, and the last agent
    // that switched (a second agent's switch during the follow is the one
    // that landed). The way back only to a project the listing
    // loadWorkspace just read still has (PR #198): offline, an
    // agent's delete of it arrived before this notice existed, so no relist
    // could drop it.
    // Nebula's own reopen (the boot's) says nothing: the person did
    // nothing and nothing changed project. A recovered copy is named by
    // the canvas line (byAgent false above).
    // The person's reopen from another tab says nothing either (design).
    if (quietSwitch(latest())) return;
    useProjectStore.setState((state) => ({ switchNotice: wayBackIn({
      actorName: agentNameOf(latest()), created: landed.created === true && landed.projectId === (loaded?.id ?? landed.projectId),
      projectName: loaded?.name ?? landed.projectName,
      previousProjectId: reopened ? null : left,
      previousProjectName: reopened ? null : notice.previousProjectName, keptCopy,
    }, state.projects) }));
  } catch (error) {
    // Refused for good: the held edits' screen says it (holdRefusedEdits).
    if (error instanceof EditsRefused) { noteAgentOpening(latest(), alreadyHeld); return; }
    // Design: refused only because this tab isn't connected as the person.
    // Design: a refused recovered copy says what it was doing, as the other load screens do.
    if (showNotConnectedLoad(error, savingCopy ? 'save your unsaved edits' : 'switch projects', { screen: 'home', initialized: false, dirty: Boolean(core.pendingRecovery) })) return;
    const newest = latest();
    if (own) {
      // Design: the person's own open that timed out, then landed, and couldn't be followed: its
      // timed-out line again (a newer action's line stays), and Try again loads what is open now.
      const line = own.mode === 'quiet' ? useProjectStore.getState().error ?? openTimedOutLine(own.name) : openTimedOutLine(own.name);
      useProjectStore.setState({ screen: 'home', initialized: false, dirty: Boolean(core.pendingRecovery),
        error: line, errorDetails: detailsFor(line, error),
        errorRetry: own.mode === 'open' ? { action: 'load', reopen: notice.projectId } : { action: 'load' } });
      return;
    }
    // Try again loads what is open now (initialize), as the line says.
    // Nebula's own reopen lands on Projects with the line that ends at the
    // failure and [Open “Delta”] (design, PR #199), in the neutral box;
    // its reason stays in the details.
    const nebula = quietSwitch(newest);
    const line = byPerson(newest) ? personFollowFailedLine(newest.projectName)
      : nebula ? nebulaFollowFailedLine(newest.projectName)
      : followFailedLine(`${newest.actor?.name ?? 'Another app'} opened “${newest.projectName}”, but this ${TAB} couldn’t follow it`, error);
    useProjectStore.setState({ screen: 'home', initialized: false, dirty: Boolean(core.pendingRecovery),
      error: line, errorDetails: detailsFor(line, error),
      errorRetry: nebula ? { action: 'openFollowed', id: newest.projectId, name: newest.projectName } : { action: 'load' } });
  } finally {
    if (!followed) useGraphStore.getState().finishCanvasReplacement(null);
    // Read-only stays on while this follow (and the switches queued behind
    // it while it waited) is the one going (PR #114).
    if (core.followingSwitch === following) {
      core.followingSwitch = null;
      setFollowingSwitch(null);
    }
    useProjectStore.setState({ busy: false });
  }
}


/** Nebula's own reopen this tab couldn't follow (design, PR #199): the line ends at the failure,
 * beside [Open “Delta”]. A failed
 * follow always lands on Projects (the canvas it was following is gone), so
 * no canvas surface shows it and the canvas form ("… Open it from
 * Projects.") has nowhere to go. */
export function nebulaFollowFailedLine(project: string): string {
  return `Nebula opened “${project}”, but this ${TAB} couldn’t follow it.`;
}


/** The person's reopen in another tab this tab couldn't follow: the same
 * box and [Open “Delta”] as Nebula's own, in its active form (design). */
export function personFollowFailedLine(project: string): string {
  return `You reopened “${project}” in another ${TAB}, but this ${TAB} couldn’t follow it.`;
}


/** The canvas is read-only while it follows (lib/canvasFollow.ts). */
function startFollowing(notice: ProjectSwitch): void {
  const agent = notice.actor?.kind === 'agent' && typeof notice.actor.name === 'string' ? notice.actor.name : null;
  setFollowingSwitch({ projectName: notice.projectName, agent, ...(quietSwitch(notice) ? { byNebula: true } : {}) });
}


/** Nebula's own switch: the first sync after a boot that renumbered the
 * open project's tab-local nodes reopens it (PR #199). The tab follows it as it follows an agent's
 * reopen, so its run history, panels and next autosave take the new ids, but no agent is
 * named, no toast says who opened it, and there's no way back. */
const byNebula = (notice: ProjectSwitch) => notice.actor?.kind === 'system';

/** The person's own reopen of the open project from another tab (design): this tab hands off its
 * edits and follows, as for Nebula's own, with no line; the person did it themselves. */
const byPerson = (notice: ProjectSwitch) => notice.actor?.kind === 'person';

/** A switch the tab follows without naming anyone: Nebula's own or the person's. */
const quietSwitch = (notice: ProjectSwitch) => byNebula(notice) || byPerson(notice);


/** `send`, again once Nebula is back whenever the offline gate refused it
 * (it was never sent). With `waitOnNoAnswer`, a request that found no
 * answer while the tab is offline waits too (a read in a real outage). */
async function whenSent<T>(send: () => Promise<T>, options: { waitOnNoAnswer?: boolean } = {}): Promise<T> {
  for (;;) {
    try {
      return await send();
    } catch (error) {
      const unsent = isOfflineRefusal(error) || (options.waitOnNoAnswer && isBackendOffline() && isNoAnswer(error));
      if (!unsent) throw error;
      await waitUntilOnline();
    }
  }
}

/** Design, verbatim: a tab that can't move on by itself after a restore. */
export const RESTORED_LIST_RELOAD = 'Nebula restored its project list. Reload projects to continue.';


function savedUnderNoteOf(raw: unknown): SavedUnderNote | null {
  const note = raw as { id?: unknown; projectId?: unknown; name?: unknown; action?: unknown; agent?: unknown } | null | undefined;
  if (!note || typeof note.id !== 'string' || typeof note.projectId !== 'string') return null;
  const action = note.action === 'clear' || note.action === 'replace' ? note.action : 'change';
  return { id: note.id, projectId: note.projectId, name: typeof note.name === 'string' && note.name ? note.name : projectNameOf(note.projectId),
    action, agent: typeof note.agent === 'string' && note.agent.trim() ? note.agent : null };
}


/** PR #199 (design): the line for a tab whose project an agent's write
 * closed (agentClosedLine), and where it can't go home by itself, with
 * " Reload projects to continue." */
const agentClosedOf = (note: SavedUnderNote) => agentClosedLine(note.agent, note.action, note.name);

function holdFollowWhileTyping(event: GraphSyncEvent): boolean {
  if (core.heldFollow) { core.heldFollow.events.push(event); return true; }
  if (!typingInStudioField()) return false;
  const release = () => {
    // Focus is moving: asked again once it has settled (a blur into another
    // field of the Studio keeps the wait; so does a focusout inside it).
    setTimeout(() => {
      const held = core.heldFollow;
      if (!held || typingInStudioField()) return;
      held.stop();
      core.heldFollow = null;
      // The wait is over: a replay that is still held marks its doubt again, and one that
      // stops short (a kept canvas, a version change) leaves it to the normal expiry.
      for (const doubt of core.opensInDoubt) delete doubt.typing;
      for (const next of held.events) workspaceSync(next);
    }, 0);
  };
  document.addEventListener('focusout', release, true);
  // A field that goes away with its view loses focus without a focusout.
  const stopView = useUIStore.subscribe(release);
  core.heldFollow = { events: [event], stop: () => { document.removeEventListener('focusout', release, true); stopView(); } };
  return true;
}


/** Compare immutable records from this tab, never the merged list in a
 * response. It can contain another window's runs this one has never seen.
 * The server applies the cap across both tabs. A record trimmed to make
 * room for a new run can come back if the start is refused. */
function saveSnapshot(context: { id: string; revision: string }, snapshot: ProjectSnapshot,
  history: ProjectSnapshot['runHistory'], pending?: HandoffPending) {
  if (!core.savedHistory.length && !history.length) {
    return pending ? api.saveProject(context.id, snapshot, context.revision, pending)
      : api.saveProject(context.id, snapshot, context.revision);
  }
  const previous = new Map(core.savedHistory.map((record) => [record.id, record]));
  const current = new Set(history.map((record) => record.id));
  const added = history.filter((record) => !previous.has(record.id)).map((record) => record.id);
  const updated = history.filter((record) => previous.has(record.id) && previous.get(record.id) !== record)
    .map((record) => record.id);
  const trimmed = history.length >= MAX_RUN_HISTORY && added.length > 0;
  const removed = core.savedHistory.filter((record) => !current.has(record.id) && (!trimmed || record.status === 'running'))
    .map((record) => record.id);
  return api.saveProject(context.id, snapshot, context.revision, {
    ...pending, runHistoryChanges: { added, updated, removed },
  });
}

/** Follow `notice` away from the project this tab holds, handing off what it hasn't saved. */
function followWithHandoff(event: GraphSyncEvent, notice: ProjectSwitch, context: { id: string; revision: string }, own?: OwnOpenFollow): void {
  startFollowing(notice);
  const stopped = useGraphStore.getState().beginAgentSwitch();
  const captured = captureProjectSnapshot();
  const fingerprint = JSON.stringify(captured);
  // Clearing a run while its first save is in flight can put this tab
  // back at its old fingerprint. The handoff still owes the deletion.
  const unsaved = fingerprint !== core.lastSaved || (core.inFlight !== null && fingerprint !== core.inFlight) || stopped.force;
  // An agent that reopened the project this tab shows
  // gave its tab-local nodes Nebula's ids; the handoff speaks of them by
  // those ids, so Nebula merges the person's latest typing into the node it
  // renumbered instead of adding the old one back beside it (Nebula maps
  // the rest of the snapshot by the same map, so both ends agree).
  const renumbered = renumberedOf(event);
  // (The handoff's unsent values, `stopped.pending`, are only ever for
  // nodes Nebula holds, nN ids, which an open never renumbers: nothing to
  // map there.)
  const snapshot = remapSnapshotIds(captured, renumbered);
  void followProjectSwitch(notice, context, snapshot, unsaved, stopped.cutOff, stopped.pending, renumbered, own);
}


/** Design: the person's open that timed out (OpenInDoubt) and the syncs that settle it. Returns
 * true when `event` was its commit and is handled (or held) here. */
function settleOpenInDoubt(event: GraphSyncEvent, revision: string, busy: boolean): boolean {
  const flight = core.openInFlight;
  if (flight && commitOf(event, revision, flight.id, flight.sent)) flight.synced = event;
  if (core.opensInDoubt.length === 0) return false;
  // A commit held for a Studio field in progress keeps its doubt, and the syncs after it wait
  // behind it in order (an agent's edit to that project, a run's output), so none of them is
  // read as another tab's switch away from a project this tab itself left.
  if (core.heldFollow && core.opensInDoubt.some((item) => item.typing)) { core.heldFollow.events.push(event); return true; }
  const doubt = [...core.opensInDoubt].reverse().find((item) => commitOf(event, revision, item.id, item.sent));
  // Anything else past the revision an open went with: that open can no longer land (Nebula
  // refuses a stale revision), and syncs come in the order Nebula committed them.
  core.opensInDoubt = core.opensInDoubt.filter((item) => item === doubt || item.held || item.typing || revision === item.sent);
  if (!doubt) return false;
  // Busy (the newer action under way, or a follow): handled once it isn't, not dropped.
  if (busy) { doubt.held = event; replayWhenIdle(); return true; }
  const context = getProjectContext();
  // A Studio field the person is typing in finishes first (as for an agent's switch).
  if (context && doubt.newer !== 'landed' && holdFollowWhileTyping(event)) { doubt.typing = true; return true; }
  core.opensInDoubt = core.opensInDoubt.filter((item) => item !== doubt);
  // A newer open or create landed after this commit: what it opened is what the server has.
  if (doubt.newer === 'landed') return true;
  const own: OwnOpenFollow = { mode: doubt.newer === null ? 'open' : 'quiet', name: doubt.name };
  const state = useProjectStore.getState();
  // The person's open of another project carries no switch notice: this tab's own, as a reopen
  // in place's is. Followed as the person's (no toast, no way back), with the same handoff.
  const notice: ProjectSwitch = event.projectSwitch ?? {
    actor: { kind: 'person', tab: TAB_ID }, projectId: doubt.id, projectName: doubt.name,
    previousProjectId: context?.id ?? null, previousProjectName: context ? state.activeProject?.name ?? null : null,
    previousRevision: context?.revision ?? doubt.sent,
  };
  if (context) followWithHandoff(event, notice, context, own);
  else void followProjectSwitch(notice, null, null, false, [], undefined, {}, own);
  return true;
}


/** Design: the held syncs of opens in doubt are handled once the tab isn't busy. */
function replayWhenIdle(): void {
  if (core.doubtReplay) return;
  const stop = useProjectStore.subscribe((state) => {
    if (state.busy) return;
    stop();
    core.doubtReplay = null;
    setTimeout(() => {
      for (const doubt of [...core.opensInDoubt]) {
        const held = doubt.held;
        if (!held) continue;
        doubt.held = null;
        workspaceSync(held);
      }
    }, 0);
  });
  core.doubtReplay = stop;
}


export function workspaceSync(event: GraphSyncEvent, synthetic = false): void {
  const restoreNow = (event as unknown as { catalogRestore?: unknown }).catalogRestore;
  const restoreId = typeof restoreNow === 'string' ? restoreNow : null;
  const newRestore = restoreId !== null && restoreId !== core.syncedRestore;
  if (synthetic && (!newRestore || core.syncedRestore === undefined)) return;
  // The restore notice the backend shows now (design, PR #199): a new
  // one since the last sync means Nebula restored its project list, which
  // is why the workspace revision moved, not another window.
  if (newRestore && core.syncedRestore !== undefined) core.restoredSinceSync = true;
  // A restore can protect the open project again (_protect_after_restore):
  // the person's next edit says it again.
  if (newRestore) core.personInputSaidFor = null;
  core.syncedRestore = restoreId;
  const savedNow = (event as unknown as { personsCanvasSaved?: unknown }).personsCanvasSaved;
  const saved = savedUnderNoteOf(savedNow);
  if (saved && core.syncedSaved !== undefined && saved.id !== core.syncedSaved) core.savedFromUnder = saved;
  if (saved || core.syncedSaved === undefined) core.syncedSaved = saved?.id ?? null;
  // The canvas kept in this tab waits for the person's [Save as a project]:
  // nothing a sync says replaces its line (design).
  if (isCanvasKept()) return;

  // A reconnect starts with one: a listing that failed meanwhile goes again.
  relistIfStale();
  // A sync without a version is from a backend older than the gate (0).
  const paramsVersion = backendParamsVersion((event as unknown as { paramsVersion?: unknown }).paramsVersion);
  if (paramsVersion !== GRAPH_PARAMS_VERSION) {
    // Checked before the revision: an upgrade also rotates it, and this tab
    // must reload rather than offer to load the project in this bundle.
    void handleParamsVersionChange(paramsVersion);
    return;
  }
  const revision = (event as unknown as { workspaceRevision?: string }).workspaceRevision;
  const context = getProjectContext();
  const state = useProjectStore.getState();
  if (!revision) return;
  if (!synthetic && settleOpenInDoubt(event, revision, state.busy)) return;
  if (state.busy) {
    // Another switch while this tab follows the last one (offline, the
    // follow waits for Nebula): kept, so the follow names where it lands.
    // The bar and Run's tooltip name it now.
    if (core.followingSwitch && isSwitchNotice(event.projectSwitch)) {
      core.followingSwitch.notices.push(event.projectSwitch);
      startFollowing(event.projectSwitch);
    }
    return;
  }
  if (!context) {
    // Projects with no project open (a first run, or the open one was
    // deleted): an agent's new_project or open_project from the workspace
    // this tab listed opens it here too.
    const notice = event.projectSwitch;
    if (state.initialized && !state.activeProject && revision !== state.workspaceRevision
      && notice && typeof notice.projectId === 'string' && typeof notice.projectName === 'string'
      && notice.previousRevision === state.workspaceRevision) {
      void followProjectSwitch(notice, null, null, false);
    } else if (state.initialized && state.screen === 'home' && revision !== state.workspaceRevision) {
      // A revision this tab never listed: the socket missed the changes
      // (the sync a reconnect starts with), so list again.
      void relistProjects();
    }
    return;
  }
  if (revision === context.revision) {
    core.restoredSinceSync = false;
    core.savedFromUnder = null;
    // A change to the open project: an agent's edit saves at once.
    if (!synthetic) applyingSync(event as { edit?: EditOrigin; arranged?: unknown });
    return;
  }
  // This tab's own reopen in place: its open's answer loads it (activate).
  if (!synthetic && event.projectSwitch && byPerson(event.projectSwitch) && event.projectSwitch.actor.tab === TAB_ID) return;
  // An agent or script opened or made a project, or the person reopened this
  // one in another tab: follow it (with a way back after an agent's).
  if (!synthetic && switchedAwayFrom(event.projectSwitch, context)) {
    // PR #199 (design): a Studio field the person is typing in finishes
    // first; the follow waits until the field loses focus (below).
    if (holdFollowWhileTyping(event)) return;
    // Graph writes stop now; an undo on its way is taken back
    // first, so the snapshot is what the person sees. The handoff carries
    // every value typed that Nebula may not have, even when the autosave
    // already saved that canvas (Nebula's switch saved its own, without it).
    // Read-only from here until the new canvas is loaded.
    followWithHandoff(event, event.projectSwitch, context);
    return;
  }
  const snapshot = captureProjectSnapshot();
  // PR #198: as on the agent-switch path (beginAgentSwitch),
  // a scene edit Nebula doesn't have is unsaved though the snapshot matches
  // what the autosave sent; the recovered copy keeps it (design).
  const unsaved = JSON.stringify(snapshot) !== core.lastSaved || hasUnsavedSceneEdits();
  const restored = core.restoredSinceSync;
  core.restoredSinceSync = false;
  const closedBy = core.savedFromUnder !== null && core.savedFromUnder.projectId === context.id ? core.savedFromUnder : null;
  const savedUnder = closedBy !== null;
  core.savedFromUnder = null;
  // On Projects with everything saved there is nothing to protect: let go
  // of the project still loaded from before (another window opened another
  // one, or it was deleted) instead of stopping the screen with a conflict.
  // After a restore the tab goes to Projects home the same way, with no
  // line: home already shows the restore (design, PR #199).
  if ((state.screen === 'home' || restored || savedUnder) && !unsaved && useGraphStore.getState().canSwitchProject()) {
    releaseLoadedProject();
    if (state.screen !== 'home') useProjectStore.setState({ screen: 'home', error: null, errorRetry: null });
    // "Codex opened “X”" no longer holds once its write closed X, and the
    // tab never goes home silently: the design line, as a toast on home.
    if (closedBy) useProjectStore.setState({ switchNotice: null, agentClosedNote: { id: closedBy.id, text: agentClosedOf(closedBy) } });
    void relistProjects();
    return;
  }
  // Edits this tab hasn't saved: the canvas stays where the person is, with
  // the line and [Save as a project] in the canvas notice region; they can
  // keep typing, and nothing typed is put back (design). The design's first sentences lead it after an
  // agent's write.
  if ((restored || closedBy) && unsaved && state.screen === 'workspace') {
    keepEditsInTab(restored ? null : agentClosedOf(closedBy!));
    return;
  }
  if (restored) {
    // It can't move on by itself (edits not saved, or a run it waits on).
    if (unsaved) preserveWorkspaceConflict(RESTORED_LIST_UNSAVED, undefined, snapshot, { action: 'saveRecovered' });
    else preserveWorkspaceConflict(RESTORED_LIST_RELOAD, undefined, snapshot);
    return;
  }
  if (closedBy) {
    if (unsaved) preserveWorkspaceConflict(`${agentClosedOf(closedBy)} ${LATEST_EDITS_KEPT}`, undefined, snapshot, { action: 'saveRecovered' });
    else preserveWorkspaceConflict(`${agentClosedOf(closedBy)} ${RELOAD_TO_CONTINUE}`, undefined, snapshot);
    return;
  }
  // The person changed the active project in another tab. Keep our local
  // canvas available but stop saves and require a fresh, explicit choice from Home.
  preserveWorkspaceConflict(unsaved
    ? 'The active project changed in another tab. Try again to save your unsaved edits as a recovered project.'
    : 'The active project changed in another tab. Reload projects to continue.', undefined, snapshot);
}

export const actions = {
    noteLoadedGraph: (fileName, asNewProject = false) => {
    const state = get();
    if (!state.initialized || !state.activeProject || !getProjectContext()) return;
    const bytes = measured(JSON.stringify(captureProjectSnapshot()));
    if (bytes > PROJECT_SAVE_LIMIT_BYTES) pauseSaving(bytes, true, loadedNotice(fileName, bytes, asNewProject));
  },
    downloadProjectCopy: async () => {
    const project = get().activeProject;
    if (!project) return;
    try {
      await saveProjectCopyToFile(captureProjectSnapshot(), project.name);
    } catch (error) {
      console.error('[nebula] project copy download', error);
      // The design heading (2026-10-25), the button's own words; past the string
      // cap the error carries "It's too big to download in a browser."
      showNotice(failureMessage(error, "Couldn’t download a copy."), 'error', error);
    }
  },
    switchBack: async () => {
    const back = get().switchNotice?.previousProjectId;
    if (!back) return;
    // Gone since the toast came up (deleted, or in Recently deleted): the
    // toast closes quietly rather than send an open that can't work.
    if (!get().projects.some((project) => project.id === back)) {
      set({ switchNotice: null });
      return;
    }
    await get().open(back);
    if (get().activeProject?.id === back) set({ switchNotice: null });
  },
    pinCover: async (id, url) => {
    try {
      const project = await api.pinProjectCover(id, url);
      set((state) => ({
        projects: state.projects.map((item) => (item.id === id ? project : item)),
        ...(state.activeProject?.id === id ? { activeProject: project } : {}),
      }));
    } catch (error) { showError(error, { action: 'cover', id, url }); }
  },
    open: async (id, options = {}) => {
    const state = get();
    // activate's one quiet retry of a refused reopen.
    const quiet = core.quietReopenOf === id;
    core.quietReopenOf = null;
    if (options.notPersons) {
      // Only the project already loaded, and no personOpen.
      if (state.initialized && !state.busy && id === state.activeProject?.id && getProjectContext()?.id === id) {
        set({ screen: 'workspace', error: null, errorRetry: null });
      }
      return;
    }
    // Returning to an already loaded project is safe even during generation,
    // unless its canvas holds a node only this tab has (a duplicate or a
    // paste, the design's stopgap lines: "after you reopen the project"). Then
    // the open goes to Nebula, which gives it its `nN` id as an agent's
    // reopen does; the flush in activate
    // saves everything first. Not while kept: the kept lines say what unlocks.
    // While that reopen can't go (a run, a World Labs hold), Open still goes
    // back to the canvas, with no request, and the canvas says when it can
    // (design): Open is the way back from Projects.
    const hold = state.initialized && !state.busy && id === state.activeProject?.id ? reopenHold(id) : null;
    if (state.initialized && !state.busy && id === state.activeProject?.id && (!reopenGivesIds(id) || hold)) {
      // The person's own open of the project already loaded: no request goes
      // out, so the tab says it (design), even after following an agent there.
      core.personOpenedId = id;
      wsClient.notePersonAct('personOpen', id);
      set({ screen: 'workspace', error: null, errorRetry: null });
      // Focus goes to the canvas it returns to.
      focusCanvasSoon();
      if (hold) {
        const said = await sayReopenHeld(id, state.activeProject?.name ?? '', hold);
        if (said) reopenLinesFailed(id, said.lines);
      }
      return;
    }
    const inPlace = state.initialized && !state.busy && id === state.activeProject?.id;
    await activate(() => api.openProject(id, get().workspaceRevision), { action: 'open', id }, undefined, inPlace, quiet);
  },
    createProject: async (name, then) => {
    // After activate's finally, so the load sees the project idle (not busy).
    if (await activate(() => api.createProject(name, get().workspaceRevision), { action: 'create', name }, then) && then) await then();
  },
    rename: async (id, name) => {
    if (get().busy) return;
    set({ busy: true, error: null, errorRetry: null });
    try {
      await get().flush();
      updateSummary(await api.renameProject(id, name));
    } catch (error) { showError(error, { action: 'rename', id, name }); }
    finally { set({ busy: false }); markDirty(true); }
  },
    remove: async (id) => {
    const state = get();
    if (!state.initialized || state.busy) return;
    const deletingActive = state.activeProject?.id === id;
    // PR #199: the kept canvas's own project (the active one, or the one its
    // edits came from) is never deleted while the canvas is kept: deleting the open project releases the
    // canvas, and the kept edits are the only copy. Refused here, so Projects home, the chooser and every
    // other caller are safe alike; the line says what unlocks it.
    if (isCanvasKept() && (deletingActive || id === state.keptEdits?.sourceId)) {
      pulseKeptCanvas();
      showError(new Error('kept'), null, becauseLine({ heading: 'Couldn’t delete the project.', reason: KEPT_SOURCE_DELETE_LINE }));
      return;
    }
    const held = deletingActive ? worldLabsHold("Couldn’t delete the project.") : null;
    if (held) { showError(held, { action: 'delete', id }); return; }
    if (deletingActive && !useGraphStore.getState().canSwitchProject()) {
      showError(runStillGoing("Couldn’t delete the project."), { action: 'delete', id });
      return;
    }
    set({ busy: true, error: null, errorRetry: null });
    let reserved = false;
    try {
      if (deletingActive) {
        // The open canvas is being thrown away, so don't save it first. Let any
        // save already in flight land, then hold the canvas so nothing else
        // writes to a project that is about to disappear.
        cancelPendingSaves();
        await core.saveQueue.catch(() => {});
        reserved = useGraphStore.getState().reserveGraphImport();
        if (!reserved) throw runStillGoing("Couldn’t delete the project.");
      }
      const result = await api.deleteProject(id, get().workspaceRevision);
      if (deletingActive) {
        useGraphStore.getState().releaseGraphImport({ discardSuspended: true });
        reserved = false;
        releaseLoadedProject();
      }
      set((current) => ({
        projects: current.projects.filter((project) => project.id !== id),
        trash: [result.trashedProject, ...current.trash.filter((entry) => entry.id !== id)],
        lastDeleted: { id, name: result.trashedProject.name },
        workspaceRevision: result.workspaceRevision,
      }));
    } catch (error) {
      // As with switching: an unknown reply after the canvas was held may
      // follow a successful delete, so re-read instead of guessing.
      if (reserved && !(error instanceof api.ProjectRequestError && error.status < 500)) {
        // A second delete of the open project after an unknown
        // answer isn't small (it may be gone, or open elsewhere): Try again
        // reloads, as the line says.
        preserveWorkspaceConflict(becauseThen("Couldn’t confirm the project was deleted.", error, TRY_AGAIN_CHECKS));
      } else showError(error, { action: 'delete', id });
    } finally {
      if (reserved) useGraphStore.getState().releaseGraphImport();
      set({ busy: false });
      markDirty(true);
    }
  },
    restore: async (id, from) => {
    if (get().busy) return;
    set({ busy: true, error: null, errorRetry: null });
    try {
      const project = await api.restoreProject(id);
      set((current) => ({
        projects: [...current.projects.filter((item) => item.id !== id), project].sort(byRecentEdit),
        trash: current.trash.filter((entry) => entry.id !== id),
        lastDeleted: current.lastDeleted?.id === id ? null : current.lastDeleted,
      }));
    } catch (error) {
      // A 404 means it expired or was purged elsewhere: stop offering it.
      if (error instanceof api.ProjectRequestError && error.status === 404) {
        set((current) => ({ trash: current.trash.filter((entry) => entry.id !== id),
          lastDeleted: current.lastDeleted?.id === id ? null : current.lastDeleted }));
      }
      // A restore may pass the project limit (Justin, 2026-10-29: the
      // waiting canvas may have taken the slot the delete freed), so the
      // limit never refuses it; any other failure says so in the banner.
      void from;
      showError(error, { action: 'restore', id });
    } finally { set({ busy: false }); }
  },
    purge: async (id) => {
    if (get().busy) return;
    set({ busy: true, error: null, errorRetry: null });
    try {
      const trash = await api.purgeTrashedProject(id);
      set((current) => ({ trash, lastDeleted: current.lastDeleted?.id === id ? null : current.lastDeleted }));
    } catch (error) { showError(error, { action: 'purge', id }); }
    finally { set({ busy: false }); }
  },
    emptyTrash: async () => emptyTrashOf(get().trash.map((entry) => entry.id)),
    saveKeptEdits: () => saveKeptEdits(),
    discardKeptEdits: () => discardKeptEdits(),
    dismissCatalogRestore: () => {
    const restore = get().catalogRestore;
    if (!restore) return;
    dismissedRestores.add(restore.id);
    set({ catalogRestore: null });
    // Closed in this tab either way; a dismiss that didn't land shows it again on the next load.
    void api.dismissCatalogRestore(restore.id).catch(() => undefined);
    // Design: the held canvases' line was merged into this notice, so its ×
    // closes that report too.
    if (get().canvasHeldUnreadable) get().dismissCanvasHeldUnreadable();
  },
    dismissCanvasHeldUnreadable: () => {
    const note = get().canvasHeldUnreadable;
    if (!note) return;
    set({ canvasHeldUnreadable: null });
    if (typeof note.at !== 'string') return;
    dismissedHeldNotes.add(note.at);
    void api.dismissCanvasHeldUnreadable(note.at).catch(() => undefined);
  },
    openCopyNotice: async () => {
    const target = get().copyNotice?.open;
    if (!target) return;
    set({ copyNotice: null });
    await get().open(target.id);
  },
    restoreCopyNotice: async () => {
    const copy = get().copyNotice?.restore;
    if (!copy) return;
    set({ copyNotice: null });
    // A failed restore says its own line (with its Try again).
    await get().restore(copy.id);
    if (!get().projects.some((project) => project.id === copy.id)) return;
    await get().open(copy.id);
    const opened = get();
    if (opened.activeProject?.id === copy.id && opened.screen === 'workspace') {
      useGraphStore.getState().notify(openedAfterUpdateLine(copy.name), 'info');
    }
  },
    goHome: async () => {
    // PR #199 (design): not off a kept canvas (it would strand the edits).
    if (refuseLeavingKeptCanvas()) return;
    // The person's own way to Projects: refused, as the corner's Review is.
    refuseWhileCommonsUnsaved();
    if (get().busy) return;
    set({ screen: 'home', error: null, errorRetry: null });
    useUIStore.setState({ onboardingActive: false, isPlaying: false });
    core.relistFailures = 0;
    relistIfStale();
    try { await get().flush(); } catch { /* Home keeps the canvas and visible retry. */ }
  },
    retry: async () => {
    const failed = get().errorRetry;
    if (failed?.action === 'reloadForUpdate') {
      // The person's [Reload Nebula]: the reload is marked as this version's.
      core.reloadingForParams = true;
      reloadOnceFor(failed.version);
      reloadPage();
      return;
    }
    set({ error: null, errorRetry: null });
    switch (failed?.action) {
      case 'save': return get().retrySave();
      case 'open': return get().open(failed.id);
      case 'openFollowed': {
        // The project list loads first (the failed follow left it unloaded),
        // which opens what Nebula has open; then the project the line names.
        if (!get().initialized) await get().initialize();
        if (get().error) return;
        if (get().screen !== 'workspace' || get().activeProject?.id !== failed.id) await get().open(failed.id);
        return;
      }
      case 'create': return get().createProject(failed.name, failed.then);
      case 'rename': return get().rename(failed.id, failed.name);
      case 'cover': return get().pinCover(failed.id, failed.url);
      case 'saveRecovered': {
        // The kept edits go into their own "Recovered <name>" project (the load's
        // recoverPendingWork), then the projects load; the toast names it.
        core.lastRecoveredCopy = null;
        if (!get().initialized) await get().initialize();
        const saved = core.lastRecoveredCopy as { id: string; name: string } | null;
        if (!saved || get().error) return;
        // Saved: nothing is only in this tab now (no unload warning), unless
        // the load opened a project, whose own saves say.
        set({ editsRecoveredAs: saved, ...(!get().activeProject && !core.pendingRecovery ? { dirty: false } : {}) });
        return;
      }
      case 'delete': case 'restore': case 'purge': case 'emptyTrash': {
        // Its answer may have been lost after it landed: look first, and
        // redo it only on what is still where the person saw it.
        try { await listNow(); } catch (error) { showError(error, failed); return; }
        const listed = get().projects.some((project) => project.id === (failed as { id?: string }).id);
        const inTrash = (id: string) => get().trash.find((entry) => entry.id === id);
        if (failed.action === 'delete') {
          if (listed) return get().remove(failed.id);
          const gone = inTrash(failed.id);
          if (gone) set({ lastDeleted: { id: gone.id, name: gone.name } });
          return;
        }
        if (failed.action === 'restore') return inTrash(failed.id) ? get().restore(failed.id) : undefined;
        if (failed.action === 'purge') return inTrash(failed.id) ? get().purge(failed.id) : undefined;
        const ids = failed.ids.filter((id) => inTrash(id));
        return ids.length ? emptyTrashOf(ids) : undefined;
      }
      default: break;
    }
    // 'load' and 'list' (and a caller with nothing recorded): read the saved
    // projects again. A params-version stop is checked again from the
    // listing, and the one under way (its recovered copy may still be in
    // flight) is superseded.
    if (!core.reloadingForParams) {
      core.paramsVersionChange = null;
      core.paramsHandling += 1;
    }
    // PR #198 (design): a Try again that saves the stale tab's edits as a
    // recovered project says where they went, in the banner's place.
    const recovering = core.pendingRecovery;
    const copyBefore = core.lastRecoveredCopy;
    if (!get().initialized) await get().initialize();
    else {
      try {
        await get().flush();
        await listNow();
      } catch (error) { showError(error, { action: 'list' }); }
    }
    const copy = core.lastRecoveredCopy;
    if (recovering && core.pendingRecovery !== recovering && copy && copy !== copyBefore && !core.reloadingForParams
      && !get().error && !get().unsavedEdits && get().projects.some((project) => project.id === copy.id)) {
      set({ copyNotice: { line: editsSavedAsProjectLine(copy.name), restore: null, open: { id: copy.id, name: copy.name } } });
    }
    // An open whose reply was lost: finish it, unless it already landed.
    const reopen = failed?.action === 'load' ? failed.reopen : undefined;
    // Held edits stopped it: it finishes once the person has chosen.
    if (get().unsavedEdits) { core.heldEditsReopen ??= reopen; return; }
    if (!reopen || get().error || !get().initialized) return;
    if (get().activeProject?.id === reopen && getProjectContext()) set({ screen: 'workspace' });
    else await get().open(reopen);
  },
    downloadUnsavedEdits: async () => {
    const recovery = core.pendingRecovery;
    if (!recovery?.held || get().busy) return;
    set({ busy: true });
    let savedAs: SavedEditsFile | null = null;
    let failed = false;
    let tooBig = false;
    try {
      savedAs = await saveEditsToFile(recovery.snapshot, recovery.projectName);
    } catch (error) {
      // Past the browser's string cap (#190's case): nothing was written, and
      // trying again can't help; the design line says why (2026-10-25).
      tooBig = error instanceof BrowserStringLimitError;
      // A file that couldn't be written at all (a full disk, a write the
      // browser refused; the writer only falls back to a plain download when
      // the picker itself fails, before a file was chosen). The design line 2 says
      // so; the two choices stay, with the copy still held.
      failed = true;
      console.error('[nebula] unsaved edits download', error);
    } finally { set({ busy: false }); }
    if (savedAs === null) {
      // A failed write says the design line 2; a cancelled save picker goes back to
      // the two choices with no line. Nothing is lost either way.
      const held = get().unsavedEdits;
      if (core.pendingRecovery === recovery && held) {
        // Everything else on the screen stays (the confirm's project, the agent's line).
        const { downloadFailed: _was, downloadTooBig: _big, ...kept } = held;
        void _was;
        void _big;
        set({ unsavedEdits: tooBig ? { ...kept, downloadTooBig: true } : failed ? { ...kept, downloadFailed: true } : kept });
      }
      return;
    }
    if (core.pendingRecovery !== recovery) return;
    core.editsDownloaded = true;
    letGoOfHeldEdits(recovery, savedAs);
    await loadAfterHeldEdits();
  },
    continueWithoutEdits: async () => {
    const recovery = core.pendingRecovery;
    if (!recovery?.held || get().busy) return;
    letGoOfHeldEdits(recovery);
    await loadAfterHeldEdits();
  },
    retrySave: async () => {
    if (get().errorRetry?.action === 'save') set({ error: null, errorRetry: null });
    try { await get().flush(); } catch { /* The failed save shows again (saveStatus 'error'). */ }
  },
    initialize: async () => {
    if (get().initialized) return;
    // Design: a load of the person's own (mount, Try now, Try again, the server coming back)
    // starts the tries again and takes the timer's place; the timer's own keeps its count and
    // leaves the "trying again" line up while it loads.
    const auto = core.firstLoadAuto;
    core.firstLoadAuto = false;
    clearTimeout(core.firstLoadTimer);
    core.firstLoadTimer = undefined;
    if (!auto) { core.firstLoadStopped = false; core.firstLoadFailures = 0; }
    if (core.initializing) return core.initializing;
    core.firstLoadLine = null;
    set(auto ? { loading: true } : { loading: true, error: null, errorRetry: null });
    core.initializing = (async () => {
      // Design: the verb fits what was refused: saving the recovered edits, or the load.
      let saving = true;
      try {
        // A stale tab cannot write to its former active project. Persist its
        // unsaved authoring as an inactive recovered copy before replacement.
        await recoverPendingWork();
        saving = false;
        await loadWorkspace();
        // Design: a try that landed takes the "trying again" line away.
        if (get().error === FIRST_LOAD_RETRYING_COPY) set({ error: null, errorRetry: null });
      } catch (error) {
        // Refused for good: the held edits' screen says it (holdRefusedEdits).
        if (error instanceof EditsRefused) return;
        // Never strand the screen: until it loads, New
        // project and Open do nothing, so Try again always stays. A refusal
        // for good (the active project went away between the listing and its
        // read, a refused recovered copy) gets the reload form, with the
        // whole line, since Try again only reads the saved projects again.
        // An error's own message is never the line: a written
        // failure keeps its heading and reason, anything else reads the
        // heading over the design general line. While unsaved edits still wait for
        // their recovered copy it says the heading alone, as the params
        // reload does: the general line says "reload", which drops them.
        // A full disk is read from the answer (RequestFailedError.storageFull,
        // the backend's storage refusal), never from its words.
        // Design: refused only because this tab isn't connected as the person.
        if (showNotConnectedLoad(error, saving ? 'save your unsaved edits' : 'load your work')) return;
        const copy = failureCopy(error, { heading: LOAD_HEADING });
        const general = isRefusedFallback(copy.cause ?? '');
        const line = error instanceof RequestFailedError && error.storageFull
          ? oneLine({ heading: LOAD_HEADING, reason: LOAD_DISK_FULL }) : copy.reason;
        const shown = core.pendingRecovery && general ? couldntLine(failedWhat(LOAD_HEADING) ?? '') : line;
        // Design: no server yet (not a refusal): try again by itself, 1, 2, 4, 8 and 16 s later,
        // with its own line; after those, today's line and "Try again".
        const unreachable = isBackendUnreachable(error);
        if (unreachable && !core.firstLoadStopped && core.firstLoadFailures < FIRST_LOAD_TRIES) {
          const delay = firstLoadDelay(core.firstLoadFailures++);
          core.firstLoadLine = FIRST_LOAD_RETRYING_COPY;
          set({ error: FIRST_LOAD_RETRYING_COPY, errorDetails: null, errorRetry: { action: 'load', unreachable: true, retrying: true } });
          core.firstLoadTimer = setTimeout(() => {
            core.firstLoadTimer = undefined;
            core.firstLoadAuto = true;
            void useProjectStore.getState().initialize();
          }, delay);
          return;
        }
        if (unreachable) core.firstLoadLine = shown;
        set({ error: shown, errorDetails: detailsFor(shown, error),
          errorRetry: refusedForGood(error) ? { action: 'load', full: true } : unreachable ? { action: 'load', unreachable: true } : { action: 'load' } });
      }
      finally { set({ loading: false }); core.initializing = null; }
      // Design: back from a reload for an update, in the copy
      // (once the projects are loaded, as Open on its card would).
      if (core.backendParamsCurrent && get().initialized && !get().error) await openCopyAfterUpdate();
    })();
    return core.initializing;
  },
    flush: async () => {
    cancelPendingSaves();
    // Kept in this tab (design): nothing is sent, and nothing waits for
    // a save still on its way to the project the restore took away (it can
    // only be refused). [Save as a project] files the canvas.
    if (isCanvasKept()) {
      const state = get();
      if (!state.keptEdits?.saving && (!state.dirty || state.saveStatus !== 'unsaved')) set({ dirty: true, saveStatus: 'unsaved' });
      return;
    }
    const task = core.saveQueue.catch(() => {}).then(async (): Promise<boolean> => {
      const state = get();
      const context = getProjectContext();
      if (!state.initialized || !state.activeProject || !context) return false;
      // Kept in this tab (design): the project it was is gone from the
      // list, so a save would be refused; [Save as a project] files it.
      if (isCanvasKept()) {
        if (!state.dirty || state.saveStatus !== 'unsaved') set({ dirty: true, saveStatus: 'unsaved' });
        return false;
      }
      const snapshot = captureProjectSnapshot();
      const history = useGraphStore.getState().runHistory;
      const fingerprint = JSON.stringify(snapshot);
      // Over the save limit: measured before sending, so nothing is
      // sent; it saves again by itself once it is at the limit or under.
      const bytes = measured(fingerprint);
      if (bytes > PROJECT_SAVE_LIMIT_BYTES) {
        pauseSaving(bytes, fingerprint !== core.lastSaved);
        return false;
      }
      const wasPaused = state.savePaused !== null || core.resumePending;
      // Nothing to send, e.g. an edit undone before autosave fired. Mark it
      // clean too, or the re-flush below would keep finding it dirty forever.
      if (fingerprint === core.lastSaved) {
        if (state.dirty || wasPaused) set({ dirty: false, saveStatus: 'saved' });
        if (wasPaused) resumeSaving(bytes);
        return false;
      }
      // Offline: held, not sent and not a refused edit (no pulse); it goes
      // when Nebula answers again (the subscriber at the end of this file).
      if (isBackendOffline()) {
        set({ dirty: true, saveStatus: state.savePaused ? 'paused' : 'unsaved' });
        return false;
      }
      const captured = { person: core.personChanges, foreign: core.foreignEdits };
      // Only the canvas's own changes since the last save (saveCanvasChange):
      // "Saved" stays as it is while they go.
      const quiet = state.saveStatus === 'saved'
        && captured.person === core.savedPersonChanges && captured.foreign === core.savedForeignEdits;
      if (!quiet) set({ saveStatus: 'saving' });
      core.inFlight = fingerprint;
      try {
        const baseline = core.savedHistory;
        const saved = await saveSnapshot(context, snapshot, history);
        // A handoff waits for this reply with no current project. It
        // needs the IDs that landed. Loading any project resets the list.
        if (core.savedHistory === baseline) core.savedHistory = history;
        if (getProjectContext()?.revision !== context.revision) return false;
        core.lastSaved = fingerprint;
        core.savedPersonChanges = captured.person;
        core.savedForeignEdits = captured.foreign;
        if (holdsPersonCredential()) core.projectViewport = snapshot.viewport ?? null;
        updateSummary(saved);
        if (get().saveError) set({ saveError: null });
        core.sizeOffset = 0;
        if (wasPaused) resumeSaving(bytes);
        if (JSON.stringify(captureProjectSnapshot()) === core.lastSaved) {
          set({ dirty: false, saveStatus: 'saved' });
          return true;
        }
        // Something changed while the request was out. The person's change
        // reads "Unsaved changes" as always; another edit that landed has its
        // save queued already. What only the canvas changed (its fit still
        // running) saves when it settles, or now if it already has.
        if (core.personChanges !== captured.person) {
          set({ dirty: true, saveStatus: 'unsaved' });
          markDirty(true);
          return true;
        }
        if (core.foreignEdits !== captured.foreign) {
          set({ dirty: true, saveStatus: 'saving' });
          return true;
        }
        set({ dirty: true, saveStatus: 'saved' });
        return core.canvasTimer === null;
      } catch (error) {
        // Refused because the canvas is kept in this tab now (a restore came
        // while it was on its way): not a failed save; the kept line says it.
        if (isCanvasKept()) {
          set({ dirty: true, saveStatus: 'unsaved', saveError: null });
          return false;
        }
        // Offline: nothing was sent. Not a failed save: it stays
        // "Unsaved changes" and saves by itself once Nebula answers again.
        if (isOfflineRefusal(error)) {
          set({ dirty: true, saveStatus: state.savePaused ? 'paused' : 'unsaved' });
          return false;
        }
        // The backend counted it over the limit: paused on its number,
        // not a failed save.
        if (error instanceof RequestFailedError && error.overSaveLimit
          && getProjectContext()?.revision === context.revision) {
          const counted = Math.max(error.sizeBytes ?? 0, PROJECT_SAVE_LIMIT_BYTES + 1);
          core.sizeOffset = Math.max(0, counted - (bytes - core.sizeOffset));
          pauseSaving(counted, true);
          return false;
        }
        // Measured at the limit or under, so a pause ends here: the header
        // reads "Save failed · Retry" and the next edit "Unsaved changes",
        // never "Saving paused" for a project under the limit, and a paused
        // notice's "See what's large" goes with the panel.
        if (wasPaused) core.resumePending = true;
        const notice = get().sizeNotice;
        // Design: it retries on the promote, so a "not connected" refusal says the "because" form.
        const saveLine = isPersonRefusal(error) ? notConnectedBecause('save the project') : failureMessage(error, "Couldn’t save the project.");
        set({ dirty: true, saveStatus: 'error', saveError: saveLine,
          ...(state.savePaused ? { savePaused: null, sizePanelOpen: false, ...(notice?.action ? { sizeNotice: null } : {}) } : {}) });
        // PR #204: a save the gate refused for this tab only (a held tab
        // switching a provider or Krea billing, main._refuse_agent_billing_change): its reason goes
        // on the promote; "Save failed · Retry" stays, and its Retry works then.
        clearLineOnPromote(error, () => get().saveError, saveLine, () => set({ saveError: null })); // clears-on-promote: project.save
        // PR #204 (design): and the save itself goes again on the promote, silently, through
        // the one retry mechanism: the header reads its normal "Saving…" while it does, and a
        // retry that fails keeps "Save failed · Retry" with its new reason.
        retryOnPromote(error, `project.save:${context.id}`, () => { // clears-on-promote: project.save-retry
          const now = get();
          if (now.activeProject?.id === context.id && now.saveStatus === 'error') void now.retrySave();
        });
        showError(error, { action: 'save' }, saveLine);
        throw error;
      } finally { core.inFlight = null; }
    });
    core.saveQueue = task;
    // An edit that landed during the request also belongs to the outgoing project.
    // Only a save that landed can make progress; any other exit re-flushing
    // while dirty would spin forever.
    if (await task && get().dirty && get().saveStatus !== 'error') await get().flush();
  },
    dismissHeldReopenLine: () => dismissHeldReopenLine(),
} satisfies Partial<ProjectState>;
