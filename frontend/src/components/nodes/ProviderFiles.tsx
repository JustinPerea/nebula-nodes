import { routeById, selectRoute, withWiredBlockers } from '../../lib/directRoute';
import { draftMismatch, draftRoute, type Draft } from '../../lib/previewDrafts';
import { useUIStore } from '../../store/uiStore';
import type { ModelNodeDefinition } from '../../types';

interface Props {
  definition: ModelNodeDefinition;
  params: Record<string, unknown>;
  wired?: ReadonlyMap<string, number>;
  draft?: Draft;
  className: string;
  showLimits?: boolean;
}

// Sources, scope and unknowns are in docs/PROVIDER-FILES.md. These are
// descriptions of existing requests. Nothing here opts a request in or out.
function notice(definition: ModelNodeDefinition, route: ReturnType<typeof selectRoute>) {
  const { id } = definition;
  if (route.provider === 'ideogram') {
    if (id === 'ideogram-4-6-remix') return 'Ideogram saves the source image to your account.';
    if (id === 'ideogram-4-6-layerize') return 'Ideogram keeps the result private to your account.';
  }
  if (route.provider === 'fal' && (id.startsWith('kling-v4') || id === 'happy-wan' || id === 'happy-wan-prime')) {
    return 'By default, anyone with a fal file link can open it, and fal keeps inputs and results in history for 90 days. Files can expire separately.';
  }
  if (route.provider === 'bfl' && (id === 'flux-3-1-image' || id === 'flux-3-1-video')) {
    return 'BFL’s download link expires after one hour.';
  }
  if (route.provider === 'krea') {
    const path = route.routeId ? routeById(definition, route.routeId)?.endpoint : definition.apiEndpoint;
    if (!path?.startsWith('/generate/')) return null;
    if (route.kind === 'plan') return 'Krea saves uploads to your workspace.';
    if (definition.outputPorts.some((port) => ['Image', 'Video', 'Audio', 'Mesh'].includes(port.dataType))) {
      return 'Krea gives results public links by default, even with a private input.';
    }
  }
  return null;
}

// Include remote links. Nebula does not download them to measure a file.
function referenceLimits({ definition, wired, params }: Props, provider: string | null) {
  const video = wired?.has('reference_videos') || wired?.has('edit_video');
  const audio = wired?.has('reference_audios');
  const id = definition.id;
  if (id === 'flux-3-1-video' && provider === 'bfl' && (video || audio || wired?.has('reference_images'))) {
    return 'Allow up to 20 MB per image or audio file and 50 MB per video. BFL uses the first 20 s of each clip.';
  }
  if (provider !== 'fal') return null;
  if (video && (id === 'kling-v4' || id === 'kling-v4-flash')) {
    const max = id === 'kling-v4' ? 30 : 20;
    return `Use videos of 3–${max} s each, ${max} s total including the source, at 23.9–60.05 fps. Each can be up to 300 MB, with sides of 700–4553 pixels and an aspect ratio of 0.4 to 2.5.`;
  }
  if (id === 'happy-wan' || id === 'happy-wan-prime') {
    const videos = params.task === 'edit' || params.task === 'extend'
      ? 'Use up to 45 s total for video, including the source.'
      : 'Use videos of 2–45 s each, 45 s total, at 24–60 fps and up to 100 MB each.';
    const tracks = 'Audio files can be 2–45 s each, 45 s total. Use WAV or MP3 up to 15 MB each.';
    return [video && videos, audio && tracks].filter(Boolean).join(' ');
  }
  return null;
}

/** The active route can change on Auto, on reopen or from a connected draft. */
export function ProviderFiles(props: Props) {
  const { definition } = props;
  const supported = (definition.apiProvider === 'krea' && !definition.directRoute)
    || definition.id.startsWith('ideogram-4-6') || definition.id.startsWith('flux-3-1-')
    || definition.id.startsWith('kling-v4') || definition.id === 'happy-wan' || definition.id === 'happy-wan-prime';
  const apiKeys = useUIStore((state) => supported && state.settingsCache.loaded ? state.settingsCache.apiKeys : undefined);
  if (!supported) return null;
  if (draftMismatch(String(props.params?._provider ?? 'auto'), props.draft)) return null;
  const routed = draftRoute(withWiredBlockers(definition, props.params, props.wired ?? []), props.draft);
  const route = selectRoute(definition, routed, apiKeys ?? {});
  if ((definition.routes?.length ?? 0) > 1 && !route.routeId) return null;
  const line = notice(definition, route);
  const limits = props.showLimits && referenceLimits(props, route.provider);
  if (!line && !limits) return null;
  return <>
    {line && <div className={props.className} role="note">{line}</div>}
    {limits && <div className={props.className} role="note">{limits}</div>}
  </>;
}
