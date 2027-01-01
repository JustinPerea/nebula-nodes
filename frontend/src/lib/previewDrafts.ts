import type { Edge, Node } from '@xyflow/react';
import { NODE_DEFINITIONS } from '../constants/nodeDefinitions';
import type { NodeData } from '../types';
import { AUTO, effectiveValues, providerChoice, providerLabel, selectRoute, withWiredBlockers, type ApiKeys } from './directRoute';

export const PREVIEW = 'kling-v4-5-preview';
export const DRAFT_ID = 'draft_job_id';
export interface Draft { provider: string | null; plan?: boolean; seconds?: number; uncertain?: boolean; mixed?: boolean; missing?: boolean }
type Params = Record<string, unknown>;

function selected(ports: string[], selector: NodeData): string[] {
  const params = selector.params ?? {};
  if (selector.definitionId === 'iterator-text') {
    const cap = Number(params.batch_size_cap ?? 10);
    return Number.isInteger(cap) && cap >= 1 ? ports.slice(0, cap) : ports;
  }
  const mode = params.mode ?? 'first';
  if (!ports.length || mode === 'random') return ports;
  const index = mode === 'first' ? 0 : mode === 'last' ? -1 : Number(params.index ?? 0);
  const slot = Number.isInteger(index) && ports.at(Math.min(index, ports.length - 1));
  return slot ? [slot] : [];
}

/** Mirror services/preview_drafts.py. Trace the actual array positions, even
 * across routers. An iterator or a random choice can have multiple origins. */
export function connectedDrafts(nodes: readonly Node<NodeData>[], edges: readonly Edge[], keys: ApiKeys): Map<string, Draft> {
  const drafts = new Map<string, Draft>();
  if (!edges.some((edge) => edge.targetHandle === DRAFT_ID)) return drafts;
  const definition = NODE_DEFINITIONS[PREVIEW];
  const byId = new Map(nodes.map((node) => [node.id, node.data]));
  const incoming = new Map<string, Map<string, Edge[]>>();
  for (const edge of edges) {
    if (!edge.targetHandle) continue;
    const inputs = incoming.get(edge.target) ?? new Map<string, Edge[]>();
    const wires = inputs.get(edge.targetHandle) ?? [];
    wires.push(edge);
    inputs.set(edge.targetHandle, wires);
    incoming.set(edge.target, inputs);
  }
  for (const target of nodes) {
    const initial = incoming.get(target.id)?.get(DRAFT_ID);
    if (!initial || target.data.definitionId !== PREVIEW) continue;
    const pending = initial.map((edge) => ({ edge, selections: [] as string[] }));
    const seen = new Set<string>();
    const origins = new Map<string, Draft>();
    const lengths = new Set<number | undefined>();
    let missing = false;
    let uncertain = initial.length !== 1;
    while (pending.length) {
      const { edge, selections } = pending.pop()!;
      const { source, sourceHandle: output } = edge;
      const key = JSON.stringify([source, output, selections]);
      if (seen.has(key)) continue;
      seen.add(key);
      if (seen.size > 2 * byId.size) { uncertain = true; break; }
      const parent = byId.get(source);
      const kind = parent?.definitionId;
      const inputs = incoming.get(source) ?? new Map<string, Edge[]>();
      if (kind === PREVIEW && output === DRAFT_ID && !selections.length) {
        const params = effectiveValues(definition, parent?.params);
        if (inputs.has(DRAFT_ID) || (params.resolution !== '480p' && !inputs.has('resolution'))) {
          missing = true;
          break;
        }
        const counts = new Map([...inputs].map(([port, wires]) => [port, wires.length]));
        const route = selectRoute(definition, withWiredBlockers(definition, params, counts), keys);
        if (route.routeId === 'krea' || route.routeId === 'fal') {
          origins.set(route.kind === 'plan' ? 'plan' : route.routeId, { provider: route.routeId, plan: route.kind === 'plan' });
          const duration = params.duration;
          const known = params.resolution === '480p' && typeof duration === 'number' && Number.isInteger(duration)
            && duration >= 3 && duration <= 45 && !inputs.has('resolution') && !inputs.has('duration');
          lengths.add(known ? duration : undefined);
        } else uncertain = true;
        continue;
      }
      let ports: string[];
      let next = selections;
      if ((kind === 'reroute' && output === 'output') || (kind === 'preview' && output === 'input')
        || (kind === 'router' && ['out1', 'out2', 'out3'].includes(output ?? ''))) {
        ports = ['input'];
      } else if ((kind === 'array-selector' && output === 'item') || (kind === 'iterator-text' && output === 'text')) {
        ports = ['array'];
        next = [...selections, source];
      } else if (kind === 'array-builder' && output === 'array' && selections.length) {
        const slots = Array.from({ length: 8 }, (_, i) => `item${i + 1}`).filter((p) => inputs.has(p));
        ports = selected(slots, byId.get(selections.at(-1)!)!);
        next = selections.slice(0, -1);
      } else if (kind === 'combine-text' && output === 'text') {
        const template = parent?.params?.template;
        ports = ['text1', 'text2', 'text3'].filter((p) => inputs.has(p) && (!template || String(template).includes(`{${p}}`)));
        if (ports.length !== 1 || (template && template !== `{${ports[0]}}`)) uncertain = true;
      } else {
        uncertain = true;
        continue;
      }
      if (!ports.length) uncertain = true;
      for (const port of ports) {
        const wires = inputs.get(port) ?? [];
        if (wires.length !== 1) uncertain = true;
        for (const wire of wires) pending.push({ edge: wire, selections: next });
      }
    }
    drafts.set(target.id, missing ? { provider: null, missing: true }
      : origins.size !== 1 ? { provider: null, uncertain: true, mixed: origins.size > 1 } :
      { ...[...origins.values()][0], uncertain, seconds: !uncertain && lengths.size === 1 ? [...lengths][0] : undefined });
  }
  return drafts;
}

