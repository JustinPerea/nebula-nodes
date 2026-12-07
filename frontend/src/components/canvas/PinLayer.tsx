import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore, useStoreApi, ViewportPortal, type Node, type ReactFlowState } from '@xyflow/react';
import { Check, StickyNote, Trash2 } from 'lucide-react';
import type { NodeData } from '../../types';
import type { Pin } from '../../lib/wsClient';
import { AGENT_CURSOR_SPRING, isAtRest, stepSpring, type SpringState } from '../../lib/agentCursorMotion';
import { useCanvasPinsStore } from '../../store/canvasPinsStore';
import { pinDisplayText, pinPoint, relativeTime } from '../../lib/canvasPins';
import { useCanvasLock } from '../../lib/canvasLock';
import { PersonLockLine } from '../PersonLock';
import { usePersonLock } from '../../hooks/usePersonLock';
import { PIN_SHOW_EVENT } from '../../lib/personThread';
import { viewportRevealing } from '../../lib/canvasFit';
import { springViewport } from '../../lib/viewportSpring';
import '../../styles/canvasPins.css';

/** A pin newer than this pops in when it first appears (older ones are just there). */
const FRESH_MS = 8_000;
const POP_FROM = 0.6;
/** Card offset (16) + width (220) + a little air. */
const CARD_REACH_PX = 250;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/**
 * Tracks each visible pin's stacking slot on its node without passing `slot` as
 * a React prop (#201). The backend returns pins newest-first, so adding a note
 * to a node shifts every older pin on that node by one slot; `slot` only sets
 * the badge's CSS transform and never appears in JSX, so updating changed slots
 * imperatively in PinLayer's layout effect avoids re-rendering every older
 * PinBadge on the node.
 */
interface PinSlotTracker {
  slotOf: (id: string) => number;
  register: (id: string, place: (slot: number) => void) => () => void;
  sync: (nextSlots: Map<string, number>) => void;
}

function createPinSlotTracker(): PinSlotTracker {
  let slots = new Map<string, number>();
  const placers = new Map<string, (slot: number) => void>();
  const unplaced = new Set<string>();
  return {
    slotOf: (id) => slots.get(id) ?? 0,
    register: (id, place) => {
      placers.set(id, place);
      if (slots.has(id)) place(slots.get(id)!);
      else unplaced.add(id);
      return () => {
        if (placers.get(id) === place) placers.delete(id);
        unplaced.delete(id);
      };
    },
    sync: (nextSlots) => {
      const prev = slots;
      slots = nextSlots;
      nextSlots.forEach((slot, id) => {
        if (unplaced.delete(id) || prev.get(id) !== slot) {
          placers.get(id)?.(slot);
        }
      });
    },
  };
}

/** Expanded note card. Mounted only while the badge is open so collapsed pins
 * carry no lock or store subscriptions (#201). */
function PinCard({ pin, displayText, resolved }: { pin: Pin; displayText: string; resolved: boolean }) {
  const remove = useCanvasPinsStore((s) => s.remove);
  // Delete note is a pin write, refused while following or offline (the store
  // gates it too); opening a note only looks.
  const lock = useCanvasLock();
  // Design, PR #204: deleting a note is the person's alone (DELETE /api/canvas/pins:
  // require_person), so Delete locks through the one lock, its line under it.
  const deleteLock = usePersonLock('delete notes');
  return (
    <div className="canvas-pin__card nowheel" role="note">
      <p className="canvas-pin__text">{displayText}</p>
      <p className="canvas-pin__meta">
        {relativeTime(pin.createdAt)}
        {pin.detached && pin.detachedFrom ? ` · its node ${pin.detachedFrom} was removed` : ''}
        {!resolved ? ' · waiting for an agent' : ''}
      </p>
      {resolved && pin.reply && (
        <p className="canvas-pin__reply">
          <span className="canvas-pin__agent agent-name" title={pin.reply.agent.name} aria-label={pin.reply.agent.name}>{pin.reply.agent.name}</span>
          <span>{pinDisplayText(pin.reply.text, { multiline: false })}</span>
        </p>
      )}
      <button
        type="button"
        className="canvas-pin__delete"
        aria-label="Delete note"
        {...lock.act({ kept: 'delete-note' })}
        {...deleteLock.control()}
        onClick={deleteLock.guard(() => remove(pin.id))}
      >
        <Trash2 size={12} aria-hidden="true" />
        <span>Delete</span>
      </button>
      <PersonLockLine lock={deleteLock} place="control" className="canvas-pin__held-line" />
    </div>
  );
}

