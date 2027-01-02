import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { ChevronDown, Plus, Sparkles, Wand2 } from 'lucide-react';
import type { ModelNodeDefinition } from '../../types';
import { enhancePrompt } from '../../lib/enhancePrompt';
import { ModelPicker } from './ModelPicker';
import { ParamPills } from './ParamPills';
import { isCreateModel } from '../../lib/createModels';
import { prepareCreateRun } from '../../lib/createParams';
import { useUIStore } from '../../store/uiStore';
import { ProviderReadinessBadge } from '../ProviderReadinessBadge';
import { failureMessage } from '../../lib/errorCopy';
import { clearSetterOnPromote } from '../../lib/clearsOnPromote';
import { lockedAction, refuseCanvasEdit, useCanvasLock } from '../../lib/canvasLock';
import { LineText } from '../LineText';
import { PersonLockLine } from '../PersonLock';
import { usePersonLock } from '../../hooks/usePersonLock';
import { agentLauncher } from '../../lib/agentAnchors';

interface CreateComposerProps {
  modelDef: ModelNodeDefinition | null;
  prompt: string;
  params: Record<string, unknown>;
  autoSeed?: number;
  referenceCount?: number;
  activeCount: number;
  isLaunching?: boolean;
  referencesBlocked?: boolean;
  referenceStatus?: string;
  maxConcurrent: number;
  quantity: number;
  onPromptChange: (value: string) => void;
  onSelectModel: (definitionId: string) => void;
  onParamsChange: (next: Record<string, unknown>) => void;
  onGenerate: () => void;
  onAttach: (files: FileList) => void;
  onQuantityChange: (n: number) => void;
  onOpenStyles: () => void;
}

function autoGrow(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
}

