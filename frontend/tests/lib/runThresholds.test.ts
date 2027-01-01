import type { Node } from '@xyflow/react';
import { expect, it } from 'vitest';
import type { NodeData } from '../../src/types';
import { repeatRun, shouldConfirmRunCost, summarizeRunScope } from '../../src/lib/runScope';

function priced(count: number, price: number) {
  const definitionId = 'gpt-image-1-generate';
  const nodes: Node<NodeData>[] = Array.from({ length: count }, (_, i) => ({
    id: `n${i}`, position: { x: 0, y: 0 }, data: { definitionId, params: {} } as NodeData,
  }));
  return summarizeRunScope(nodes, [], { kind: 'graph' }, {
    apiKeys: {}, pricing: { currencies: {}, nodes: {
      [definitionId]: { currency: 'usd', per: 'image', rows: [{ price }] },
    } },
  });
}

it('asks at ten dimes and above, with no rounding to cents before comparison', () => {
  expect(shouldConfirmRunCost(priced(9, 0.1), 1)).toBe(false);
  expect(shouldConfirmRunCost(priced(10, 0.1), 1)).toBe(true);
  expect(shouldConfirmRunCost(priced(11, 0.1), 1)).toBe(true);
  expect(shouldConfirmRunCost(priced(10, 0.099999), 1)).toBe(false);
  expect(shouldConfirmRunCost(priced(10, 0.1), null)).toBe(false);
});

it('keeps the same decimal total for cards, variations and tiny limits', () => {
  expect(priced(10, 0.1).cost?.high).toBe(1);
  expect(repeatRun(priced(10, 0.1), 3).cost?.high).toBe(3);
  expect(shouldConfirmRunCost(priced(7, 0.000001), 0.000007)).toBe(true);
  expect(shouldConfirmRunCost(priced(7, 0.000001), 0.000008)).toBe(false);
});
