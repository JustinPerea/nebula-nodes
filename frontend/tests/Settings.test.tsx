import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within, cleanup } from '@testing-library/react';

// ---------------------------------------------------------------------------
// Mocks — must be set up before importing components
// ---------------------------------------------------------------------------

const getSettingsMock = vi.fn();
const updateSettingsMock = vi.fn();
const updateCredentialMock = vi.fn();
const deleteSettingsApiKeyMock = vi.fn();
const getKreaConnectionMock = vi.fn();
const connectKreaMock = vi.fn();
const checkKreaConnectionMock = vi.fn();
const disconnectKreaMock = vi.fn();
const getKreaPlansMock = vi.fn();
const startKreaTrialMock = vi.fn();
const providerApiFetchMock = vi.fn();
const getOutsideSpendMock = vi.fn();
const createConnectedAppMock = vi.fn();
const setConnectedAppLimitMock = vi.fn();
const revokeConnectedAppMock = vi.fn();
const fetchPersonalAgentsMock = vi.fn(async () => ({ warningAcknowledged: false, agents: [] }));
const updatePersonalAgentMock = vi.fn();
const createPersonalAgentMock = vi.fn();
const deletePersonalAgentMock = vi.fn();

vi.mock('../src/lib/backend', async (original) => ({
  ...await original<typeof import('../src/lib/backend')>(),
  apiFetch: (...args: unknown[]) => providerApiFetchMock(...args),
}));

vi.mock('../src/lib/api', () => ({
  getSettings: (...args: unknown[]) => getSettingsMock(...args),
  updateSettings: (...args: unknown[]) => updateSettingsMock(...args),
  updateCredential: (...args: unknown[]) => updateCredentialMock(...args),
  deleteSettingsApiKey: (...args: unknown[]) => deleteSettingsApiKeyMock(...args),
  getOutsideSpend: (...args: unknown[]) => getOutsideSpendMock(...args),
  createConnectedApp: (...args: unknown[]) => createConnectedAppMock(...args),
  setConnectedAppLimit: (...args: unknown[]) => setConnectedAppLimitMock(...args),
  setConnectedAppColor: vi.fn(),
  revokeConnectedApp: (...args: unknown[]) => revokeConnectedAppMock(...args),
  fetchPersonalAgents: (...args: unknown[]) => fetchPersonalAgentsMock(...args),
  updatePersonalAgent: (...args: unknown[]) => updatePersonalAgentMock(...args),
  createPersonalAgent: (...args: unknown[]) => createPersonalAgentMock(...args),
  deletePersonalAgent: (...args: unknown[]) => deletePersonalAgentMock(...args),
  antigravityAction: vi.fn(),
}));

// The line at the top of Settings (settings.restored, design, PR #203)
// has its own module and tests (tests/lib/idolRound19Review18.test.tsx):
// none here, so the fetch counts below stay the panel's own.
vi.mock('../src/lib/settingsNotice', async (original) => ({
  ...await original<typeof import('../src/lib/settingsNotice')>(),
  getSettingsNotice: vi.fn().mockResolvedValue(null),
  dismissSettingsNotice: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/lib/kreaConnection', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/kreaConnection')>(),
  getKreaConnection: (...args: unknown[]) => getKreaConnectionMock(...args),
  connectKrea: (...args: unknown[]) => connectKreaMock(...args),
  checkKreaConnection: (...args: unknown[]) => checkKreaConnectionMock(...args),
  disconnectKrea: (...args: unknown[]) => disconnectKreaMock(...args),
  getKreaPlans: (...args: unknown[]) => getKreaPlansMock(...args),
  startKreaTrial: (...args: unknown[]) => startKreaTrialMock(...args),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

import { Settings } from '../src/components/panels/Settings';
import { useUIStore } from '../src/store/uiStore';
import { useGraphStore } from '../src/store/graphStore';
import { useSettingsDraftStore } from '../src/store/settingsDraftStore';
import { useProviderReadinessStore } from '../src/store/providerReadinessStore';
import { resetSettingsWrites } from '../src/lib/settingsWrites';
import { resetRunCostConfirmMigration } from '../src/lib/runCostConfirm';
import { readServiceAccount } from '../src/components/panels/settings/rowHelpers';
import { PROVIDER_KEYS } from '../src/lib/providerCatalog';
import { SETTINGS_SAVED_EVENT } from '../src/lib/settingsSignal';
import { TAB_ID } from '../src/lib/tabId';
import { wsClient } from '../src/lib/wsClient';
import '../src/store/settingsChangedSocket';
import { ConnectionLostError, RequestFailedError } from '../src/lib/errorCopy';

// ---------------------------------------------------------------------------
// Setup and helpers
// ---------------------------------------------------------------------------

const INITIAL_UI_STATE = { ...useUIStore.getState() };
const INITIAL_DRAFT_STATE = { ...useSettingsDraftStore.getState() };
const KREA_URL = 'https://www.krea.ai/auth/v1/oauth/authorize?state=test';

beforeEach(() => {
  useProviderReadinessStore.getState().invalidate();
  resetSettingsWrites();
  resetRunCostConfirmMigration();
  providerApiFetchMock.mockReset();
  useSettingsDraftStore.setState(INITIAL_DRAFT_STATE, true);
  useUIStore.setState(INITIAL_UI_STATE, true);
  useUIStore.setState((state) => ({
    panels: { ...state.panels, settings: { ...state.panels.settings, visible: true } },
  }));
  getSettingsMock.mockReset();
  updateSettingsMock.mockReset().mockResolvedValue({ status: 'ok' });
  updateCredentialMock.mockReset().mockResolvedValue({ status: 'updated' });
  deleteSettingsApiKeyMock.mockReset().mockResolvedValue({ status: 'removed' });
  getOutsideSpendMock.mockReset().mockResolvedValue({ outside: { spentUsd: 0, kreaPlanRuns: 0 }, apps: [] });
  createConnectedAppMock.mockReset();
  setConnectedAppLimitMock.mockReset();
  revokeConnectedAppMock.mockReset().mockResolvedValue({ status: 'revoked' });
  getKreaConnectionMock.mockReset().mockResolvedValue({ status: 'disconnected' });
  connectKreaMock.mockReset().mockResolvedValue({ status: 'connecting', authorizationUrl: KREA_URL });
  checkKreaConnectionMock.mockReset().mockResolvedValue({ status: 'connected', tools: ['list_models'] });
  disconnectKreaMock.mockReset().mockResolvedValue({ status: 'disconnected' });
  getKreaPlansMock.mockReset();
  startKreaTrialMock.mockReset();
  vi.spyOn(window, 'open').mockReturnValue(null);
  delete (window as Record<string, unknown>).nebulaDesktop;
});

afterEach(() => {
  useProviderReadinessStore.getState().invalidate();
  vi.useRealTimers();
  delete (window as Record<string, unknown>).nebulaDesktop;
  vi.restoreAllMocks();
});

function setupDesktopBridge(overrides?: {
  set?: (provider: string, key: string) => Promise<unknown>;
  clear?: (provider: string) => Promise<unknown>;
  revert?: (writeId: string) => Promise<unknown>;
  commit?: (writeId: string) => Promise<unknown>;
  plaintextKeyWarning?: string[];
  kreaOpen?: (url: string) => Promise<unknown>;
  choose?: (defaultPath?: string) => Promise<unknown>;
}) {
  const credentials = Object.freeze({
    set: overrides?.set ?? vi.fn().mockResolvedValue({ ok: true, writeId: 'w-set' }),
    has: vi.fn().mockResolvedValue({ ok: true, has: false }),
    clear: overrides?.clear ?? vi.fn().mockResolvedValue({ ok: true, writeId: 'w-clear' }),
    revert: overrides?.revert ?? vi.fn().mockResolvedValue({ ok: true }),
    commit: overrides?.commit ?? vi.fn().mockResolvedValue({ ok: true }),
  });
  const folders = Object.freeze({ choose: overrides?.choose ?? vi.fn().mockResolvedValue({ ok: true, path: null }) });
  (window as Record<string, unknown>).nebulaDesktop = Object.freeze({
    platform: 'darwin',
    shell: 'electron',
    apiBaseUrl: 'http://127.0.0.1:9999',
    wsBaseUrl: 'ws://127.0.0.1:9999',
    credentials,
    folders,
    migration: Object.freeze({ status: vi.fn(), retry: vi.fn() }),
    ...(overrides?.kreaOpen ? { kreaLinks: Object.freeze({ open: overrides.kreaOpen }) } : {}),
    plaintextKeyWarning: Object.freeze(overrides?.plaintextKeyWarning ?? []),
  });
  return { credentials, folders };
}

/** Render with these saved settings and wait for the Providers tab. The run
 * cost threshold is saved unless a test says otherwise (an older settings file
 * without it makes the panel copy this browser's value over once). */
async function renderSettings(settings: Record<string, unknown> = { apiKeys: {} }) {
  getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, ...settings });
  const rendered = render(<Settings />);
  // The file's first render loads the panel's modules: under load it can
  // pass findByRole's 1 s default (PR #203).
  await screen.findByRole('searchbox', { name: 'Search providers and models' }, { timeout: 5000 });
  return rendered;
}

function healthResponse(providers: Record<string, string>) {
  const now = new Date().toISOString();
  return new Response(JSON.stringify({ providers: Object.fromEntries(Object.entries(providers)
    .map(([name, status]) => [name, { configured: status !== 'not_configured', status, last_checked: now }])) }));
}

function list(name: RegExp) {
  return screen.getByRole('region', { name });
}

function rowNames(region: HTMLElement) {
  return [...region.querySelectorAll('.settings-row__name')].map((node) => node.textContent);
}

function row(label: string) {
  const name = [...document.querySelectorAll('.settings-row__name')].find((node) => node.textContent === label);
  if (!name) throw new Error(`No row ${label}`);
  return name.closest('.settings-row') as HTMLElement;
}

function openTab(name: 'Providers' | 'Preferences' | 'Storage') {
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
}

async function addKey(label: string, value: string) {
  fireEvent.click(screen.getByRole('button', { name: `Add ${label} API key` }));
  const input = await screen.findByLabelText(`${label} API key`);
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.closest('form')!);
}

function removeKey(label: string) {
  fireEvent.click(screen.getByRole('button', { name: `Manage ${label}` }));
  fireEvent.click(screen.getByRole('button', { name: `Remove ${label} API key` }));
  fireEvent.click(screen.getByRole('button', { name: `Confirm removing the ${label} API key` }));
}

// ---------------------------------------------------------------------------
// Shell: loading, tabs, closing
// ---------------------------------------------------------------------------

