import { describe, expect, it } from 'vitest';
import { upgradeSavedParams } from '../../src/lib/savedParamsUpgrades';

describe('chat nodes saved before v0.2.1', () => {
  it('moves GPT-4.1 nano to GPT-6 Luna with reasoning off', () => {
    expect(upgradeSavedParams('gpt-4o-chat', { model: 'gpt-4.1-nano', reasoning_effort: 'medium' }, 1))
      .toEqual({ model: 'gpt-6-luna', reasoning_effort: 'none' });
  });
  it('keeps a saved reasoning effort on a model that still runs', () => {
    expect(upgradeSavedParams('gpt-4o-chat', { model: 'gpt-6.1-sol', reasoning_effort: 'high' }, 1)).toBeNull();
  });
  it('pins a node with no saved model to the model it ran on', () => {
    expect(upgradeSavedParams('gpt-4o-chat', { reasoning_effort: 'low' }, 1))
      .toEqual({ model: 'gpt-6.1-sol', reasoning_effort: 'low' });
  });
});
