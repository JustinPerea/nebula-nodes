import { create } from 'zustand';
import { wsClient, type CanvasPinsEvent, type Pin } from '../lib/wsClient';
import { createPin, deletePin, fetchPins, fitNote, NODE_GONE_CODE, noteKeptLine, PIN_REFUSAL_COPY, onPinTextLoaded, pinDeleteLine, pinRefusalLine, pinTextIsLoaded, pinTextSettled, pinTextSettling, retryPinText,
  TOO_LONG_CODE, type KeptNote } from '../lib/canvasPins';
import { currentProject } from '../lib/currentProject';
import { PERSON_REQUIRED_CODE, RequestFailedError } from '../lib/errorCopy';
import { refuseCanvasEdit } from '../lib/canvasLock';
import { clearLineOnPromote } from '../lib/clearsOnPromote';
import { subscribeFollowingSwitch, followingSwitch } from '../lib/canvasFollow';
import { subscribeCanvasReplaced } from '../lib/canvasReplaced';
import { getProjectContext, STALE_CANVAS_DETAIL, type ProjectContext } from '../lib/projectContext';

/** Where the person is about to leave a note: on a node, or at a flow-space spot. */
export type PinComposerTarget = { nodeId: string } | { position: { x: number; y: number } };

interface CanvasPinsState {
  projectId: string | null;
  pins: Pin[];
  composer: PinComposerTarget | null;
  /** The project and canvas the open dialog's
   * target belongs to (its node id names a node of that canvas only). The
   * note is sent for it, so Nebula refuses it once that canvas has gone. */
  composerCanvas: ProjectContext | null;
  /** That project's name as the dialog opened (a kept note names it on
   * another project). */
  composerProjectName: string;
  /** What the person has typed in the open dialog (the dialog starts with it). */
  draft: string;
  /** Drafts the person closed with × or Esc, by the project they were
   * written in (design, PR #200, 2026-10-28: a note
   * written for project A never shows in project B's dialog). The next
   * dialog on that project starts with its draft; only sending drops it, or
   * clearing the field and closing. A closed draft is the person's own: it
   * gets no line when the canvas changes, and waits for its project. A
   * whitespace-only draft is no draft. */
  drafts: Record<string, string>;
  /** Notes that couldn't be added because their canvas went before they
   * were sent (a follow, a replacement, Nebula's out-of-date refusal): each
   * one's text, kept for the person, never anchored anywhere, the design line
   * saying why (lib/canvasPins noteKeptLine) and the project it was written
   * in. One per project, oldest first (a second interruption on another project never replaces the
   * first). The next dialog on a note's project starts with it, and only
   * that notice closes; elsewhere the dialog starts empty and every notice
   * (each with Copy note and ×) stays until its own × drops it. */
  kept: KeptNote[];
  /** The project a failed send's error is about: the error
   * shows on that project only. null: not tied to one (a delete). */
  errorProject: string | null;
  /** Deletes sent but not yet confirmed: hidden even if a stale update still lists them. */
  removing: Record<string, true>;
  /** A refusal's one neutral line (design): what happened, then what to do. */
  error: string | null;
  /** Design: `error` is the person gate's refusal (person_required) of a send
   * ('add') or a delete ('delete'; design). While the banner shows,
   * the toast says only "Your note wasn’t added." or "Your note wasn’t
   * deleted." (PinComposer decides as it draws: the banner can come or go).
   * The server promoting the tab clears it. */
  errorPersonGate: false | 'add' | 'delete';
  /** Design: the open dialog's node was removed (Nebula said so, or
   * the canvas lost it): Send note is disabled with the line as its reason;
   * Cancel and the typed text stay. */
  targetGone: boolean;
  /** How many note_too_long refusals the open dialog has
   * had; each one turns its "N left" on. */
  tooLongRefusals: number;
  /** The open dialog's node went from the canvas (PinComposer watches the graph). */
  targetRemoved: () => void;
  /** The removed node came back (Undo or any other path) while the dialog is
   * open: Send note is live again, and the "removed" line, no longer true,
   * leaves (design, PR #200). */
  targetReturned: () => void;
  hydrate: () => Promise<void>;
  apply: (event: Pick<CanvasPinsEvent, 'projectId' | 'pins'>) => void;
  compose: (target: PinComposerTarget) => void;
  cancelCompose: () => void;
  setDraft: (text: string) => void;
  submit: (text: string) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
  clearError: () => void;
  /** The person's × on one kept note (by its project). */
  dismissKept: (project: string) => void;
}

