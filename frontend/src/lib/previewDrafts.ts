import type { Edge, Node } from '@xyflow/react';
import { NODE_DEFINITIONS } from '../constants/nodeDefinitions';
import type { NodeData } from '../types';
import { AUTO, effectiveValues, providerChoice, providerLabel, selectRoute, type ApiKeys } from './directRoute';

export const PREVIEW = 'kling-v4-5-preview';
export const DRAFT_ID = 'draft_job_id';
export interface Draft { provider: string; plan?: boolean; seconds?: number }
type Params = Record<string, unknown>;

/** Mirror services/preview_drafts.py. A pasted ID or a value changed by a
 * processing node has no trustworthy length. Don't guess from the ID format. */
export function connectedDrafts(nodes: readonly Node<NodeData>[], edges: readonly Edge[], keys: ApiKeys): Map<string, Draft> {
  const drafts = new Map<string, Draft>();
  if (!edges.some((edge) => edge.targetHandle === DRAFT_ID)) return drafts;
  const definition = NODE_DEFINITIONS[PREVIEW];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const incoming = new Map<string, Edge[]>();
  for (const edge of edges) {
    const list = incoming.get(edge.target) ?? [];
    list.push(edge);
    incoming.set(edge.target, list);
  }
  for (const target of nodes) {
    if (target.data.definitionId !== PREVIEW) continue;
    let wires = incoming.get(target.id)?.filter((e) => e.targetHandle === DRAFT_ID);
    const seen = new Set([target.id]);
    while (wires?.length === 1) {
      const { source, sourceHandle } = wires[0];
      const parent = byId.get(source);
      if (!parent || seen.has(source)) break;
      seen.add(source);
      if (parent.data.definitionId === 'reroute' && sourceHandle === 'output') {
        wires = incoming.get(source)?.filter((e) => e.targetHandle === 'input');
        continue;
      }
      if (parent.data.definitionId !== PREVIEW || sourceHandle !== DRAFT_ID) break;
      const params = effectiveValues(definition, parent.data.params);
      const route = selectRoute(definition, params, keys);
      if (route.routeId === 'krea' || route.routeId === 'fal') {
        const duration = params.duration;
        const known = params.resolution === '480p' && typeof duration === 'number' && Number.isInteger(duration)
          && duration >= 3 && duration <= 45 && !incoming.get(source)?.some((e) =>
            e.targetHandle === DRAFT_ID || e.targetHandle === 'duration');
        drafts.set(target.id, { provider: route.routeId, plan: route.kind === 'plan', seconds: known ? duration : undefined });
      }
      break;
    }
  }
  return drafts;
}

export function draftRoute(params: Params, draft?: Draft): Params {
  if (!draft || providerChoice(params) !== AUTO) return params;
  return { ...params, _provider: draft.provider,
    ...(draft.provider === 'krea' ? { _kreaAuth: draft.plan ? 'mcp' : 'api-token' } : {}) };
}

export function draftMismatch(provider: string, draft?: Draft): string | null {
  if (!draft || provider === AUTO || provider === draft.provider) return null;
  const origin = providerLabel(draft.provider);
  return `${origin} made this draft. ${providerLabel(provider)} can’t finish it. Choose Auto or ${origin} on the finishing card.`;
}

/** Keep the draft wire for route checks. For pricing only, use the 1080p
 * row and the draft's own length. The finishing card's settings never count. */
export function draftPrice(params: Params, wired: ReadonlyMap<string, number>, draft?: Draft) {
  if (!draft?.seconds || draftMismatch(providerChoice(params), draft)) return { params, wired };
  const ports = new Map(wired);
  ports.delete(DRAFT_ID);
  return { params: { ...params, resolution: '1080p', duration: draft.seconds }, wired: ports };
}
