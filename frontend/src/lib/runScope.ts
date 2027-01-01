import type { Edge, Node } from '@xyflow/react';
import { NODE_DEFINITIONS } from '../constants/nodeDefinitions';
import type { NodeData } from '../types';
import { missingRate, reviewLine, type CostReview, type Recipient, type ReviewItem } from './runCostReview';
import { decimalUsd, reachesUsd } from './decimalUsd';
import { batchSizeCap, parseBatchItems } from './batch';
import { connectedDrafts, draftMismatch, draftPrice, draftRoute } from './previewDrafts';
import { classCounts, costChip, costClass } from './costClass';
import {
  KEY_PROVIDERS, envKeyNames, hasRoutes, isDefaultTitle, keyBillingAccount, keyPhrase, nameOnRoute, renamedLabel, routePriceKey, routeUnavailable,
  selectRoute, withWiredBlockers,
} from './directRoute';
import { namesSeveral, nodeNameList } from './errorCopy';
import { cinemaSceneBase, isLocalRun, paramRoute, paramValue } from './nodeKeys';
import {
  awaitsInput, chipEstimate, chipTitle, entryForRoute, estimateNode, formatChipEstimate, formatUsdUpper,
  formatUsdRange, sizingPorts, type InputSize, type PricingTable,
} from './pricing';
import { cleanPending, pendingIncludedLine, runSkips, skipSummaryOf, type PendingSkipSummary } from './pendingNodes';
import {
  AUDIO_UNREADABLE, AWAITING_AUDIO, AWAITING_INPUT, LEFT_OUT, LEFT_OUT_OTHER, MISSING_KEY, MISSING_KEY_UNNAMED, NO_LISTED_PRICE,
  ON_KREA_PLAN, PAID_AND, PAID_NO_LISTED_PRICE, ROUTE_CANT_RUN, SIZE_UNREADABLE, UNCONFIRMED_RATE,
} from './unpricedCopy';

/** Why a paid node in a run adds to the "+ unpriced" chip (design, PR #198):
 * it has no known price (also in `unpriced`), or its estimate
 * leaves a cost out (`leftOut`, also in `plus`).
 * - `noPrice`: no list price for these settings, a setting it reads arrives
 *   by wire, or an estimate that isn't in USD;
 * - `missingKey`: its chosen route (or Auto) has no key; `key` is the key as
 *   the node's route line names it ("fal.ai API key"), null when unnamed;
 * - `cantRun`: its chosen route can't take the run for another reason;
 * - `awaitingInput`: priced from its input's size, not known yet;
 * - `sizeUnreadable`: priced from its input's size, which can't be read;
 * - `leftOut`: priced, with a cost its price entry's `plus` names;
 * - `unconfirmed`: the provider has not confirmed this rate;
 * - `plan`: runs on the person's Krea plan (also in `plan`), never paid and
 *   never in the figure: its own line (design, PR #203). */
export type UnpricedReason =
  | { kind: 'noPrice' | 'cantRun' | 'plan' | 'unconfirmed' }
  | { kind: 'awaitingInput' | 'sizeUnreadable'; audio?: boolean }
  | { kind: 'missingKey'; key: string | null }
  | { kind: 'leftOut'; plus: string };

/** What a run would cost, from the curated list prices. Only USD is summed. */
export interface RunCost {
  low: number;
  high: number;
  /** Priced paid nodes, each with how many times it would run. */
  lines: Array<{ name: string; low: number; high: number; exactHigh?: string; runs: [number, number]; nodeId?: string }>;
  /** Paid nodes with no list price for these settings or this route. */
  unpriced: string[];
  /** Nodes billed to a subscription (a Krea account) rather than per run. */
  plan: string[];
  /** Known costs the vendor doesn't publish a fixed price for, e.g. "input images". */
  plus: string[];
  /** Route-table nodes whose chosen route (or Auto's) can't run, by name,
   * with the reason (directRoute.routeUnavailable). Also in `unpriced`;
   * never priced at another route. Present only when there are some. */
  unavailable?: Record<string, string>;
  /** Nodes priced from their input file's size, which isn't known yet (also in `unpriced`). */
  awaitingInput: string[];
  /** Those of them whose file exists but the backend can't measure (a file on
   * another host, never downloaded to price it, or one it can't read). Also in
   * `awaitingInput`. Present only when there are some. */
  sizeUnreadable?: string[];
  /** Those of `awaitingInput` priced from an audio's length (the scope line says "length", not "size"). */
  audioAwaiting?: string[];
  /** Input files to measure (inputSizeStore) before those can be priced. */
  sizeRefs: Array<{ ref: string; kind: 'Image' | 'Video' | 'Audio' }>;
  /** Each node that makes the chip open, with why, in the order the run
   * walks them: the store's node order (the order nodes were added), not
   * their position on screen. The Run chip's tooltip reads it. */
  reasons?: Array<{ name: string; reason: UnpricedReason; at?: { x: number; y: number } }>;
  /** `unpriced`, `plan` and `awaitingInput` by node id, for a reader that
   * needs each node's own (two nodes can share a name): the placeholder
   * dialog's rows (lib/placeholderRunConfirm.ts). */
  ids?: { unpriced: string[]; plan: string[]; awaitingInput: string[]; free?: string[]; unavailable?: Record<string, string> };
  /** The run's only provider calls are sourced $0 nodes (summary `free`), so
   * it is exact, not an estimate that rounds to zero (design, PR #203:
   * "$0" against "~$0"; such a node is free, never paid).
   * Present only when true. */
  sourcedZero?: true;
}