describe('Settings shell', () => {
  it('opens on Providers with the tab focused, three tabs and no panel-wide Save', async () => {
    await renderSettings();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Providers', 'Preferences', 'Storage']);
    await waitFor(() => expect(screen.getByRole('tab', { name: /Providers/ })).toHaveFocus());
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'settings-tab-providers');
    expect(screen.queryByRole('button', { name: /Save Settings/ })).not.toBeInTheDocument();
    expect(providerApiFetchMock).not.toHaveBeenCalled();
  });

  it('moves between tabs with the arrow, Home and End keys', async () => {
    await renderSettings();
    const providers = screen.getByRole('tab', { name: /Providers/ });
    fireEvent.keyDown(providers, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Preferences' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Preferences' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Preferences' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Storage' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Storage' }), { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Providers/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Providers/ })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Storage' })).toHaveAttribute('tabindex', '-1');
  });

  // Design: ""Check your connection" sends people to their Wi-Fi, but
  // the backend is on this computer." No answer reads design's server line; an
  // answer reads its own reason, never "the backend isn't running".
  it.each([
    [new ConnectionLostError(new TypeError('Failed to fetch')),
      'Nebula couldn’t check Krea because the server isn’t answering. Check that Nebula is running, then try again.'],
    [new RequestFailedError('Couldn’t check the Krea connection.', 503), 'Nebula couldn’t check Krea because the server didn’t respond. Try again.'],
  ])("Krea's first check says why it failed (%#)", async (error, line) => {
    getKreaConnectionMock.mockReset().mockRejectedValue(error);
    await renderSettings();
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(screen.queryByText(/backend is running/)).toBeNull();
  });

  it('counts connected providers on the Providers tab', async () => {
    getKreaConnectionMock.mockResolvedValue({ status: 'connected' });
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa', FAL_KEY: '***bbbb', GOOGLE_API_KEY: '' } });
    await waitFor(() => expect(screen.getByRole('tab', { name: /Providers/ })).toHaveTextContent('Providers3'));
  });

  // error-copy (design): a retry surface shows the heading and the short
  // reason ("the button is the retry"); on 1fc3d846 this always said
  // "Settings couldn't load. Check that the Nebula backend is running."
  it.each([
    // Design: with no answer, the unified line in full.
    [new ConnectionLostError(new TypeError('Failed to fetch'), { heading: 'Couldn’t load your API keys.' }),
      'Nebula couldn’t load your API keys because the server isn’t answering. Try again.'],
    [new RequestFailedError('Couldn’t load your API keys.', 503), 'Nebula couldn’t load your API keys because the server didn’t respond. Try again.'],
    [new RequestFailedError('Couldn’t load your API keys.', 400), 'Nebula couldn’t load your API keys because the server didn’t accept it. Try again.'],
    // PR #203: a settings file the backend can't read says so, with its path
    // (the backend's 409 line; it used to answer a cut-short file with a 500).
    [new RequestFailedError('Couldn’t load your API keys.', 409, { detail: 'Nebula can’t read ~/.nebula/settings.json. Fix the file, then try again.' }),
      'Nebula couldn’t load your API keys. Nebula can’t read ~/.nebula/settings.json. Fix the file, then try again.'],
  ])('a failed first load says one because line beside Try again (%#)', async (error, reason) => {
    getSettingsMock.mockRejectedValueOnce(error);
    render(<Settings />);
    const alert = await screen.findByRole('alert');
    expect(alert.querySelector('.failure-lines__heading')).toBeNull();
    expect(alert.querySelector('.failure-lines__reason')?.textContent).toBe(reason);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('keeps a failed first load actionable, and Try again loads the panel', async () => {
    getSettingsMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: {} });
    render(<Settings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Nebula couldn’t load your API keys because the server didn’t accept it. Try again.');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('searchbox', { name: 'Search providers and models' });
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('shows nothing editable until the first load finishes', async () => {
    getSettingsMock.mockReturnValue(new Promise(() => {}));
    render(<Settings />);
    expect(screen.getByText('Loading settings…')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('button', { name: /Add .* key/ })).not.toBeInTheDocument();
  });

  it('retries an initial read if a newer credential cache refresh overtakes it', async () => {
    let finishLoad!: (value: Record<string, unknown>) => void;
    getSettingsMock.mockReturnValueOnce(new Promise<Record<string, unknown>>((resolve) => { finishLoad = resolve; }))
      .mockResolvedValueOnce({ runCostConfirmUsd: 1, apiKeys: { FAL_KEY: '***current' }, kreaConnectionMode: 'mcp' });
    render(<Settings />);
    act(() => useUIStore.getState().setSettingsCache({ FAL_KEY: '***current' }, 'mcp'));
    await act(async () => finishLoad({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***outdated' } }));
    await screen.findByRole('searchbox');
    expect(rowNames(list(/^Connected/))).toContain('fal.ai');
    expect(rowNames(list(/^Connected/))).not.toContain('OpenAI');
    expect(useUIStore.getState().settingsCache.apiKeys).toEqual({ FAL_KEY: '***current' });
    expect(getSettingsMock).toHaveBeenCalledTimes(2);
    expect(providerApiFetchMock).not.toHaveBeenCalled();
  });

  it('closes on Escape from a tab and restores the opener', async () => {
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: {} });
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    useUIStore.getState().setLeftDock('settings');
    const rendered = render(<Settings />);
    try {
      const tab = await screen.findByRole('tab', { name: /Providers/ });
      await waitFor(() => expect(tab).toHaveFocus());
      fireEvent.keyDown(tab, { key: 'Escape' });
      expect(useUIStore.getState().panels.settings.visible).toBe(false);
      await waitFor(() => expect(opener).toHaveFocus());
    } finally {
      rendered.unmount();
      opener.remove();
    }
  });
});

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

describe('Settings — providers list and search', () => {
  it('lists connected providers first and sorts the rest by how many nodes they unlock', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    expect(rowNames(list(/^Connected/))).toEqual(['OpenAI']);
    const toAdd = rowNames(list(/^Add a provider/));
    expect(toAdd).not.toContain('OpenAI');
    expect(toAdd.indexOf('Krea · API key')).toBeLessThan(toAdd.indexOf('fal.ai'));
    expect(toAdd.indexOf('fal.ai')).toBeLessThan(toAdd.indexOf('Ideogram'));
    expect(toAdd.indexOf('Ideogram')).toBeLessThan(toAdd.indexOf('Anthropic'));
    expect(within(row('fal.ai')).getByText(/^\d+ nodes, including Kling V3$/)).toBeInTheDocument();
    expect(within(row('Ideogram')).getByText(/Ideogram 4/)).toBeInTheDocument();
  });

  it('says "Connect a provider" when nothing is connected yet', async () => {
    await renderSettings();
    expect(screen.queryByRole('region', { name: /^Connected/ })).not.toBeInTheDocument();
    expect(list(/^Connect a provider/)).toBeInTheDocument();
  });

  it('finds every provider that runs a model by name, and Escape clears the search, not the panel', async () => {
    await renderSettings({ apiKeys: { GOOGLE_API_KEY: '***gggg' } });
    const search = screen.getByRole('searchbox', { name: 'Search providers and models' });
    fireEvent.change(search, { target: { value: 'Veo' } });
    const names = [...rowNames(list(/^Connected/)), ...rowNames(list(/^Add a provider/))];
    expect(names).toEqual(expect.arrayContaining(['Google · Gemini API', 'Google · Vertex AI', 'fal.ai']));
    expect(names).not.toContain('Anthropic');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(search).toHaveValue('');
    expect(useUIStore.getState().panels.settings.visible).toBe(true);
    fireEvent.change(search, { target: { value: 'zzzz-no-such-model' } });
    expect(screen.getByText('No provider runs “zzzz-no-such-model”.')).toBeInTheDocument();
  });
});

describe('Settings — adding, replacing and removing keys (browser)', () => {
  it('finds Exa by either node and shows a saved key without claiming verification', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ Exa: 'configured_unverified' }));
    await renderSettings();
    const search = screen.getByRole('searchbox', { name: 'Search providers and models' });
    for (const value of ['Exa Search', 'Exa Contents']) {
      fireEvent.change(search, { target: { value } });
      expect(row('Exa')).toBeInTheDocument();
    }
    await addKey('Exa', 'fixture-exa-1234');
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('Exa'));
    expect(updateSettingsMock.mock.calls).toEqual([[{ apiKeys: { EXA_API_KEY: 'fixture-exa-1234' } }]]);
    await waitFor(() => expect(providerApiFetchMock).toHaveBeenCalledOnce());
    expect(providerApiFetchMock.mock.calls).toEqual([['/api/health/providers?refresh=true']]);
    expect(within(row('Exa')).getByText('Saved')).toBeInTheDocument();
    expect(useUIStore.getState().settingsCache.apiKeys.EXA_API_KEY).toBe('***1234');
  });

  it('saves one key on its own, moves it to Connected, focuses it and checks it once', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ Ideogram: 'invalid' }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    expect(providerApiFetchMock).not.toHaveBeenCalled();
    await addKey('Ideogram', '  fixture-ideogram  ');
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('Ideogram'));
    expect(updateSettingsMock.mock.calls).toEqual([[{ apiKeys: { IDEOGRAM_API_KEY: 'fixture-ideogram' } }]]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Manage Ideogram' })).toHaveFocus());
    await waitFor(() => expect(within(row('Ideogram')).getByText('Key rejected')).toBeInTheDocument());
    expect(providerApiFetchMock.mock.calls).toEqual([['/api/health/providers?refresh=true']]);
    expect(screen.getByText('Ideogram key saved. Checking it now.')).toBeInTheDocument();
    expect(useUIStore.getState().settingsCache.apiKeys).toEqual({ OPENAI_API_KEY: '***aaaa', IDEOGRAM_API_KEY: '***gram' });
  });

  it('keeps the check when the app reads back the same keys after a save', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ Ideogram: 'valid' }));
    await renderSettings({ apiKeys: {} });
    await addKey('Ideogram', 'fixture-ideogram');
    await waitFor(() => expect(within(row('Ideogram')).getByText('Connected')).toBeInTheDocument());
    act(() => useUIStore.getState().setSettingsCache({ ...useUIStore.getState().settingsCache.apiKeys }));
    expect(within(row('Ideogram')).getByText('Connected')).toBeInTheDocument();
    act(() => useUIStore.getState().setSettingsCache({ IDEOGRAM_API_KEY: '***diff' }));
    expect(within(row('Ideogram')).queryByText('Connected')).not.toBeInTheDocument();
  });

  it.each([
    ['valid', 'Connected'], ['invalid', 'Key rejected'], ['unauthorized', 'No API access'],
    ['insufficient_credits', 'Out of credits'], ['error', 'Couldn’t check'], ['configured_unverified', 'Saved'],
  ])('shows a %s check as "%s" only after Check connections', async (status, text) => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ OpenAI: status }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    expect(within(row('OpenAI')).getByText('Saved')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check connections' }));
    expect(await within(row('OpenAI')).findByText(text)).toBeInTheDocument();
    expect(providerApiFetchMock).toHaveBeenCalledOnce();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('keeps the typed key and shows an error when saving fails, without checking', async () => {
    updateSettingsMock.mockRejectedValueOnce(new Error('offline'));
    await renderSettings();
    await addKey('Anthropic', 'fixture-anthropic');
    expect(await screen.findByRole('alert')).toHaveTextContent("The key couldn’t be saved. Your text is still here; try again.");
    expect(screen.getByLabelText('Anthropic API key')).toHaveValue('fixture-anthropic');
    expect(rowNames(list(/^Connect a provider/))).toContain('Anthropic');
    expect(providerApiFetchMock).not.toHaveBeenCalled();
  });

  it('cancels key entry with Escape, discarding the text, without closing Settings', async () => {
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Add Anthropic API key' }));
    const input = await screen.findByLabelText('Anthropic API key');
    await waitFor(() => expect(input).toHaveFocus());
    fireEvent.change(input, { target: { value: 'half-typed' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByLabelText('Anthropic API key')).not.toBeInTheDocument();
    expect(useUIStore.getState().panels.settings.visible).toBe(true);
    expect(useSettingsDraftStore.getState().keyDrafts).toEqual({});
    expect(screen.getByRole('button', { name: 'Add Anthropic API key' })).toHaveFocus();
  });

  it('keeps unsaved key text when Settings closes and reopens, but never in browser storage', async () => {
    const rendered = await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Add Anthropic API key' }));
    fireEvent.change(await screen.findByLabelText('Anthropic API key'), { target: { value: 'fixture-secret' } });
    rendered.unmount();
    await renderSettings();
    expect(screen.getByLabelText('Anthropic API key')).toHaveValue('fixture-secret');
    expect(JSON.stringify({ ...localStorage })).not.toContain('fixture-secret');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('fixture-secret');
  });

  it('undoes a newly added key from the notice', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({}));
    await renderSettings();
    await addKey('Anthropic', 'fixture-anthropic');
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(deleteSettingsApiKeyMock).toHaveBeenCalledWith('ANTHROPIC_API_KEY'));
    await waitFor(() => expect(rowNames(list(/^Connect a provider/))).toContain('Anthropic'));
    expect(screen.getByText('Anthropic key removed.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add Anthropic API key' })).toHaveFocus());
  });

  it('replaces a saved key without offering Undo (the old key is gone)', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ OpenAI: 'valid' }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    expect(screen.getByRole('button', { name: 'Replace key' })).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Open OpenAI keys' })).toHaveAttribute('href', 'https://platform.openai.com/api-keys');
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    const input = await screen.findByLabelText('OpenAI API key');
    fireEvent.change(input, { target: { value: 'fixture-new' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('OpenAI key saved. Checking it now.');
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    expect(updateSettingsMock.mock.calls).toEqual([[{ apiKeys: { OPENAI_API_KEY: 'fixture-new' } }]]);
  });

  it('names the Hugging Face credential a token, optional, with design\'s helper line and its other lines in order (PR #203)', async () => {
    await renderSettings({ apiKeys: {} });
    const hf = row('Hugging Face');
    expect(hf).toHaveTextContent('Optional. Lets Idol use your own allowance.');
    expect(hf).not.toHaveTextContent('Needed to run Idol.');
    fireEvent.click(within(hf).getByRole('button', { name: 'Add Hugging Face token' }));
    expect(await screen.findByLabelText('Hugging Face token')).toBeInTheDocument();
    expect(screen.queryByLabelText('Hugging Face API key')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show Hugging Face token' })).toBeInTheDocument();
    // Design: the instruction, the link (opening outside Nebula), then the caveat.
    const link = screen.getByRole('link', { name: /^Open Hugging Face tokens/ });
    expect(link).toHaveAttribute('href', 'https://huggingface.co/settings/tokens');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    const text = row('Hugging Face').textContent ?? '';
    const order = [
      'Create a fine-grained token in your Hugging Face settings and give it no repository access. Nebula uses it only for Idol’s GPU time on Hugging Face.',
      'Open Hugging Face tokens',
      // Design, PR #203, verbatim.
      'With your token, Idol runs on your Hugging Face allowance. With Hugging Face PRO, time past your allowance uses your prepaid Hugging Face credits.',
    ].map((line) => text.indexOf(line));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // One link to the token page, not a second one beside it.
    expect(within(row('Hugging Face')).getAllByRole('link').map((each) => each.getAttribute('href')))
      .toEqual(['https://huggingface.co/settings/tokens']);
  });

  it('trims a pasted Hugging Face token\'s spaces and line breaks without a word (PR #203)', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ 'Hugging Face': 'valid' }));
    await renderSettings({ apiKeys: {} });
    fireEvent.click(within(row('Hugging Face')).getByRole('button', { name: 'Add Hugging Face token' }));
    const input = await screen.findByLabelText('Hugging Face token');
    fireEvent.change(input, { target: { value: '  hf_fixture0123\r\n' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('Hugging Face token saved. Checking it now.');
    expect(updateSettingsMock.mock.calls).toEqual([[{ apiKeys: { HF_TOKEN: 'hf_fixture0123' } }]]);
    expect(document.querySelector('.settings-row__error')).toBeNull();
  });

  it('trims a byte-order mark and zero-width spaces as the agent gate and the run do (PR #203)', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ 'Hugging Face': 'valid' }));
    await renderSettings({ apiKeys: {} });
    fireEvent.click(within(row('Hugging Face')).getByRole('button', { name: 'Add Hugging Face token' }));
    const input = await screen.findByLabelText('Hugging Face token');
    // Only invisible characters: nothing to save.
    fireEvent.change(input, { target: { value: '\u200b\ufeff' } });
    expect(screen.getByRole('button', { name: 'Save token' })).toBeDisabled();
    fireEvent.change(input, { target: { value: '\ufeffhf_fixture0123\u200b' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('Hugging Face token saved. Checking it now.');
    expect(updateSettingsMock.mock.calls).toEqual([[{ apiKeys: { HF_TOKEN: 'hf_fixture0123' } }]]);
  });

  it.each(['hf_abc def', 'hf_abc’def', 'hf_été', 'hf_abc\tdef'])(
    'refuses a Hugging Face token with a character tokens can\'t have, by the field (%j)', async (bad) => {
      await renderSettings({ apiKeys: {} });
      fireEvent.click(within(row('Hugging Face')).getByRole('button', { name: 'Add Hugging Face token' }));
      const input = await screen.findByLabelText('Hugging Face token');
      fireEvent.change(input, { target: { value: bad } });
      fireEvent.submit(input.closest('form')!);
      await waitFor(() => expect(document.querySelector('.settings-row__error')).toHaveTextContent(
        'This token has a character Hugging Face tokens can’t have. Copy it again from Hugging Face, then paste it here.'));
      expect(document.querySelector('.settings-row__error')).toHaveAttribute('role', 'alert');
      expect(updateSettingsMock).not.toHaveBeenCalled();
      // The text stays in the field to fix.
      expect(screen.getByLabelText('Hugging Face token')).toHaveValue(bad);
    });

  it('wraps the Hugging Face helper and a long name list instead of cutting them (PR #203; design, copy sweep)', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const summary = row('Hugging Face').querySelector('.settings-row__summary');
    expect(summary).toHaveTextContent('Optional. Lets Idol use your own allowance.');
    expect(summary).toHaveClass('settings-row__summary--wrap');
    expect(summary?.textContent).not.toMatch(/…$/);
    // A list of node names wraps too when it is wider than the column (design, copy sweep): no summary is cut with "…".
    const css = (await import('node:fs')).readFileSync(`${process.cwd()}/src/styles/settings.css`, 'utf8');
    const base = css.match(/\.settings-row__summary\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(base).toMatch(/white-space:\s*normal/);
    expect(base).not.toMatch(/text-overflow:\s*ellipsis|white-space:\s*nowrap|overflow:\s*hidden/);
    const rule = css.match(/\.settings-row__summary--wrap\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rule).toMatch(/white-space:\s*normal/);
    expect(rule).toMatch(/text-overflow:\s*clip/);
  });

  it('opens Hugging Face tokens from the manage view with a token set (PR #203)', async () => {
    await renderSettings({ apiKeys: { HF_TOKEN: '***aaaa', OPENAI_API_KEY: '***bbbb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage Hugging Face' }));
    const link = within(row('Hugging Face')).getByRole('link', { name: 'Open Hugging Face tokens' });
    expect(link).toHaveAttribute('href', 'https://huggingface.co/settings/tokens');
    expect(link).toHaveTextContent('Open Hugging Face tokens ↗');
    expect(within(row('Hugging Face')).getAllByRole('link')).toHaveLength(1);
    // Every other key is named the same way, by its provider (design, PR #203).
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    expect(within(row('OpenAI')).getByRole('link', { name: 'Open OpenAI keys' })).toHaveTextContent('Open OpenAI keys ↗');
  });

  it('keeps the actions on the key together and puts its page on its own line, every provider (PR #203)', async () => {
    await renderSettings({ apiKeys: { HF_TOKEN: '***aaaa', OPENAI_API_KEY: '***bbbb' } });
    // Each in its provider's own noun (design, PR #203): a Hugging Face token.
    for (const [name, words, noun] of [['Hugging Face', 'Open Hugging Face tokens', 'token'], ['OpenAI', 'Open OpenAI keys', 'key']] as const) {
      fireEvent.click(screen.getByRole('button', { name: `Manage ${name}` }));
      const manage = row(name).querySelector('.settings-row__manage')!;
      // [Replace key] and [Remove] on one row, and nothing else on it.
      const buttons = manage.querySelector('.settings-row__buttons')!;
      expect([...buttons.children].map((child) => child.textContent)).toEqual([`Replace ${noun}`, 'Remove']);
      expect(buttons.querySelector('a')).toBeNull();
      // The page link on its own line, right under "Saved key ending in …".
      const lines = [...manage.children];
      const saved = lines.findIndex((line) => new RegExp(`^Saved ${noun} ending in `).test(line.textContent ?? ''));
      expect(saved).toBeGreaterThan(-1);
      const link = lines[saved + 1];
      expect(link.tagName).toBe('P');
      expect(link.children).toHaveLength(1);
      expect(within(link as HTMLElement).getByRole('link', { name: words })).toHaveTextContent(`${words} ↗`);
    }
  });

  it('removes a Hugging Face token by its name', async () => {
    await renderSettings({ apiKeys: { HF_TOKEN: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage Hugging Face' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Hugging Face token' }));
    expect(screen.getByRole('group', { name: 'Remove the Hugging Face token?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm removing the Hugging Face token' })).toBeInTheDocument();
  });

  it('asks before removing: Keep and Escape back out without deleting or closing', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove OpenAI API key' }));
    expect(screen.getByRole('button', { name: 'Keep' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove OpenAI API key' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Keep' }), { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Keep' })).not.toBeInTheDocument();
    // The row is still open: the first Escape backs out of the confirmation only.
    expect(screen.getByRole('button', { name: 'Replace key' })).toBeInTheDocument();
    expect(useUIStore.getState().panels.settings.visible).toBe(true);
    expect(deleteSettingsApiKeyMock).not.toHaveBeenCalled();
  });

  it('removes a key on the second press and moves the row back to the add list', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa', FAL_KEY: '***ffff' } });
    removeKey('OpenAI');
    await waitFor(() => expect(rowNames(list(/^Add a provider/))).toContain('OpenAI'));
    expect(deleteSettingsApiKeyMock.mock.calls).toEqual([['OPENAI_API_KEY']]);
    expect(useUIStore.getState().settingsCache.apiKeys).toEqual({ FAL_KEY: '***ffff' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add OpenAI API key' })).toHaveFocus());
    expect(screen.getByText('OpenAI key removed.')).toBeInTheDocument();
  });

  it('keeps the row and shows an error when removal fails', async () => {
    deleteSettingsApiKeyMock.mockRejectedValueOnce(new Error('offline'));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    removeKey('OpenAI');
    expect(await screen.findByRole('alert')).toHaveTextContent("The key couldn’t be removed. Try again.");
    expect(rowNames(list(/^Connected/))).toContain('OpenAI');
  });

  // Design: a 409 for a settings file Nebula can't read names the file
  // by its full path, in the row, as the backend said it.
  const UNREADABLE = 'Nothing was saved because Nebula can’t read the keys saved in /home/fixture/.nebula/settings.json. Fix “apiKeys” in that file, then try again.';
  const unreadable = () => new RequestFailedError('Couldn’t save your settings.', 409, { detail: UNREADABLE, code: 'keys_unreadable' });

  it('says the 409 line with the full path when a save can’t read the settings file', async () => {
    updateSettingsMock.mockRejectedValueOnce(unreadable());
    await renderSettings();
    await addKey('Anthropic', 'fixture-anthropic');
    expect((await screen.findByRole('alert')).textContent).toBe(UNREADABLE);
    expect(screen.getByLabelText('Anthropic API key')).toHaveValue('fixture-anthropic');
  });

  it('says the 409 line with the full path when a removal can’t read the settings file', async () => {
    deleteSettingsApiKeyMock.mockRejectedValueOnce(unreadable());
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    removeKey('OpenAI');
    expect((await screen.findByRole('alert')).textContent).toBe(UNREADABLE);
  });

  // Design, PR #203: a file Nebula may read but not change. The
  // line is picked by the code beside it, never by its words.
  const UNWRITABLE = 'Nothing was saved because Nebula isn’t allowed to change ~/.nebula/settings.json. '
    + 'Check the file’s permissions, then try again.';

  it('says the read-only line when Nebula isn’t allowed to change the settings file', async () => {
    updateSettingsMock.mockRejectedValueOnce(new RequestFailedError('Couldn’t save your settings.', 409,
      { detail: UNWRITABLE, code: 'settings_unwritable' }));
    await renderSettings();
    await addKey('Anthropic', 'fixture-anthropic');
    expect((await screen.findByRole('alert')).textContent).toBe(UNWRITABLE);
    expect(screen.getByLabelText('Anthropic API key')).toHaveValue('fixture-anthropic');
  });

  it('picks the line by the code: the same words with no code are any other 409', async () => {
    updateSettingsMock.mockRejectedValueOnce(new RequestFailedError('Couldn’t save your settings.', 409, { detail: UNREADABLE }));
    await renderSettings();
    await addKey('Anthropic', 'fixture-anthropic');
    expect(await screen.findByRole('alert')).toHaveTextContent("The key couldn’t be saved. Your text is still here; try again.");
  });

  it('keeps its own line for any other 409', async () => {
    updateSettingsMock.mockRejectedValueOnce(new RequestFailedError('Couldn’t save your settings.', 409, { detail: 'Something else.' }));
    await renderSettings();
    await addKey('Anthropic', 'fixture-anthropic');
    expect(await screen.findByRole('alert')).toHaveTextContent("The key couldn’t be saved. Your text is still here; try again.");
  });

  it('invalidates a running check when a key changes', async () => {
    let finishCheck!: (value: Response) => void;
    providerApiFetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finishCheck = resolve; }));
    deleteSettingsApiKeyMock.mockReturnValue(new Promise(() => {}));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa', FAL_KEY: '***ffff' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check connections' }));
    updateSettingsMock.mockResolvedValue({ status: 'ok' });
    await addKey('Anthropic', 'fixture-anthropic');
    providerApiFetchMock.mockReturnValue(new Promise(() => {}));
    await act(async () => finishCheck(healthResponse({ OpenAI: 'valid' })));
    expect(within(row('OpenAI')).queryByText('Connected')).not.toBeInTheDocument();
  });
});

