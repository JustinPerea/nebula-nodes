import { vi } from 'vitest';

/** Run-lifecycle fixtures have no price table. Accept only that question
 * so a different prompt still stops the run. Vitest runs the cleanup
 * returned by a beforeEach callback after that test. */
export function approveMissingTable() {
  const question = vi.spyOn(window, 'confirm').mockImplementation(
    (message) => typeof message === 'string' && message.includes('the price table is unavailable'),
  );
  return () => question.mockRestore();
}