const SAFE_COLOR = /^#[0-9a-fA-F]{6}$/;

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

interface CachedRawText {
  rawText: string;
  fittedText: string;
  loaded: boolean;
}

/** Each pin's text as the backend sent it, plus the fitted result for the
 * Unicode-data state it was fitted under: unchanged pins reuse that result
 * without re-running fitNote on every whole-set push (#201), and when a failed
 * chunk loads later every pin is fitted again from rawText. */
const rawTexts = new Map<string, CachedRawText>();

function sameAnchor(a: Pin['anchor'], b: Pin['anchor']): boolean {
  if ('nodeId' in a) return 'nodeId' in b && a.nodeId === b.nodeId;
  return !('nodeId' in b) && a.x === b.x && a.y === b.y;
}

function samePosition(a: Pin['position'], b: Pin['position']): boolean {
  if (a === null || b === null) return a === b;
  return a.x === b.x && a.y === b.y;
}

function sameReply(a: Pin['reply'], b: Pin['reply']): boolean {
  if (a === null || b === null) return a === b;
  return a.text === b.text && a.at === b.at
    && a.agent.id === b.agent.id && a.agent.name === b.agent.name
    && a.agent.color === b.agent.color && a.agent.verified === b.agent.verified;
}

/** Keep only well-formed pins; text stays plain text and is rendered escaped.
 * When `previous` has the same normalized fields, return `previous` itself so
 * unchanged pins keep object identity across whole-set pushes (#201). */
function sanitize(raw: unknown, previous?: Pin, nextRawTexts?: Map<string, CachedRawText>): Pin | null {
  if (!raw || typeof raw !== 'object') return null;
  const pin = raw as Record<string, unknown>;
  if (typeof pin.id !== 'string' || typeof pin.text !== 'string') return null;
  const anchor = pin.anchor as Record<string, unknown> | undefined;
  let safeAnchor: Pin['anchor'];
  if (anchor && typeof anchor.nodeId === 'string') safeAnchor = { nodeId: anchor.nodeId };
  else if (anchor && finite(anchor.x) && finite(anchor.y)) safeAnchor = { x: anchor.x, y: anchor.y };
  else return null;
  const position = pin.position as Record<string, unknown> | null | undefined;
  const safePosition = position && finite(position.x) && finite(position.y) ? { x: position.x, y: position.y } : null;
  const status = pin.status === 'resolved' ? 'resolved' : 'open';
  const createdAt = typeof pin.createdAt === 'string' ? pin.createdAt : '';
  const detached = pin.detached === true;
  const detachedFrom = typeof pin.detachedFrom === 'string' ? pin.detachedFrom : undefined;
  const reply = pin.reply as Record<string, unknown> | null | undefined;
  const agent = reply?.agent as Record<string, unknown> | undefined;
  const safeReply: Pin['reply'] = reply && typeof reply.text === 'string' && agent && typeof agent.name === 'string'
    ? {
        agent: {
          id: typeof agent.id === 'string' ? agent.id : agent.name,
          name: agent.name,
          // palette-exempt: per-agent identity colour fallback, not a status
          color: typeof agent.color === 'string' && SAFE_COLOR.test(agent.color) ? agent.color : '#E8825A',
          verified: agent.verified === true,
        },
        text: reply.text,
        at: typeof reply.at === 'string' ? reply.at : '',
      }
    : null;
  // Bounded as the backend counts it (what shows, not code units). Reuse the
  // fitted string when the raw text and Unicode-data state are unchanged.
  const loaded = pinTextIsLoaded();
  const cached = rawTexts.get(pin.id);
  const text = cached && cached.rawText === pin.text && cached.loaded === loaded
    ? cached.fittedText
    : fitNote(pin.text);
  (nextRawTexts ?? rawTexts).set(pin.id, { rawText: pin.text, fittedText: text, loaded });
  if (previous
    && previous.id === pin.id
    && previous.text === text
    && previous.status === status
    && previous.createdAt === createdAt
    && previous.detached === detached
    && previous.detachedFrom === detachedFrom
    && sameAnchor(previous.anchor, safeAnchor)
    && samePosition(previous.position, safePosition)
    && sameReply(previous.reply, safeReply)) {
    return previous;
  }
  return {
    id: pin.id,
    text,
    anchor: safeAnchor,
    position: safePosition,
    status,
    createdAt,
    detached,
    detachedFrom,
    reply: safeReply,
  };
}