describe('Settings — a key changed elsewhere while the panel is open (PR #203)', () => {
  const remote = (keys: string[]) => window.dispatchEvent(new CustomEvent(SETTINGS_SAVED_EVENT, { detail: { source: 'remote', keys } }));

  it('updates in place: other rows move with the spring, the row the person is in stays, and the draft is kept', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    // The person is typing an Anthropic key.
    fireEvent.click(screen.getByRole('button', { name: 'Add Anthropic API key' }));
    const input = await screen.findByLabelText('Anthropic API key');
    fireEvent.change(input, { target: { value: 'sk-ant-draft' } });
    expect(input).toHaveFocus();
    // A second window sets Anthropic's and fal.ai's keys.
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1,
      apiKeys: { OPENAI_API_KEY: '***aaaa', ANTHROPIC_API_KEY: '***bbbb', FAL_KEY: '***cccc' } });
    await act(async () => { remote(['ANTHROPIC_API_KEY', 'FAL_KEY']); });
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('fal.ai'));
    expect(row('fal.ai')).toHaveClass('settings-row--moved');
    // Anthropic stays where the person is, with their text and their focus.
    expect(rowNames(list(/^Add a provider/))).toContain('Anthropic');
    expect(screen.getByLabelText('Anthropic API key')).toHaveValue('sk-ant-draft');
    expect(screen.getByLabelText('Anthropic API key')).toHaveFocus();
    expect(useSettingsDraftStore.getState().keyDrafts.ANTHROPIC_API_KEY).toBe('sk-ant-draft');
    // Leaving it lets it move.
    fireEvent.click(within(row('Anthropic')).getByRole('button', { name: 'Cancel' }));
    act(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('Anthropic'));
  });

  it('a row with focus in it stays put until focus leaves it', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const add = screen.getByRole('button', { name: 'Add Replicate token' });
    add.focus();
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } });
    await act(async () => { remote(['REPLICATE_API_TOKEN']); });
    await waitFor(() => expect(within(row('Replicate')).getByRole('button', { name: 'Manage Replicate' })).toBeInTheDocument());
    // Its status changed where it stands; it is still under "Add a provider".
    expect(rowNames(list(/^Add a provider/))).toContain('Replicate');
    act(() => { screen.getByRole('searchbox', { name: 'Search providers and models' }).focus(); });
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('Replicate'));
  });

  it('keeps every connection check but the changed provider\'s', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ OpenAI: 'valid', FAL: 'valid' }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa', FAL_KEY: '***ffff' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check connections' }));
    await waitFor(() => expect(within(row('OpenAI')).getByText('Connected')).toBeInTheDocument());
    expect(within(row('fal.ai')).getByText('Connected')).toBeInTheDocument();
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***zzzz', FAL_KEY: '***ffff' } });
    await act(async () => { remote(['OPENAI_API_KEY']); });
    await waitFor(() => expect(within(row('OpenAI')).queryByText('Connected')).not.toBeInTheDocument());
    expect(within(row('fal.ai')).getByText('Connected')).toBeInTheDocument();
  });

  it('a check still running when a key changes drops that provider\'s result alone', async () => {
    let finish!: (value: Response) => void;
    providerApiFetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa', FAL_KEY: '***ffff' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check connections' }));
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***zzzz', FAL_KEY: '***ffff' } });
    await act(async () => { remote(['OPENAI_API_KEY']); });
    await act(async () => finish(healthResponse({ OpenAI: 'valid', FAL: 'valid' })));
    await waitFor(() => expect(within(row('fal.ai')).getByText('Connected')).toBeInTheDocument());
    expect(within(row('OpenAI')).queryByText('Connected')).not.toBeInTheDocument();
  });

  it('names every provider\'s page by the provider\'s own word, in the edit and the manage view (PR #203)', async () => {
    // Every row has its name: "Open <provider> keys", or the provider's own
    // word for it. One row per view is rendered: the
    // views read the same field (one render per provider
    // took 33 s under load).
    for (const spec of PROVIDER_KEYS) expect(spec.keyLink, spec.key).toMatch(/^Open .+ (keys|tokens|service accounts)$/);
    const own = Object.fromEntries(PROVIDER_KEYS.map((spec) => [spec.key, spec.keyLink]));
    expect(own).toMatchObject({ REPLICATE_API_TOKEN: 'Open Replicate tokens', HF_TOKEN: 'Open Hugging Face tokens',
      GOOGLE_VERTEX_CREDENTIALS: 'Open Google Cloud service accounts', OPENAI_API_KEY: 'Open OpenAI keys',
      KREA_API_TOKEN: 'Open Krea keys', GOOGLE_API_KEY: 'Open Google AI Studio keys' });
    await renderSettings({ apiKeys: { FAL_KEY: '***abcd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Replicate token' }));
    const edit = within(row('Replicate')).getByRole('link', { name: 'Open Replicate tokens' });
    expect(edit).toHaveAttribute('href', 'https://replicate.com/account/api-tokens');
    expect(edit).toHaveTextContent('Open Replicate tokens ↗');
    fireEvent.click(screen.getByRole('button', { name: 'Manage fal.ai' }));
    const manage = within(row('fal.ai')).getByRole('link', { name: 'Open fal.ai keys' });
    expect(manage).toHaveAttribute('href', 'https://fal.ai/dashboard/keys');
    expect(manage).toHaveTextContent('Open fal.ai keys ↗');
  });

  it('moves rows with the spring, and not under reduced motion', async () => {
    const css = (await import('node:fs')).readFileSync(`${process.cwd()}/src/styles/settings.css`, 'utf8');
    expect(css).toMatch(/\.settings-row--moved\s*\{\s*animation:\s*settings-row-moved var\(--settings-spring\)/);
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.settings-row--moved\s*\{\s*animation:\s*none;\s*\}/);
  });
});

