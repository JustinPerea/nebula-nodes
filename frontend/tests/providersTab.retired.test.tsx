/**
 * v0.2.1 retired both World Labs nodes. The key's row stays in Settings only while a key is
 * saved, so it can still be removed, and is never offered as something to add.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../src/lib/backend', async (original) => ({
  ...await original<typeof import('../src/lib/backend')>(),
  apiFetch: () => new Promise<Response>(() => {}),
}));
vi.mock('../src/lib/wsClient', () => ({ wsClient: { connect: vi.fn(), subscribe: vi.fn(() => () => {}), disconnect: vi.fn(), send: vi.fn() } }));
vi.mock('../src/lib/kreaConnection', async (original) => ({
  ...await original<typeof import('../src/lib/kreaConnection')>(),
  getKreaConnection: () => new Promise(() => {}),
}));

const { ProvidersTab } = await import('../src/components/panels/settings/ProvidersTab');
type SettingsDraft = NonNullable<ReturnType<typeof import('../src/store/settingsDraftStore')['useSettingsDraftStore']['getState']>['saved']>;

const draft = (apiKeys: Record<string, string>) => ({
  apiKeys, routing: {}, kreaConnectionMode: 'mcp', outputPath: '/out', exportFolder: '/exports',
  zoomTelemetryEnabled: false, agentSpend: { sessionUsd: 5, models: {} },
}) as unknown as SettingsDraft;

const show = async (apiKeys: Record<string, string>) => {
  render(<ProvidersTab saved={draft(apiKeys)} />);
  await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
};

afterEach(cleanup);

it('offers no World Labs key to add', async () => {
  await show({});
  expect(screen.getByRole('button', { name: 'Add OpenAI API key' })).toBeTruthy();
  expect(screen.queryByText('World Labs')).toBeNull();
});

it('keeps the row while a key is saved, with why it is no longer used', async () => {
  await show({ WORLDLABS_API_KEY: '****abcd' });
  expect(screen.getByText('World Labs')).toBeTruthy();
  expect(screen.getByText(/No longer used\. World Labs shuts down its API on January 8, 2027/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Add World Labs/ })).toBeNull();
});