export interface RunScopeSummary {
  /** Every billable card with an open cost, even if the table is missing. */
  review?: CostReview;
  /** Nodes the run would execute. */
  total: number;
  /** Display names of nodes that call an external provider and are paid
   * (costClass "paid"): never a run on the Krea plan, a may-cost node or a
   * sourced $0. */
  paid: string[];
  /** Nodes that run on the person's Krea plan (costClass "plan"), never in
   * `paid` or the figure (design, PR #203: "2 paid · 1 on Krea
   * plan"). Present only when there are some. */
  plan?: string[];
  /** Nodes priced at a sourced $0 (costClass "free"), never in `paid` or
   * `cost.lines` (design, PR #203). Present only when there are some. */
  free?: string[];
  /** Nodes on a route that may bill the person's own account because their
   * key is set (directRoute.keyBilling "mayCost": Idol with a Hugging Face
   * token), never in `paid` or `cost` (design, PR #203: "2 paid · 1
   * may cost"), with the account. Present only when there are some; the same
   * route with no key is free and adds nothing. */
  mayCost?: Array<{ name: string; account: string }>;
  /** Present once the price table has loaded. */
  cost?: RunCost;
  /** Paid nodes behind a gate (downstream of a conditional port, such as Jev
   *  Decide's On Pass / On Fail). The estimate still counts them, though the
   *  run may skip them, and a skipped node costs nothing. */
  gated?: string[];
  /** Agents' placeholders (and what needs them) this run skips, left out of
   *  `total`, `paid` and `cost`. Present only when there are some. */
  pendingSkipped?: PendingSkipSummary;
  /** Placeholders (and what needs them) the person's direct run of a node
   *  makes run, counted in `total`, `paid` and `cost`; the line under the
   *  cost says so. Present only when there are some. */
  pendingIncluded?: PendingSkipSummary;
  /** The provider each paid node's run goes through, by node id (selectRoute,
   *  with the keys of the cost context): the confirm rows name it (design)
   *  Present with a cost context. */
  routes?: Record<string, string>;
  /** The remote calls for this decision, including the model inside a shot. */
  recipients?: Recipient[];
}

/** A node's name in a run's confirm and summary: the name the person gave
 * it; a node still under its model's own name is named by the route the
 * run takes (design: "Grok Imagine 2.0 via xAI" on the
 * person's xAI key, never the Krea copy's name;
 * "Grok Imagine 2.0 via Krea" on Krea, never "Grok Imagine 2.0 (Krea)",
 * when its route depends on keys: nameOnRoute). */
export function runNodeName(node: Node<NodeData>, provider: string | null | undefined): string {
  const definition = node.data?.definitionId ? NODE_DEFINITIONS[node.data.definitionId] : undefined;
  const label = node.data?.label;
  // Design: either form of the default title is unnamed.
  if (label && !isDefaultTitle(definition, label)) return label;
  return definition ? nameOnRoute(definition, provider) : (label || node.id);
}

export interface RunCostContext {
  forReceipt?: boolean;
  pricing: PricingTable | null;
  apiKeys: Readonly<Record<string, string>>;
  /** Measured input files by ref (inputSizeStore), for prices that read them. */
  sizes?: Readonly<Record<string, InputSize | null>>;
}

const INPUT_NODES: Record<string, 'Image' | 'Video' | 'Audio'> = {
  'image-input': 'Image',
  'video-input': 'Video',
  'audio-input': 'Audio',
};

/**
 * `node` with `direct: false` is a run of a node that isn't the person's
 * direct run (an accepted proposal's run): it skips placeholders like any
 * other. The person's direct run (the default) runs the placeholders in its
 * scope (backend main._skip_placeholders).
 */
export type RunScope = { kind: 'graph' } | { kind: 'node'; nodeId: string; direct?: boolean } | { kind: 'cluster'; nodeIds: string[] };

const FANOUT_IDS = new Set(['batch', 'iterator-image', 'iterator-text']);

/** Ids of nodes downstream of a gate port (a conditional output) within these
 * nodes and edges: the ones a run may skip (backend execution/gating.py). */
export function nodesBehindGates(nodes: Node<NodeData>[], edges: Edge[]): Set<string> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const behind = new Set<string>();
  const queue: string[] = [];
  for (const edge of edges) {
    const source = byId.get(edge.source);
    if (!source || !byId.has(edge.target) || !edge.sourceHandle) continue;
    const port = NODE_DEFINITIONS[source.data?.definitionId]?.outputPorts.find((p) => p.id === edge.sourceHandle);
    if (port?.conditional && !behind.has(edge.target)) {
      behind.add(edge.target);
      queue.push(edge.target);
    }
  }
  while (queue.length) {
    const id = queue.pop()!;
    for (const edge of edges) {
      if (edge.source === id && byId.has(edge.target) && !behind.has(edge.target)) {
        behind.add(edge.target);
        queue.push(edge.target);
      }
    }
  }
  return behind;
}

/**
 * How many times each node runs, as [low, high]. Everything downstream of a
 * Batch runs once per item; downstream of an Iterator, once per array item up
 * to its cap (the array isn't known until the run). The engine rejects joins
 * of independent batches and caps nested expansion at the inner iterator's
 * cap, so the nearest fan-out above a node decides its count.
 */
export function runMultipliers(nodes: Node<NodeData>[], edges: Edge[]): Map<string, [number, number]> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parents = new Map<string, string[]>();
  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue;
    parents.set(edge.target, [...(parents.get(edge.target) ?? []), edge.source]);
  }
  const runs = new Map<string, [number, number]>();
  const outs = new Map<string, [number, number]>();
  const visiting = new Set<string>();

  function out(id: string): [number, number] {
    const known = outs.get(id);
    if (known) return known;
    if (visiting.has(id)) return [1, 1];
    visiting.add(id);
    const ownRuns = run(id);
    const node = byId.get(id);
    const params = (node?.data?.params ?? {}) as Record<string, unknown>;
    let result = ownRuns;
    if (node && FANOUT_IDS.has(node.data?.definitionId)) {
      if (node.data.definitionId === 'batch') {
        const count = parseBatchItems(params).length;
        result = [count, count];
      } else {
        result = [1, batchSizeCap(params)];
      }
    }
    visiting.delete(id);
    outs.set(id, result);
    return result;
  }

  function run(id: string): [number, number] {
    const known = runs.get(id);
    if (known) return known;
    let result: [number, number] = [1, 1];
    for (const parent of parents.get(id) ?? []) {
      const range = out(parent);
      if (range[1] > result[1] || (range[1] === result[1] && range[0] < result[0])) result = range;
    }
    runs.set(id, result);
    return result;
  }

  for (const node of nodes) run(node.id);
  return runs;
}

