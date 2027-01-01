import { routeById, selectRoute, withWiredBlockers, type ApiKeys } from '../../lib/directRoute';
import { draftRoute, type Draft } from '../../lib/previewDrafts';
import { useUIStore } from '../../store/uiStore';
import type { ModelNodeDefinition } from '../../types';

interface Props {
  definition: ModelNodeDefinition;
  params: Record<string, unknown>;
  wired?: ReadonlyMap<string, number>;
  draft?: Draft;
  className: string;
}

// Sources, scope and unknowns are in docs/PROVIDER-FILES.md. These are
// descriptions of existing requests. Nothing here opts a request in or out.
function notice({ definition, params, wired, draft }: Props, apiKeys: ApiKeys) {
  const routed = draftRoute(withWiredBlockers(definition, params, wired ?? []), draft);
  const route = selectRoute(definition, routed, apiKeys);
  // A choice of Auto with no usable route has no active provider yet.
  if ((definition.routes?.length ?? 0) > 1 && !route.routeId) return null;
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

/** The active route can change on Auto, on reopen or from a connected draft. */
export function ProviderFiles(props: Props) {
  const { definition } = props;
  const supported = (definition.apiProvider === 'krea' && !definition.directRoute)
    || definition.id.startsWith('ideogram-4-6') || definition.id.startsWith('flux-3-1-')
    || definition.id.startsWith('kling-v4') || definition.id === 'happy-wan' || definition.id === 'happy-wan-prime';
  const apiKeys = useUIStore((state) => supported && state.settingsCache.loaded ? state.settingsCache.apiKeys : undefined);
  if (!supported) return null;
  const line = notice(props, apiKeys ?? {});
  if (!line) return null;
  return <span className={props.className} role="note">{line}</span>;
}