const PinBadge = memo(function PinBadge({ pin, zoom, slots }: { pin: Pin; zoom: number; slots: PinSlotTracker }) {
  const store = useStoreApi<Node<NodeData>>();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const pinRef = useRef(pin);
  const zoomRef = useRef(zoom);
  const scale = useRef<SpringState>({ x: 1, y: 0, vx: 0, vy: 0 });
  const frame = useRef<number | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [opened, setOpened] = useState(false);
  const expanded = hovered || focused || opened;

  // Keep refs current for mount-long listeners and animation ticks without
  // tearing down subscriptions when only pin or zoom updates (#201).
  useLayoutEffect(() => {
    pinRef.current = pin;
    zoomRef.current = zoom;
  }, [pin, zoom]);

  // The Message box's pin rows: Show pans the pin into view on a spring and opens its note.
  useEffect(() => {
    let stop = () => {};
    const show = (event: Event) => {
      if ((event as CustomEvent<{ pinId?: string }>).detail?.pinId !== pin.id) return;
      const state = store.getState();
      const point = pinPoint(pinRef.current, slots.slotOf(pin.id), state.nodeLookup);
      if (point) {
        const viewport = { x: state.transform[0], y: state.transform[1], zoom: state.transform[2] };
        const block = { left: point.x - 20, top: point.y - 20, right: point.x + CARD_REACH_PX, bottom: point.y + 160 };
        const target = viewportRevealing(block, viewport, { width: state.width, height: state.height }, state.minZoom);
        stop();
        if (target) stop = springViewport(viewport, target, (next) => { void store.getState().panZoom?.setViewport(next); });
      }
      setOpened(true);
    };
    window.addEventListener(PIN_SHOW_EVENT, show);
    return () => {
      stop();
      window.removeEventListener(PIN_SHOW_EVENT, show);
    };
  }, [pin.id, slots, store]);

  const resolved = pin.status === 'resolved' && pin.reply !== null;
  // A new pin, or a new reply on an old one, earns a small pop.
  const popKey = `${pin.id}:${pin.reply?.at ?? ''}`;

  // Subscribe once per mount so moving/resizing a node or shifting slots
  // repositions this badge in place without resubscribing (#201).
  useLayoutEffect(() => {
    const place = (slot: number) => {
      const el = wrapRef.current;
      if (!el) return;
      const point = pinPoint(pinRef.current, slot, store.getState().nodeLookup);
      if (!point) {
        el.dataset.placed = 'false';
        return;
      }
      el.style.transform = `translate(${point.x}px, ${point.y}px) scale(${scale.current.x / zoomRef.current})`;
      el.dataset.placed = 'true';
    };
    const unregister = slots.register(pin.id, place);
    const unsubscribe = store.subscribe(() => place(slots.slotOf(pin.id)));
    return () => {
      unregister();
      unsubscribe();
    };
  }, [pin.id, slots, store]);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const point = pinPoint(pin, slots.slotOf(pin.id), store.getState().nodeLookup);
    if (!point) {
      el.dataset.placed = 'false';
      return;
    }
    el.style.transform = `translate(${point.x}px, ${point.y}px) scale(${scale.current.x / zoom})`;
    el.dataset.placed = 'true';
  }, [pin, zoom, slots, store]);

  useEffect(() => {
    const fresh = Date.now() - Date.parse(pin.reply?.at || pin.createdAt) < FRESH_MS;
    if (!fresh || prefersReducedMotion()) return;
    scale.current = { x: POP_FROM, y: 0, vx: 0, vy: 0 };
    let last: number | null = null;
    const tick = (time: number) => {
      const dt = last === null ? 1 / 60 : (time - last) / 1000;
      last = time;
      scale.current = stepSpring(scale.current, { x: 1, y: 0 }, dt, AGENT_CURSOR_SPRING);
      const el = wrapRef.current;
      const point = el ? pinPoint(pinRef.current, slots.slotOf(pin.id), store.getState().nodeLookup) : null;
      if (el && point) {
        el.style.transform = `translate(${point.x}px, ${point.y}px) scale(${scale.current.x / zoomRef.current})`;
      }
      if (isAtRest(scale.current, { x: 1, y: 0 })) {
        scale.current = { x: 1, y: 0, vx: 0, vy: 0 };
        frame.current = null;
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      scale.current = { x: 1, y: 0, vx: 0, vy: 0 };
    };
    // Only a new pin or a new reply replays the pop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popKey]);

  // Open the card toward whichever side has room, so a pin near the right
  // edge of the canvas doesn't push its note off-screen.
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !expanded) return;
    const canvas = el.closest('.react-flow')?.getBoundingClientRect();
    const badge = el.getBoundingClientRect();
    if (!canvas) return;
    el.dataset.side = badge.left + CARD_REACH_PX > canvas.right ? 'left' : 'right';
  }, [expanded]);

  // Keyed on `pin` (not `pin.text`) so onPinTextLoaded's fresh pin reference
  // recomputes once the Unicode table lands, while zoom/hover renders skip it.
  const displayText = useMemo(() => pinDisplayText(pin.text), [pin]);
  const where = 'nodeId' in pin.anchor ? `on ${pin.anchor.nodeId}` : 'on the canvas';
  return (
    <div
      ref={wrapRef}
      className={`canvas-pin nodrag nopan${resolved ? ' canvas-pin--resolved' : ''}${expanded ? ' canvas-pin--expanded' : ''}`}
      style={resolved ? { ['--agent-color' as string]: pin.reply!.agent.color } : undefined}
      data-pin={pin.id}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        setOpened(false);
        setHovered(false);
        (document.activeElement as HTMLElement | null)?.blur?.();
        setFocused(false);
      }}
    >
      <button
        type="button"
        className="canvas-pin__badge"
        aria-expanded={expanded}
        aria-label={`Note for agents ${where}: ${displayText}${resolved ? ' (answered)' : ''}`}
        onClick={() => setOpened((value) => !value)}
      >
        {resolved ? <Check size={12} aria-hidden="true" /> : <StickyNote size={12} aria-hidden="true" />}
      </button>
      {expanded && <PinCard pin={pin} displayText={displayText} resolved={resolved} />}
    </div>
  );
});

