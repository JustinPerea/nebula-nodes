/**
 * #201: a burst of whole-set `canvasPins` pushes keeps unchanged pin objects
 * stable, avoids re-running `fitNote` on unchanged text, and avoids
 * re-rendering or resubscribing unchanged `PinBadge` instances (including when
 * a newer pin on the same node shifts older pins' stacking slots).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Pin } from '../src/lib/wsClient';
import { PIN_SHOW_EVENT } from '../src/lib/personThread';

const flow = vi.hoisted(() => ({
  state: {
    transform: [0, 0, 2] as [number, number, number],
    width: 1200,
    height: 800,
    minZoom: 0.25,
    nodeLookup: new Map<string, unknown>(),
    panZoom: { setViewport: vi.fn() },
  },
  subscribe: vi.fn(() => vi.fn()),
  useStoreApiCalls: 0,
}));
const ws = vi.hoisted(() => ({ handlers: [] as Array<(event: unknown) => void> }));
const spies = vi.hoisted(() => ({
  fitNote: vi.fn<(text: string, limit?: number) => string>((text) => text),
  deletePin: vi.fn(),
}));

vi.mock('@xyflow/react', () => ({
  useStore: (selector: (state: typeof flow.state) => unknown) => selector(flow.state),
  useStoreApi: () => {
    flow.useStoreApiCalls += 1;
    return { getState: () => flow.state, subscribe: flow.subscribe };
  },
  ViewportPortal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('../src/lib/wsClient', () => ({
  wsClient: {
    subscribe: (handler: (event: unknown) => void) => {
      ws.handlers.push(handler);
      return () => {};
    },
  },
}));
vi.mock('../src/lib/canvasPins', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/canvasPins')>();
  spies.fitNote.mockImplementation(actual.fitNote);
  return {
    ...actual,
    fitNote: spies.fitNote,
    deletePin: spies.deletePin,
  };
});

const { pinTextReady } = await import('../src/lib/canvasPins');
const { useCanvasPinsStore } = await import('../src/store/canvasPinsStore');
const { PinLayer } = await import('../src/components/canvas/PinLayer');

function node(id: string, x: number, y: number) {
  return { id, measured: { width: 240, height: 160 }, internals: { positionAbsolute: { x, y } } };
}

function rawPin(id: string, overrides: Partial<Pin> = {}): Pin {
  return {
    id,
    text: `note ${id}`,
    anchor: { nodeId: 'n1' },
    position: { x: 100, y: 50 },
    status: 'open',
    createdAt: '2026-10-10T14:00:00+00:00',
    detached: false,
    reply: null,
    ...overrides,
  };
}

function push(pins: Pin[], projectId = 'p1') {
  for (const handler of ws.handlers) {
    handler({ type: 'canvasPins', projectId, pins });
  }
}

beforeAll(async () => {
  await pinTextReady;
});

beforeEach(() => {
  flow.state.nodeLookup = new Map([['n1', node('n1', 100, 50)]]);
  flow.state.panZoom.setViewport.mockReset();
  flow.subscribe.mockClear();
  flow.useStoreApiCalls = 0;
  spies.fitNote.mockClear();
  spies.deletePin.mockReset().mockResolvedValue(undefined);
  useCanvasPinsStore.setState({ projectId: null, pins: [], removing: {}, composer: null, error: null });
});

afterEach(cleanup);

describe('#201: pin burst object stability and render scope', () => {
  it('keeps unchanged pin objects stable and calls fitNote once per new pin across a 50-pin add/delete burst', () => {
    const all: Pin[] = [];
    let prevById = new Map<string, Pin>();

    for (let i = 0; i < 50; i += 1) {
      const next = rawPin(`pin_${i}`, { anchor: { x: i * 10, y: 0 }, text: `Note ${i} 🎬` });
      all.unshift(next);
      // Clone every item to mimic a fresh JSON.parse on each WebSocket frame.
      push(all.map((p) => structuredClone(p)));
      const current = useCanvasPinsStore.getState().pins;
      for (const pin of current) {
        const before = prevById.get(pin.id);
        if (before) expect(pin).toBe(before);
      }
      prevById = new Map(current.map((p) => [p.id, p]));
    }
    // 50 unique pins added -> fitNote ran 50 times, not 1+2+...+50 = 1,275.
    expect(spies.fitNote).toHaveBeenCalledTimes(50);

    // An identical whole-set push keeps the exact pins array reference.
    const stableArray = useCanvasPinsStore.getState().pins;
    push(all.map((p) => structuredClone(p)));
    expect(useCanvasPinsStore.getState().pins).toBe(stableArray);
    expect(spies.fitNote).toHaveBeenCalledTimes(50);

    // Deleting all 50 pins one by one never re-runs fitNote or replaces survivors.
    for (let i = 0; i < 50; i += 1) {
      all.pop();
      push(all.map((p) => structuredClone(p)));
      for (const pin of useCanvasPinsStore.getState().pins) {
        expect(pin).toBe(prevById.get(pin.id));
      }
    }
    expect(spies.fitNote).toHaveBeenCalledTimes(50);
  });

  it('replaces only the changed pin when a reply arrives, without re-fitting unchanged text', () => {
    const a = rawPin('pin_a', { text: 'warmer' });
    const b = rawPin('pin_b', { text: 'cooler' });
    push([a, b]);
    const [a0, b0] = useCanvasPinsStore.getState().pins;
    expect(spies.fitNote).toHaveBeenCalledTimes(2);

    push([
      structuredClone(a),
      structuredClone({
        ...b,
        status: 'resolved',
        reply: {
          agent: { id: 'droid', name: 'Droid', color: '#5B9DFF', verified: true },
          text: 'Done',
          at: '2026-10-10T14:05:00+00:00',
        },
      }),
    ]);
    const [a1, b1] = useCanvasPinsStore.getState().pins;
    expect(a1).toBe(a0);
    expect(b1).not.toBe(b0);
    expect(b1.status).toBe('resolved');
    expect(b1.reply?.text).toBe('Done');
    // Neither pin's text changed, so fitNote did not run again.
    expect(spies.fitNote).toHaveBeenCalledTimes(2);
  });

  it('does not re-render or resubscribe unchanged spot badges across adds and deletes', () => {
    push([rawPin('pin_1', { anchor: { x: 10, y: 20 } })]);
    render(<PinLayer />);
    expect(flow.useStoreApiCalls).toBe(1);
    expect(flow.subscribe).toHaveBeenCalledTimes(1);

    // Add 10 more spot pins one by one: each push renders only the 1 new badge.
    const list: Pin[] = [rawPin('pin_1', { anchor: { x: 10, y: 20 } })];
    for (let i = 2; i <= 11; i += 1) {
      list.unshift(rawPin(`pin_${i}`, { anchor: { x: i * 10, y: 20 } }));
      flow.useStoreApiCalls = 0;
      const subsBefore = flow.subscribe.mock.calls.length;
      act(() => {
        push(list.map((p) => structuredClone(p)));
      });
      expect(flow.useStoreApiCalls).toBe(1);
      expect(flow.subscribe.mock.calls.length - subsBefore).toBe(1);
    }

    // Deleting a spot pin renders 0 remaining badges and adds 0 subscriptions.
    list.shift();
    flow.useStoreApiCalls = 0;
    const subsBeforeDelete = flow.subscribe.mock.calls.length;
    act(() => {
      push(list.map((p) => structuredClone(p)));
    });
    expect(flow.useStoreApiCalls).toBe(0);
    expect(flow.subscribe.mock.calls.length).toBe(subsBeforeDelete);
  });

  it('shifts older pins on the same node to new slots without re-rendering or resubscribing them', () => {
    const older = rawPin('pin_old', { anchor: { nodeId: 'n1' } });
    push([older]);
    const { container } = render(<PinLayer />);
    const oldEl = container.querySelector<HTMLElement>('[data-pin="pin_old"]')!;
    // n1 is at (100, 50), width 240 -> slot 0 is (330, 88).
    expect(oldEl.style.transform).toBe('translate(330px, 88px) scale(0.5)');
    expect(flow.useStoreApiCalls).toBe(1);
    expect(flow.subscribe).toHaveBeenCalledTimes(1);

    // Add a newer pin to n1 (arrives first, shifting pin_old to slot 1).
    const newer = rawPin('pin_new', { anchor: { nodeId: 'n1' } });
    flow.useStoreApiCalls = 0;
    const subsBefore = flow.subscribe.mock.calls.length;
    act(() => {
      push([structuredClone(newer), structuredClone(older)]);
    });

    // Only pin_new mounted/rendered; pin_old did not re-render or resubscribe.
    expect(flow.useStoreApiCalls).toBe(1);
    expect(flow.subscribe.mock.calls.length - subsBefore).toBe(1);
    // Yet pin_old's transform moved synchronously to slot 1 (308px, 88px).
    const newEl = container.querySelector<HTMLElement>('[data-pin="pin_new"]')!;
    expect(newEl.style.transform).toBe('translate(330px, 88px) scale(0.5)');
    expect(oldEl.style.transform).toBe('translate(308px, 88px) scale(0.5)');

    // PIN_SHOW_EVENT for the shifted older pin opens its card cleanly.
    act(() => {
      window.dispatchEvent(new CustomEvent(PIN_SHOW_EVENT, { detail: { pinId: 'pin_old' } }));
    });
    expect(screen.getByRole('note').textContent).toContain('note pin_old');

    // Deleting pin_new shifts pin_old back to slot 0 with 0 PinBadge renders.
    flow.useStoreApiCalls = 0;
    act(() => {
      push([structuredClone(older)]);
    });
    expect(flow.useStoreApiCalls).toBe(0);
    expect(oldEl.style.transform).toBe('translate(330px, 88px) scale(0.5)');
  });

  it('re-renders only the resolved pin and still deletes from the expanded card', () => {
    const a = rawPin('pin_a', { anchor: { nodeId: 'n1' } });
    const b = rawPin('pin_b', { anchor: { x: 40, y: 60 } });
    push([a, b]);
    render(<PinLayer />);
    expect(flow.useStoreApiCalls).toBe(2);

    flow.useStoreApiCalls = 0;
    act(() => {
      push([
        structuredClone(a),
        structuredClone({
          ...b,
          status: 'resolved',
          reply: {
            agent: { id: 'droid', name: 'Droid', color: '#5B9DFF', verified: true },
            text: 'Fixed',
            at: '2026-10-10T14:05:00+00:00',
          },
        }),
      ]);
    });
    expect(flow.useStoreApiCalls).toBe(1);

    const badge = screen.getByRole('button', { name: /Note for agents on the canvas: note pin_b \(answered\)/ });
    fireEvent.click(badge);
    expect(screen.getByText('Fixed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    expect(spies.deletePin).toHaveBeenCalledWith('pin_b');
  });
});
