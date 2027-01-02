import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Inspector } from '../../src/components/panels/Inspector';
import { useGraphStore } from '../../src/store/graphStore';
import { usePricingStore } from '../../src/store/pricingStore';
import { useUIStore } from '../../src/store/uiStore';

vi.mock('../../src/lib/api', async (original) => ({
  ...await original<typeof import('../../src/lib/api')>(), getSettings: vi.fn(async () => ({ favorites: {} })),
}));

const prices = usePricingStore.getState();
const graph = useGraphStore.getState();
const ui = useUIStore.getState();
beforeEach(() => {
  usePricingStore.setState({ table: { currencies: {}, nodes: {} } });
  useUIStore.setState({ selectedNodeId: 'n1', settingsCache: { loaded: true, apiKeys: {} } });
});
afterEach(() => {
  cleanup();
  usePricingStore.setState(prices, true);
  useGraphStore.setState(graph, true);
  useUIStore.setState(ui, true);
});

function open(definitionId: string, params: Record<string, unknown> = {}) {
  const data = { definitionId, label: 'Harbor', params, outputs: {}, state: 'idle' as const };
  useGraphStore.setState({ nodes: [{ id: 'n1', position: { x: 0, y: 0 }, data }], edges: [] });
}

it('shows the five interpolation controls only when relevant and accepts the initial sensitivity', async () => {
  const model = 'krea-enhance-topaz-starlight-fast-3';
  open(model);
  await act(async () => { render(<Inspector embedded />); });
  const fields = () => document.querySelectorAll('[data-inspector-param^="frame_interpolation_"]');
  expect(fields()).toHaveLength(0);
  act(() => open(model, { frame_interpolation: true }));
  expect(fields()).toHaveLength(5);
  const sensitivity = screen.getByLabelText('Frame interpolation duplicate sensitivity') as HTMLInputElement;
  expect(sensitivity.value).toBe('0.01');
  expect(sensitivity.validity.valid).toBe(true);
  act(() => open(model, { frame_interpolation: true, frame_interpolation_fix_duplicate_frames: false,
    frame_interpolation_duplicate_sensitivity: 0.018 }));
  expect(fields()).toHaveLength(4);
  expect(screen.queryByLabelText('Frame interpolation duplicate sensitivity')).toBeNull();
  expect(useGraphStore.getState().nodes[0].data.params.frame_interpolation_duplicate_sensitivity).toBe(0.018);
});

it('offers a wire first and keeps the example available even when the node already has a list', async () => {
  open('krea-image-openai-gpt-image-2-6-flare', { image_urls: '[]' });
  await act(async () => { render(<Inspector embedded />); });
  const field = screen.getByLabelText('Image URLs · JSON');
  expect(field).toHaveValue('[]');
  expect(field).toHaveAccessibleDescription(/^Connect .*array/);
  const section = field.closest('[data-inspector-param]')!;
  expect(section).not.toHaveTextContent('array or object');
  expect(JSON.parse(section.querySelector('code')!.textContent!)).toEqual([expect.stringMatching(/^https:/)]);
});