export function draftConflict(nodes: Node<NodeData>[], edges: Edge[], keys: ApiKeys): string | null {
  if (!edges.some((edge) => edge.targetHandle === DRAFT_ID)) return null;
  const origins = connectedDrafts(nodes, edges, keys);
  for (const node of nodes) {
    const conflict = draftMismatch(providerChoice(node.data.params), origins.get(node.id));
    if (conflict) return conflict;
  }
  return null;
}

export function draftRoute(params: Params, draft?: Draft): Params {
  if (!draft?.provider || draft.uncertain || providerChoice(params) !== AUTO) return params;
  return { ...params, _provider: draft.provider,
    ...(draft.provider === 'krea' ? { _kreaAuth: draft.plan ? 'mcp' : 'api-token' } : {}) };
}

export function draftMismatch(provider: string, draft?: Draft): string | null {
  if (draft?.missing) return 'A full video has no draft ID. Connect a 480p draft or select one in the array.';
  if (draft?.mixed) return 'These drafts use different providers. Connect drafts from one provider to each finishing card.';
  if (draft && provider === AUTO && (draft.uncertain || !draft.provider)) {
    return 'Choose the provider that made this draft on the finishing card.';
  }
  if (!draft?.provider || provider === AUTO || provider === draft.provider) return null;
  const origin = providerLabel(draft.provider);
  return `${origin} made this draft. ${providerLabel(provider)} can’t finish it. Choose ${draft.uncertain ? '' : 'Auto or '}${origin} on the finishing card.`;
}

/** Keep the draft wire for route checks. For pricing only, use the 1080p
 * row and the draft's own length. The finishing card's settings never count. */
export function draftPrice(params: Params, wired: ReadonlyMap<string, number>, draft?: Draft) {
  if (!draft?.seconds || draftMismatch(providerChoice(params), draft)) return { params, wired };
  const ports = new Map(wired);
  ports.delete(DRAFT_ID);
  return { params: { ...params, resolution: '1080p', duration: draft.seconds }, wired: ports };
}
