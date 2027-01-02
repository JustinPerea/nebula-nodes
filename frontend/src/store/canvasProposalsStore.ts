import { create } from 'zustand';
import type { Edge, Node } from '@xyflow/react';
import type { NodeData } from '../types';
import {
  wsClient,
  type ProposalClosedEvent,
  type ProposalPersonValues,
  type ProposalStatus,
  type ProposalView,
  type ProposalWait,
} from '../lib/wsClient';
import {
  acceptProposal,
  ProposalRequestError,
  rejectProposal,
  releaseApproval,
  runsNothing,
  withAncestors,
} from '../lib/canvasProposals';
import type { Point } from '../lib/agentCursorMotion';
import { assignRunIds, captureRunPress, type RunPress, useGraphStore, watchGraphSyncs } from './graphStore';
import { REVIEW_REQUIRED, type RunLine } from '../lib/runCostReview';
import { PERSON_REQUIRED_CODE, becauseLine, failureMessage } from '../lib/errorCopy';
import { refuseEditWhileOffline } from '../lib/backendConnection';
import { onPersonPromoted, personUnconfirmed } from '../lib/personSession';
import { clearLineOnPromote } from '../lib/clearsOnPromote';
import { refuseEditWhileFollowing } from '../lib/canvasFollow';
import { acceptedGraph, proposalAcceptLock } from '../lib/proposalAcceptLock';
import { runKeyLockNodeLine } from '../lib/runKeyLock';
import { useUIStore } from './uiStore';
import { refuseEditWhileKept } from '../lib/keptCanvas';

/** How long a closed proposal's ghosts fade before they go. Matches canvasProposals.css. */
/** The answer's code for an Accept refused because the canvas was cleared or
 * replaced after the proposal was made (backend PROPOSAL_CANVAS_REPLACED_CODE). */
export const PROPOSAL_CANVAS_REPLACED_CODE = 'proposal_canvas_replaced';
/** Design, verbatim; the same with no agent named. */
export const PROPOSAL_CANVAS_REPLACED_LINE = becauseLine({
  heading: 'Couldn’t accept this proposal.',
  reason: 'The canvas was cleared or replaced after it was made. Ask the agent for a new one.',
});

/** The answer's code for an Accept refused because the canvas would be past
 * Save's limits after it (backend accept_canvas_proposal, PR
 * #205). The proposal stays open, and Accept stays live. */
export const PROPOSAL_TOO_COMPLEX_CODE = 'proposal_too_complex';
const PROPOSAL_TOO_COMPLEX_LEAD = 'Nebula couldn’t accept this because the canvas would be too complex to save.';
/** PR #205 (design), verbatim: a count past a limit says which, never "too complex". */
const PROPOSAL_COUNT_LEADS = {
  nodes: 'Nebula couldn’t accept this because the canvas would have more than 10,000 nodes, the most Nebula saves.',
  connections: 'Nebula couldn’t accept this because the canvas would have more than 50,000 connections, the most Nebula saves.',
} as const;
export function proposalCountLine(kind: 'nodes' | 'connections', agentName: string | null | undefined): string {
  const name = agentName?.trim();
  return `${PROPOSAL_COUNT_LEADS[kind]} Reject it, or ask ${name || 'the agent'} to change it.`;
}
/** PR #205 (design), verbatim, naming the agent as the bar does. A
 * proposal always comes from a named agent; one with no name reads "the
 * agent", as the canvas-replaced line does (never "your"). */
export function proposalTooComplexLine(agentName: string | null | undefined): string {
  const name = agentName?.trim();
  return `${PROPOSAL_TOO_COMPLEX_LEAD} Reject it, or ask ${name || 'the agent'} to change it.`;
}
/** The same refusal for the project's size limit (the answer's `limit.kind`
 * 'size', PR #205), in the same form. */
const PROPOSAL_TOO_LARGE_LEAD = 'Nebula couldn’t accept this because the canvas would be too large to save.';
export function proposalTooLargeLine(agentName: string | null | undefined): string {
  const name = agentName?.trim();
  return `${PROPOSAL_TOO_LARGE_LEAD} Reject it, or ask ${name || 'the agent'} to change it.`;
}
/** The bar shows these refusals in its line spot in the neutral style: each
 * is a refusal on the click, not a fault (design). */