// cinema-scene is a local node that calls its base image model's handler once
// per shot (backend handlers/cinema_scene.py), so it is priced as that model
// times its shots. Its allowlist is the definition's providerVia (nodeKeys.ts).
export { cinemaSceneBase } from './nodeKeys';

/** The input ports of one canvas node that have an edge into them, as the
 * run estimate reads them (wiredPorts), for the node's own route display
 * (its run status and its Inspector params). */
export function nodeWiredPorts(nodeId: string, edges: readonly Pick<Edge, 'target' | 'targetHandle'>[]): string[] {
  const ports = new Set<string>();
  for (const edge of edges) if (edge.target === nodeId && edge.targetHandle) ports.add(edge.targetHandle);
  return [...ports].sort();
}

/** One node's input ports with how many edges reach each: what the provider
 * switcher and the card chip give a route's `ports` rule
 * (lib/directRoute.ts withWiredBlockers), as the preflight counts them. */
export function nodeWiredCounts(nodeId: string, edges: readonly Pick<Edge, 'target' | 'targetHandle'>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const edge of edges) {
    if (edge.target === nodeId && edge.targetHandle) counts.set(edge.targetHandle, (counts.get(edge.targetHandle) ?? 0) + 1);
  }
  return counts;
}

/** Each run node's input ports that have an edge into them, with how many
 * edges reach each. A priced setting that arrives by wire is only known at
 * run time (pricing.estimateNode).
 * Mirrors wired_counts in backend services/model_pricing.py over the edges the
 * run sends: only edges whose source also runs, since a cluster run sends just
 * the edges inside it (graphStore runCluster) and a wire from outside never
 * reaches the backend. Graph and node scopes already hold every source. */
export function wiredPorts(nodes: Node<NodeData>[], edges: Edge[]): Map<string, Map<string, number>> {
  const ids = new Set(nodes.map((node) => node.id));
  const wired = new Map<string, Map<string, number>>();
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target) || !edge.targetHandle) continue;
    // How many edges reach each port: a route-table node's `ports` rule reads
    // it (model_pricing.wired_counts).
    const ports = wired.get(edge.target) ?? new Map<string, number>();
    ports.set(edge.targetHandle, (ports.get(edge.targetHandle) ?? 0) + 1);
    wired.set(edge.target, ports);
  }
  return wired;
}

/** The nodes a run of `scope` sends and runs, as the backend reads it: the
 * scope, less agents' placeholders and what needs them, except on the
 * person's direct run of a node (it runs them). */
export function nodesThatRun(nodes: Node<NodeData>[], edges: Edge[], scope: RunScope): Node<NodeData>[] {
  return scopeOf(nodes, edges, scope).included;
}

function scopeOf(nodes: Node<NodeData>[], edges: Edge[], scope: RunScope): {
  included: Node<NodeData>[]; pendingSkipped: PendingSkipSummary | null; pendingIncluded: PendingSkipSummary | null;
} {
  let included: Node<NodeData>[];
  if (scope.kind === 'graph') {
    included = nodes;
  } else if (scope.kind === 'cluster') {
    const ids = new Set(scope.nodeIds);
    included = nodes.filter((node) => ids.has(node.id));
  } else {
    const ids = new Set([scope.nodeId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of edges) {
        if (ids.has(edge.target) && !ids.has(edge.source)) {
          ids.add(edge.source);
          changed = true;
        }
      }
    }
    included = nodes.filter((node) => ids.has(node.id));
  }

  // Agents' placeholders, as the backend's run treats them
  // (main._skip_placeholders): every run skips each one and what needs it,
  // except the person's direct run of a node, which runs the placeholders in
  // its scope. So the cost prices what will run, as the spend check does.
  const flags = new Map(included.flatMap((node) => {
    const flag = cleanPending(node.data?.pending);
    return flag ? [[node.id, flag] as const] : [];
  }));
  let pendingSkipped: PendingSkipSummary | null = null;
  let pendingIncluded: PendingSkipSummary | null = null;
  if (flags.size > 0) {
    const scopeIds = included.map((node) => node.id);
    const skips = runSkips(scopeIds, edges, (id) => flags.get(id) ?? null);
    if (scope.kind === 'node' && scope.direct !== false) {
      pendingIncluded = skipSummaryOf(skips);
    } else {
      pendingSkipped = skipSummaryOf(skips);
      included = included.filter((node) => !skips.has(node.id));
    }
  }
  return { included, pendingSkipped, pendingIncluded };
}

/**
 * Mirrors the stores' run scopes so Run buttons can say what they will do:
 * the whole graph; one target plus every node feeding it; or an explicit
 * cluster. A node is paid when it calls a provider: any non-utility node, and
 * a utility node whose providerVia says it does with these params.
 * With a cost context, it also estimates the run from the price table.
 */