// PR #218: one order for every whole-set listing, pushes
// and hydrates alike. A push takes its number as it arrives, a hydrate as its
// fetch starts; a listing is applied only if nothing later in the order has
// been applied already. Without it, a hydrate's older listing that resolved
// while the Unicode chunk was pending landed after a push that arrived later
// (both waited on the chunk; the push's wait settled first) and hid its pins.
let listingOrder = 0;
let appliedOrder = 0;
const nextListingOrder = () => { listingOrder += 1; return listingOrder; };

function applyListing(event: Pick<CanvasPinsEvent, 'projectId' | 'pins'>, order: number): void {
  // A listing that comes before the Unicode data waits for it,
  // and is never shown unsanitized. It keeps the number it was given, so the
  // order between listings holds whichever wait settles first; one overtaken
  // by a later listing is dropped, never applied over it.
  // It waits only while the import is pending. After a
  // failed import it applies at once in the strict fallback form, and the
  // chunk is tried once more.
  retryPinText();
  if (!pinTextSettled()) {
    void pinTextSettling().then(() => applyListing(event, order));
    return;
  }
  if (order < appliedOrder) return;
  appliedOrder = order;
  useCanvasPinsStore.setState((state) => {
    const projectId = typeof event.projectId === 'string' ? event.projectId : null;
    const prevById = new Map(state.pins.map((pin) => [pin.id, pin]));
    const nextRawTexts = new Map<string, CachedRawText>();
    const nextPins: Pin[] = [];
    let same = projectId === state.projectId;
    if (Array.isArray(event.pins)) {
      for (const raw of event.pins) {
        const rawId = raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string'
          ? (raw as { id: string }).id
          : null;
        if (rawId !== null && state.removing[rawId]) continue;
        const pin = sanitize(raw, rawId !== null ? prevById.get(rawId) : undefined, nextRawTexts);
        if (!pin) continue;
        if (same && (nextPins.length >= state.pins.length || pin !== state.pins[nextPins.length])) same = false;
        nextPins.push(pin);
      }
    }
    if (same && nextPins.length !== state.pins.length) same = false;
    rawTexts.clear();  // the listing is the whole set: forget pins no longer in it
    nextRawTexts.forEach((entry, id) => rawTexts.set(id, entry));
    if (same) return state;
    return { projectId, pins: nextPins };
  });
}