export function CreateComposer({
  modelDef, prompt, params, activeCount, maxConcurrent, quantity, isLaunching = false,
  referencesBlocked = false, referenceStatus, referenceCount = 0, autoSeed,
  onPromptChange, onSelectModel, onParamsChange, onGenerate, onAttach, onQuantityChange, onOpenStyles,
}: CreateComposerProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  // Generate adds the generation's nodes to the canvas and runs them, so it
  // takes the canvas lock. The rest of the composer edits this Create
  // session's own draft (createDraftStore, kept in the browser), never the
  // canvas, and stays enabled.
  const lock = useCanvasLock();
  const [enhancing, setEnhancing] = useState(false);
  const [prevPrompt, setPrevPrompt] = useState<string | null>(null);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const modelSupported = Boolean(modelDef && isCreateModel(modelDef));
  const settings = useUIStore((s) => s.settingsCache);
  const recipe = modelDef && prepareCreateRun(modelDef, params, settings, prompt, referenceCount, autoSeed);
  const canGenerate = modelSupported && !isLaunching && !referencesBlocked && activeCount < maxConcurrent && !lock.offline;
  const canEnhance = prompt.trim().length > 0 && !enhancing;
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const enhanceRequest = useRef(0);
  const currentPrompt = useRef(prompt);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; enhanceRequest.current += 1; };
  }, []);
  useLayoutEffect(() => {
    currentPrompt.current = prompt;
    if (promptRef.current) autoGrow(promptRef.current);
  }, [prompt]);

  // Design, PR #204: Enhance calls an LLM with the person's keys (POST /api/enhance-prompt:
  // require_person), so it locks through the one lock, its line under the bar.
  const enhanceLock = usePersonLock('enhance prompts');
  const handleEnhance = async () => {
    if (!canEnhance || enhanceLock.locked) return;
    setEnhancing(true);
    setEnhanceError(null);
    const original = prompt;
    const request = ++enhanceRequest.current;
    try {
      const enhanced = await enhancePrompt(original);
      if (!mounted.current || request !== enhanceRequest.current || currentPrompt.current !== original) return;
      setPrevPrompt(original);
      onPromptChange(enhanced);
    } catch (err) {
      if (mounted.current && request === enhanceRequest.current && currentPrompt.current === original) {
        const line = failureMessage(err, "Couldn’t enhance the prompt.");
        setEnhanceError(line);
        clearSetterOnPromote(err, setEnhanceError, line, null); // clears-on-promote: create.enhance (PR #204)
      }
    } finally {
      if (mounted.current && request === enhanceRequest.current) setEnhancing(false);
    }
  };

  const handleUndoEnhance = () => {
    if (prevPrompt === null) return;
    onPromptChange(prevPrompt);
    setPrevPrompt(null);
  };

  return (
    <div className="create-composer">
      {pickerOpen && (
        <ModelPicker value={modelDef?.id ?? null} selectedParams={params} prompt={prompt} referenceCount={referenceCount}
          autoSeed={autoSeed} onSelect={onSelectModel} onClose={() => setPickerOpen(false)} />
      )}
      {modelDef && !modelSupported && (
        <div className="create-composer__capability-note" role="note">
          This model needs Canvas input controls. Choose another model or return to Canvas.
        </div>
      )}
      {modelDef?.capabilityNote && (
        <div className="create-composer__capability-note" role="note">
          {modelDef.capabilityNote}
        </div>
      )}
      {referenceStatus && <div className="create-composer__capability-note" role="status">{referenceStatus}</div>}
      {modelDef && recipe && <ProviderReadinessBadge definition={modelDef} params={recipe.routed} />}
      <textarea
        ref={promptRef}
        className="create-composer__prompt"
        aria-label="Prompt"
        placeholder="Describe what you want to create…"
        value={prompt}
        rows={1}
        onChange={(e) => {
          onPromptChange(e.target.value);
          autoGrow(e.target);
          if (prevPrompt !== null) setPrevPrompt(null);
          if (enhanceError) setEnhanceError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.repeat && canGenerate) {
            e.preventDefault();
            if (refuseCanvasEdit()) return;
            onGenerate();
          }
        }}
      />
      <div className="create-composer__controls">
        <button type="button" className="create-composer__attach" onClick={() => fileInputRef.current?.click()} title="Attach reference image" aria-label="Attach reference image">
          <Plus size={16} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden
          onChange={(e) => { if (e.target.files?.length) onAttach(e.target.files); e.target.value = ''; }} />
        <button
          type="button"
          className="create-composer__model"
          onClick={() => setPickerOpen((v) => !v)}
        >
          {modelDef?.displayName ?? 'Select model'}
          <ChevronDown size={15} strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button type="button" className="create-composer__styles" onClick={onOpenStyles} title="Browse styles"
          data-agent-launcher={agentLauncher('style')}>
          Styles
        </button>
        <button
          type="button"
          className="create-composer__enhance"
          onClick={handleEnhance}
          disabled={!canEnhance}
          {...enhanceLock.control()}
          title={enhanceLock.locked ? undefined : 'Enhance prompt with AI'}
        >
          <Wand2 size={15} strokeWidth={1.8} aria-hidden="true" />
          {enhancing ? 'Enhancing…' : 'Enhance'}
        </button>
        {prevPrompt !== null && !enhanceError && (
          <button type="button" className="create-composer__enhance-undo" onClick={handleUndoEnhance} title="Restore the original prompt">
            Undo
          </button>
        )}
        {enhanceError && (
          <span className="create-composer__enhance-error" role="alert"><LineText text={enhanceError} code /></span>
        )}
        {modelDef && recipe && <ParamPills def={modelDef} params={params} wired={recipe.wired}
          routed={recipe.routed} directAccount={recipe.directAccount?.join(' ')} onChange={onParamsChange} />}
        <div className="create-composer__qty" role="group" aria-label="Number of variations">
          <button type="button" onClick={() => onQuantityChange(Math.max(1, quantity - 1))} aria-label="Fewer" disabled={quantity <= 1}>−</button>
          <span>{quantity}</span>
          <button type="button" onClick={() => onQuantityChange(Math.min(4, quantity + 1))} aria-label="More" disabled={quantity >= 4}>+</button>
        </div>
        <button
          type="button"
          className="create-composer__generate"
          {...lockedAction(lock, { disabled: !canGenerate, kept: 'generate' }, { neutral: true, offlineTooltip: false })}
          onClick={(e) => { if (e.detail <= 1 && canGenerate && !refuseCanvasEdit()) onGenerate(); }}
        >
          <Sparkles size={16} strokeWidth={1.9} aria-hidden="true" />
          {activeCount > 0 ? `Generating… (${activeCount})` : 'Generate'}
        </button>
      </div>
      <PersonLockLine lock={enhanceLock} place="control" className="create-composer__held-line" />
    </div>
  );
}
