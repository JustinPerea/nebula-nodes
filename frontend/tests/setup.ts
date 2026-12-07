import '@testing-library/jest-dom';
import * as restoreCopy from '../src/components/projects/catalogRestoreCopy';
import { primeRestoreCopyForTests } from '../src/components/projects/restoreCopyLoader';

// PR #199: the restore copy loads lazily in the app;
// tests read it at once, as if loaded (restoreCopyLoader's own test unprimes it).
primeRestoreCopyForTests(restoreCopy);
import { stopWatchingBareLines, takeBareLines, watchBareLines } from './helpers/bareLines';

// PR #199: the project store's flows (store/projectFlows) load lazily
// in the app; tests read them at once, as if loaded. The loader says how
// (only a file whose graph holds the store has one); a test that resets
// modules calls it again after its re-import. No top-level await: the flows
// import the store, which imports the loader.
beforeEach(async () => {
  await (globalThis as { __nebulaPrimeProjectFlows?: () => Promise<void> }).__nebulaPrimeProjectFlows?.();
});

// JSDOM does not implement document.elementsFromPoint. Define a no-op stub so
// vi.spyOn can intercept it in tests that mock the return value. Guarded so
// pure-logic tests running under `@vitest-environment node` (no DOM) can still
// load this setup file.
if (typeof document !== 'undefined' && typeof document.elementsFromPoint !== 'function') {
  document.elementsFromPoint = (_x: number, _y: number): Element[] => []; // eslint-disable-line @typescript-eslint/no-unused-vars
}

class MockWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  readonly protocol = '';
  readonly extensions = '';
  readonly bufferedAmount = 0;
  binaryType: BinaryType = 'blob';
  readyState = MockWebSocket.CONNECTING;
  onopen: ((this: WebSocket, ev: Event) => unknown) | null = null;
  onmessage: ((this: WebSocket, ev: MessageEvent) => unknown) | null = null;
  onerror: ((this: WebSocket, ev: Event) => unknown) | null = null;
  onclose: ((this: WebSocket, ev: CloseEvent) => unknown) | null = null;

  constructor(url: string | URL) {
    super();
    this.url = String(url);
  }

  send(): void {
    // Unit tests do not exercise live backend socket transport.
  }

  close(): void {
    this.readyState = MockWebSocket.CLOSED;
  }
}

globalThis.WebSocket = MockWebSocket as unknown as typeof WebSocket;

// Route retirement reads a fixed day, not the wall clock (lib/directRoute.ts
// todayIso). DIRECT_RETIRES moves a model off its maker's API on a set date
// (gpt-image-1.5 on 2026-12-01), so a test that read today's date changed its
// answer the day that date passed. backend/tests/conftest.py fixes the same
// day for node_route. A test that fakes Date (vi.useFakeTimers) has chosen its
// own day, and gets it.
{
  const realDate = globalThis.Date;
  (globalThis as { __nebulaRetirementDay?: () => string | null }).__nebulaRetirementDay = () =>
    (globalThis.Date === realDate ? '2026-11-30' : null);
}

// Module state a store keeps between tests that its harness can't end (the
// graph store's holds waiting on an echo no fake backend sends): the store
// adds its reset here when it loads, and it runs after every test.
{
  const resets = new Set<() => void>();
  (globalThis as { __nebulaTestResets?: Set<() => void> }).__nebulaTestResets = resets;
  afterEach(() => { for (const reset of resets) reset(); });
}

// In test mode lib/backend.ts sends every request to http://localhost:8000,
// where a developer's own Nebula may be running. A request a test forgot to
// mock must never reach it: it would act on (or be refused by) the real app,
// and its answer would arrive at a time that depends on the machine, leaking
// into whichever test runs then (2026-10-20: the autosave "Invalid project ID"
// flake). So a request to this machine (localhost, 127.x, 0.0.0.0, [::1]) is
// refused here at once, without touching the network, and the test that sent
// it fails: the afterEach below names the method and URL. Mock the request (vi.mock the api module, or stub fetch for
// the test); tests that stub fetch themselves replace this fetch.
{
  const realFetch = globalThis.fetch;
  // Every name that reaches this machine's own ports: localhost (and its
  // subdomains), all of 127.0.0.0/8, 0.0.0.0 (which macOS and Linux connect
  // to the local listener) and the IPv6 forms of those. `URL` normalizes
  // IPv4 spellings like 2130706433 to dotted form first.
  const isLoopback = (host: string) => host === 'localhost' || host.endsWith('.localhost')
    || /^127\.\d+\.\d+\.\d+$/.test(host) || host === '0.0.0.0'
    || host === '[::1]' || host === '[::]' || /^\[::ffff:(7f[0-9a-f]{2}:[0-9a-f]{1,4}|0:0)\]$/.test(host);
  const unmocked: { request: string; test: string | null }[] = [];
  const currentTest = () => {
    try {
      return expect.getState().currentTestName ?? null;
    } catch {
      return null;
    }
  };
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let host = '';
    try {
      host = new URL(raw, typeof window !== 'undefined' ? window.location.href : 'http://localhost/').hostname;
    } catch { /* Not a URL: let the real fetch say so. */ }
    if (isLoopback(host)) {
      const method = (init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
      unmocked.push({ request: `${method} ${raw}`, test: currentTest() });
      return Promise.reject(new TypeError(`fetch failed: unmocked ${method} ${raw}: tests never reach a local server`));
    }
    return realFetch(input, init);
  }) as typeof fetch;

  const failOnUnmocked = (when: string) => {
    if (unmocked.length === 0) return;
    const sent = unmocked.splice(0);
    const now = currentTest();
    // A request recorded in another test (or between tests) says so.
    const line = ({ request, test }: (typeof sent)[number]) =>
      `  ${request}${test === now ? '' : test ? ` (sent during "${test}")` : ' (sent between tests)'}`;
    throw new Error(
      `${sent.length} unmocked request${sent.length === 1 ? '' : 's'} to a local server ${when} (refused, never sent):\n`
        + sent.map(line).join('\n')
        + '\nMock them in this test file (see tests/setup.ts). One sent by a timer or promise an earlier test\n'
        + 'left running is reported in the test that was running when it was sent.',
    );
  };
  afterEach(() => failOnUnmocked('by the end of this test'));
  // A request a file's last test leaves queued (a promise chain, a 0 ms timer)
  // goes out after its afterEach. Give such work a few real turns before the
  // file ends, with the real timer captured here because a file may leave
  // fake timers on. A request later than that is still refused, unreported.
  const realSetTimeout = globalThis.setTimeout;
  const settle = () => new Promise<void>((resolve) => { realSetTimeout(resolve, 0); });
  afterAll(async () => {
    for (let turn = 0; turn < 3; turn += 1) await settle();
    failOnUnmocked('after the last test in this file');
  });
}

// PR #204: a runtime ratchet for the one-notice rule
// (tests/helpers/bareLines.ts): after each test, a "connected as you" line the page showed outside
// a registered element fails it, naming the line.
if (typeof document !== 'undefined' && typeof MutationObserver === 'function') {
  watchBareLines();
  afterEach(() => {
    const found = takeBareLines();
    if (found.length === 0) return;
    throw new Error(`${found.length} "connected as you" line${found.length === 1 ? '' : 's'} rendered without registering `
      + '(render it through <LineText>, components/LineText.tsx):\n'
      + found.map((text) => `  ${text}`).join('\n'));
  });
  // Disconnected before jsdom's teardown, so no change after it runs
  // the walk on a document that is gone.
  afterAll(() => stopWatchingBareLines());
}