describe('Settings — a key changed elsewhere (PR #203)', () => {
  const remote = (keys: string[]) => window.dispatchEvent(new CustomEvent(SETTINGS_SAVED_EVENT, { detail: { source: 'remote', keys } }));
  const badge = () => screen.getByRole('tab', { name: /^Providers/ }).querySelector('.settings-tabs__count')?.textContent ?? '0';
  const heading = () => screen.getByRole('heading', { name: /^Connected · / }).textContent;

  it('keeps keyboard focus when the person saves a row held by a change elsewhere', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Replicate token' }));
    const input = await screen.findByLabelText('Replicate token');
    fireEvent.change(input, { target: { value: 'r8_mine_9999' } });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } });
    await act(async () => { remote(['REPLICATE_API_TOKEN']); });
    await waitFor(() => expect(heading()).toBe('Connected · 1'));
    expect(rowNames(list(/^Add a provider/))).toContain('Replicate');
    expect(screen.getByLabelText('Replicate token')).toHaveFocus();
    // Their own Save moves the row, and the row that lands takes focus.
    await act(async () => { fireEvent.submit(screen.getByLabelText('Replicate token').closest('form')!); });
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('Replicate'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Manage Replicate' })).toHaveFocus());
    expect(document.activeElement).not.toBe(document.body);
  });

  it('turns a manage view into the edit view when its key is removed elsewhere, with focus in the field', async () => {
    await renderSettings({ apiKeys: { GOOGLE_API_KEY: '***gggg', OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage Google · Gemini API' }));
    await waitFor(() => expect(within(row('Google · Gemini API')).getByRole('button', { name: 'Replace key' })).toHaveFocus());
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    await act(async () => { remote(['GOOGLE_API_KEY']); });
    const field = await screen.findByLabelText('Google · Gemini API key');
    await waitFor(() => expect(field).toHaveFocus());
    const google = row('Google · Gemini API');
    // No saved key offered beside "Add key", no Remove, no "Add … in Settings" inside Settings.
    expect(within(google).queryByRole('button', { name: 'Replace key' })).toBeNull();
    expect(within(google).queryByRole('button', { name: /^Remove/ })).toBeNull();
    expect(within(google).queryByRole('button', { name: 'Add Google · Gemini API key' })).toBeNull();
    expect(google).not.toHaveTextContent('Saved key ending');
    expect(google).not.toHaveTextContent('in Settings');
    expect(within(google).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(useSettingsDraftStore.getState().openRow).toEqual({ id: 'GOOGLE_API_KEY', mode: 'edit' });
  });

  it('turns it into the edit view without taking focus when focus was elsewhere', async () => {
    await renderSettings({ apiKeys: { GOOGLE_API_KEY: '***gggg', OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage Google · Gemini API' }));
    const search = screen.getByRole('searchbox', { name: 'Search providers and models' });
    act(() => { search.focus(); });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    await act(async () => { remote(['GOOGLE_API_KEY']); });
    await screen.findByLabelText('Google · Gemini API key');
    expect(search).toHaveFocus();
    expect(within(row('Google · Gemini API')).queryByRole('button', { name: 'Replace key' })).toBeNull();
  });

  it('holds a row whose edit view is open while focus is elsewhere, and keeps its draft', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Replicate token' }));
    fireEvent.change(await screen.findByLabelText('Replicate token'), { target: { value: 'r8_my_draft_typed' } });
    act(() => { screen.getByRole('searchbox', { name: 'Search providers and models' }).focus(); });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } });
    await act(async () => { remote(['REPLICATE_API_TOKEN']); });
    await waitFor(() => expect(useSettingsDraftStore.getState().saved?.apiKeys.REPLICATE_API_TOKEN).toBe('***dddd'));
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(resolve)); });
    expect(rowNames(list(/^Add a provider/))).toContain('Replicate');
    expect(screen.getByLabelText('Replicate token')).toHaveValue('r8_my_draft_typed');
  });

  it('counts the tab badge by the sections as shown while a row is held', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    act(() => { screen.getByRole('button', { name: 'Add Replicate token' }).focus(); });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } });
    await act(async () => { remote(['REPLICATE_API_TOKEN']); });
    await waitFor(() => expect(within(row('Replicate')).getByRole('button', { name: 'Manage Replicate' })).toBeInTheDocument());
    expect(heading()).toBe('Connected · 1');
    expect(badge()).toBe('1');
    act(() => { screen.getByRole('searchbox', { name: 'Search providers and models' }).focus(); });
    await waitFor(() => expect(heading()).toBe('Connected · 2'));
    expect(badge()).toBe('2');
  });

  it('says a key changed elsewhere once, politely, without saying where', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const said = () => document.querySelector('[data-key-changes]');
    expect(said()).toHaveAttribute('aria-live', 'polite');
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } });
    await act(async () => { remote(['REPLICATE_API_TOKEN']); });
    await waitFor(() => expect(said()).toHaveTextContent(/^Replicate token saved\.$/));
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    await act(async () => { remote(['REPLICATE_API_TOKEN']); });
    await waitFor(() => expect(said()).toHaveTextContent(/^Replicate token removed\.$/));
    // A change that names no key (favorites) says nothing new.
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' }, favorites: ['x'] });
    await act(async () => { remote([]); });
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
    expect(said()).toHaveTextContent(/^Replicate token removed\.$/);
    expect(document.body).not.toHaveTextContent(/another tab/);
  });

  it('labels the Krea row by its link’s word, "Krea · API key"', async () => {
    await renderSettings();
    expect(row('Krea · API key')).toBeInTheDocument();
    expect(() => row('Krea · API token')).toThrow();
  });
});

describe('Settings — keys changed elsewhere, own writes, and the row words (PR #203)', () => {
  // The backend's signal as the socket delivers it (store/settingsChangedSocket.ts).
  const signal = (keys: string[], origin?: string) => act(async () => {
    (wsClient as unknown as { dispatch: (event: unknown) => void }).dispatch({ type: 'settingsChanged', keys, ...(origin ? { origin } : {}) });
  });
  const frames = () => act(async () => { await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); });
  const said = () => document.querySelector('[data-key-changes]')?.textContent ?? '';
  /** Every non-empty line the live region has held, in order. */
  const listen = () => {
    const lines: string[] = [];
    const region = document.querySelector('[data-key-changes]')!;
    const observer = new MutationObserver(() => { if (region.textContent) lines.push(region.textContent); });
    observer.observe(region, { childList: true, characterData: true, subtree: true });
    return { lines, stop: () => observer.disconnect() };
  };
  const deferred = () => {
    let resolve!: (value: unknown) => void;
    const promise = new Promise((done) => { resolve = done; });
    return { promise, resolve };
  };
  const badge = () => screen.getByRole('tab', { name: /^Providers/ }).querySelector('.settings-tabs__count')?.textContent ?? '0';
  const heading = () => screen.getByRole('heading', { name: /^Connected · / }).textContent;
  const saveHf = async () => {
    fireEvent.click(within(row('Hugging Face')).getByRole('button', { name: 'Add Hugging Face token' }));
    const input = await screen.findByLabelText('Hugging Face token');
    fireEvent.change(input, { target: { value: 'hf_fixture0123' } });
    fireEvent.submit(input.closest('form')!);
  };

  for (const when of ['before', 'after'] as const) {
    it(`never announces the person's own save again when its echo lands ${when} the answer`, async () => {
      providerApiFetchMock.mockResolvedValue(healthResponse({ 'Hugging Face': 'valid' }));
      await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
      const heard = listen();
      const answer = deferred();
      updateSettingsMock.mockReturnValueOnce(answer.promise);
      getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', HF_TOKEN: '***0123' } });
      await saveHf();
      if (when === 'before') await signal(['HF_TOKEN'], TAB_ID);
      await act(async () => { answer.resolve({ status: 'saved' }); });
      await screen.findByText('Hugging Face token saved. Checking it now.');
      if (when === 'after') await signal(['HF_TOKEN'], TAB_ID);
      await frames();
      await frames();
      expect(heard.lines).toEqual([]);
      expect(said()).toBe('');
      expect(getSettingsMock).toHaveBeenCalledTimes(1);
      heard.stop();
    });

    it(`never announces the person's own removal again when its echo lands ${when} the answer`, async () => {
      await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa', HF_TOKEN: '***0123' } });
      const heard = listen();
      const answer = deferred();
      deleteSettingsApiKeyMock.mockReturnValueOnce(answer.promise);
      getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' } });
      fireEvent.click(screen.getByRole('button', { name: 'Manage Hugging Face' }));
      fireEvent.click(screen.getByRole('button', { name: 'Remove Hugging Face token' }));
      fireEvent.click(screen.getByRole('button', { name: 'Confirm removing the Hugging Face token' }));
      if (when === 'before') await signal(['HF_TOKEN'], TAB_ID);
      await act(async () => { answer.resolve({ status: 'removed' }); });
      await screen.findByText('Hugging Face token removed.');
      if (when === 'after') await signal(['HF_TOKEN'], TAB_ID);
      await frames();
      await frames();
      expect(heard.lines).toEqual([]);
      heard.stop();
    });
  }

  it('announces a change made elsewhere during the person’s own write, once', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ 'Hugging Face': 'valid' }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const heard = listen();
    const answer = deferred();
    updateSettingsMock.mockReturnValueOnce(answer.promise);
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1,
      apiKeys: { OPENAI_API_KEY: '***aaaa', HF_TOKEN: '***0123', REPLICATE_API_TOKEN: '***dddd' } });
    await saveHf();
    // Another window saves a Replicate token while this tab's write is in flight; then the echo of its own.
    await signal(['REPLICATE_API_TOKEN']);
    await signal(['HF_TOKEN'], TAB_ID);
    await act(async () => { answer.resolve({ status: 'saved' }); });
    await screen.findByText('Hugging Face token saved. Checking it now.');
    await waitFor(() => expect(said()).toBe('Replicate token saved.'));
    await frames();
    await frames();
    expect(heard.lines).toEqual(['Replicate token saved.']);
    heard.stop();
  });

  it('drops a read from before the person’s own write that lands during it, and reads again once it settles', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ 'Hugging Face': 'valid' }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const heard = listen();
    // Another window saves a Replicate token; the read it asks for is still out when the person saves Hugging Face.
    const before = deferred();
    getSettingsMock.mockReturnValueOnce(before.promise);
    await signal(['REPLICATE_API_TOKEN']);
    const answer = deferred();
    updateSettingsMock.mockReturnValueOnce(answer.promise);
    await saveHf();
    const reads = getSettingsMock.mock.calls.length;
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1,
      apiKeys: { OPENAI_API_KEY: '***aaaa', HF_TOKEN: '***0123', REPLICATE_API_TOKEN: '***dddd' } });
    // It lands mid-write, from before the write: nothing is taken from it or said.
    await act(async () => { before.resolve({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } }); });
    await frames();
    await frames();
    expect(heard.lines).toEqual([]);
    await act(async () => { answer.resolve({ status: 'saved' }); });
    await waitFor(() => expect(getSettingsMock.mock.calls.length).toBe(reads + 1));
    await waitFor(() => expect(said()).toBe('Replicate token saved.'));
    await frames();
    expect(heard.lines).toEqual(['Replicate token saved.']);
    heard.stop();
  });

  // Design, PR #203: Hugging Face's own noun on its buttons.
  it('says “token” on the Hugging Face row’s buttons: Add token, Save token, Replace token', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const add = within(row('Hugging Face')).getByRole('button', { name: 'Add Hugging Face token' });
    expect(add.textContent).toBe('Add token');
    fireEvent.click(add);
    const input = await screen.findByLabelText('Hugging Face token');
    expect(within(row('Hugging Face')).getByRole('button', { name: 'Save token' })).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'hf_fixture0123' } });
    await act(async () => { fireEvent.submit(input.closest('form')!); });
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Hugging Face' }));
    expect(await within(row('Hugging Face')).findByRole('button', { name: 'Replace token' })).toBeInTheDocument();
    expect(within(row('OpenAI')).queryByRole('button', { name: 'Replace token' })).toBeNull();
  });

  it('a signal from another tab is that tab’s, never this one’s', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', HF_TOKEN: '***0123' } });
    await signal(['HF_TOKEN'], 'tab-another-window-0000');
    await waitFor(() => expect(said()).toBe('Hugging Face token saved.'));
  });

  it('keeps focus on the tab after re-adding a key that was removed elsewhere', async () => {
    await renderSettings({ apiKeys: { GOOGLE_API_KEY: '***gggg', OPENAI_API_KEY: '***aaaa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage Google · Gemini API' }));
    await waitFor(() => expect(within(row('Google · Gemini API')).getByRole('button', { name: 'Replace key' })).toHaveFocus());
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    await signal(['GOOGLE_API_KEY']);
    const field = await screen.findByLabelText('Google · Gemini API key');
    await waitFor(() => expect(field).toHaveFocus());
    fireEvent.change(field, { target: { value: 'AIza-fixture-0001' } });
    await act(async () => { fireEvent.submit(field.closest('form')!); });
    await waitFor(() => expect(within(row('Google · Gemini API')).getByRole('button', { name: 'Manage Google · Gemini API' })).toBeInTheDocument());
    await frames();
    await frames();
    // Away and back with the keyboard: every row remounts, and none takes focus.
    const providers = screen.getByRole('tab', { name: /^Providers/ });
    act(() => { providers.focus(); });
    fireEvent.keyDown(providers, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: /^Preferences/ })).toHaveFocus());
    fireEvent.keyDown(screen.getByRole('tab', { name: /^Preferences/ }), { key: 'ArrowLeft' });
    await screen.findByRole('searchbox', { name: 'Search providers and models' });
    await frames();
    expect(screen.getByRole('tab', { name: /^Providers/ })).toHaveFocus();
  });

  it('counts the badge and "Connected · N" from one source: Krea while it signs in, and Nous', async () => {
    getKreaConnectionMock.mockResolvedValue({ status: 'connecting', authorizationUrl: KREA_URL });
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    await waitFor(() => expect(rowNames(list(/^Connected/))).toContain('Krea · sign-in'));
    expect(heading()).toBe('Connected · 2');
    expect(badge()).toBe('2');
    act(() => {
      const checkedAt = Date.now();
      useProviderReadinessStore.setState({ checkedAt, providers: {
        Nous: { configured: true, status: 'valid', last_checked: new Date(checkedAt).toISOString() } } as never });
    });
    await waitFor(() => expect(heading()).toBe(`Connected · ${rowNames(list(/^Connected/)).length}`));
    expect(badge()).toBe(String(rowNames(list(/^Connected/)).length));
    expect(rowNames(list(/^Connected/)).length).toBe(3);
  });

  it('says the Krea sign-in row’s summary in design’s words, with no period', async () => {
    await renderSettings();
    expect(row('Krea · sign-in').querySelector('.settings-row__summary')?.textContent).toBe('Uses your Krea plan instead of an API key');
  });

  // PR #203: every change made elsewhere is said once,
  // none lost and none doubled, whatever lands within its two frames.
  const frame = () => act(async () => { await new Promise((done) => requestAnimationFrame(done)); });
  const timesSaid = (lines: string[], line: string) => lines.join(' ').split(line).length - 1;

  it('says each of a burst of three changes made elsewhere once, a frame apart', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const heard = listen();
    const keys = { OPENAI_API_KEY: '***aaaa' } as Record<string, string>;
    for (const [key, value] of [['REPLICATE_API_TOKEN', '***dddd'], ['RUNWAY_API_KEY', '***eeee'], ['FAL_KEY', '***ffff']]) {
      keys[key] = value;
      getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { ...keys } });
      await signal([key]);
      await frame();
    }
    await frames();
    await frames();
    for (const line of ['Replicate token saved.', 'Runway key saved.', 'fal.ai key saved.']) expect(timesSaid(heard.lines, line), line).toBe(1);
    heard.stop();
  });

  it('says a change made elsewhere once when the person’s own save lands within its two frames', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({ 'Hugging Face': 'valid' }));
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const heard = listen();
    fireEvent.click(within(row('Hugging Face')).getByRole('button', { name: 'Add Hugging Face token' }));
    const input = await screen.findByLabelText('Hugging Face token');
    fireEvent.change(input, { target: { value: 'hf_fixture0123' } });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa', REPLICATE_API_TOKEN: '***dddd' } });
    // The remote change's read lands, then the person's own save lands before a frame runs.
    await signal(['REPLICATE_API_TOKEN']);
    await act(async () => { fireEvent.submit(input.closest('form')!); await Promise.resolve(); await Promise.resolve(); });
    await screen.findByText('Hugging Face token saved. Checking it now.');
    await frames();
    await frames();
    await waitFor(() => expect(timesSaid(heard.lines, 'Replicate token saved.')).toBe(1));
    await frames();
    expect(timesSaid(heard.lines, 'Replicate token saved.')).toBe(1);
    expect(timesSaid(heard.lines, 'Hugging Face token')).toBe(0);
    heard.stop();
  });

  it('says every change a background window missed once it runs frames again', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const heard = listen();
    // No frames run in a window in the background: hold them, then let them go.
    const held: FrameRequestCallback[] = [];
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { held.push(callback); return held.length; });
    const keys = { OPENAI_API_KEY: '***aaaa' } as Record<string, string>;
    for (const [key, value] of [['RUNWAY_API_KEY', '***eeee'], ['REPLICATE_API_TOKEN', '***dddd']]) {
      keys[key] = value;
      getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { ...keys } });
      await signal([key]);
      await act(async () => { await Promise.resolve(); });
    }
    raf.mockRestore();
    await act(async () => { while (held.length) held.shift()!(performance.now()); });
    await frames();
    await frames();
    for (const line of ['Runway key saved.', 'Replicate token saved.']) expect(timesSaid(heard.lines, line), line).toBe(1);
    heard.stop();
  });
});

