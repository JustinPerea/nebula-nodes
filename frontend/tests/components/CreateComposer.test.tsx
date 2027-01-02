import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CreateComposer } from '../../src/components/create-studio/CreateComposer';
import { NODE_DEFINITIONS } from '../../src/constants/nodeDefinitions';
import { useUIStore } from '../../src/store/uiStore';

const initialUi = useUIStore.getState();
afterEach(() => { cleanup(); useUIStore.setState(initialUi, true); });

function composer(params: Record<string, unknown>, model = 'krea-image-openai-gpt-image-2', referenceCount = 0) {
  return <CreateComposer modelDef={NODE_DEFINITIONS[model]} referenceCount={referenceCount}
    prompt="a logo" params={params} activeCount={0} maxConcurrent={2} quantity={1}
    onPromptChange={vi.fn()} onSelectModel={vi.fn()} onParamsChange={vi.fn()}
    onGenerate={vi.fn()} onAttach={vi.fn()} onQuantityChange={vi.fn()} onOpenStyles={vi.fn()} />;
}

it('updates the recipient when a reference makes the selected size available on Runway', () => {
  useUIStore.setState({ settingsCache: { apiKeys: { RUNWAY_API_KEY: 'set', KREA_API_TOKEN: 'set' }, loaded: true } });
  const recipe = (count: number) => composer({ aspect_ratio: '960:960' }, 'krea-video-runway-gen-4-5', count);
  const { container, rerender } = render(recipe(0));
  expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('Krea API key');
  rerender(recipe(1));
  expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('Runway API');
});

it('names the recipient of the restored recipe in both the composer and the picker', () => {
  useUIStore.setState({ settingsCache: { apiKeys: { BYTEPLUS_API_KEY: 'set', FAL_KEY: 'set' }, loaded: true } });
  const { container, rerender } = render(composer({ model: '4.5', image_size: 'square_hd' }, 'seedream-4-5'));
  const open = () => {
    fireEvent.click(container.querySelector('.create-composer__model')!);
    fireEvent.change(screen.getByLabelText('Search models'), { target: { value: 'Seedream' } });
    return document.querySelector('.model-picker__row--active');
  };
  expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('BytePlus API');
  expect(open()).toHaveAccessibleName('Seedream, Image Generation, BytePlus');
  fireEvent.keyDown(screen.getByLabelText('Search models'), { key: 'Escape' });
  rerender(composer({ model: '4.5', seed: 123 }, 'seedream-4-5'));
  expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('fal.ai API');
  expect(open()).toHaveAccessibleName('Seedream, Image Generation, fal.ai');
});

describe('Create Krea connection control', () => {
  it('shows the account Generate will use when a draft leaves the connection at its default', () => {
    useUIStore.setState({ settingsCache: { apiKeys: { BYTEPLUS_API_KEY: 'set' }, loaded: true,
      kreaConnectionMode: 'mcp', kreaConnection: { status: 'connected' } } });
    const restored = composer({}, 'krea-video-bytedance-seedance-2', 1);
    const { container } = render(restored);
    expect(screen.getByLabelText('Krea connection')).toHaveDisplayValue('Krea account · workspace compute');
    expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('Krea sign-in');
    expect(restored.props.params).toEqual({});
    expect(restored.props.onParamsChange).not.toHaveBeenCalled();
  });

  it('shows who gets a Krea model’s file when a maker key can handle the settings', () => {
    useUIStore.setState({ settingsCache: { apiKeys: { BYTEPLUS_API_KEY: 'set', KREA_API_TOKEN: 'set' }, loaded: true } });
    const model = 'krea-video-bytedance-seedance-2';
    const direct = composer({ _kreaAuth: 'api-token' }, model, 1);
    const { container, rerender } = render(direct);
    const account = screen.getByRole('combobox', { name: 'Runs on' });
    expect(account).toHaveDisplayValue('BytePlus API key');
    expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('BytePlus API');
    fireEvent.change(account, { target: { value: 'mcp' } });
    expect(direct.props.onParamsChange).toHaveBeenCalledWith({ _kreaAuth: 'mcp' });
    rerender(composer({ _kreaAuth: 'mcp' }, model, 1));
    expect(screen.getByLabelText('Krea connection')).toHaveDisplayValue('Krea account · workspace compute');
    rerender(composer({ _kreaAuth: 'api-token', seed: 456 }, model, 1));
    expect(screen.getByLabelText('Krea connection')).toHaveDisplayValue('API key · API balance');
    expect(container.querySelector('.provider-readiness__route')).toHaveTextContent('Krea API key');
  });

  it('opens connection settings from Create without changing workspace or recipe state', () => {
    useUIStore.setState({ viewMode: 'create', settingsCache: { apiKeys: {}, loaded: true,
      kreaConnection: { status: 'needs_auth' } } });
    const element = composer({ _kreaAuth: 'mcp' });
    render(element);
    expect(screen.getByText('setup required')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Connection settings for GPT Image 2 (Krea)' }));
    expect(useUIStore.getState().panels.settings.visible).toBe(true);
    expect(useUIStore.getState().viewMode).toBe('create');
    expect(useUIStore.getState().settingsProviderTarget).toEqual({ kind: 'krea-mcp' });
    expect(element.props.params).toEqual({ _kreaAuth: 'mcp' });
    expect(element.props.onGenerate).not.toHaveBeenCalled();
  });

  it('does not show OAuth readiness warnings for an API recipe or a connected MCP recipe', () => {
    useUIStore.setState({ settingsCache: { apiKeys: {}, loaded: true,
      kreaConnection: { status: 'connected' } } });
    const { rerender } = render(composer({ _kreaAuth: 'mcp' }));
    expect(screen.queryByText(/Krea sign-in ·.*setup required/)).not.toBeInTheDocument();
    expect(screen.getByText('signed in')).toBeInTheDocument();
    useUIStore.setState({ settingsCache: { apiKeys: {}, loaded: true,
      kreaConnection: { status: 'disconnected' } } });
    rerender(composer({}));
    expect(screen.queryByText(/Krea sign-in/)).not.toBeInTheDocument();
    expect(screen.getByText('setup required')).toBeInTheDocument();
  });
});