export function summarizeRunScope(
  nodes: Node<NodeData>[],
  edges: Edge[],
  scope: RunScope,
  costContext?: RunCostContext,
): RunScopeSummary {
  const { included, pendingSkipped, pendingIncluded } = scopeOf(nodes, edges, scope);

  const paid: string[] = [];
  const open: ReviewItem[] = [];
  const plan: string[] = [];
  const free: string[] = [];
  const mayCost: NonNullable<RunScopeSummary['mayCost']> = [];
  const pricing = costContext?.pricing;
  const ids: NonNullable<RunCost['ids']> = { unpriced: [], plan: [], awaitingInput: [], free: [] };
  const cost: RunCost = {
    low: 0, high: 0, lines: [], unpriced: [], plan: [], plus: [], awaitingInput: [], sizeRefs: [], reasons: [], ids,
  };
  let at: { x: number; y: number } | undefined;
  const because = (name: string, reason: UnpricedReason) => cost.reasons!.push({ name, reason, ...(at ? { at } : {}) });
  // Fan-out within what actually runs: a node scope already holds every
  // upstream Batch, and a cluster run sends only its own nodes and edges.
  const recipients: Recipient[] | undefined = costContext?.forReceipt ? [] : undefined;
  const multipliers = pricing || recipients ? runMultipliers(included, edges) : null;
  const wired = wiredPorts(included, edges);
  const drafts = connectedDrafts(included, edges, costContext?.apiKeys ?? {});
  const behindGates = nodesBehindGates(included, edges);
  const gated: string[] = [];
  const routes: Record<string, string> = {};
  for (const node of included) {
    at = node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y) ? node.position : undefined;
    let definition = node.data?.definitionId ? NODE_DEFINITIONS[node.data.definitionId] : undefined;
    const draft = drafts.get(node.id);
    let params = draftRoute(node.data?.params ?? {}, draft);
    let calls = 1;
    let noPrice = false;
    let ports: ReadonlyMap<string, number> = wired.get(node.id) ?? new Map();
    if (!definition || isLocalRun(definition, params)) continue;
    // The provider the run goes through (the wires a Krea-only setting
    // arrives by keep it on Krea), for the name the confirm shows.
    const provider = costContext && !definition.providerVia
      ? selectRoute(definition, withWiredBlockers(definition, params, ports), costContext.apiKeys).provider : null;
    if (provider) routes[node.id] = provider;
    const name = definition.providerVia ? (node.data?.label || definition.displayName || node.id) : runNodeName(node, provider);
    const needsReview = (reason: string) => open.push({ id: node.id, provider, name, reason });
    const apiKeys = costContext?.apiKeys ?? {};
    if (definition.providerVia?.kind === 'model') {
      const nested = cinemaSceneBase(params, definition);
      if (nested && NODE_DEFINITIONS[nested.model]) {
        definition = NODE_DEFINITIONS[nested.model];
        params = nested.params;
        calls = nested.shots;
        ports = new Map(); // the scene's ports aren't its base model's params
      } else {
        noPrice = true;
      }
    } else if (definition.apiProvider === 'utility') {
      // A local node whose providerVia param picks provider work: priced
      // only by a row of its own entry for that value (QC Jev mode); vision-llm
      // QC calls a vision model, and Nebula has no list price for it.
      noPrice = !pricing?.nodes[definition.id];
    }
    // A Krea-only setting that arrives by wire keeps the run on Krea
    // (directRoute.withWiredBlockers), as the backend router does, and a
    // wired input can block or unblock a route-table node's plan route.
    const routed = withWiredBlockers(definition, params, ports);
    // The one cost class (costClass). Free unless the person's key is set,
    // and then it may bill their own account: never paid, never priced (design,
    // PR #203).
    const billing = costClass(definition, routed, apiKeys);
    if (recipients) {
      const route = selectRoute(definition, routed, apiKeys);
      let { provider: recipient, kind: mode } = route;
      if (definition.providerVia?.kind === 'param') {
        const service = paramRoute(definition.providerVia, paramValue(definition, params));
        const selected = service.anyKey.find((key) => apiKeys[key]);
        recipient = (selected && KEY_PROVIDERS[selected]) || service.provider;
        mode = 'only';
      }
      recipients.push({ id: node.id, provider: recipient, mode, routeId: route.routeId ?? null, billing,
        runs: (multipliers?.get(node.id)?.[1] ?? 1) * calls });
    }
    if (billing === 'mayCost' || billing === 'free') {
      if (billing === 'mayCost') {
        mayCost.push({ name, account: keyBillingAccount(definition, routed, apiKeys) ?? '' });
        needsReview('your account may be charged after its allowance runs out');
      }
      continue;
    }
    if (!noPrice && billing === 'plan') {
      // On the person's Krea plan: never paid, never in the figure, its own
      // reason line (design, PR #203).
      plan.push(name);
      if (!pricing || !multipliers) continue;
      cost.plan.push(name);
      ids.plan.push(node.id);
      because(name, { kind: 'plan' });
      continue;
    }
    // Paid until its price says it is a sourced $0 (below); with no price
    // table yet, it stays paid.
    paid.push(name);
    if (behindGates.has(node.id)) gated.push(name);
    if (!pricing || !multipliers) {
      needsReview('the price table is unavailable');
      continue;
    }
    if (noPrice) {
      needsReview(missingRate(definition.id, ports));
      cost.unpriced.push(name);
      because(name, { kind: 'noPrice' });
      ids.unpriced.push(node.id);
      continue;
    }
    let priceKey: string | null;
    // No key for any of the node's providers (selectRoute's `unset`): a node
    // whose price depends on the provider then reads as a missing key, never
    // as "no listed price" (PR #198 live check: a Seedream scene,
    // priced on BytePlus only, fell back to fal.ai with no key at all).
    let keyUnset = false;
    if (hasRoutes(definition)) {
      const mismatch = draft && draftMismatch(String(params._provider ?? 'auto'), draft);
      const missing = mismatch ? { message: mismatch, missing: [], block: {} }
        : routeUnavailable(definition, routed, costContext.apiKeys, renamedLabel(definition, node.data?.label));
      if (missing) {
        needsReview(mismatch ?? missingRate(definition.id, ports));
        cost.unpriced.push(name);
        ids.unpriced.push(node.id);
        cost.unavailable = { ...cost.unavailable, [name]: missing.message };
        // A route with no key names it as the route line does (keyPhrase);
        // a block (a setting, a retired model, an unknown provider) can't run.
        because(name, missing.block ? { kind: 'cantRun' } : { kind: 'missingKey', key: keyPhrase(missing.missing) });
        ids.unavailable = { ...ids.unavailable, [node.id]: missing.message };
        continue;
      }
      priceKey = routePriceKey(definition, selectRoute(definition, routed, costContext.apiKeys));
    } else {
      const route = selectRoute(definition, routed, costContext.apiKeys);
      priceKey = route.provider;
      keyUnset = route.kind === 'unset';
    }
    // A price read from the input file: only an Image or Video Input in this
    // run gives a file before it runs (backend services/input_sizes.py).
    const entry = pricing.nodes[definition.id];
    let size: InputSize | null | undefined;
    for (const port of calls === 1 ? sizingPorts(entry) : []) {
      const wires = edges.filter((edge) => edge.target === node.id && edge.targetHandle === port);
      const source = wires.length === 1 ? included.find((candidate) => candidate.id === wires[0].source) : undefined;
      const kind = INPUT_NODES[source?.data?.definitionId ?? ''];
      const ref = source?.data?.params?.filePath;
      if (!kind || typeof ref !== 'string' || !ref) continue;
      size = costContext.sizes?.[ref];
      if (size === undefined) cost.sizeRefs.push({ ref, kind });
      break;
    }
    const priced = draftPrice(params, ports, draft);
    const estimate = estimateNode(entry, definition, priced.params, priceKey, priced.wired.keys(), size, true);
    if (costClass(definition, routed, apiKeys, estimate) === 'free') {
      // A sourced $0 is free (design, PR #203): never paid, never in
      // the figure; a run of only these is a sourced "$0".
      paid.pop();
      if (behindGates.has(node.id)) gated.pop();
      free.push(name);
      ids.free!.push(node.id);
      continue;
    }
    if (!estimate || estimate.currency !== 'usd') {
      needsReview(missingRate(definition.id, ports, !size && awaitsInput(entryForRoute(entry, priceKey))));
      cost.unpriced.push(name);
      ids.unpriced.push(node.id);
      if (!size && awaitsInput(entryForRoute(entry, priceKey))) {
        cost.awaitingInput.push(name);
        ids.awaitingInput.push(node.id);
        if (size === null) cost.sizeUnreadable = [...(cost.sizeUnreadable ?? []), name];
        // A price read from an audio file's length has its own wording (design).
        const sizedPort = sizingPorts(entryForRoute(entry, priceKey))[0];
        const audio = definition.inputPorts?.find((port) => port.id === sizedPort)?.dataType === 'Audio';
        if (audio) cost.audioAwaiting = [...(cost.audioAwaiting ?? []), name];
        because(name, { kind: size === null ? 'sizeUnreadable' : 'awaitingInput', ...(audio ? { audio: true } : {}) });
      } else if (keyUnset && envKeyNames(definition).length) {
        because(name, { kind: 'missingKey', key: keyPhrase(envKeyNames(definition)) });
      } else {
        because(name, { kind: 'noPrice' });
      }
      continue;
    }
    const [fewest, most] = multipliers.get(node.id) ?? [1, 1];
    // A cinema scene's base model runs once per shot.
    const runs: [number, number] = [fewest * calls, most * calls];
    const line = { name, low: estimate.low * runs[0], high: estimate.high * runs[1], runs, nodeId: node.id };
    cost.lines.push(line);
    if (estimate.plus && !cost.plus.includes(estimate.plus)) cost.plus.push(estimate.plus);
    if (estimate.plus) {
      because(name, { kind: 'leftOut', plus: estimate.plus });
      needsReview(`the estimate excludes ${estimate.plus}`);
    } else if (estimate.unconfirmed) {
      because(name, { kind: 'unconfirmed' });
      needsReview('the provider hasn’t confirmed the rate');
    }
  }
  if (cost.lines.length) {
    cost.low = Number(decimalUsd(cost.lines.map((line) => line.low)));
    cost.high = Number(decimalUsd(cost.lines.map((line) => line.high)));
  }
  if (pricing && free.length > 0 && paid.length === 0 && plan.length === 0 && mayCost.length === 0) cost.sourcedZero = true;
  const summary: RunScopeSummary = pricing ? { total: included.length, paid, cost } : { total: included.length, paid };
  if (costContext && open.length) summary.review = { items: open, subtotal: cost.lines.length ? cost.high : null };
  if (plan.length) summary.plan = plan;
  if (free.length) summary.free = free;
  if (mayCost.length) summary.mayCost = mayCost;
  if (costContext) summary.routes = routes;
  if (recipients) summary.recipients = recipients;
  if (gated.length) summary.gated = gated;
  if (pendingSkipped) summary.pendingSkipped = pendingSkipped;
  if (pendingIncluded) summary.pendingIncluded = pendingIncluded;
  return summary;
}

