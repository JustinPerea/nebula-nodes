import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { IsometricBlockRenderer } from '../../src/components/video-editor/components/IsometricBlockRenderer';
import type { TrackItem } from '../../src/types/video';

const { mockUseGLTF } = vi.hoisted(() => ({
  mockUseGLTF: vi.fn((url: string) => ({ scene: { name: `mock-scene-${url}` } })),
}));

// JSDOM has no WebGL; stub @remotion/three's canvas as a passthrough div.
vi.mock('@remotion/three', () => ({
  ThreeCanvas: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="three-canvas">{children}</div>
  ),
}));

// Stub drei's OrthographicCamera so the test doesn't need three.js.
vi.mock('@react-three/drei', () => ({
  OrthographicCamera: ({ position }: { position: [number, number, number] }) => (
    <div data-testid="ortho-camera" data-pos={position.join(',')} />
  ),
  useGLTF: mockUseGLTF,
}));

// Stub remotion hooks so the component can run outside a composition.
vi.mock('remotion', async () => {
  const actual = await vi.importActual<typeof import('remotion')>('remotion');
  return {
    ...actual,
    getRemotionEnvironment: () => ({ ...actual.getRemotionEnvironment(), isRendering: true }),
    useCurrentFrame: () => 0,
    useVideoConfig: () => ({ width: 1920, height: 1080, fps: 30, durationInFrames: 300 }),
  };
});

function makeItem(overrides: Partial<TrackItem> = {}): TrackItem {
  return {
    id: 't1',
    sourceNodeId: 'src-1',
    componentType: 'IsometricBlock',
    time: { startFrame: 0, durationInFrames: 60 },
    spatial: { x: 0, y: 0, z: 0, scale: [1, 1, 1], rotation: [0, 0, 0] },
    keyframes: {},
    props: {},
    ...overrides,
  };
}

describe('IsometricBlockRenderer', () => {
  it('renders a ThreeCanvas + orthographic camera by default', () => {
    const { getByTestId } = render(<IsometricBlockRenderer item={makeItem()} />);
    expect(getByTestId('three-canvas')).toBeInTheDocument();
    expect(getByTestId('ortho-camera')).toBeInTheDocument();
  });

  it('exposes track-item attributes on a finite draggable layer wrapper', () => {
    const { container } = render(<IsometricBlockRenderer item={makeItem()} />);
    const root = container.querySelector('[data-track-item-id="t1"]');
    const content = container.querySelector('[data-track-item-content-id="t1"]') as HTMLElement | null;

    expect(root).not.toBeNull();
    expect(content).not.toBeNull();
    expect(content?.style.width).toBe('360px');
    expect(content?.style.height).toBe('360px');
  });

  it('applies static spatial transform to the draggable layer wrapper', () => {
    const { container } = render(<IsometricBlockRenderer item={makeItem({
      spatial: { x: 10, y: 20, z: 5, scale: [2, 3, 1], rotation: [1, 2, 45] },
    })} />);
    const content = container.querySelector('[data-track-item-content-id="t1"]') as HTMLElement;

    expect(content.style.transform).toContain('translate3d(10px, 20px, 5px)');
    expect(content.style.transform).toContain('rotateZ(45deg)');
    expect(content.style.transform).toContain('scale3d(2, 3, 1)');
  });

  it('positions the default camera at the 45° isometric angle', () => {
    const { getByTestId } = render(<IsometricBlockRenderer item={makeItem()} />);
    const cam = getByTestId('ortho-camera');
    // True isometric: position vector should have x ≈ z and y > 0
    const [x, y, z] = (cam.getAttribute('data-pos') ?? '0,0,0').split(',').map(Number);
    expect(x).toBeCloseTo(z, 1);
    expect(x).toBeGreaterThan(0);
    expect(y).toBeGreaterThan(0);
  });

  it.each([
    ['cube'],
    ['sphere'],
    ['cylinder'],
    ['cone'],
    ['plane'],
  ])('routes geometry=%s through the correct primitive case', (geometry) => {
    const { container } = render(
      <IsometricBlockRenderer item={makeItem({ props: { geometry } })} />,
    );
    // IsometricBlockRenderer wraps the ThreeCanvas in a <div data-iso-geometry={geometry}>
    // so we can assert routing in JSDOM (which has no GL).
    expect(container.querySelector(`[data-iso-geometry="${geometry}"]`)).not.toBeNull();
  });

  it('routes geometry=gltf through the GLTF primitive case', () => {
    mockUseGLTF.mockClear();
    const { container } = render(
      <IsometricBlockRenderer item={makeItem({ props: { geometry: 'gltf', gltfUrl: 'https://example.com/cube.glb' } })} />,
    );
    expect(container.querySelector('[data-iso-geometry="gltf"]')).not.toBeNull();
    expect(mockUseGLTF).toHaveBeenCalledWith('https://example.com/cube.glb', false);
  });

  it('routes geometry=voxel through the Voxel primitive case', () => {
    const voxels = [
      { x: 0, y: 0, z: 0, color: '#ff0000' },
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0, color: '#00ff00' },
    ];
    const { container } = render(
      <IsometricBlockRenderer item={makeItem({ props: { geometry: 'voxel', voxels } })} />,
    );
    expect(container.querySelector('[data-iso-geometry="voxel"]')).not.toBeNull();
    // The outer wrapper exposes data-voxel-count for JSDOM testability.
    expect(container.querySelector('[data-voxel-count="3"]')).not.toBeNull();
  });
});