/** Ids of drawn nodes, as one string so the selector only changes when the set does. */
function drawnNodeIds(state: ReactFlowState): string {
  return [...state.nodeLookup.keys()].join('\n');
}

/** The person's notes for agents, drawn as small badges on nodes and canvas spots. */
export function PinLayer() {
  const pins = useCanvasPinsStore((s) => s.pins);
  const zoom = useStore((s) => s.transform[2]);
  const drawn = useStore(drawnNodeIds);
  const [slots] = useState(createPinSlotTracker);

  const { visible, slotMap } = useMemo(() => {
    const drawnIds = new Set(drawn ? drawn.split('\n') : []);
    const counts = new Map<string, number>();
    const nextVisible: Pin[] = [];
    const nextSlots = new Map<string, number>();
    for (const pin of pins) {
      if ('nodeId' in pin.anchor) {
        // Skipped until the node is drawn; it comes back on the next sync.
        if (!drawnIds.has(pin.anchor.nodeId)) continue;
        const slot = counts.get(pin.anchor.nodeId) ?? 0;
        counts.set(pin.anchor.nodeId, slot + 1);
        nextVisible.push(pin);
        nextSlots.set(pin.id, slot);
      } else {
        nextVisible.push(pin);
        nextSlots.set(pin.id, 0);
      }
    }
    return { visible: nextVisible, slotMap: nextSlots };
  }, [pins, drawn]);

  useLayoutEffect(() => {
    slots.sync(slotMap);
  }, [slots, slotMap]);

  if (visible.length === 0) return null;
  return (
    <ViewportPortal>
      <div className="canvas-pin-layer">
        {visible.map((pin) => (
          <PinBadge key={pin.id} pin={pin} zoom={zoom} slots={slots} />
        ))}
      </div>
    </ViewportPortal>
  );
}
