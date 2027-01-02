import { expect, it } from 'vitest';
import { formatChipEstimate, formatUsdRange } from '../../src/lib/pricing';
import { roundUpToCent } from '../../src/lib/placeholderRunConfirm';
import { repeatRun, runCostConfirmMessage, type RunScopeSummary } from '../../src/lib/runScope';

it.each([
  [0.235, 5, 1, '$1.18'], [0.439, 5, 1, '$2.20'], [0.59, 21, 1, '$12.39'],
  [0.59, 21, 3, '$37.17'], [0.235, 5, 3, '$3.53'],
] as const)('multiplies %s by %i and %i before rounding the maximum to %s', (rate, seconds, repeats, shown) => {
  const price = rate * seconds;
  const scope: RunScopeSummary = { total: 1, paid: ['Film'], cost: {
    low: price, high: price, lines: [{ nodeId: 'a', name: 'Film', low: price, high: price, runs: [1, 1] }],
    unpriced: [], plan: [], plus: [], awaitingInput: [], sizeRefs: [],
  } };
  const run = repeatRun(scope, repeats);
  expect(runCostConfirmMessage(run)).toContain(`up to ${shown} at list prices`);
  expect(formatUsdRange(price * repeats, price * repeats)).toBe(shown);
  expect(formatChipEstimate(price * repeats, price * repeats, false)).toBe(`~${shown}`);
  expect(runCostConfirmMessage({ ...run, review: { subtotal: price * repeats, items: [] } })).toContain(`subtotal is ${shown}`);
});

it('rounds chip ranges outward and keeps sub-cent precision in the details', () => {
  expect(formatChipEstimate(0.001, 0.044, false)).toBe('Up to $0.05');
  expect(formatChipEstimate(0.012, 0.024, false)).toBe('$0.01–0.03');
  expect(formatUsdRange(0.012, 0.024)).toBe('$0.012–$0.024');
  expect(formatUsdRange(0.01, 0.0101)).toBe('$0.010–$0.011');
});

it('ignores binary noise but keeps a charge smaller than one millionth of a dollar', () => {
  expect(roundUpToCent(0.07 + 4e-7)).toBe(0.08);
  expect(roundUpToCent(0.1 + 0.2)).toBe(0.3);
  expect(formatUsdRange(0.1 + 0.2, 0.1 + 0.2)).toBe('$0.30');
});
