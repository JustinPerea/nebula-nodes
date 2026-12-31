import { describe, expect, it } from 'vitest';
import { upgradeSavedParams } from '../../src/lib/savedParamsUpgrades';
import moved from '../../../backend/tests/fixtures/moved_settings.json';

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

describe('settings that change with a retired model', () => {
  // The same file checks the backend's rule (test_v021_model_refresh.py).
  it.each(moved.cases)('$node $before', ({ node, before, after }) => {
    expect(upgradeSavedParams(node, before, 1)).toEqual(after);
  });
  it('moves a Seedance or Gemini node that never saved its model, as the backend does', () => {
    expect(upgradeSavedParams('seedance-v1-5', {}, 1)).toEqual({ model: '1.0' });
    expect(upgradeSavedParams('gemini-chat', {}, 1)).toEqual({ model: 'gemini-4-carbon' });
  });
});
