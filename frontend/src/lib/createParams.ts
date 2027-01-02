import type { ModelNodeDefinition, ParamDefinition, ParamOption } from '../types';
import { hasRoutes, KEY_NAMES, paramDefinitionsForRun, selectRoute, shownValues, visibleParams, visibleWhenHolds, withWiredBlockers } from './directRoute';
import { withNewKreaMode, type CredentialReadiness, type KreaConnectionMode } from './kreaConnection';
import { buildDefaultParams, withParamDefaults } from './paramDefaults';

export function newCreateSeed() {
  return Math.floor(Math.random() * 1_000_000_000);
}

/** The picker, Generate and the cluster use the same defaults, wires and
 * variation. Only params go on the node. routed includes port markers for
 * showing the service before those edges exist. */
export function prepareCreateRun(
  def: ModelNodeDefinition, draft: Record<string, unknown>, settings: CredentialReadiness,
  prompt: string, referenceCount: number, autoSeed?: number, variation = 0,
) {
  const textPort = def.inputPorts.find((port) => port.dataType === 'Text');
  const imagePort = def.inputPorts.find((port) => port.dataType === 'Image');
  const wired = new Map<string, number>();
  if (textPort && prompt.trim()) wired.set(textPort.id, 1);
  if (imagePort && referenceCount) wired.set(imagePort.id, referenceCount);
  const defaults = withNewKreaMode(def, buildDefaultParams(def), settings.kreaConnectionMode);
  // A seed on another service can have its own default. Start with only
  // the seed in the draft, including zero and values from a saved style.
  delete defaults.seed;
  const base = withParamDefaults(def, { ...defaults, ...draft }, draft);
  const resolve = (params: Record<string, unknown>) => {
    const routed = withWiredBlockers(def, params, wired);
    const route = selectRoute(def, routed, settings.apiKeys);
    const directAccount = route.kind === 'direct' && route.key ? KEY_NAMES[route.key] : undefined;
    return { params, routed, route, directAccount, wired, textPort, imagePort };
  };
  const original = resolve(base);
  const seed = typeof draft.seed === 'number' ? draft.seed : autoSeed;
  if (seed !== undefined && original.route.kind !== 'unset' &&
      paramDefinitionsForRun(def, original.routed, settings.apiKeys).some((p) => p.key === 'seed')) {
    // Even incrementing an explicit seed can leave a route that only
    // accepts the default. Keep every variation on the displayed service.
    const next = resolve({ ...base, seed: seed + variation });
    const { provider, kind, key, routeId } = original.route;
    if (next.route.provider === provider && next.route.kind === kind &&
        next.route.key === key && next.route.routeId === routeId) {
      return { ...next, seeded: true };
    }
  }
  return { ...original, seeded: false };
}

/** The params Create shows for the route this run would take (lib/directRoute.ts):
 * the maker's own on a maker key, the fal or Krea copy's otherwise, and Krea's
 * when the recipe bills the Krea plan; plus a direct param the maker route
 * still needs when its key is set (seeded, so a new Ideogram Reframe on an
 * Ideogram key runs there). */
export function resolveCreateParamDefinitions(
  def: ModelNodeDefinition,
  apiKeys: Record<string, string> = {},
  params: Record<string, unknown> = {},
): ParamDefinition[] {
  return paramDefinitionsForRun(def, params, apiKeys);
}

/** Create's pill rule for a node without a route table: every key of the
 * `visibleWhen` must hold, and a controller with no value hides it (so an
 * option that names a direct-only param stays hidden on the fal copy). */
export function matchesVisibleWhen(
  visibleWhen: Record<string, (string | number | boolean)[]> | undefined,
  params: Record<string, unknown>,
): boolean {
  if (!visibleWhen) return true;
  return Object.entries(visibleWhen).every(([key, allowed]) =>
    allowed.includes(params[key] as string | number | boolean),
  );
}

/** Params the composer should render as pills for the current values. A
 * route-table node shows the same list the Inspector does (directRoute.ts
 * visibleParams); any other node keeps Create's own rule (matchesVisibleWhen). */
export function deriveVisibleParams(
  def: ModelNodeDefinition,
  params: Record<string, unknown>,
  apiKeys: Record<string, string> = {},
): ParamDefinition[] {
  const sources = resolveCreateParamDefinitions(def, apiKeys, params);
  if (!hasRoutes(def)) {
    const effectiveValues = Object.fromEntries(sources.map((p) => [p.key, params[p.key] ?? p.default]));
    return sources
      .filter((p) => !p.hidden)
      .filter((p) => matchesVisibleWhen(p.visibleWhen, { ...params, ...effectiveValues }))
      .map((p) => ({
        ...p,
        options: p.options?.filter((o: ParamOption) => matchesVisibleWhen(o.visibleWhen, { ...params, ...effectiveValues })),
      }));
  }
  const values = shownValues(def, params, sources);
  return visibleParams(def, params, sources).map((p) => ({
    ...p,
    options: p.options?.filter((o: ParamOption) => visibleWhenHolds(o.visibleWhen, values)),
  }));
}

export function buildDefaultParamsForUi(
  def: ModelNodeDefinition,
  apiKeys: Record<string, string> = {},
  kreaConnectionMode: KreaConnectionMode = 'api-token',
): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  const sources = resolveCreateParamDefinitions(def, apiKeys, withNewKreaMode(def, {}, kreaConnectionMode));
  for (const p of sources) {
    if (p.default !== undefined) defaults[p.key] = p.default;
  }
  return withNewKreaMode(def, defaults, kreaConnectionMode);
}