/** Whether a run's chip is open: part of it has no known price, or a
 * priced node's estimate leaves a cost out, so the real total can be higher. */
function costOpen(cost: RunCost): boolean {
  return cost.unpriced.length > 0 || cost.plus.length > 0
    || Boolean(cost.reasons?.some(({ reason }) => reason.kind === 'unconfirmed'));
}

/** The same run done `passes` times (a Cinema shot's variations, each a
 * full pass with the cache off): every price and run count multiplied. */
export function repeatRun(summary: RunScopeSummary, passes: number): RunScopeSummary {
  const times = Number.isFinite(passes) && passes > 1 ? Math.floor(passes) : 1;
  if (times === 1 || !summary.cost) return summary;
  const { cost } = summary;
  const review = summary.review;
  // Keep the exact product for the receipt and limit comparison. Converting
  // a measured amount to a number again can tip it across the threshold.
  const lines = cost.lines.map((line) => {
    const exactHigh = decimalUsd([line.exactHigh ?? line.high], times);
    return { ...line, low: Number(decimalUsd([line.low], times)), high: Number(exactHigh), exactHigh,
      runs: [line.runs[0] * times, line.runs[1] * times] as [number, number] };
  });
  const high = Number(decimalUsd(lines.map((line) => line.exactHigh)));
  const low = Number(decimalUsd(lines.map((line) => line.low)));
  return { ...summary, ...(review && { review: { ...review, subtotal: review.subtotal === null ? null : high } }),
    cost: { ...cost, low, high, lines } };
}