export const useCanvasPinsStore = create<CanvasPinsState>((set, get) => ({
  projectId: null,
  pins: [],
  composer: null,
  composerCanvas: null,
  composerProjectName: '',
  draft: '',
  drafts: {},
  kept: [],
  errorProject: null,
  removing: {},
  error: null,
  errorPersonGate: false,
  targetGone: false,
  tooLongRefusals: 0,
  hydrate: async () => {
    // A failed chunk is tried once more (here, or on the
    // next pins push, which every reconnect starts with).
    retryPinText();
    // PR #218: the listing takes its place in the order as
    // the fetch starts, and is dropped if a push numbered after it was
    // applied first. That push alone can be older than this answer: it may
    // have been built before the fetch started and just arrived late. The
    // drop is still safe because of the backend's invariant. Every pin change
    // is followed by a whole-set push built after it, by reading the set
    // after the commit, and each socket gets pushes in the order they were
    // built. So any change this answer holds that the applied push lacks
    // has a push of its own still coming, and it outranks both. The last
    // push applied is never older than an answer that was dropped, once the
    // pushes in flight land. That ordering per socket is the backend's to
    // keep: see main.py ConnectionManager.broadcast_raw (PR #220).
    const order = nextListingOrder();
    try {
      // The Unicode data is its own chunk; sanitize needs it.
      const [listing] = await Promise.all([fetchPins(), pinTextSettling()]);
      applyListing(listing, order);
    } catch {
      // The canvasPins push after graphSync heals this on the next connect.
    }
  },
  // A pushed listing (the canvasPins event): its place in the order is its arrival.
  apply: (event) => applyListing(event, nextListingOrder()),
  // The dialog is part of the canvas's read-only
  // state (lib/canvasLock, the one source every surface reads): opening it,
  // sending it and deleting a note are refused while following an agent's
  // switch and while offline, and nothing is sent.
  compose: (target) => {
    if (refuseCanvasEdit()) return;
    // Design: the dialog needs the Unicode data; a failed chunk loads again.
    retryPinText();
    // Design (2026-10-28): the kept note, else the draft × or Esc left,
    // starts the dialog, on the project it was written in only. Elsewhere the
    // dialog starts empty, and the kept note's notice stays.
    const canvas = getProjectContext();
    const here = projectKey(canvas);
    const { kept, drafts } = get();
    const keptHere = kept.find((note) => note.project === here) ?? null;
    const { [here]: draftHere = '', ...otherDrafts } = drafts;
    set({ composer: target, composerCanvas: canvas, composerProjectName: projectNameOf(canvas), draft: keptHere?.text ?? draftHere,
      drafts: otherDrafts, error: null, errorProject: null, errorPersonGate: false, targetGone: false, tooLongRefusals: 0, kept: keptHere ? kept.filter((note) => note !== keptHere) : kept });
  },
  // × or Esc: the text stays as its project's draft for the next open there
  // (an emptied or whitespace-only field leaves none).
  cancelCompose: () => set((state) => ({ composer: null, composerCanvas: null, draft: '', targetGone: false,
    drafts: keepDraft(state.drafts, projectKey(state.composerCanvas), state.draft) })),
  setDraft: (text) => set({ draft: text }),
  submit: async (text) => {
    const target = get().composer;
    const canvas = get().composerCanvas;
    const trimmed = text.trim();
    if (!target || !trimmed) {
      set({ composer: null, composerCanvas: null, draft: '' });
      return false;
    }
    const project = projectKey(canvas);
    // Offline is read-only (PR #114): nothing is sent; the note
    // stays open and the banner pulses. Following the same.
    if (refuseCanvasEdit()) return false;
    try {
      // For the canvas it was written on: never the one open now.
      // Whole: the dialog already holds it to 280 shown characters, and the
      // backend refuses past that (a slice by code units cut a
      // note of flags or pasted codes, and sent the hidden-text refusal nothing).
      const answer = await createPin(trimmed, target, canvas);
      await pinTextSettling();  // Sanitize needs the Unicode data (or its fallbacks)
      const pin = sanitize(answer);
      set((state) => ({
        composer: null,
        composerCanvas: null,
        draft: '',
        error: null,
        pins: pin && !state.pins.some((p) => p.id === pin.id) ? [pin, ...state.pins] : state.pins,
      }));
      return true;
    } catch (error) {
      if (canvasWentFor(error)) {
        // That canvas has gone: the text is kept, not anchored elsewhere.
        set((state) => ({ composer: null, composerCanvas: null, draft: '',
          kept: keepNote(state.kept, trimmed, project, state.composerProjectName, followingSwitch()) }));
        return false;
      }
      // PR #200 (design): any refusal keeps
      // the dialog open with the note as typed, and one neutral line says
      // what happened and what to do. (Not a draft yet: the dialog holds it,
      // and × or Esc keeps it as one.)
      const code = error instanceof RequestFailedError ? error.code : null;
      const line = pinRefusalLine(error, 'add');
      set((state) => ({ draft: text, error: line, errorProject: project,
        errorPersonGate: code === PERSON_REQUIRED_CODE ? 'add' : false,
        targetGone: state.targetGone || code === NODE_GONE_CODE,
        tooLongRefusals: state.tooLongRefusals + (code === TOO_LONG_CODE ? 1 : 0) }));
      clearPinRefusalOnPromote(error, line); // clears-on-promote: pins.add
      return false;
    }
  },
  remove: async (id) => {
    if (refuseCanvasEdit()) return;
    const previous = get().pins;
    set((state) => ({
      pins: state.pins.filter((pin) => pin.id !== id),
      removing: { ...state.removing, [id]: true },
    }));
    try {
      await deletePin(id);
    } catch (error) {
      // Put it back: the backend still has it.
      const restored = previous.find((pin) => pin.id === id);
      const line = pinDeleteLine(error);
      set((state) => ({
        pins: restored && !state.pins.some((p) => p.id === id) ? [...state.pins, restored] : state.pins,
        // Design: the pin stays, and the line says so in its own words. Refused
        // because this tab isn't connected as the person, it's the person-required
        // line (how to fix it),
        // never "try again in a moment", which can't work from this tab.
        error: line,
        errorPersonGate: error instanceof RequestFailedError && error.code === PERSON_REQUIRED_CODE
          && error.status >= 400 && error.status < 500 ? 'delete' : false,
        errorProject: null,
      }));
      clearPinRefusalOnPromote(error, line); // clears-on-promote: pins.remove
    } finally {
      set((state) => {
        const removing = { ...state.removing };
        delete removing[id];
        return { removing };
      });
    }
  },
  clearError: () => set({ error: null, errorProject: null, errorPersonGate: false }),
  targetReturned: () => set((state) => (state.targetGone
    ? { targetGone: false, ...(state.error === PIN_REFUSAL_COPY.nodeGone ? { error: null, errorProject: null, errorPersonGate: false } : {}) }
    : {})),
  targetRemoved: () => set((state) => (state.composer && !state.targetGone
    ? { targetGone: true, error: PIN_REFUSAL_COPY.nodeGone, errorPersonGate: false, errorProject: projectKey(state.composerCanvas) } : {})),
  dismissKept: (project) => set((state) => ({ kept: state.kept.filter((note) => note.project !== project) })),
}));

