/* eslint-disable react-refresh/only-export-components -- dedicated Remotion bundle entry */
import { Composition, registerRoot, staticFile } from 'remotion';
import { RemotionComposition } from '../components/video-editor/RemotionComposition';
import {
  compositionDurationInFrames,
  createEmptyManifest,
  DEFAULT_FPS,
  type VideoGraphManifest,
} from '../types/video';

const NEBULA_COMPOSITION_ID = 'NebulaComposition';

interface NebulaCompositionProps {
  manifest: VideoGraphManifest;
}

const defaultProps: Record<string, unknown> = { manifest: createEmptyManifest() };

function RenderableComposition(props: Record<string, unknown>) {
  const { manifest } = props as unknown as NebulaCompositionProps;
  // Only the export worker receives these staged filenames. The editor keeps its original URLs.
  const timeline = manifest.timeline.map((item) => {
    const src = item.props.src;
    if (typeof src !== 'string' || !src) return item;
    return { ...item, props: { ...item.props, src: staticFile(src) } };
  });
  return <RemotionComposition manifest={{ ...manifest, timeline }} />;
}

function RemotionRoot() {
  return (
    <Composition
      id={NEBULA_COMPOSITION_ID}
      component={RenderableComposition}
      width={1280}
      height={720}
      fps={DEFAULT_FPS}
      durationInFrames={compositionDurationInFrames(createEmptyManifest())}
      defaultProps={defaultProps}
      calculateMetadata={({ props }) => ({
        durationInFrames: compositionDurationInFrames(
          (props as unknown as NebulaCompositionProps).manifest,
        ),
        props,
      })}
    />
  );
}

registerRoot(RemotionRoot);
