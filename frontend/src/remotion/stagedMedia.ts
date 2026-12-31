import { staticFile } from 'remotion';
import type { VideoGraphManifest } from '../types/video';

/**
 * Resolve only server-staged bundle filenames. The editor never calls this,
 * so its original media URLs remain intact while export Chromium stays on the
 * Remotion bundle origin.
 */
export function resolveStagedMedia(manifest: VideoGraphManifest): VideoGraphManifest {
  const timeline = manifest.timeline.map((item) => {
    const src = item.props.src;
    const gltfUrl = item.componentType === 'IsometricBlock'
      && item.props.geometry === 'gltf'
      ? item.props.gltfUrl
      : undefined;
    if ((typeof src !== 'string' || !src) && (typeof gltfUrl !== 'string' || !gltfUrl)) {
      return item;
    }
    return {
      ...item,
      props: {
        ...item.props,
        ...(typeof src === 'string' && src ? { src: staticFile(src) } : {}),
        ...(typeof gltfUrl === 'string' && gltfUrl ? { gltfUrl: staticFile(gltfUrl) } : {}),
      },
    };
  });
  return { ...manifest, timeline };
}