describe('Settings — Vertex service-account key', () => {
  const key = JSON.stringify({ type: 'service_account', project_id: 'demo-project', client_email: 'veo@demo-project.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\nfixture\n-----END PRIVATE KEY-----\n' });

  it('reads the key file and names the account and project, never the private key', () => {
    expect(readServiceAccount(key)).toEqual({ ok: true, email: 'veo@demo-project.iam.gserviceaccount.com', project: 'demo-project' });
    expect(readServiceAccount('{')).toMatchObject({ ok: false });
    expect(readServiceAccount('{"type":"authorized_user"}')).toMatchObject({ ok: false });
    expect(readServiceAccount(JSON.stringify({ ...JSON.parse(key), private_key: undefined }))).toMatchObject({ ok: false });
  });

  it('takes a chosen key file, shows what it found and saves the JSON', async () => {
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Add Google · Vertex AI service account key' }));
    const save = await screen.findByRole('button', { name: 'Save key' });
    expect(save).toBeDisabled();
    const file = new File([key], 'demo-key.json', { type: 'application/json' });
    const input = document.querySelector<HTMLInputElement>('.settings-sa input[type="file"]')!;
    await act(async () => { fireEvent.change(input, { target: { files: [file] } }); });
    expect(await screen.findByText('✓ demo-key.json')).toBeInTheDocument();
    expect(screen.getByText('veo@demo-project.iam.gserviceaccount.com')).toBeInTheDocument();
    expect(screen.getByText(/Project demo-project/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('BEGIN PRIVATE KEY');
    fireEvent.click(save);
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ apiKeys: { GOOGLE_VERTEX_CREDENTIALS: key } }));
  });

  it('accepts pasted JSON and explains what is wrong with it', async () => {
    await renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Add Google · Vertex AI service account key' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Paste JSON instead' }));
    const area = screen.getByLabelText('Google · Vertex AI service account key');
    fireEvent.change(area, { target: { value: '{"type":"authorized_user"}' } });
    expect(screen.getByRole('alert')).toHaveTextContent('not a service account key');
    expect(screen.getByRole('button', { name: 'Save key' })).toBeDisabled();
    fireEvent.change(area, { target: { value: key } });
    expect(screen.getByRole('button', { name: 'Save key' })).toBeEnabled();
  });
});

describe('Settings — setup links from nodes', () => {
  it.each([
    ['OpenAI', 'OPENAI_API_KEY'],
    ['Exa', 'EXA_API_KEY'],
  ] as const)('focuses the %s key field without writing, checking or touching the graph', async (provider, key) => {
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    const graph = useGraphStore.getState();
    useSettingsDraftStore.setState({ tab: 'storage' });
    act(() => useUIStore.getState().openProviderSetup({ kind: 'api-key', key }));
    render(<Settings />);
    await waitFor(() => expect(screen.getByLabelText(`${provider} API key`)).toHaveFocus());
    expect(screen.getByRole('tab', { name: /Providers/ })).toHaveAttribute('aria-selected', 'true');
    expect(providerApiFetchMock).not.toHaveBeenCalled();
    expect(updateSettingsMock).not.toHaveBeenCalled();
    expect(useGraphStore.getState().nodes).toBe(graph.nodes);
    expect(useGraphStore.getState().runHistory).toBe(graph.runHistory);
  });

  it('clears a search that would hide the requested row', async () => {
    await renderSettings();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Ideogram' } });
    act(() => useUIStore.getState().openProviderSetup({ kind: 'api-key', key: 'FAL_KEY' }));
    await waitFor(() => expect(screen.getByLabelText('fal.ai API key')).toHaveFocus());
    expect(screen.getByRole('searchbox')).toHaveValue('');
  });

  it.each(['krea-mcp', 'nous'] as const)('focuses %s setup without signing in, checking or generating', async (kind) => {
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: {} });
    act(() => useUIStore.getState().openProviderSetup(kind === 'krea-mcp' ? { kind } : { kind: 'external', provider: 'nous' }));
    render(<Settings />);
    // Check the requested row. Looking up all buttons on every retry can
    // occupy the event loop before the focus animation frame runs.
    const label = kind === 'krea-mcp' ? 'Krea · sign-in' : 'Nous Portal · sign-in';
    const name = kind === 'krea-mcp' ? 'Sign in to Krea' : 'Done';
    await waitFor(() => expect(within(row(label)).getByRole('button', { name })).toHaveFocus());
    if (kind === 'nous') expect(within(row(label)).getByText('hermes model')).toBeInTheDocument();
    expect(connectKreaMock).not.toHaveBeenCalled();
    expect(checkKreaConnectionMock).not.toHaveBeenCalled();
    expect(providerApiFetchMock).not.toHaveBeenCalled();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });
});

