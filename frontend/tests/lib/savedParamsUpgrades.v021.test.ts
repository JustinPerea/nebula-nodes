import { describe, expect, it } from 'vitest';
import { upgradeRunSnapshot, upgradeSavedParams } from '../../src/lib/savedParamsUpgrades';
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
    expect(upgradeSavedParams('seedance-v1-5', { generate_audio: false }, 1)).toEqual({ model: '1.0-fast', generate_audio: false });
    expect(upgradeSavedParams('gemini-chat', {}, 1)).toEqual({ model: 'gemini-4-carbon' });
  });
  it('replays a silent Seedance run on 1.0 Pro when it had an end image, which Pro Fast can’t take', () => {
    const shot = (id: string) => ({ id, definitionId: 'seedance-v1-5', params: { model: '1.5', generate_audio: false } });
    const replay = upgradeRunSnapshot({
      nodes: [shot('a'), shot('b')],
      edges: [
        { source: 'x', target: 'a', targetHandle: 'end_image' }, { source: 'x', target: 'b', targetHandle: 'image' },
      ],
    }, 1);
    expect(replay.nodes.map((node) => node.params.model)).toEqual(['1.0', '1.0-fast']);
  });
});

describe('connections that disappear when opening an old project', () => {
  const notes = [...moved.retiredKrea, ...moved.otherNotes, 'sticky-note'];
  const lost = [
    ...notes.map((definitionId) => ({ definitionId, sourceHandle: 'image' })),
    ...moved.foldedKrea.flatMap((definitionId) => moved.droppedOutputs.map((sourceHandle) => ({ definitionId, sourceHandle }))),
  ];
  it.each(lost)('keeps the history but ignores $definitionId.$sourceHandle', ({ definitionId, sourceHandle }) => {
    const recipe = {
      nodes: [
        { id: 'old', definitionId, params: {} },
        { id: 'shot', definitionId: 'seedance-v1-5', params: { model: '1.5', generate_audio: false } },
      ],
      edges: [{ source: 'old', sourceHandle, target: 'shot', targetHandle: 'end_image' }],
    };
    expect(upgradeRunSnapshot(recipe, 1).nodes[1].params.model).toBe('1.0-fast');
    expect(recipe.nodes[1].params.model).toBe('1.5');
    expect(recipe.edges).toHaveLength(1);
    const other = { source: 'kept', sourceHandle: 'image', target: 'shot', targetHandle: 'end_image' };
    const both = {
      nodes: [...recipe.nodes, { id: 'kept', definitionId: 'image-input', params: {} }],
      edges: [...recipe.edges, other],
    };
    expect(upgradeRunSnapshot(both, 1).nodes[1].params).toMatchObject({ model: '1.0' });
  });
});