export const isNeutralProposalLine = (line: string | null | undefined): boolean =>
  Boolean(line?.startsWith(PROPOSAL_TOO_COMPLEX_LEAD) || line?.startsWith(PROPOSAL_TOO_LARGE_LEAD)
    || Object.values(PROPOSAL_COUNT_LEADS).some((lead) => line?.startsWith(lead)));

export const PROPOSAL_EXIT_MS = 220;

export interface ProposalEntry {
  view: ProposalView;
  /**
   * Proof this canvas may decide the proposal. It arrives only over this
   * page's browser WebSocket, lives only in memory, and is never persisted,
   * logged or shown.
   */
  acceptKey: string;
  /** Exactly what Accept will write, shown in the bar's details. Browser-only. */
  values?: ProposalPersonValues;
  /** Set while the ghosts fade out after the proposal closed. */
  closing?: Exclude<ProposalStatus, 'open'>;
}

/** Nodes an accepted proposal added that are waiting for the current run to finish. */
export interface DeferredRun {
  agentName: string;
  nodeIds: string[];
  /** The Accept click's approval for exactly these runs; the run carries it. */
  approvalId: string | null;
  press?: RunPress;
}

interface CanvasProposalsState {
  proposals: Record<string, ProposalEntry>;
  /** The canvas has been sent its proposals (proposalSync): before that, one
   *  not here is unknown, not settled. */
  synced: boolean;
  /** Where the person dragged ghosts, per proposal and ref. Sent with Accept. */
  drag: Record<string, Record<string, Point>>;
  pending: Record<string, 'accept' | 'reject'>;
  errors: Record<string, string>;
  focusedId: string | null;
  /** The proposal the bar is showing right now (the bar writes it); null while
   *  the bar is closed. The Updates corner reads it so it never drops a card
   *  for a proposal the person already sees (design). */
  barShownId: string | null;
  /** The held run the notice shows (the oldest), and those waiting behind it
   * in the order they were accepted: each runs once. */
  deferredRun: DeferredRun | null;
  deferredQueue: DeferredRun[];
  sync: (proposals: Array<ProposalView & { acceptKey: string; personValues?: ProposalPersonValues }>) => void;
  open: (view: ProposalView, acceptKey: string, values?: ProposalPersonValues) => void;
  close: (event: Pick<ProposalClosedEvent, 'proposalId' | 'status'>) => void;
  clear: () => void;
  pruneExpired: (now?: number) => void;
  focus: (id: string | null) => void;
  setBarShownId: (id: string | null) => void;
  moveGhost: (id: string, ref: string, position: Point) => void;
  accept: (id: string, shown?: RunLine[]) => Promise<void>;
  reject: (id: string, reason?: string) => Promise<void>;
  runDeferred: () => Promise<void>;
  dismissDeferred: () => void;
}

/** The held run after the one the notice shows, if any, takes its place. */
function nextDeferred(state: Pick<CanvasProposalsState, 'deferredQueue'>): Pick<CanvasProposalsState, 'deferredRun' | 'deferredQueue'> {
  const [next = null, ...rest] = state.deferredQueue;
  return { deferredRun: next, deferredQueue: rest };
}

const SAFE_COLOR = /^#[0-9a-fA-F]{6}$/;
const exitTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** Proposals this tab closed on their expiry (pruneExpired), ahead of the
 * backend's sweep, by id and expiry: a re-send or a sync of one (the same
 * expiry) never brings its card back. */
const expiredHere = new Set<string>();
const expiryKey = (view: Pick<ProposalView, 'id' | 'expiresAt'>) => `${view.id}@${view.expiresAt}`;