/** The Run chip: "~$0.04", "$0.04–0.43", "$0.04 + unpriced" when part of
 * the run has no known price (design, PR #198), "<$0.01" for a non-zero
 * amount under a cent ("$0" only ever means free), "N paid" when none
 * of it has a list price. Null when nothing is paid, on the Krea plan or may
 * cost: a free run shows no chip, a sourced $0 included (design, PR #203;
 * its tooltip "This costs nothing to run." stays on the Run
 * button). A run that may bill the person's own account (summary.mayCost)
 * and one on the Krea plan are counted apart, by the one chip rule
 * (costChip: "+" joins money, "·" joins classes; design): "1 may cost",
 * "2 paid · 1 on Krea plan", "$0.07 + unpriced · 1 on Krea plan". */
export function runChipLabel({ paid, cost, mayCost, plan }: RunScopeSummary): string | null {
  const counts = (paidCount: number) => classCounts({ paid: paidCount, plan: plan?.length, mayCost: mayCost?.length });
  if (paid.length === 0) return costChip(null, counts(0));
  if (!cost || cost.lines.length === 0) return costChip(null, counts(paid.length));
  return costChip(formatChipEstimate(cost.low, cost.high, costOpen(cost)), counts(0));
}

/** "“Hero still” calls a paid provider." / "“A” and “B” call paid
 * providers.": the first sentence of a mixed cost tooltip (design, PR #203),
 * the names by errorCopy nodeNameList (a count from 4). */
export function paidSentence(names: string[]): string | null {
  if (names.length === 0) return null;
  return `${nodeNameList(names)} ${names.length === 1 ? 'calls a paid provider' : 'call paid providers'}.`;
}

/** The paid part as a sentence, never with "~" inside it (design, PR #203):
 * pricing chipTitle's "Estimated cost $0.13.",
 * "Estimated cost under $0.01.", "Up to $Y." and "Between $X and $Y.", and
 * an open estimate's priced part ("The priced part of this run costs up to
 * $0.43.", or '' for none). It covers the paid nodes only (design). */
export function estimateSentence(low: number, high: number, open: boolean): string {
  return chipTitle(chipEstimate(low, high, open));
}

/** What a cost tooltip says, from either chip's own parts. */
export interface CostTitleParts {
  /** Every paid node's name, with a list price or not (design, PR #203). */
  paid: string[];
  /** The priced paid part, or null when no paid node has a price (or the
   * price table hasn't loaded). */
  estimate: { low: number; high: number; open: boolean } | null;
  /** Why each unpriced part is unpriced, and each run on the Krea plan, as
   * the Run chip records them. */
  reasons: NonNullable<RunCost['reasons']>;
  mayCost?: RunScopeSummary['mayCost'];
  /** The run's only provider calls are sourced $0 nodes: "This costs
   * nothing to run." and nothing else (design, PR #203). */
  sourcedZero?: boolean;
}

/**
 * Every cost tooltip: the toolbar's Run chip (runChipTitle) and the
 * proposal bar's Accept chip (canvasProposals acceptChipTitle), one
 * formatter (design, PR #203). Line 1 names the
 * paid nodes, priced or not, then the priced part as a sentence: "“A”
 * calls a paid provider. Estimated cost $0.13." No heading. Each reason for
 * an unpriced part goes on its own line under line 1 ("“B” has no listed
 * price.": design, PR #198), and the may-cost sentence comes last
 * ("“Idol” may use your Hugging Face credits"); with no reasons it is all one
 * line. Undefined when nothing is paid or may cost.
 */
export function costTitle({ paid, estimate, reasons, mayCost, sourcedZero }: CostTitleParts): string | undefined {
  const may = mayCostSentence(mayCost);
  const priced = paid.length > 0 && estimate ? estimateSentence(estimate.low, estimate.high, estimate.open) : '';
  const groups = reasonGroups(reasons);
  // Design, PR #203: line 1 and a reason line naming the same nodes
  // are one sentence, "“Writer” and “Editor” call paid providers that have
  // no listed price."; lines naming other nodes stay their own. Line 1 with
  // a figure says more than the names, so it stays apart.
  const same = priced ? -1 : groups.findIndex((group) => sameNames(group.names, paid));
  const merged = same >= 0 ? mergedLead(groups.splice(same, 1)[0]) : null;
  const lead = merged ?? [paidSentence(paid), priced].filter(Boolean).join(' ');
  const lines = groups.map(({ line, names }) => line(nodeNameList(names), namesSeveral(names)));
  if (!lead && lines.length === 0 && !may) return sourcedZero ? SOURCED_ZERO_TITLE : undefined;
  if (lines.length === 0) return [lead, may].filter(Boolean).join(' ') || undefined;
  return [lead, ...lines, may].filter(Boolean).join('\n') || undefined;
}