/** Nebula refused a pin write as made for a canvas that has gone. */
function canvasWentFor(error: unknown): boolean {
  return error instanceof RequestFailedError && error.status === 409
    && [error.message, error.reason, error.detail].some((text) => typeof text === 'string' && text.includes(STALE_CANVAS_DETAIL));
}

/** Which project a note was written in: a note never starts another
 * project's dialog (design, 2026-10-28). A clear or an import of the same
 * project keeps it: the person sees it in the dialog and chooses again. */
function projectKey(canvas: ProjectContext | null): string {
  return canvas?.id ?? '';
}

/** The open project's name, when it is the canvas the dialog is for. */
function projectNameOf(canvas: ProjectContext | null): string {
  const open = currentProject();
  return canvas && open && open.id === canvas.id ? open.name : '';
}

/** `kept` with this note as its project's one kept note, at the bottom
 * (newest): a note kept for another project stays. */
function keepNote(kept: KeptNote[], text: string, project: string, projectName: string,
  following: ReturnType<typeof followingSwitch>): KeptNote[] {
  const reason = following ? { agent: following.agent, projectName: following.projectName } : null;
  return [...kept.filter((note) => note.project !== project),
    { text, line: noteKeptLine(reason), project, projectName, following: reason }];
}

/** `drafts` with `text` kept as `project`'s draft; a whitespace-only text drops it. */
function keepDraft(drafts: Record<string, string>, project: string, text: string): Record<string, string> {
  const { [project]: _gone, ...rest } = drafts;
  void _gone;
  return text.trim() ? { ...rest, [project]: text } : rest;
}

