import { useState, useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, getRemotionEnvironment, useCurrentFrame, useDelayRender } from 'remotion';
import { Lottie, type LottieAnimationData } from '@remotion/lottie';
import type { TrackItem } from '../../../types/video';
import { interpolateScalar, interpolateVec3 } from '../../../lib/video/keyframeInterp';
import { writtenLine } from '../../../lib/errorCopy';
import { LineText } from '../../LineText';
import { transformOriginFromAnchor } from '../../../lib/video/spatialCss';

interface LottieRendererProps {
  item: TrackItem;
}

export function LottieRenderer({ item }: LottieRendererProps) {
  const src = typeof item.props.src === 'string' ? item.props.src : null;
  return <LottieLayer key={src} item={item} src={src} />;
}

function LottieLayer({ item, src }: LottieRendererProps & { src: string | null }) {
  const localFrame = useCurrentFrame();
  const { delayRender, continueRender, cancelRender } = useDelayRender();

  const opacity = interpolateScalar(localFrame, item.keyframes.opacity ?? [], 1);
  const position = interpolateVec3(localFrame, item.keyframes.position ?? [], [
    item.spatial.x,
    item.spatial.y,
    item.spatial.z,
  ]);
  const rotation = interpolateVec3(localFrame, item.keyframes.rotation ?? [], item.spatial.rotation);
  const scale = interpolateVec3(localFrame, item.keyframes.scale ?? [], item.spatial.scale);
  const transformOrigin = transformOriginFromAnchor(item.spatial.anchor);

  const [animationData, setAnimationData] = useState<LottieAnimationData | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef<(() => void) | null>(null);
  const failure = 'Couldn’t load the Lottie animation. Check the link or choose a different JSON file.';

  useLayoutEffect(() => {
    if (!src) return;
    const controller = new AbortController();
    const handle = delayRender('Loading Lottie animation');
    let finished = false;
    const release = () => {
      if (!finished) continueRender(handle);
      finished = true;
    };
    pending.current = release;
    void fetch(src, { signal: controller.signal, credentials: 'omit' })
      .then(async (response) => {
        if (!response.ok) throw writtenLine(failure);
        const data = await response.json();
        if (!Array.isArray(data?.layers)) throw writtenLine(failure);
        return data as LottieAnimationData;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setAnimationData(data);
      }, () => {
        if (controller.signal.aborted) return;
        setFailed(true);
      });
    return () => {
      controller.abort();
      release();
      pending.current = null;
    };
  }, [src, delayRender, continueRender]);

  // Release only after React has mounted Lottie and it owns its own render
  // handle. A state update alone can leave the loading text on the frame.
  useLayoutEffect(() => {
    if (failed && getRemotionEnvironment().isRendering) {
      cancelRender(writtenLine(failure));
      return;
    }
    if (animationData || failed) pending.current?.();
  }, [animationData, failed, cancelRender]);

  if (!src) {
    return (
      <AbsoluteFill data-track-item-id={item.id} style={{ display: 'grid', placeItems: 'center', color: '#888' }}>
        <span
          data-track-item-content-id={item.id}
          style={{
            opacity,
            transformOrigin,
            transform: `translate3d(${position[0]}px, ${position[1]}px, ${position[2]}px) rotateX(${rotation[0]}deg) rotateY(${rotation[1]}deg) rotateZ(${rotation[2]}deg) scale3d(${scale[0]}, ${scale[1]}, ${scale[2]})`,
          }}
        >
          Choose a Lottie JSON file to preview the animation.
        </span>
      </AbsoluteFill>
    );
  }

  if (!animationData) {
    return (
      <AbsoluteFill data-track-item-id={item.id} style={{ display: 'grid', placeItems: 'center', color: '#888' }}>
        <span
          data-track-item-content-id={item.id}
          style={{
            opacity,
            transformOrigin,
            transform: `translate3d(${position[0]}px, ${position[1]}px, ${position[2]}px) rotateX(${rotation[0]}deg) rotateY(${rotation[1]}deg) rotateZ(${rotation[2]}deg) scale3d(${scale[0]}, ${scale[1]}, ${scale[2]})`,
          }}
        >
          {failed ? <LineText text={failure} /> : 'Loading animation…'}
        </span>
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill data-track-item-id={item.id} style={{ display: 'grid', placeItems: 'center' }}>
      <div
        data-track-item-content-id={item.id}
        style={{
          width: '100%',
          height: '100%',
          opacity,
          transformOrigin,
          transform: `translate3d(${position[0]}px, ${position[1]}px, ${position[2]}px) rotateX(${rotation[0]}deg) rotateY(${rotation[1]}deg) rotateZ(${rotation[2]}deg) scale3d(${scale[0]}, ${scale[1]}, ${scale[2]})`,
        }}
      >
        <Lottie animationData={animationData} style={{ width: '100%', height: '100%' }} />
      </div>
    </AbsoluteFill>
  );
}