/** The sourced "$0" chip's tooltip (design, PR #203). */
export const SOURCED_ZERO_TITLE = 'This costs nothing to run.';

/** "“Idol” may use your Hugging Face credits": the may-cost sentence, last in the chip's tooltip, one per account
 * (design: one verb, "may", as the proposal's plan line says it; the node's name in curly quotes). One account is a
 * label with no full stop; two or more are sentences, each with its stop: "“Idol” may use your Hugging Face
 * credits. “Hero shot” may use your Krea plan." (whatever the code builds for that account). */
export function mayCostSentence(mayCost: RunScopeSummary['mayCost']): string | null {
  if (!mayCost?.length) return null;
  const byAccount = new Map<string, string[]>();
  for (const { name, account } of mayCost) {
    const names = byAccount.get(account) ?? [];
    if (!names.includes(name)) names.push(name);
    byAccount.set(account, names);
  }
  const lines = [...byAccount].map(([account, names]) => `${nodeNameList(names)} may use your ${account} credits`);
  return lines.length === 1 ? lines[0] : lines.map((line) => `${line}.`).join(' ');
}

type ReasonGroup = { id: string; line: (names: string, several: boolean) => string; names: string[] };

/** The same nodes, however they are ordered. */
function sameNames(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((name, index) => name === right[index]);
}

/** Line 1 merged with the reason line naming the same nodes, in that line's
 * order (the canvas's). */
function mergedLead({ id, line, names }: ReasonGroup): string {
  const list = nodeNameList(names);
  const several = namesSeveral(names);
  if (id === 'noPrice') return PAID_NO_LISTED_PRICE(list, several);
  return PAID_AND(list, several, line(list, several).slice(list.length + 1));
}

/** One group per reason (design): the nodes sharing it named
 * together (errorCopy nodeNameList), ordered as the nodes appear on the
 * canvas: left to right, the way a graph reads, then top to bottom (a node
 * with no position keeps its place after those that have one). */
function reasonGroups(reasons: NonNullable<RunCost['reasons']>): ReasonGroup[] {
  const groups = new Map<string, ReasonGroup>();
  const placed = reasons.map((entry, index) => ({ ...entry, index }));
  placed.sort((a, b) => (a.at && b.at ? a.at.x - b.at.x || a.at.y - b.at.y || a.index - b.index
    : a.at ? -1 : b.at ? 1 : a.index - b.index));
  for (const { name, reason } of placed) {
    let id: string;
    let line: (names: string, several: boolean) => string;
    switch (reason.kind) {
      case 'missingKey': {
        const key = reason.key ?? MISSING_KEY_UNNAMED;
        id = `missingKey:${key}`;
        line = (names, several) => MISSING_KEY(names, several, key);
        break;
      }
      case 'leftOut':
        line = Object.hasOwn(LEFT_OUT, reason.plus) ? LEFT_OUT[reason.plus] : LEFT_OUT_OTHER(reason.plus);
        // Nodes leaving out the same cost are one sentence (design).
        id = `leftOut:${reason.plus}`;
        break;
      case 'unconfirmed': id = 'unconfirmed'; line = UNCONFIRMED_RATE; break;
      case 'noPrice': id = 'noPrice'; line = NO_LISTED_PRICE; break;
      case 'cantRun': id = 'cantRun'; line = ROUTE_CANT_RUN; break;
      case 'awaitingInput':
        id = reason.audio ? 'awaitingAudio' : 'awaitingInput'; line = reason.audio ? AWAITING_AUDIO : AWAITING_INPUT; break;
      case 'sizeUnreadable':
        id = reason.audio ? 'audioUnreadable' : 'sizeUnreadable'; line = reason.audio ? AUDIO_UNREADABLE : SIZE_UNREADABLE; break;
      case 'plan': id = 'plan'; line = ON_KREA_PLAN; break;
      // A kind this build doesn't know (a newer backend's): the generic
      // line, never a crash.
      default: id = 'noPrice'; line = NO_LISTED_PRICE; break;
    }
    const group = groups.get(id) ?? { id, line, names: [] };
    group.names.push(name);
    groups.set(id, group);
  }
  return [...groups.values()];
}

/** The Run chip's tooltip, from the same parts as its label (costTitle,
 * the one cost-tooltip formatter): whenever the chip shows, its paid nodes
 * first, priced or not (design, PR #203), then the priced part, a
 * sentence per reason, and the may-cost sentence last. */
export function runChipTitle(summary: RunScopeSummary): string | undefined {
  const { paid, cost } = summary;
  const open = cost ? costOpen(cost) : false;
  // A summary with no reasons recorded (one built before them) names its
  // unpriced nodes as having no listed price.
  const reasons = !cost ? [] : cost.reasons?.length ? cost.reasons
    : open ? cost.unpriced.map((name) => ({ name, reason: { kind: 'noPrice' as const } })) : [];
  const estimate = cost && cost.lines.length > 0 ? { low: cost.low, high: cost.high, open } : null;
  return costTitle({ paid, estimate, reasons, mayCost: summary.mayCost, sourcedZero: cost?.sourcedZero === true });
}

const AWAITING = 'Priced when its input is known:';
const AWAITING_AUDIO_LENGTH = 'Priced when its audio\u2019s length is known:';
const UNREADABLE = "Nebula can’t read the size of its input (a file on another host is never downloaded to price it):";
const UNREADABLE_AUDIO = "Nebula can\u2019t read the length of its audio (a file on another host is never downloaded to price it):";