function finitePoint(value: unknown): value is Point {
  const point = value as Point | null;
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

/** Drop malformed proposals; the agent colour goes into CSS, so only plain hex passes. */
function clean(view: ProposalView): ProposalView | null {
  if (!view || typeof view.id !== 'string' || !Array.isArray(view.nodes) || !Array.isArray(view.edges)) return null;
  if (!view.nodes.every((node) => typeof node.ref === 'string' && finitePoint(node.position))) return null;
  const color = SAFE_COLOR.test(view.agent?.color ?? '') ? view.agent.color : '#5B9DFF';
  const { wait, ...rest } = view;
  const held = cleanWait(wait);
  return {
    ...rest,
    agent: { ...view.agent, name: String(view.agent?.name ?? 'Agent'), color },
    params: Array.isArray(view.params) ? view.params : [],
    run: Array.isArray(view.run) ? view.run : [],
    references: Array.isArray(view.references) ? view.references : [],
    ...(held ? { wait: held } : {}),
  };
}

/** A daily-total hold, only when its lines and nodes are readable. */
function cleanWait(wait: unknown): ProposalWait | undefined {
  if (!isRecord(wait) || typeof wait.barLine !== 'string') return undefined;
  const ids = Array.isArray(wait.nodeIds) ? wait.nodeIds.filter((id): id is string => typeof id === 'string') : [];
  const names = Array.isArray(wait.names) ? wait.names.filter((name): name is string => typeof name === 'string') : [];
  return { ...(wait as unknown as ProposalWait), nodeIds: ids, names };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanValues(values: unknown): ProposalPersonValues | undefined {
  if (!isRecord(values) || !isRecord(values.nodes) || !isRecord(values.params)) return undefined;
  return values as unknown as ProposalPersonValues;
}

/** Through the one mechanism since PR #204 (design): a proposal's error
 * that is the person gate's refusal
 * (403 person_required) clears when the server promotes the tab, while it is
 * still that proposal's error. */
const clearRefusalOnPromote = (id: string, error: unknown, message: string) => {
  clearLineOnPromote(error, () => useCanvasProposalsStore.getState().errors[id], message, // clears-on-promote: canvas-proposals.refusal
    () => useCanvasProposalsStore.setState((state) => ({ errors: without(state.errors, id) })));
};

function without<T>(record: Record<string, T>, id: string): Record<string, T> {
  if (!(id in record)) return record;
  const next = { ...record };
  delete next[id];
  return next;
}

function cancelExit(id: string): void {
  const timer = exitTimers.get(id);
  if (timer !== undefined) clearTimeout(timer);
  exitTimers.delete(id);
}

/**
 * Run accepted nodes through the canvas's normal guarded run path, carrying
 * the Accept click's approval. The backend starts the run only if it is still
 * exactly what was accepted. Afterwards the approval is released: a run that
 * started already used it up, and one the canvas declined to start (a cost
 * confirm said no, say) must not keep the nodes locked against agent edits.
 */
async function runNodes(nodeIds: string[], approvalId: string | null, press?: RunPress): Promise<void> {
  const graph = useGraphStore.getState();
  // An incomplete Accept reply must never become an ordinary Run click.
  if (!approvalId) {
    graph.notify(REVIEW_REQUIRED, 'info');
    return;
  }
  const options = { approvalId, ...(press && { press }) };
  try {
    if (nodeIds.length === 1) {
      await graph.executeNode(nodeIds[0], options);
    } else {
      // executeCluster runs exactly the nodes it is given, so include what feeds them.
      await graph.executeCluster(withAncestors(nodeIds, graph.edges), options);
    }
  } finally {
    await releaseOrHold(approvalId);
  }
}

/**
 * The deferred "Run now"'s key lock (design, PR #203): over what
 * runNodes would run (one node with what feeds it, several with their
 * ancestors), with the keys set now; the node's own line. Null when it can run.
 */
export function deferredRunKeyLock(
  deferred: DeferredRun,
  graph: { nodes: Node<NodeData>[]; edges: Edge[] },
  settings: { loaded: boolean; apiKeys: Readonly<Record<string, string | undefined>> },
): string | null {
  const live = new Set(graph.nodes.map((node) => node.id));
  const nodeIds = deferred.nodeIds.filter((nodeId) => live.has(nodeId));
  if (nodeIds.length === 0) return null;
  const scope = nodeIds.length === 1
    ? { kind: 'node' as const, nodeId: nodeIds[0], direct: !deferred.approvalId }
    : { kind: 'cluster' as const, nodeIds: withAncestors(nodeIds, graph.edges) };
  return runKeyLockNodeLine(graph.nodes, graph.edges, scope, settings);
}

export const useCanvasProposalsStore = create<CanvasProposalsState>((set, get) => ({
  proposals: {},
  synced: false,
  drag: {},
  pending: {},
  errors: {},
  focusedId: null,
  barShownId: null,
  deferredRun: null,
  deferredQueue: [],

  sync: (list) => {
    for (const id of exitTimers.keys()) cancelExit(id);
    const proposals: Record<string, ProposalEntry> = {};
    for (const raw of Array.isArray(list) ? list : []) {
      const view = clean(raw);
      if (view && view.status === 'open' && typeof raw.acceptKey === 'string' && !expiredHere.has(expiryKey(view))) {
        const { acceptKey } = raw;
        const values = cleanValues(raw.personValues);
        delete (view as Partial<ProposalView & { acceptKey: string; personValues: unknown }>).acceptKey;
        delete (view as Partial<ProposalView & { acceptKey: string; personValues: unknown }>).personValues;
        proposals[view.id] = { view, acceptKey, values };
      }
    }
    set((state) => ({
      proposals,
      synced: true,
      drag: Object.fromEntries(Object.entries(state.drag).filter(([id]) => id in proposals)),
      focusedId: state.focusedId && state.focusedId in proposals ? state.focusedId : null,
    }));
  },

  open: (raw, acceptKey, values) => {
    const view = clean(raw);
    if (!view || typeof acceptKey !== 'string' || !acceptKey) return;
    // A re-send (a rename's) never brings back a card this
    // tab already closed on its expiry, before the backend's sweep.
    if (expiredHere.has(expiryKey(view))) return;
    cancelExit(view.id);
    set((state) => ({
      proposals: { ...state.proposals, [view.id]: { view, acceptKey, values: cleanValues(values) } },
    }));
  },

  close: ({ proposalId, status }) => {
    const entry = get().proposals[proposalId];
    if (!entry || entry.closing) return;
    set((state) => ({ proposals: { ...state.proposals, [proposalId]: { ...entry, closing: status } } }));
    cancelExit(proposalId);
    exitTimers.set(proposalId, setTimeout(() => {
      exitTimers.delete(proposalId);
      set((state) => ({
        proposals: without(state.proposals, proposalId),
        drag: without(state.drag, proposalId),
        pending: without(state.pending, proposalId),
        errors: without(state.errors, proposalId),
        focusedId: state.focusedId === proposalId ? null : state.focusedId,
      }));
    }, PROPOSAL_EXIT_MS));
  },

  clear: () => {
    for (const id of exitTimers.keys()) cancelExit(id);
    set({ proposals: {}, synced: false, drag: {}, pending: {}, errors: {}, focusedId: null });
  },

  pruneExpired: (now = Date.now()) => {
    for (const entry of Object.values(get().proposals)) {
      if (!entry.closing && entry.view.expiresAt <= now) {
        expiredHere.add(expiryKey(entry.view));
        get().close({ proposalId: entry.view.id, status: 'expired' });
      }
    }
  },

  focus: (id) => set({ focusedId: id }),

  setBarShownId: (id) => set((state) => (state.barShownId === id ? state : { barShownId: id })),

  moveGhost: (id, ref, position) => {
    if (!get().proposals[id] || !finitePoint(position)) return;
    set((state) => ({ drag: { ...state.drag, [id]: { ...state.drag[id], [ref]: position } } }));
  },

  accept: async (id, shown) => {
    const entry = get().proposals[id];
    if (!entry || entry.closing || get().pending[id]) return;
    // Not while the canvas follows an agent's project switch (the canvas is about to go; the bar
    // pulses), as the store's gates ask it first. Offline is read-only (PR #114): nothing is sent
    // or marked; the banner pulses.
    if (refuseEditWhileFollowing()) return;
    // Kept in this tab after a restore (design, PR #199): only typing.
    if (refuseEditWhileKept()) return;
    if (refuseEditWhileOffline()) return;
    // A decision waits while this tab isn't connected as the person,
    // whatever button asked (the bar's lock is the same state): nothing is sent or marked.
    if (personUnconfirmed()) return;
    // PR #203 (design): every way to accept refuses
    // while the run it starts needs a key that isn't set (a keyed
    // route's missing key), in the design Accept line, before anything is sent, so
    // no proposal is applied with a run that can't go.
    const graph = useGraphStore.getState();
    const keyLock = proposalAcceptLock(entry.view, entry.values, { nodes: graph.nodes, edges: graph.edges },
      useUIStore.getState().settingsCache);
    if (keyLock) {
      graph.notify(keyLock, 'info');
      return;
    }
    // Keep the offer painted on the button even if settings or a new
    // proposalSync land while the response is in flight.
    const { run, cost } = entry.view;
    const proposed = run.length && cost.lines && !runsNothing(entry.view)
      ? acceptedGraph(entry.view, entry.values, graph) : null;
    const press = proposed ? captureRunPress(proposed, run.length === 1
      ? { kind: 'node', nodeId: run[0], direct: false }
      : { kind: 'cluster', nodeIds: withAncestors(run, proposed.edges) }, 1, shown ?? cost.lines) : undefined;
    set((state) => ({ pending: { ...state.pending, [id]: 'accept' }, errors: without(state.errors, id) }));
    // Accepting is one undo step: the canvas before the proposal's nodes
    // arrive, taken before the backend's graphSync can bring them.
    const undoStep = useGraphStore.getState().beginUndoStep();
    const synced = watchGraphSyncs();
    let accepted = false;
    try {
      const result = await acceptProposal(id, entry.acceptKey, get().drag[id] ?? {}, ...(press ? [press.receipt] : []));
      accepted = true;
      synced.stop();
      const unwired = entry.view.removedEdges ?? [];
      useGraphStore.getState().adoptAcceptedProposal(result, { undoStep, synced: synced.seen,
        ...(unwired.length > 0 ? { unwired } : {}) });
      // Its nodes are on the canvas: an undo pressed meanwhile acts now, not after the run below.
      useGraphStore.getState().endUndoStep(undoStep);
      get().close({ proposalId: id, status: 'accepted' });
      // Undone while it was on its way: its nodes are off
      // the canvas, so its run goes nowhere; the approval goes back instead.
      const onCanvas = new Set(useGraphStore.getState().nodes.map((node) => node.id));
      const undone = result.runNodeIds.some((nodeId) => !onCanvas.has(nodeId));
      if (result.runNodeIds.length > 0 && undone) {
        if (result.approvalId) await releaseOrHold(result.approvalId);
      } else if (result.runNodeIds.length > 0 && runsNothing(entry.view)) {
        // Its whole run waits on agents' placeholders, so the button said
        // "Accept" (design): no run, no Run history entry, no
        // held run, and the approval goes back.
        if (result.approvalId) await releaseOrHold(result.approvalId);
      } else if (result.runNodeIds.length > 0) {
        const approved = press && assignRunIds(press, result.idMap);
        // A run waiting for its inputs counts as running.
        if (result.approvalId && (useGraphStore.getState().isExecuting || useGraphStore.getState().runStarting)) {
          const deferred = { agentName: entry.view.agent.name, nodeIds: result.runNodeIds, approvalId: result.approvalId,
            ...(approved && { press: approved }) };
          // One already held: this one waits behind it.
          set((state) => state.deferredRun
            ? { deferredQueue: [...state.deferredQueue, deferred] } : { deferredRun: deferred });
        } else {
          // The Accept click is the person's approval for these runs, at these values.
          await runNodes(result.runNodeIds, result.approvalId, approved);
        }
      }
    } catch (error) {
      if (!accepted) useGraphStore.getState().cancelUndoStep(undoStep);
      // A person-only refusal (this tab isn't connected as the person) says
      // the design line, by its code; a refused accept key, the canvas line.
      // Design: a proposal made before a clear or an import of
      // this canvas, by the answer's code (never its words).
      const message = error instanceof ProposalRequestError && error.code === PROPOSAL_CANVAS_REPLACED_CODE
        ? PROPOSAL_CANVAS_REPLACED_LINE
        : error instanceof ProposalRequestError && error.code === PROPOSAL_TOO_COMPLEX_CODE
        ? (error.limitKind === 'nodes' || error.limitKind === 'connections' ? (name: string | null | undefined) => proposalCountLine(error.limitKind as 'nodes' | 'connections', name)
          : error.limitKind === 'size' ? proposalTooLargeLine : proposalTooComplexLine)(entry.view.agent.name)
        : error instanceof ProposalRequestError && error.status === 403 && error.code !== PERSON_REQUIRED_CODE
        ? 'Only the canvas can accept this. Reload the page.'
        : failureMessage(error, "Couldn’t accept the proposal.");
      set((state) => ({ errors: { ...state.errors, [id]: message } }));
      clearRefusalOnPromote(id, error, message); // clears-on-promote: canvas-proposals.accept
    } finally {
      // On every path (ending twice is harmless): an undo pressed meanwhile acts.
      useGraphStore.getState().endUndoStep(undoStep);
      synced.stop();
      set((state) => ({ pending: without(state.pending, id) }));
    }
  },

  reject: async (id, reason) => {
    const entry = get().proposals[id];
    if (!entry || entry.closing || get().pending[id]) return;
    // Offline is read-only (PR #114): nothing is sent or marked;
    // the banner pulses.
    if (refuseEditWhileOffline()) return;
    if (personUnconfirmed()) return; // as accept
    set((state) => ({ pending: { ...state.pending, [id]: 'reject' }, errors: without(state.errors, id) }));
    try {
      await rejectProposal(id, entry.acceptKey, reason);
      get().close({ proposalId: id, status: 'rejected' });
    } catch (error) {
      const message = error instanceof ProposalRequestError && error.status === 403 && error.code !== PERSON_REQUIRED_CODE
        ? 'Only the canvas can reject this. Reload the page.'
        : failureMessage(error, "Couldn’t reject the proposal.");
      set((state) => ({ errors: { ...state.errors, [id]: message } }));
      clearRefusalOnPromote(id, error, message); // clears-on-promote: canvas-proposals.reject
    } finally {
      set((state) => ({ pending: without(state.pending, id) }));
    }
  },

  runDeferred: async () => {
    const deferred = get().deferredRun;
    if (!deferred || useGraphStore.getState().isExecuting || useGraphStore.getState().runStarting) return;
    // Locked while it needs a key that isn't set (design, PR #203): the
    // notice stays, and its line says why; nothing is sent.
    const graph = useGraphStore.getState();
    const keyLock = deferredRunKeyLock(deferred, graph, useUIStore.getState().settingsCache);
    if (keyLock) {
      graph.notify(keyLock, 'info');
      return;
    }
    const live = new Set(useGraphStore.getState().nodes.map((node) => node.id));
    const nodeIds = deferred.nodeIds.filter((nodeId) => live.has(nodeId));
    // The next held run shows now; its Run waits for this one to finish.
    set(nextDeferred);
    // A node deleted since Accept makes this a different run; the backend
    // refuses it as changed, and the person can run what is left by hand.
    if (nodeIds.length > 0) await runNodes(nodeIds, deferred.approvalId, deferred.press);
    else if (deferred.approvalId) await releaseOrHold(deferred.approvalId);
  },

  dismissDeferred: () => {
    const deferred = get().deferredRun;
    set(nextDeferred);
    if (!deferred?.approvalId) return;
    // Design: while this tab isn't connected as the
    // person, Dismiss hides the notice here only; the release (person-only,
    // DELETE /api/canvas/approvals/{id}, which frees the nodes and tells
    // the proposer the run didn't start)
    // goes once the server promotes the tab.
    // Not confirmed as the person (held, or before the socket's
    // first answer), the same check as accept and reject.
    if (personUnconfirmed()) holdRelease(deferred.approvalId);
    else void releaseApproval(deferred.approvalId);
  },
}));

/** The backend process the last graphSync came from (its `bootId`). */
let lastSyncBoot: string | null = null;

wsClient.subscribe((event) => {
  const store = useCanvasProposalsStore.getState();
  if (event.type === 'proposalSync') store.sync(event.proposals);
  else if (event.type === 'proposalOpened') store.open(event.proposal, event.acceptKey, event.personValues);
  else if (event.type === 'proposalClosed') store.close(event);
  else if (event.type === 'graphSync') {
    const boot = typeof event.bootId === 'string' && event.bootId ? event.bootId : null;
    const restarted = boot !== null && lastSyncBoot !== null && boot !== lastSyncBoot;
    if (boot !== null) lastSyncBoot = boot;
    // A reopen of the same project keeps them (design, PR #199): their
    // nodes keep their ids, so nothing they were made against changed. Not
    // across a restart: open proposals live in Nebula's memory, so the ones
    // this tab holds from before it are gone (the boot's own reopen keeps
    // whatever the new process has, which its proposalSync says).
    if (!event.graphReplaced || (event.proposalsKept && !restarted)) return;
    // Another project or an import: the backend invalidated every proposal.
    store.clear();
    // Every held run goes, and every approval it held goes back.
    const { deferredRun, deferredQueue } = useCanvasProposalsStore.getState();
    useCanvasProposalsStore.setState({ deferredRun: null, deferredQueue: [] });
    for (const held of [deferredRun, ...deferredQueue]) if (held?.approvalId) void releaseOrHold(held.approvalId);
  }
});

// Design: the approvals dismissed while the gate held, released once
// the server promotes the tab, each once. Kept
// in this tab's sessionStorage too, so a reload before the promote still
// releases them (otherwise the approval keeps its nodes locked against agent
// edits until its 30-minute TTL, and nothing says so). Only a promote sends:
// never on load. An id the server no longer has answers not_found, which
// releaseApproval lets pass, so it is done either way. A tab whose storage
// throws keeps them in memory only, as before.
// A duplicated tab copies sessionStorage, held ids included
// (and the credential with them), so both tabs release the same approval on
// their promotes. The second gets not_found, which is harmless: the approval is
// already gone, and nothing runs or spends either way.
export const HELD_RELEASES_KEY = 'nebula.heldRunReleases';

function readHeldReleases(): string[] {
  try {
    const raw = window.sessionStorage.getItem(HELD_RELEASES_KEY);
    const ids: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(0, 64) : [];
  } catch {
    return [];
  }
}

function writeHeldReleases(ids: ReadonlySet<string>): void {
  try {
    if (ids.size) window.sessionStorage.setItem(HELD_RELEASES_KEY, JSON.stringify([...ids]));
    else window.sessionStorage.removeItem(HELD_RELEASES_KEY);
  } catch {
    /* No storage in this tab: memory only. */
  }
}

const releasesHeld = new Set<string>(readHeldReleases());

function holdRelease(approvalId: string): void {
  releasesHeld.add(approvalId);
  writeHeldReleases(releasesHeld);
}

/** PR #204: a held run's release (DELETE /api/canvas/approvals/{id}: require_person)
 * after its run, or in place of one when its nodes were deleted, waits for the promote on a tab
 * that isn't connected as the person, as Dismiss's does: sent now, the gate refuses it. */
async function releaseOrHold(approvalId: string): Promise<void> {
  if (personUnconfirmed()) holdRelease(approvalId);
  else await releaseApproval(approvalId);
}

onPersonPromoted(() => {
  if (!releasesHeld.size) return;
  const ids = [...releasesHeld];
  releasesHeld.clear();
  writeHeldReleases(releasesHeld);
  for (const id of ids) void releaseApproval(id);
});

/** A reload, for tests: what this tab held in memory goes; its storage stays. */
export function forgetHeldReleasesForTests(): void {
  releasesHeld.clear();
}