describe('Settings — desktop app (macOS Keychain)', () => {
  it('saves a key through the Keychain bridge, not PUT apiKeys', async () => {
    const { credentials } = setupDesktopBridge();
    providerApiFetchMock.mockResolvedValue(healthResponse({}));
    await renderSettings({ apiKeys: { FAL_KEY: '***ffff' } });
    expect(screen.getByText('Keys are stored in the macOS Keychain.')).toBeInTheDocument();
    await addKey('OpenAI', 'fixture-openai');
    await waitFor(() => expect(credentials.set).toHaveBeenCalledWith('OPENAI_API_KEY', 'fixture-openai'));
    expect(updateCredentialMock).toHaveBeenCalledWith('OPENAI_API_KEY', 'fixture-openai');
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('removes a key through the Keychain bridge', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    removeKey('OpenAI');
    await waitFor(() => expect(credentials.clear).toHaveBeenCalledWith('OPENAI_API_KEY'));
    expect(updateCredentialMock).toHaveBeenCalledWith('OPENAI_API_KEY', '');
    expect(deleteSettingsApiKeyMock).not.toHaveBeenCalled();
  });

  it('keeps the key text and says so when the Keychain refuses it', async () => {
    const { credentials } = setupDesktopBridge({ set: vi.fn().mockResolvedValue({ ok: false, error: 'denied' }) });
    await renderSettings();
    await addKey('OpenAI', 'fixture-openai');
    expect(await screen.findByRole('alert')).toHaveTextContent("The key couldn’t be saved");
    // Only the backend's check ran: nothing was written to it.
    expect(updateCredentialMock.mock.calls).toEqual([['OPENAI_API_KEY', 'fixture-openai', { check: true }]]);
    expect(screen.getByLabelText('OpenAI API key')).toHaveValue('fixture-openai');
    // The Keychain write changed nothing, so nothing is put back.
    expect(credentials.revert).not.toHaveBeenCalled();
    expect(credentials.commit).not.toHaveBeenCalled();
  });

  // PR #203: both or neither. The backend refuses a key
  // while it can't read the settings file, so the Keychain is never written.
  const CANT_READ = 'Nothing was saved because Nebula can’t read ~/Library/Application Support/Nebula/settings.json. Fix the file, then try again.';
  it('writes nothing to the Keychain when the backend can’t read the settings file, and says why', async () => {
    const { credentials } = setupDesktopBridge();
    updateCredentialMock.mockReset().mockRejectedValue(new RequestFailedError('Couldn’t save the API key.', 409, { detail: CANT_READ, code: 'settings_unreadable' }));
    await renderSettings();
    await addKey('OpenAI', 'fixture-openai');
    expect(await screen.findByRole('alert')).toHaveTextContent(CANT_READ);
    expect(updateCredentialMock.mock.calls).toEqual([['OPENAI_API_KEY', 'fixture-openai', { check: true }]]);
    expect(credentials.set).not.toHaveBeenCalled();
    expect(screen.getByLabelText('OpenAI API key')).toHaveValue('fixture-openai');
  });

  it('clears nothing in the Keychain when the backend can’t read the settings file', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    updateCredentialMock.mockReset().mockRejectedValue(new RequestFailedError('Couldn’t save the API key.', 409, { detail: CANT_READ, code: 'settings_unreadable' }));
    removeKey('OpenAI');
    expect(await screen.findByText(CANT_READ)).toBeInTheDocument();
    expect(updateCredentialMock.mock.calls).toEqual([['OPENAI_API_KEY', '', { check: true }]]);
    expect(credentials.clear).not.toHaveBeenCalled();
  });

  // PR #203: both or neither whatever the call order. A
  // refusal between the Keychain write and the backend's own call puts the
  // Keychain back; when it can't, the row says the Keychain kept the change.
  function refuseTheSecondCall() {
    updateCredentialMock.mockReset().mockImplementation((_key: string, _value: string, options?: { check?: boolean }) =>
      options?.check ? Promise.resolve({ status: 'ok' })
        : Promise.reject(new RequestFailedError('Couldn’t save the API key.', 409, { detail: CANT_READ, code: 'settings_unreadable' })));
  }

  it('puts the Keychain back when the backend refuses after the Keychain took the key', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings();
    refuseTheSecondCall();
    await addKey('OpenAI', 'fixture-openai');
    expect(await screen.findByRole('alert')).toHaveTextContent(CANT_READ);
    expect(credentials.set).toHaveBeenCalledWith('OPENAI_API_KEY', 'fixture-openai');
    // By the write's own id.
    expect(credentials.revert).toHaveBeenCalledWith('w-set');
    expect(credentials.commit).not.toHaveBeenCalled();
    expect(screen.getByLabelText('OpenAI API key')).toHaveValue('fixture-openai');
  });

  it('puts a removed key back in the Keychain when the backend refuses the removal', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    refuseTheSecondCall();
    removeKey('OpenAI');
    expect(await screen.findByText(CANT_READ)).toBeInTheDocument();
    expect(credentials.clear).toHaveBeenCalledWith('OPENAI_API_KEY');
    expect(credentials.revert).toHaveBeenCalledWith('w-clear');
  });

  // Design, PR #203: each line says what Nebula is using now.
  it('a first save the Keychain kept: Nebula has no key, the Keychain has it (beside the row)', async () => {
    const { credentials } = setupDesktopBridge({ revert: vi.fn().mockResolvedValue({ ok: false, error: 'NOTHING_TO_REVERT' }) });
    await renderSettings();
    refuseTheSecondCall();
    await addKey('OpenAI', 'fixture-openai');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nebula couldn’t save this key, but your Keychain has it. Try again, or remove it.');
    expect(screen.queryByText(CANT_READ)).not.toBeInTheDocument();
    expect(credentials.revert).toHaveBeenCalledTimes(1);
  });

  it('a save over a key Nebula had: it is still using that one, the Keychain has the new one (beside the row)', async () => {
    setupDesktopBridge({ revert: vi.fn().mockResolvedValue({ ok: false, error: 'NOTHING_TO_REVERT' }) });
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    refuseTheSecondCall();
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    const input = await screen.findByLabelText('OpenAI API key');
    fireEvent.change(input, { target: { value: 'fixture-new' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Nebula couldn’t save this key and is still using '
      + 'the one it had. Your Keychain has the new one. Try again, or remove it.');
  });

  it('a removal the Keychain kept: Nebula is still using the key (beside the row)', async () => {
    setupDesktopBridge({ revert: vi.fn().mockRejectedValue(new Error('ipc gone')) });
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    refuseTheSecondCall();
    removeKey('OpenAI');
    expect(await screen.findByText('Nebula removed this key from your Keychain but is still using it. Try again.'))
      .toBeInTheDocument();
  });

  it('a notice’s Undo the Keychain kept: the notice names the key, since its row is closed', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({}));
    setupDesktopBridge({ revert: vi.fn().mockResolvedValue({ ok: false, error: 'NOTHING_TO_REVERT' }) });
    await renderSettings();
    await addKey('OpenAI', 'fixture-openai');
    // The save lands first; only the removal meets the refusal.
    const undo = await screen.findByRole('button', { name: 'Undo' });
    refuseTheSecondCall();
    fireEvent.click(undo);
    expect(await screen.findByText('Nebula removed your OpenAI API key from your Keychain but is still using it. '
      + 'Try again.')).toBeInTheDocument();
    // Said once, in the notice: no line waits in the closed row.
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('commits a write the backend took, so nothing can undo it', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings();
    await addKey('OpenAI', 'fixture-openai');
    await waitFor(() => expect(credentials.commit).toHaveBeenCalledWith('w-set'));
    expect(credentials.revert).not.toHaveBeenCalled();
  });

  // Only a 4xx says the backend didn't take it.
  function failTheSecondCall(error: unknown) {
    updateCredentialMock.mockReset().mockImplementation((_key: string, _value: string, options?: { check?: boolean }) =>
      options?.check ? Promise.resolve({ status: 'ok' }) : Promise.reject(error));
  }
  const LOST = () => new ConnectionLostError(new TypeError('Failed to fetch'));

  it('a lost answer, and the backend then holds the new key: saved, committed, nothing put back', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    failTheSecondCall(LOST());
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***-new' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    const input = await screen.findByLabelText('OpenAI API key');
    fireEvent.change(input, { target: { value: 'fixture-new' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('OpenAI key saved. Checking it now.');
    expect(credentials.revert).not.toHaveBeenCalled();
    expect(credentials.commit).toHaveBeenCalledWith('w-set');
  });

  it('a 500, and the backend still holds the old key: the Keychain is put back', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    failTheSecondCall(new RequestFailedError('Couldn’t save the API key.', 500));
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    const input = await screen.findByLabelText('OpenAI API key');
    fireEvent.change(input, { target: { value: 'fixture-new' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(credentials.revert).toHaveBeenCalledWith('w-set'));
    expect(await screen.findByRole('alert')).toHaveTextContent("The key couldn’t be saved");
  });

  it('a 503, and the backend holds the new key after all: committed, never put back (a 5xx isn’t a refusal)', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    failTheSecondCall(new RequestFailedError('Couldn’t save the API key.', 503));
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: { OPENAI_API_KEY: '***-new' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    const input = await screen.findByLabelText('OpenAI API key');
    fireEvent.change(input, { target: { value: 'fixture-new' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByText('OpenAI key saved. Checking it now.');
    expect(credentials.commit).toHaveBeenCalledWith('w-set');
    expect(credentials.revert).not.toHaveBeenCalled();
  });

  it('a lost answer Nebula can’t settle: design’s line, and the Keychain left as written', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings();
    failTheSecondCall(LOST());
    getSettingsMock.mockRejectedValue(LOST());
    await addKey('OpenAI', 'fixture-openai');
    expect((await screen.findByRole('alert')).textContent)
      .toBe('Nebula didn’t respond, so this key may not be saved. Save it again to be sure.');
    expect(credentials.revert).not.toHaveBeenCalled();
    expect(screen.getByLabelText('OpenAI API key')).toHaveValue('fixture-openai');
  });

  it('a removal Nebula can’t settle says to remove it again', async () => {
    const { credentials } = setupDesktopBridge();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    failTheSecondCall(LOST());
    getSettingsMock.mockRejectedValue(LOST());
    removeKey('OpenAI');
    expect(await screen.findByText('Nebula didn’t respond, so this key may not be removed. Remove it again to be sure.'))
      .toBeInTheDocument();
    expect(credentials.revert).not.toHaveBeenCalled();
  });

  it('a notice’s Undo Nebula can’t settle names the key, since its row is closed', async () => {
    providerApiFetchMock.mockResolvedValue(healthResponse({}));
    setupDesktopBridge();
    await renderSettings();
    await addKey('OpenAI', 'fixture-openai');
    // The save lands first; only the removal loses its answer.
    const undo = await screen.findByRole('button', { name: 'Undo' });
    failTheSecondCall(LOST());
    getSettingsMock.mockRejectedValue(LOST());
    fireEvent.click(undo);
    expect(await screen.findByText('Nebula didn’t respond, so your OpenAI API key may not be removed. '
      + 'Remove it again to be sure.')).toBeInTheDocument();
  });

  it('the kept line stays until the two agree, ending in a newer refusal’s fix', async () => {
    setupDesktopBridge({ revert: vi.fn().mockResolvedValue({ ok: false, error: 'STORE_CHANGED' }) });
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    refuseTheSecondCall();
    fireEvent.click(screen.getByRole('button', { name: 'Manage OpenAI' }));
    fireEvent.click(screen.getByRole('button', { name: 'Replace key' }));
    const input = await screen.findByLabelText('OpenAI API key');
    fireEvent.change(input, { target: { value: 'fixture-new' } });
    fireEvent.submit(input.closest('form')!);
    await screen.findByRole('alert');
    // The retry: the check itself is refused, with its own fix.
    const fix = 'Fix “apiKeys” in ~/.nebula/settings.json, then try again.';
    updateCredentialMock.mockReset().mockRejectedValue(new RequestFailedError('Couldn’t save the API key.', 409,
      { detail: 'Nothing was saved because …', code: 'keys_unreadable', fix }));
    fireEvent.submit(screen.getByLabelText('OpenAI API key').closest('form')!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Nebula couldn’t save this key and is still '
      + `using the one it had. Your Keychain has the new one. ${fix}`));
  });

  it('warns about plaintext keys found in the settings file', async () => {
    setupDesktopBridge({ plaintextKeyWarning: ['OPENAI_API_KEY', 'FAL_KEY'] });
    await renderSettings();
    expect(screen.getByRole('alert')).toHaveTextContent('Keys for OPENAI_API_KEY, FAL_KEY are stored as plain text');
  });

  it('shows neither Keychain note nor warning in the browser', async () => {
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    expect(screen.queryByText('Keys are stored in the macOS Keychain.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Krea sign-in
// ---------------------------------------------------------------------------

describe('Settings — Krea sign-in', () => {
  it('starts consent, exposes a browser link and leaves recipes and generation untouched', async () => {
    const params = { prompt: 'saved logo', _kreaAuth: 'api-token' };
    const nodes = [{ id: 'saved', type: 'model-node', position: { x: 0, y: 0 },
      data: { label: 'Saved Krea recipe', definitionId: 'krea-image-openai-gpt-image-2', params, state: 'idle' as const, outputs: {} } }];
    useGraphStore.setState({ nodes, edges: [], runHistory: [] });
    const executeNode = vi.spyOn(useGraphStore.getState(), 'executeNode');
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Krea' }));
    const link = await screen.findByRole('link', { name: /Open Krea sign-in/ });
    expect(link).toHaveAttribute('href', KREA_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(within(row('Krea · sign-in')).getByText('Waiting for sign-in…')).toBeInTheDocument();
    expect(connectKreaMock).toHaveBeenCalledOnce();
    expect(useGraphStore.getState().nodes).toEqual(nodes);
    expect(updateSettingsMock).not.toHaveBeenCalled();
    expect(executeNode).not.toHaveBeenCalled();
  });

  it('polls pending consent, then checks and disconnects from the row menu', async () => {
    await renderSettings();
    // Signing in moves the row into Connected. Resolve it again after each change.
    const krea = () => within(row('Krea · sign-in'));
    const signIn = await krea().findByRole('button', { name: 'Sign in to Krea' });
    vi.useFakeTimers();
    getKreaConnectionMock.mockResolvedValueOnce({ status: 'connected', tools: ['generate_image'] });
    await act(async () => { fireEvent.click(signIn); });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(krea().getByText('Signed in')).toBeInTheDocument();
    expect(rowNames(list(/^Connected/))).toContain('Krea · sign-in');
    expect(screen.queryByRole('link', { name: /Open Krea sign-in/ })).not.toBeInTheDocument();
    fireEvent.click(krea().getByRole('button', { name: 'Manage Krea sign-in' }));
    await act(async () => { fireEvent.click(krea().getByRole('button', { name: 'Check connection' })); });
    expect(checkKreaConnectionMock).toHaveBeenCalledOnce();
    await act(async () => { fireEvent.click(krea().getByRole('button', { name: 'Disconnect' })); });
    expect(disconnectKreaMock).toHaveBeenCalledOnce();
    expect(krea().getByRole('button', { name: 'Sign in to Krea' })).toBeInTheDocument();
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('shows plans on request when signed in and opens checkout only from a link', async () => {
    getKreaConnectionMock.mockResolvedValue({ status: 'connected', tools: ['show_plans'] });
    getKreaPlansMock.mockResolvedValue({ trialAvailable: true, annualSavingsPct: 40,
      manageUrl: 'https://www.krea.ai/pricing', plans: [{ id: 'creator_pro', name: 'Pro', prominent: false,
        units: 20000, price: 35, annualPrice: 21, examples: [], features: [],
        checkoutUrl: 'https://www.krea.ai/pricing?plan=creator_pro', annualCheckoutUrl: null }] });
    startKreaTrialMock.mockResolvedValue('https://checkout.stripe.com/c/pay/cs_1');
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Krea sign-in' }));
    expect(getKreaPlansMock).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show plans' })); });
    expect(screen.getByText('$35/mo · $21/mo yearly')).toBeInTheDocument();
    expect(screen.getByText('20,000 compute units')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View on Krea' })).toHaveAttribute('href', 'https://www.krea.ai/pricing?plan=creator_pro');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start a free Pro trial' })); });
    expect(screen.getByRole('link', { name: /Open trial checkout/ })).toHaveAttribute('href', 'https://checkout.stripe.com/c/pay/cs_1');
    expect(window.open).not.toHaveBeenCalled();
  });

  it('saves the default for new Krea nodes immediately without rewriting existing nodes', async () => {
    getKreaConnectionMock.mockResolvedValue({ status: 'connected' });
    const saved = { id: 'old', type: 'model-node', position: { x: 0, y: 0 }, data: {
      label: 'Old recipe', definitionId: 'krea-video-kling-kling-3-0', params: { duration: 5 }, state: 'idle' as const, outputs: {} } };
    useGraphStore.setState({ nodes: [saved], runHistory: [] });
    await renderSettings({ apiKeys: {}, kreaConnectionMode: 'api-token' });
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Krea sign-in' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Default Krea connection for new nodes' }), { target: { value: 'mcp' } });
    await waitFor(() => expect(useUIStore.getState().settingsCache.kreaConnectionMode).toBe('mcp'));
    expect(updateSettingsMock.mock.calls).toEqual([[{ kreaConnectionMode: 'mcp' }]]);
    expect(useGraphStore.getState().nodes[0].data.params).toEqual({ duration: 5 });
    expect(providerApiFetchMock).not.toHaveBeenCalled();
  });

  it('keeps the default reachable while signed out if new nodes are set to use sign-in', async () => {
    await renderSettings({ apiKeys: {}, kreaConnectionMode: 'mcp' });
    expect(await screen.findByRole('combobox', { name: 'Default Krea connection for new nodes' })).toHaveValue('mcp');
  });

  it('reserves a browser tab in the click before waiting for Krea registration', async () => {
    let finishConnect!: (state: { status: 'connecting'; authorizationUrl: string }) => void;
    connectKreaMock.mockImplementationOnce(() => new Promise((resolve) => { finishConnect = resolve; }));
    const signInWindow = { opener: window, closed: false, document: { title: '', body: { textContent: '' } },
      location: { replace: vi.fn() }, close: vi.fn() };
    vi.mocked(window.open).mockReturnValue(signInWindow as unknown as Window);
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Krea' }));
    expect(window.open).toHaveBeenCalledWith('about:blank', '_blank');
    expect(signInWindow.opener).toBeNull();
    await act(async () => { finishConnect({ status: 'connecting', authorizationUrl: KREA_URL }); });
    expect(signInWindow.location.replace).toHaveBeenCalledExactlyOnceWith(KREA_URL);
    expect(signInWindow.close).not.toHaveBeenCalled();
  });

  it.each(['blocked', 'closed'])('shows the fallback link without opening the menu when the tab is %s', async (reason) => {
    const replace = vi.fn();
    if (reason === 'closed') vi.mocked(window.open).mockReturnValue({ opener: null, closed: true,
      document: { body: {} }, location: { replace }, close: vi.fn() } as unknown as Window);
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Krea' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use Open Krea sign-in below');
    expect(screen.getByRole('link', { name: /Open Krea sign-in/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart sign-in' })).toBeEnabled();
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Check connection' }));
    await within(row('Krea · sign-in')).findByText('Signed in');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(window.open).toHaveBeenCalledOnce();
  });

  it.each(['untrusted URL', 'registration failure'])('closes the blank tab after %s', async (reason) => {
    const signInWindow = { opener: null, closed: false, document: { body: {} }, location: { replace: vi.fn() }, close: vi.fn() };
    vi.mocked(window.open).mockReturnValue(signInWindow as unknown as Window);
    if (reason === 'untrusted URL') connectKreaMock.mockResolvedValueOnce({ status: 'connecting', authorizationUrl: 'https://untrusted.test/?token=fixture' });
    else connectKreaMock.mockRejectedValueOnce(new Error("Couldn't update the Krea connection."));
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Krea' }));
    await screen.findByRole('alert');
    expect(signInWindow.close).toHaveBeenCalledOnce();
    expect(signInWindow.location.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: /Open Krea sign-in/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('token=fixture');
  });

  it('uses the desktop external-browser bridge and keeps the manual fallback', async () => {
    const open = vi.fn().mockResolvedValue({ ok: true });
    setupDesktopBridge({ kreaOpen: open });
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in to Krea' }));
    const link = await screen.findByRole('link', { name: /Open Krea sign-in/ });
    expect(open).toHaveBeenCalledOnce();
    expect(window.open).not.toHaveBeenCalled();
    fireEvent.click(link);
    expect(open).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledWith(KREA_URL);
  });

  it('does not open a browser when Settings loads or polls an already pending sign-in', async () => {
    const open = vi.fn().mockResolvedValue({ ok: true });
    setupDesktopBridge({ kreaOpen: open });
    getKreaConnectionMock.mockResolvedValue({ status: 'connecting', authorizationUrl: KREA_URL });
    getSettingsMock.mockResolvedValue({ runCostConfirmUsd: 1, apiKeys: {} });
    vi.useFakeTimers();
    await act(async () => { render(<Settings />); });
    expect(within(row('Krea · sign-in')).getByText('Waiting for sign-in…')).toBeInTheDocument();
    const checksBeforePoll = getKreaConnectionMock.mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(getKreaConnectionMock).toHaveBeenCalledTimes(checksBeforePoll + 1);
    expect(connectKreaMock).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(window.open).not.toHaveBeenCalled();
  });

  it('never renders an untrusted authorization URL as a link', async () => {
    getKreaConnectionMock.mockResolvedValue({ status: 'needs_auth', authorizationUrl: 'https://untrusted.test/?token=fixture', error: 'Sign in again.' });
    await renderSettings();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again.');
    expect(screen.queryByRole('link', { name: /Open Krea sign-in/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('token=fixture');
  });
});

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

describe('Settings — preferences', () => {
  it('applies switches immediately, in this browser, without a backend write', async () => {
    useUIStore.setState({ canvasPerfMode: false, canvasMinimapEnabled: false });
    await renderSettings();
    openTab('Preferences');
    const minimap = screen.getByRole('switch', { name: /Minimap/ });
    expect(minimap).not.toBeChecked();
    fireEvent.click(minimap);
    expect(useUIStore.getState().canvasMinimapEnabled).toBe(true);
    expect(localStorage.getItem('nebula:canvas:minimapEnabled')).toBe('1');
    expect(useUIStore.getState().canvasPerfMode).toBe(false);
    // The Agent log is on by default; the switch turns it off.
    const agentLog = screen.getByRole('switch', { name: /Agent log/ });
    expect(agentLog).toBeChecked();
    expect(screen.getByText('Every agent’s actions, bottom right')).toBeInTheDocument();
    fireEvent.click(agentLog);
    expect(useUIStore.getState().agentLogEnabled).toBe(false);
    expect(localStorage.getItem('nebula:agentLog:enabled')).toBe('0');
    expect(updateSettingsMock).not.toHaveBeenCalled();
    expect(providerApiFetchMock).not.toHaveBeenCalled();
  });

  it('shows Completion sound only while job notifications are on', async () => {
    useUIStore.setState({ notificationPrefs: { enabled: false, sound: false } });
    await renderSettings();
    openTab('Preferences');
    expect(screen.queryByRole('switch', { name: /Completion sound/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: /Job notifications/ }));
    expect(screen.getByRole('switch', { name: /Completion sound/ })).toBeInTheDocument();
  });

  it('applies the run-cost threshold at once and saves it, since agents are held to it too', async () => {
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1 });
    openTab('Preferences');
    const select = screen.getByRole('combobox', { name: 'Ask before costly runs' });
    expect(select).toHaveValue('1');
    fireEvent.change(select, { target: { value: '5' } });
    expect(useUIStore.getState().runCostConfirmUsd).toBe(5);
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ runCostConfirmUsd: 5 }));
    fireEvent.change(select, { target: { value: 'off' } });
    expect(useUIStore.getState().runCostConfirmUsd).toBeNull();
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({ runCostConfirmUsd: null }));
    // Design (PR #212): "list price", and no "There is no per-run limit" (the bar cites per-run limits).
    expect(screen.queryByText(/There is no per-run limit/)).toBeNull();
    expect(document.body.textContent).toContain('before running any node without a list price. Your own runs aren\u2019t limited.');
    useUIStore.getState().setRunCostConfirmUsd(1);
  });

  it('puts the threshold back and says so when saving it fails', async () => {
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 2 });
    openTab('Preferences');
    updateSettingsMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Ask before costly runs' }), { target: { value: '10' } });
    expect(await screen.findByRole('alert')).toHaveTextContent("Nebula couldn’t save");
    expect(useUIStore.getState().runCostConfirmUsd).toBe(2);
    useUIStore.getState().setRunCostConfirmUsd(1);
  });

  it('takes the saved threshold over this browser, and saves a browser-only one once', async () => {
    useUIStore.setState({ runCostConfirmUsd: 5 });
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 20 });
    expect(useUIStore.getState().runCostConfirmUsd).toBe(20);
    expect(updateSettingsMock).not.toHaveBeenCalled();
    cleanup();
    resetRunCostConfirmMigration();
    useUIStore.setState({ runCostConfirmUsd: 5 });
    getSettingsMock.mockResolvedValue({ apiKeys: {} });
    render(<Settings />);
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ runCostConfirmUsd: 5 }));
    useUIStore.getState().setRunCostConfirmUsd(1);
  });

  it('limits what agents spend per chat session and per model', async () => {
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1, agentSpend: { sessionUsd: null, models: {} } });
    openTab('Preferences');
    expect(screen.getByText(/The \$1 per-run limit above applies to agents too/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Per chat session' }), { target: { value: '10' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({ agentSpend: { sessionUsd: 10, models: {} } }));

    fireEvent.change(screen.getByRole('combobox', { name: 'Limit a model' }), { target: { value: 'gpt-image-1-generate' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, models: { 'gpt-image-1-generate': { perRunUsd: 1, sessionUsd: null } } },
    }));
    const perSession = await screen.findByRole('combobox', { name: 'GPT Image 1 per session' });
    fireEvent.change(perSession, { target: { value: '25' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, models: { 'gpt-image-1-generate': { perRunUsd: 1, sessionUsd: 25 } } },
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove the limits for GPT Image 1' }));
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({ agentSpend: { sessionUsd: 10, models: {} } }));
    expect(screen.queryByRole('combobox', { name: 'GPT Image 1 per session' })).not.toBeInTheDocument();
  });
  it('shows a line for each personal agent that spent, inside the outside budget', async () => {
    getOutsideSpendMock.mockResolvedValue({
      outside: { spentUsd: 4.5, kreaPlanRuns: 3 },
      apps: [],
      personal: [
        { id: 'claude', name: 'Your Claude', spentUsd: 1.25, kreaPlanRuns: 0 },
        { id: 'codex', name: 'Your Codex', spentUsd: 0, kreaPlanRuns: 0 },
        { id: 'fake', name: 'Fake Agent', spentUsd: 0, kreaPlanRuns: 2 },
      ],
    });
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1, agentSpend: { sessionUsd: 10, models: {} } });
    openTab('Preferences');
    const rows = await screen.findAllByTestId('settings-personal-spend-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Your Claude');
    expect(rows[0]).toHaveTextContent('$1.25 in the last 24 hours, inside the budget above');
    expect(rows[1]).toHaveTextContent('$0.00 in the last 24 hours, 2 Krea plan runs, inside the budget above');
    expect(screen.queryByText(/Your Codex/)).not.toBeInTheDocument();
  });
  it('limits the outside agents over 24 hours and Krea plan runs, and shows what they spent', async () => {
    getOutsideSpendMock.mockResolvedValue({ outside: { spentUsd: 3.4, kreaPlanRuns: 2 }, apps: [] });
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1, agentSpend: { sessionUsd: 10, models: {} } });
    openTab('Preferences');
    // findBy: the Preferences tab loads lazily, so this works run alone too.
    expect(await screen.findByText(/Shared by every agent that isn.t a Nebula chat, such as Claude Desktop, terminal tools and scripts/))
      .toBeInTheDocument();
    expect(screen.getByText(/restarting Nebula doesn.t reset it/)).toBeInTheDocument();
    expect(await screen.findByTestId('settings-agent-outside-spent')).toHaveTextContent('$3.40 in the last 24 hours, 2 Krea plan runs.');
    const outside = screen.getByRole('combobox', { name: 'Agents outside Nebula chats' });
    // Unset, it follows the per-session budget.
    expect(outside).toHaveValue('session');
    expect(within(outside).getByRole('option', { name: 'Same as chats · $10' })).toBeInTheDocument();
    // Design, 2026-10-31: the select sits under its help at its own width, never cut off.
    expect(outside.closest('.settings-pref')).toHaveClass('settings-pref--stacked');
    expect(outside).toHaveClass('settings__select--fits');
    fireEvent.change(outside, { target: { value: '5' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, outsideDailyUsd: 5, models: {} },
    }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Agents outside Nebula chats' }), { target: { value: 'session' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, models: {} },
    }));

    expect(screen.getByText(/Only you can move a node between your API balance and your Krea plan\. Agents/)).toBeInTheDocument();
    // Unset, plan runs are held to the default, never to no limit.
    const planRuns = screen.getByRole('combobox', { name: 'Krea plan runs' });
    expect(planRuns).toHaveValue('default');
    expect(within(planRuns).getByRole('option', { name: /^10\s·\sdefault$/ })).toBeInTheDocument();
    fireEvent.change(planRuns, { target: { value: '25' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, kreaPlanRuns: 25, models: {} },
    }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Krea plan runs' }), { target: { value: '0' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, kreaPlanRuns: 0, models: {} },
    }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Krea plan runs' }), { target: { value: 'none' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, kreaPlanRuns: null, models: {} },
    }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Krea plan runs' }), { target: { value: 'default' } });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({
      agentSpend: { sessionUsd: 10, models: {} },
    }));
  });

  it('connects an agent, shows its setup without the token, and lists, limits and revokes connected agents', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const app = { id: 'a1b2c3d4e5f6', name: 'Claude Desktop', dailyUsd: 5, createdAt: 1, spentUsd: 0.4, kreaPlanRuns: 0,
      client: 'claude-desktop', color: null };
    const setup = {
      client: 'claude-desktop', label: 'Claude Desktop', kind: 'json', format: 'json',
      where: '~/Library/Application Support/Claude/claude_desktop_config.json',
      snippet: '{"mcpServers": {"nebula": {"env": {"NEBULA_APP_TOKEN_FILE": "/state/app-tokens/a1b2c3d4e5f6.token"}}}}',
      steps: ['Quit Claude Desktop completely and open it again.'], alternative: null,
      tokenFile: '/state/app-tokens/a1b2c3d4e5f6.token',
      cli: 'NEBULA_URL=http://127.0.0.1:8000 /repo/backend/.venv/bin/python /repo/nebula mcp connect claude-desktop',
      warnings: ['Claude Desktop’s own scheduled jobs can run Nebula nodes with this token.'],
    };
    createConnectedAppMock.mockResolvedValue({ app, token: 'nebula_app_secret', tokenFile: setup.tokenFile, setup });
    setConnectedAppLimitMock.mockResolvedValue({ app: { ...app, dailyUsd: 10 } });
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1, agentSpend: { sessionUsd: 10, models: {} } });
    openTab('Preferences');
    expect(screen.getByRole('heading', { name: 'Connect your agent' })).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Agent app' }), { target: { value: 'claude-desktop' } });
    const name = screen.getByRole('textbox', { name: 'Agent name' });
    expect(name).toHaveValue('My Claude Desktop');
    fireEvent.change(name, { target: { value: ' Claude Desktop ' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'New agent daily limit' }), { target: { value: '5' } });
    getOutsideSpendMock.mockResolvedValue({ outside: { spentUsd: 0.4, kreaPlanRuns: 0 }, apps: [app] });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
    await waitFor(() => expect(createConnectedAppMock).toHaveBeenCalledWith(
      'Claude Desktop', 5, { client: 'claude-desktop', color: null }));
    const panel = await screen.findByRole('region', { name: 'Set up Claude Desktop in Claude Desktop' });
    expect(panel).not.toHaveTextContent('nebula_app_secret');
    expect(panel).toHaveTextContent('/state/app-tokens/a1b2c3d4e5f6.token');
    expect(panel).toHaveTextContent(/only your macOS user can read/);
    expect(within(panel).getByRole('button', { name: 'Copy Claude Desktop nebula command' })).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Copy Claude Desktop config' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(setup.snippet));
    expect(await within(panel).findByRole('button', { name: 'Copy Claude Desktop config' })).toHaveTextContent('Copied');

    const row = await screen.findByTestId('settings-app-row');
    expect(row).toHaveTextContent('Claude Desktop');
    expect(row).toHaveTextContent('$0.40 in the last 24 h');
    fireEvent.change(within(row).getByRole('combobox', { name: 'Claude Desktop daily limit' }), { target: { value: '10' } });
    await waitFor(() => expect(setConnectedAppLimitMock).toHaveBeenCalledWith('a1b2c3d4e5f6', 10));

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByText(/nebula_app_secret/)).not.toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Revoke the token for Claude Desktop' }));
    expect(revokeConnectedAppMock).not.toHaveBeenCalled();
    getOutsideSpendMock.mockResolvedValue({ outside: { spentUsd: 0.4, kreaPlanRuns: 0 }, apps: [] });
    fireEvent.click(within(row).getByRole('button', { name: 'Revoke Claude Desktop' }));
    await waitFor(() => expect(revokeConnectedAppMock).toHaveBeenCalledWith('a1b2c3d4e5f6'));
    await waitFor(() => expect(screen.queryByTestId('settings-app-row')).not.toBeInTheDocument());
  });

  it('says why the connected apps could not load', async () => {
    // A refusal arrives as the API's typed error (apiRequest), not a plain Error,
    // whose own text no surface shows any more.
    getOutsideSpendMock.mockRejectedValue(new RequestFailedError('Couldn’t load the connected apps.', 403, { reason: 'Only the person can do this from the Nebula canvas.' }));
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1 });
    openTab('Preferences');
    expect(await screen.findByText('Nebula couldn’t load the connected apps. Only the person can do this from the Nebula canvas.')).toBeInTheDocument();
  });

  it('PR #204: refused as not connected, the because line, and the read runs again on the promote', async () => {
    const session = await import('../src/lib/personSession');
    session.resetPersonSessionForTests();
    getOutsideSpendMock.mockRejectedValueOnce(new RequestFailedError('Couldn’t load the connected apps.', 403,
      { reason: 'Only the person can do this.', code: 'person_required' }));
    await renderSettings({ apiKeys: {}, runCostConfirmUsd: 1 });
    openTab('Preferences');
    expect(await screen.findByText('Nebula couldn’t load the connected apps because this tab isn’t connected as you. Open the link Nebula printed when it started.')).toBeInTheDocument();
    const calls = getOutsideSpendMock.mock.calls.length;
    act(() => { session.notePersonPromoted(); });
    await waitFor(() => expect(getOutsideSpendMock.mock.calls.length).toBe(calls + 1));
    await waitFor(() => expect(screen.queryByText(/load the connected apps because/)).not.toBeInTheDocument());
  });
});

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