/** The awaiting-input notes: still to be made, or there but unreadable. */
function awaitingNotes(cost: RunCost): string[] {
  const unreadable = cost.sizeUnreadable ?? [];
  // Names repeat (two SeedVR2 nodes), so take each unreadable one out once.
  const pending = [...(cost.awaitingInput ?? [])];
  for (const name of unreadable) pending.splice(pending.indexOf(name), 1);
  // A node priced from its audio's length says "length", never "size".
  const split = (names: string[]): [string[], string[]] => {
    const audio = [...(cost.audioAwaiting ?? [])];
    const sized: string[] = [];
    const lengths: string[] = [];
    for (const name of names) {
      const at = audio.indexOf(name);
      if (at >= 0) { audio.splice(at, 1); lengths.push(name); } else sized.push(name);
    }
    return [sized, lengths];
  };
  const [pendingSized, pendingAudio] = split(pending);
  const [unreadableSized, unreadableAudio] = split(unreadable);
  const notes: string[] = [];
  if (pendingSized.length) notes.push(`${AWAITING} ${nameList(pendingSized)}`);
  if (pendingAudio.length) notes.push(`${AWAITING_AUDIO_LENGTH} ${nameList(pendingAudio)}`);
  if (unreadableSized.length) notes.push(`${UNREADABLE} ${nameList(unreadableSized)}`);
  if (unreadableAudio.length) notes.push(`${UNREADABLE_AUDIO} ${nameList(unreadableAudio)}`);
  return notes;
}

function nameList(names: string[]): string {
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
}

function runsLabel([low, high]: [number, number]): string {
  if (low === 1 && high === 1) return '';
  return low === high ? ` × ${high} runs` : ` × up to ${high} runs`;
}

/**
 * The Run buttons' title and screen-reader description (design, PR #203):
 * how many nodes run, then the Run chip's own
 * tooltip (runChipTitle, the one cost formatter: the same names, figure and
 * reason lines, no per-node breakdown), then the placeholders it runs and
 * the gate note. "Runs 2 nodes.\n“A” calls a paid provider. Estimated cost
 * $0.13."; with nothing that costs, "Runs 2 nodes. No paid providers."
 */
export function describeRunScope(summary: RunScopeSummary): string {
  const { total, gated, pendingIncluded } = summary;
  const nodes = `${total} ${total === 1 ? 'node' : 'nodes'}`;
  const cost = runChipTitle(summary);
  // Design, 2026-10-25: the run counts the placeholders it runs and says so.
  const included = pendingIncludedLine(pendingIncluded);
  return [cost ? `Runs ${nodes}.` : `Runs ${nodes}. No paid providers.`, cost, included,
    gated?.length ? `${gatedNote(gated)}.` : null].filter(Boolean).join('\n');
}

/** The estimate counts every node; say so when a gate may skip some. */
function gatedNote(gated: string[]): string {
  const them = gated.length === 1 ? 'it' : 'them';
  return `A gate may skip ${nameList(gated)}. The estimate still counts ${them}, and a skipped node costs nothing`;
}

/** The confirm text when a run's estimate reaches the user's threshold. */
export function runCostConfirmMessage({ cost, gated, pendingIncluded, review }: RunScopeSummary): string {
  if (review) {
    const priced = cost?.lines.map((line) => `• ${line.name}: ${formatUsdRange(line.low, line.high)}${runsLabel(line.runs)}`);
    return [
      review.subtotal === null ? 'The total cost is unknown.'
        : `The listed subtotal is ${formatUsdUpper(review.subtotal)}. The full cost may be higher.`,
      pendingIncludedLine(pendingIncluded),
      priced?.join('\n'),
      review.items.filter((item) => item.reason !== 'the input’s billable size or length is unknown').map(reviewLine).join('\n'),
      ...(cost ? awaitingNotes(cost) : []),
      gated?.length ? `${gatedNote(gated)}.` : null,
      'Run it?',
    ].filter(Boolean).join('\n\n');
  }
  if (!cost) return 'Run it?';
  // Design, 2026-10-25: "a line under the cost".
  const included = pendingIncludedLine(pendingIncluded);
  const lines = cost.lines.map((line) => `• ${line.name}: ${formatUsdRange(line.low, line.high)}${runsLabel(line.runs)}`);
  return [
    [`This run could cost up to ${formatUsdUpper(cost.high)} at list prices.`, included].filter(Boolean).join('\n'),
    lines.join('\n'),
    ...runCostNotes({ cost, gated }),
    'Run it?',
  ].filter(Boolean).join('\n\n');
}

/** The costly-run confirm's notes under its prices (gates, not included, no
 * list price, priced once its input is known); the placeholder run dialog
 * (lib/placeholderRunConfirm.ts) shows the gates and what's not included
 * (`prices: false`), and says the rest in its rows. */
export function runCostNotes({ cost, gated }: Pick<RunScopeSummary, 'cost' | 'gated'>,
  { prices = true }: { prices?: boolean } = {}): string[] {
  const notes: string[] = [];
  if (gated?.length) notes.push(`${gatedNote(gated)}.`);
  if (!cost) return notes;
  if (cost.plus.length) notes.push(`Not included: ${cost.plus.join(', ')}.`);
  // The placeholder dialog says these in its rows and its own footnote (design).
  if (!prices) return notes;
  const unpriced = cost.unpriced.filter((name) => !cost.awaitingInput?.includes(name));
  if (unpriced.length) notes.push(`No list price for ${nameList(unpriced)}, so it may cost more.`);
  notes.push(...awaitingNotes(cost).map((note) => `${note}, so it may cost more.`));
  return notes;
}

/** The preference applies only when the entire run has a known maximum. */
export function shouldConfirmRunCost(summary: RunScopeSummary, thresholdUsd: number | null): boolean {
  if (summary.review || summary.mayCost?.length) return true;
  if (!summary.cost) return summary.paid.length > 0;
  return costOpen(summary.cost) || (thresholdUsd !== null && summary.cost.lines.length > 0
    && reachesUsd(summary.cost.lines.map((line) => line.exactHigh ?? line.high), thresholdUsd));
}
