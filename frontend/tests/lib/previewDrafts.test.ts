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