describe('Settings — storage', () => {
  it('saves a folder when you leave the field, and an emptied one returns to the default', async () => {
    await renderSettings({ apiKeys: {}, outputPath: '/old', exportFolder: '' });
    openTab('Storage');
    const output = screen.getByRole('textbox', { name: 'Generated files' });
    expect(output).toHaveValue('/old');
    expect(screen.getByText(/takes effect after Nebula restarts/)).toBeInTheDocument();
    fireEvent.change(output, { target: { value: ' /new ' } });
    fireEvent.blur(output);
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ outputPath: '/new' }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    fireEvent.change(output, { target: { value: '' } });
    fireEvent.keyDown(output, { key: 'Enter' });
    await waitFor(() => expect(updateSettingsMock).toHaveBeenLastCalledWith({ outputPath: null }));
    expect(providerApiFetchMock).not.toHaveBeenCalled();
  });

  it('does not write when the folder is unchanged, and Escape restores it without closing', async () => {
    await renderSettings({ apiKeys: {}, outputPath: '/old' });
    openTab('Storage');
    const output = screen.getByRole('textbox', { name: 'Generated files' });
    fireEvent.change(output, { target: { value: '/typo' } });
    fireEvent.keyDown(output, { key: 'Escape' });
    expect(output).toHaveValue('/old');
    expect(useUIStore.getState().panels.settings.visible).toBe(true);
    fireEvent.blur(output);
    expect(updateSettingsMock).not.toHaveBeenCalled();
  });

  it('keeps a typed folder and shows the error when saving fails', async () => {
    updateSettingsMock.mockRejectedValueOnce(new Error('offline'));
    await renderSettings({ apiKeys: {}, exportFolder: '' });
    openTab('Storage');
    const exports = screen.getByRole('textbox', { name: 'Exports' });
    fireEvent.change(exports, { target: { value: '/exports' } });
    fireEvent.blur(exports);
    expect(await screen.findByRole('alert')).toHaveTextContent("Nebula couldn’t save. Try again.");
    expect(exports).toHaveValue('/exports');
  });

  it('picks folders with the desktop chooser, starting from the current one', async () => {
    const { folders } = setupDesktopBridge({ choose: vi.fn().mockResolvedValueOnce({ ok: true, path: '/picked' }).mockResolvedValueOnce({ ok: true, path: null }) });
    await renderSettings({ apiKeys: {}, outputPath: '/old' });
    openTab('Storage');
    fireEvent.click(screen.getByRole('button', { name: 'Choose generated files folder' }));
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ outputPath: '/picked' }));
    expect(folders.choose).toHaveBeenCalledWith('/old');
    fireEvent.click(screen.getByRole('button', { name: 'Choose exports folder' }));
    await waitFor(() => expect(folders.choose).toHaveBeenCalledTimes(2));
    expect(updateSettingsMock).toHaveBeenCalledOnce();
  });

  it('offers no chooser in the browser', async () => {
    await renderSettings();
    openTab('Storage');
    expect(screen.queryByRole('button', { name: /Choose .* folder/ })).not.toBeInTheDocument();
  });

  it('saves demo telemetry on its own and starts onboarding from Help & advanced', async () => {
    await renderSettings({ apiKeys: {}, zoomTelemetryEnabled: false });
    openTab('Storage');
    fireEvent.click(screen.getByRole('switch', { name: /Demo zoom telemetry/ }));
    await waitFor(() => expect(updateSettingsMock).toHaveBeenCalledWith({ zoomTelemetryEnabled: true }));
    await waitFor(() => expect(screen.getByRole('switch', { name: /Demo zoom telemetry/ })).toBeChecked());
    fireEvent.click(screen.getByRole('button', { name: /Show onboarding again/ }));
    expect(useUIStore.getState().panels.settings.visible).toBe(false);
    expect(useUIStore.getState().onboardingActive).toBe(true);
  });

  // Design, PR #205: a switch saving its own change follows the held
  // rule: its new position at once, the enabled look for 150 ms, then the
  // locked look with the thumb where the person put it; a quick save never
  // greys; a failed save puts back the saved position.
  it('demo telemetry while its save is out: the new position at once, held, then locked after 150 ms', async () => {
    let answer!: (value: unknown) => void;
    updateSettingsMock.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    await renderSettings({ apiKeys: {}, zoomTelemetryEnabled: false });
    openTab('Storage');
    await screen.findByRole('switch', { name: /Demo zoom telemetry/ });
    const toggle = () => screen.getByRole('switch', { name: /Demo zoom telemetry/ });
    fireEvent.click(toggle());
    expect(toggle()).toBeChecked();
    expect(toggle()).toBeEnabled();
    expect(toggle()).toHaveAttribute('aria-disabled', 'true');
    expect(toggle()).toHaveAttribute('data-held-pending');
    await waitFor(() => expect(toggle()).toHaveAttribute('data-held-look'));
    expect(toggle()).toBeChecked();
    await act(async () => { answer({ status: 'ok' }); });
    await waitFor(() => expect(toggle()).not.toHaveAttribute('aria-disabled'));
    expect(toggle()).toBeChecked();
  });

  it('demo telemetry: a quick save never greys, and a failed one puts the switch back', async () => {
    await renderSettings({ apiKeys: {}, zoomTelemetryEnabled: false });
    openTab('Storage');
    await screen.findByRole('switch', { name: /Demo zoom telemetry/ });
    const toggle = () => screen.getByRole('switch', { name: /Demo zoom telemetry/ });
    const greyed: string[] = [];
    const watch = new MutationObserver(() => { if (toggle().hasAttribute('data-held-look')) greyed.push('grey'); });
    watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-held-look'] });
    fireEvent.click(toggle());
    await waitFor(() => expect(toggle()).not.toHaveAttribute('aria-disabled'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    watch.disconnect();
    expect(greyed).toEqual([]);
    expect(toggle()).toBeChecked();
    updateSettingsMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(toggle());
    expect(toggle()).not.toBeChecked();
    await waitFor(() => expect(toggle()).not.toHaveAttribute('aria-disabled'));
    expect(toggle()).toBeChecked();
  });
});

