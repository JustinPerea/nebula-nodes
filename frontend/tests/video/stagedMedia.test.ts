import { describe, expect, it, vi } from 'vitest';
import type { TrackItem, VideoGraphManifest } from '../../src/types/video';
import { resolveStagedMedia } from '../../src/remotion/stagedMedia';

vi.mock('remotion', () => ({
  staticFile: (name: string) => `bundle://${name}`,
}));

function item(componentType: TrackItem['componentType'], props: Record<string, unknown>): TrackItem {
  return {
    id: componentType,
    sourceNodeId: 'source',
    componentType,
    time: { startFrame: 0, durationInFrames: 30 },
    spatial: { x: 0, y: 0, z: 0, scale: [1, 1, 1], rotation: [0, 0, 0] },
    keyframes: {},
    props,
  };
}

describe('resolveStagedMedia', () => {
  it('keeps export image and GLB loads on the Remotion bundle origin', () => {
    const manifest: VideoGraphManifest = {
      graph: { nodes: [], edges: [] },
      timeline: [
        item('ImageAssetNode', { src: 'media-0.png' }),
        item('IsometricBlock', { geometry: 'gltf', gltfUrl: 'media-1.glb' }),
      ],
    };

    const resolved = resolveStagedMedia(manifest);

    expect(resolved.timeline[0].props.src).toBe('bundle://media-0.png');
    expect(resolved.timeline[1].props.gltfUrl).toBe('bundle://media-1.glb');
    expect(manifest.timeline[1].props.gltfUrl).toBe('media-1.glb');
  });
});