/** The open dialog's target was a node or a spot of the canvas that is
 * going (a follow started) or went (a replacement): the dialog closes, and
 * what the person typed is kept, with the design line saying why. Its target is never re-anchored:
 * the canvas that replaces it reuses the same ids. PR #200 (design, 2026-10-28):
 * only an open dialog's note is cut off. A draft the person closed on
 * purpose gets no line; it stays their project's draft. A send that had
 * already failed keeps its own failure line. */
function closeComposerForGoneCanvas(following: ReturnType<typeof followingSwitch>): void {
  const { composer, composerCanvas, composerProjectName, draft, drafts, kept, error, errorProject } = useCanvasPinsStore.getState();
  if (!composer) return;
  const text = draft.trim();
  // A send already refused (its line showing, design: the dialog stays
  // open on any failure) keeps that line: its note goes back to its
  // project's draft, never "wasn’t sent because the canvas changed".
  if (error && errorProject === projectKey(composerCanvas)) {
    useCanvasPinsStore.setState({ composer: null, composerCanvas: null, draft: '', drafts: keepDraft(drafts, errorProject, draft) });
    return;
  }
  useCanvasPinsStore.setState({ composer: null, composerCanvas: null, draft: '',
    ...(text ? { kept: keepNote(kept, text, projectKey(composerCanvas), composerProjectName, following) } : {}) });
}

subscribeFollowingSwitch(() => {
  const following = followingSwitch();
  if (following) closeComposerForGoneCanvas(following);
});
// A replacement with no follow (a clear, an import, a reconnect) says the
// canvas changed; one that ends a follow finds the dialog already closed.
subscribeCanvasReplaced(() => closeComposerForGoneCanvas(followingSwitch()));

wsClient.subscribe((event) => {
  if (event.type === 'canvasPins') useCanvasPinsStore.getState().apply(event);
  else if (event.type === 'graphSync' && event.graphReplaced) {
    // Another project (or an import) arrived: its pins come from the backend.
    void useCanvasPinsStore.getState().hydrate();
  }
});

// Through the PR #204 mechanism: the
// server promoted this tab (lib/wsClient saw the person-only proposalSync): a
// refusal for not being connected as the person is no longer true, so its
// toast goes, never turning into the full "isn’t connected as you" line as
// the banner leaves. Swept in the same tick as the banner.
function clearPinRefusalOnPromote(error: unknown, line: string | null): void {
  clearLineOnPromote(error, () => useCanvasPinsStore.getState().error, line, // clears-on-promote: pins.refusal
    () => useCanvasPinsStore.getState().clearError());
}

// The Unicode data loaded (by the dialog
// opening, a hydrate or a push): the pins on screen are fitted again from
// their raw text and redrawn in the full form now, not at the next push.
onPinTextLoaded(() => {
  useCanvasPinsStore.setState((state) => {
    if (state.pins.length === 0) return state;
    return {
      pins: state.pins.map((pin) => {
        const entry = rawTexts.get(pin.id);
        if (entry === undefined) return { ...pin };
        const fittedText = fitNote(entry.rawText);
        rawTexts.set(pin.id, { rawText: entry.rawText, fittedText, loaded: true });
        return { ...pin, text: fittedText };
      }),
    };
  });
});
