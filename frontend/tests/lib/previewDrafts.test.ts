import matrix from '../../../contracts/fixtures/preview-draft-paths.json';
import { connectedDrafts, draftMismatch } from '../../src/lib/previewDrafts';

import { expect, it } from 'vitest';
import type { Edge, Node } from '@xyflow/react';
import type { NodeData } from '../../src/types';
import { summarizeRunScope } from '../../src/lib/runScope';
import { NODE_DEFINITIONS } from '../../src/constants/nodeDefinitions';
import { providerSwitchState } from '../../src/lib/providerSwitch';
import type { PricingTable } from '../../src/lib/pricing';
import shippedTable from '../../../backend/data/model_pricing.json';

const model = 'kling-v4-5-preview';
const node = (id: string, definitionId: string, params: Record<string, unknown>): Node<NodeData> => ({
  id, position: { x: 0, y: 0 }, data: { definitionId, label: id, params, outputs: {}, state: 'idle' },
});
const apiKeys = { FAL_KEY: 'set', KREA_API_TOKEN: 'set' };
const pricing = shippedTable as unknown as PricingTable;
const edges: Edge[] = [
  { id: 'e', source: 'draft', sourceHandle: 'draft_job_id', target: 'wire', targetHandle: 'input' },
  { id: 'f', source: 'wire', sourceHandle: 'output', target: 'finish', targetHandle: 'draft_job_id' },
];

it('shows the provider of the connected draft on Auto and uses its length, without changing the saved choices', () => {
  const nodes = [
    node('draft', model, { _provider: 'krea', duration: 13, resolution: '480p' }),
    node('wire', 'reroute', {}),
    node('finish', model, { _provider: 'auto', duration: 5 }),
  ];
  const summary = summarizeRunScope(nodes, edges, { kind: 'graph' }, { apiKeys, pricing });
  expect(summary.routes).toMatchObject({ draft: 'krea', finish: 'krea' });
  expect(summary.cost?.high).toBeCloseTo(13 * (0.0528 + 0.1968), 6);
  expect(summary.cost?.unpriced).toEqual([]);
  const context = { apiKeys, pricing, kreaSignedIn: false, wired: new Map([['draft_job_id', 1]]),
    draft: { provider: 'krea', seconds: 13 } };
  const state = providerSwitchState(NODE_DEFINITIONS[model], nodes[2].data.params, context);
  expect(state.chipName).toBe('Auto · Krea');
  expect(state.rows.find((row) => row.id === 'fal')?.block).toContain('Krea');
  expect(nodes[2].data.params).toEqual({ _provider: 'auto', duration: 5 });
});

for (const [name, path] of Object.entries(matrix.paths)) {
  it.each(matrix.providers)(`follows the draft through ${name} from %s to %s`, (origin, choice) => {
    const nodes = [node('draft', model, { _provider: origin, duration: 13, resolution: '480p' })];
    const wires: Edge[] = [];
    let source = 'draft', sourceHandle = 'draft_job_id';
    for (const [id, [kind, input, output]] of path.entries()) {
      const target = `u${id}`;
      nodes.push(node(target, kind, {}));
      wires.push({ id: target, source, sourceHandle, target, targetHandle: input });
      source = target;
      sourceHandle = output;
    }
    nodes.push(node('finish', model, { _provider: choice, duration: 5 }));
    wires.push({ id: 'end', source, sourceHandle, target: 'finish', targetHandle: 'draft_job_id' });
    const draft = connectedDrafts(nodes, wires, apiKeys).get('finish');
    expect(draft).toMatchObject({ provider: origin, seconds: 13 });
    if (choice !== origin && choice !== 'auto') expect(draftMismatch(choice, draft)).toContain('made this draft');
    else {
      const summary = summarizeRunScope(nodes, wires, { kind: 'graph' }, { apiKeys, pricing });
      expect(summary.routes?.finish).toBe(origin);
      expect(summary.cost?.lines.find((line) => line.nodeId === 'finish')?.low).toBeCloseTo(13 * (origin === 'krea' ? 0.1968 : 0.246));
    }
  });
}

it('asks for the original provider when a pasted ID has no origin', () => {
  const nodes = [node('draft', 'text-input', {}), node('finish', model, { _provider: 'auto' })];
  const wire = { id: 'w', source: 'draft', sourceHandle: 'text', target: 'finish', targetHandle: 'draft_job_id' };
  const draft = connectedDrafts(nodes, [wire], apiKeys).get('finish');
  const state = providerSwitchState(NODE_DEFINITIONS[model], nodes[1].data.params, {
    apiKeys, pricing, draft, wired: new Map([['draft_job_id', 1]]), kreaSignedIn: false,
  });
  expect(state.message).toContain('Choose the provider');
  expect(state.chipName).not.toMatch(/fal|krea/i);
  expect(state.rows[0].label).not.toMatch(/runs on/i);
  expect(draftMismatch('krea', draft)).toBeNull();
});

it('blocks a selected full video before paying for it and prices the next connected slot on its own', () => {
  const nodes = [
    node('video', model, { _provider: 'krea', resolution: '1080p', duration: 3 }),
    node('short', model, { _provider: 'krea', resolution: '480p', duration: 3 }),
    node('long', model, { _provider: 'fal', resolution: '480p', duration: 45 }),
    node('array', 'array-builder', {}), node('select', 'array-selector', { mode: 'index', index: 0 }),
    node('finish', model, { _provider: 'auto' }),
  ];
  const wires = [
    ...['video', 'short', 'long'].map((source, i) => ({ id: source, source, sourceHandle: 'draft_job_id',
      target: 'array', targetHandle: `item${i + 1}` })),
    { id: 'a', source: 'array', sourceHandle: 'array', target: 'select', targetHandle: 'array' },
    { id: 'f', source: 'select', sourceHandle: 'item', target: 'finish', targetHandle: 'draft_job_id' },
  ];
  expect(draftMismatch('auto', connectedDrafts(nodes, wires, apiKeys).get('finish'))).toContain('480p');
  nodes[4].data.params.index = 1;
  expect(connectedDrafts(nodes, wires, apiKeys).get('finish')).toMatchObject({ provider: 'krea', seconds: 3 });
  const cost = summarizeRunScope(nodes, wires, { kind: 'graph' }, { apiKeys, pricing }).cost;
  expect(cost?.lines.find((line) => line.nodeId === 'finish')?.high).toBeCloseTo(0.5904);
});