// PR #114 (design): "Settings stays enabled so the panel opens, but
// its fields come up disabled." It shows the last values it loaded; with none
// loaded, its first-load error and Try again (a read, so it still works).
describe('Settings while Nebula is offline', () => {
  it('opens with every field disabled, the tabs still move, and reconnecting enables them', async () => {
    const { noteBackendConnection, resetBackendConnectionForTests } = await import('../src/lib/backendConnection');
    resetBackendConnectionForTests();
    await renderSettings({ apiKeys: { OPENAI_API_KEY: '***aaaa' } });
    act(() => noteBackendConnection('offline'));
    const panel = screen.getByRole('tabpanel');
    // On Providers the search sits outside the
    // disabled fieldset and stays usable; everything after it is disabled.
    const fieldset = panel.querySelector('fieldset.settings__fieldset--providers')!;
    expect(fieldset).toBeDisabled();
    expect(fieldset).toHaveAttribute('data-offline-disabled');
    const search = screen.getByRole('searchbox', { name: 'Search providers and models' });
    expect(search).toBeEnabled();
    expect(fieldset.contains(search)).toBe(false);
    fireEvent.change(search, { target: { value: 'open' } });
    expect(search).toHaveValue('open');
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByRole('button', { name: 'Manage OpenAI' })).toBeDisabled();
    openTab('Preferences');
    expect(screen.getByRole('tab', { name: 'Preferences' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel').querySelector('fieldset')).toBeDisabled();
    act(() => noteBackendConnection('online'));
    expect(screen.getByRole('tabpanel').querySelector('fieldset')).not.toBeDisabled();
    resetBackendConnectionForTests();
  });

  it('never loaded: its first-load error and Try again', async () => {
    const { noteBackendConnection, resetBackendConnectionForTests } = await import('../src/lib/backendConnection');
    noteBackendConnection('offline');
    getSettingsMock.mockRejectedValueOnce(new ConnectionLostError(new TypeError('Failed to fetch'), { heading: 'Couldn’t load your API keys.' }));
    render(<Settings />);
    const alert = await screen.findByRole('alert');
    // One line, ending as the button does.
    expect(alert.querySelector('.failure-lines__reason')?.textContent).toBe('Nebula couldn’t load your API keys because the server isn’t answering. Try again.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
    resetBackendConnectionForTests();
  });
});
