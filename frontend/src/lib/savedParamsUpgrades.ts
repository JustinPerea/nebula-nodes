/**
 * One-time param upgrades of values saved in the browser.
 *
 * The backend (services/saved_graph_upgrades.py) upgrades everything it
 * stores: projects, the live graph, imported graph files, recovered copies and
 * style presets (upgraded when read; Create's "Save current" sends
 * `paramsVersion` so a value set after an upgrade is kept).
 * Create drafts are also kept in localStorage, which only the browser reads,
 * so the same rule runs here when those drafts load. A backend test keeps the
 * version, the four models and both numbers equal to the Python ones.
 *
 * Run records are never rewritten: each one keeps what that run sent. A record
 * carries the version its recipe was sent at (`paramsVersion`, missing = 0,
 * stamped by openRunRecord), and `upgradeRunSnapshot` upgrades a copy of the
 * recipe when it is used again: replays (executeHistoricalRun), Create's
 * "Reuse settings" (resultContext.ts) and Paper freshness checks.
 *
 * A tab is only current at this bundle's version. Every request sends it
 * (`X-Nebula-Params-Version`, lib/backend.ts), the backend refuses saves and
 * runs from another version, and from a browser that sends none (409
 * `params_outdated`). A tab that learns the backend moved on saves unsaved
 * work as a recovered copy and reloads, and a tab connected to an older
 * backend (one that reports no version is 0) stops and loads nothing from it
 * (lib/paramsOutdated.ts, store/projectStore.ts). So no tab saves or runs
 * values from before an upgrade with rules that don't know about it.
 *
 * Builds also carry the version: vite-plugins/buildStamp.ts writes it to
 * nebula-build.json, and the desktop app refuses at launch to open a build
 * whose stamp differs from /api/health's `paramsVersion`
 * (desktop/frontend-build.mjs). Keep this module free of imports; the stamp
 * plugin reads it under the Node tsconfig.
 *
 * Version 1 (Justin, 2026-10-17): a claude-chat value on Claude Opus 4.6,
 * Sonnet 4.6, Opus 4.7 or Opus 4.8 with Extended Thinking on, holding Max
 * Tokens 4,096 (the only default before 2026-10-16), becomes 64,000, the
 * current default. A 4,096 set afterwards is kept.
 *
 * Version 2 (v0.2.1, 2026-12-31): a value saved without its model keeps the
 * default that ran before (`PINNED_DEFAULTS`), and a model that is shut down
 * becomes its replacement (`RETIRED_MODELS`, and Seedance 1.0 Pro Fast for a
 * silent Seedance 1.5 Pro node). The backend moves the second kind
 * with services/retired_nodes.py `migrate_params` when it loads a canvas; drafts
 * and run recipes kept in the browser don't pass through that. A backend test
 * keeps both maps equal to the Python ones.
 */
export const GRAPH_PARAMS_VERSION = 2;

// Version 1. Frozen (not read from the definition) so a later default change
// can't change what this upgrade did.
export const CLAUDE_THINKING_MODELS: ReadonlySet<string> = new Set([
  'claude-opus-4-6', 'claude-sonnet-4-6', 'claude-opus-4-7', 'claude-opus-4-8',
]);
export const OLD_MAX_TOKENS = 4096;
export const UPGRADED_MAX_TOKENS = 64000;

// Version 2. PINNED_DEFAULTS in backend/services/saved_graph_upgrades.py.
export const PINNED_DEFAULTS: Readonly<Record<string, readonly [string, string]>> = {
  'claude-chat': ['model', 'claude-opus-5-5'],
  'gpt-4o-chat': ['model', 'gpt-6.1-sol'],
  'nano-banana': ['model', 'gemini-3.1-flash-image'],
  'recraft-v4-raster': ['model', 'v4'],
  'wan-2-6-i2v': ['model', '2.6'],
  'seedance-v1-5': ['model', '1.5'],
  'gemini-chat': ['model', 'gemini-4-argon'],
  'quiver-arrow-generate': ['model', 'arrow-1.1'],
  'quiver-arrow-vectorize': ['model', 'arrow-1.1'],
  'elevenlabs-stt': ['model_id', 'scribe_v1'],
  'elevenlabs-tts': ['model_id', 'eleven_multilingual_v2'],
  'elevenlabs-sfx': ['model_id', 'eleven_text_to_sound_v2'],
  'elevenlabs-sts': ['model_id', 'eleven_english_sts_v2'],
  'elevenlabs-music': ['model_id', 'music_v1'],
  'qc-loop-safety': ['model', 'jev-1.14.0'],
  'qc-frame-review': ['model', 'jev-1.14.0'],
  'qc-composited-look': ['model', 'jev-1.14.0'],
  'qc-camera-geometry': ['model', 'jev-1.14.0'],
  'jev-decide': ['model', 'jev-1.14.0'],
  'jev-pick-best': ['model', 'jev-1.14.0'],
  'jev-box': ['model', 'jev-1.14.0'],
};

const ARROW_1 = { 'arrow-1': 'arrow-2.5', 'arrow-1.1': 'arrow-2.5', 'arrow-1.1-max': 'arrow-2.5' };
const MESHY_3D = { 'meshy-5': 'meshy-6-lite', 'meshy-7': 'meshy-7.1' };

// Version 2. What backend/services/retired_nodes.py `migrate_params` does to a
// saved model that is already off.
export const RETIRED_MODELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'quiver-arrow-generate': ARROW_1,
  'quiver-arrow-vectorize': ARROW_1,
  'gpt-image-1-generate': {
    'gpt-image-1': 'gpt-image-2.5-flare', 'gpt-image-1.5': 'gpt-image-2.5-flare',
    'gpt-image-1-mini': 'gpt-image-2.5-flare',
  },
  'gpt-image-1-edit': {
    'gpt-image-1': 'gpt-image-2.5-sunburst', 'gpt-image-1.5': 'gpt-image-2.5-sunburst',
    'gpt-image-1-mini': 'gpt-image-2.5-sunburst',
  },
  'gpt-4o-chat': { 'gpt-4.1-nano': 'gpt-6-luna' },
  'gemini-chat': {
    'gemini-4-argon': 'gemini-4-carbon', 'gemini-2.5-pro': 'gemini-3.8-flash',
    'gemini-2.5-flash': 'gemini-3.5-flash-lite', 'gemini-3.5-flash': 'gemini-3.6-flash',
  },
  'gemini-embeddings': { 'gemini-embedding-2-preview': 'gemini-embedding-2' },
  'elevenlabs-stt': { 'scribe_v1': 'scribe_v3' },
  'seedance-v1-5': { '1.5': '1.0' },
  'minimax-t2v': { 'MiniMax-Hailuo-2.3-Fast': 'MiniMax-Hailuo-2.3' },
  'meshy-text-to-3d': MESHY_3D,
  'meshy-image-to-3d': MESHY_3D,
  'meshy-multi-image-to-3d': MESHY_3D,
  'meshy-retexture': { 'meshy-5': 'meshy-6-lite' },
};

/** `_gemini_chat_params` in retired_nodes.py: Gemini 2.5 took a thinking budget,
 * its replacements take a level and can't turn thinking off. No budget, or 0,
 * becomes the lowest level. */
function moveGeminiThinking(params: Record<string, unknown>, lowest: string): void {
  const off = Number(params.thinkingBudget ?? 0) === 0;
  delete params.thinkingBudget;
  const level = params.thinkingLevel || 'medium';
  params.thinkingLevel = off || level === 'minimal' ? lowest : level;
}

/** `_OFF` in retired_nodes.py. */
const OFF = new Set(['false', '0', 'no', 'off']);

function isOldMaxTokens(value: unknown): boolean {
  if (typeof value === 'number') return value === OLD_MAX_TOKENS;
  return typeof value === 'string' && value.trim() === String(OLD_MAX_TOKENS);
}

function own<T>(map: Readonly<Record<string, T>>, key: string): T | undefined {
  return (Object.hasOwn(map, key) ? map[key] : undefined);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The params a value saved at `version` should hold now, or null if unchanged.
 * `endImage`: the node has an end image connected, which Seedance 1.0 Pro Fast
 * can't take. Drafts and presets never have one. */
export function upgradeSavedParams(
  definitionId: unknown, params: unknown, version: number, endImage = false,
): Record<string, unknown> | null {
  if (version >= GRAPH_PARAMS_VERSION || !isRecord(params)) return null;
  const upgraded = { ...params };
  if (version < 1 && definitionId === 'claude-chat') {
    const model = upgraded.model;
    // Same truthiness the backend handler uses for the toggle.
    if (typeof model === 'string' && CLAUDE_THINKING_MODELS.has(model) && upgraded.extended_thinking
      && isOldMaxTokens(upgraded.max_tokens)) {
      upgraded.max_tokens = UPGRADED_MAX_TOKENS;
    }
  }
  if (version < 2 && typeof definitionId === 'string') {
    const pinned = own(PINNED_DEFAULTS, definitionId);
    if (pinned && (upgraded[pinned[0]] ?? '') === '') upgraded[pinned[0]] = pinned[1];
    const retired = own(RETIRED_MODELS, definitionId) ?? {};
    for (const key of ['model', 'model_id', 'ai_model']) {
      const saved = upgraded[key];
      const next = own(retired, String(saved));
      if (next) {
        upgraded[key] = next;
        // Seedance 1.5 Pro made sound unless it was switched off (`_seedance_1_params`).
        if (definitionId === 'seedance-v1-5' && !endImage && OFF.has(String(upgraded.generate_audio).trim().toLowerCase())) {
          upgraded.model = '1.0-fast';
        }
        // The GPT-4 models never reasoned, so the moved node keeps reasoning off.
        if (definitionId === 'gpt-4o-chat') upgraded.reasoning_effort = 'none';
        if (saved === 'gemini-2.5-pro') moveGeminiThinking(upgraded, 'low');
        if (saved === 'gemini-2.5-flash') moveGeminiThinking(upgraded, 'minimal');
        // Meshy 6 Lite makes 2K textures only.
        if (saved === 'meshy-5' && upgraded.hd_texture) upgraded.hd_texture = false;
      }
    }
  }
  return Object.keys({ ...params, ...upgraded }).some((key) => upgraded[key] !== params[key]) ? upgraded : null;
}

// A note can't supply an end image. Keep the wire in the original history,
// but ignore it when replay chooses a model. Mirrors retired_nodes.surviving_inputs.
const NOTE_SOURCES = new Set([
  'sticky-note',
  'openai-tts',
  'worldlabs-environment',
  'worldlabs-world-export',
  'luma-ray2-t2v',
  'luma-ray2-i2v',
  'luma-ray2-flash-modify',
  'pika-i2v',
  'hunyuan-video',
  'krea-3d-tencent-hunyuan3d-2-1',
  'krea-enhance-topaz-astra',
  'krea-enhance-topaz-starlight-precise',
  'krea-enhance-topaz-wonder-35-enhance',
  'krea-image-ideogram-ideogram-2-turbo',
  'krea-image-openai-gpt-image',
  'krea-video-alibaba-wan-2-1',
  'krea-video-google-veo-2',
  'krea-video-google-veo-3',
  'krea-video-google-veo-3-fast',
  'krea-video-luma-ray-2',
]);

// These three Krea nodes kept only their video when they moved to FLUX.
const FOLDED_KREA = new Set([
  'krea-video-black-forest-labs-flux-3-video',
  'krea-video-black-forest-labs-flux-video-edit',
  'krea-enhance-black-forest-labs-flux-video-upscale',
]);
const DROPPED_OUTPUTS = new Set(['videos', 'artifacts', 'job']);

/** The part of a run recipe (runHistory.ts RunGraphSnapshot) an upgrade reads. */
interface UpgradableSnapshot {
  nodes: ReadonlyArray<{ id?: string; definitionId: unknown; params: unknown }>;
  edges?: ReadonlyArray<{ source?: string; sourceHandle?: string | null; target: string; targetHandle?: string | null }>;
}

/** A run recipe saved at `version` as it should run now. Never mutates its
 * input, and returns the same object when nothing changes.
 *
 * Typed structurally rather than importing RunGraphSnapshot so this module
 * imports nothing: the build's stamp plugin (vite-plugins/buildStamp.ts)
 * reads GRAPH_PARAMS_VERSION from here under the Node tsconfig, where the
 * browser-only runHistory.ts doesn't typecheck. */
export function upgradeRunSnapshot<T extends UpgradableSnapshot>(snapshot: T, version: number): T {
  if (version >= GRAPH_PARAMS_VERSION) return snapshot;
  const sources = new Map(snapshot.nodes.map((node) => [node.id, node.definitionId]));
  const withEndImage = new Set<string>();
  for (const edge of snapshot.edges ?? []) {
    if (edge.targetHandle !== 'end_image') continue;
    const source = edge.source && sources.get(edge.source);
    if (typeof source === 'string' && (NOTE_SOURCES.has(source)
      || (FOLDED_KREA.has(source) && DROPPED_OUTPUTS.has(edge.sourceHandle ?? '')))) continue;
    withEndImage.add(edge.target);
  }
  let changed = false;
  const nodes = snapshot.nodes.map((node) => {
    const params = upgradeSavedParams(node.definitionId, node.params, version,
      node.id !== undefined && withEndImage.has(node.id));
    if (!params) return node;
    changed = true;
    return { ...node, params };
  });
  return changed ? { ...snapshot, nodes } : snapshot;
}

/**
 * Behaviour changes that are not params upgrades. No saved value changes
 * meaning, so GRAPH_PARAMS_VERSION stays and the recipe replays as sent; a
 * replay of a record from before the change says once that it can differ.
 *
 * Every new run record is stamped with the behaviour version its bundle runs
 * at (`behaviourVersion`, runHistory.ts openRunRecord; missing means 0), and
 * a change counts from the version that brought it, not from a calendar
 * date: a record made on any build before the change shipped has a lower
 * stamp, whenever it merges.
 *
 * Krea 2 board strengths (Justin 2026-10-20; moodboard canvas PR13a,
 * plan section 4.8): behaviour version 1. A Nebula board's images used
 * to go at `strength × weight` each, and now share out the board's strength.
 * The backend can't tell a replay from a new run (POST /api/execute carries
 * no record), so the canvas adds the line, beside the run's own notes, when
 * the replayed node reports (graphStore's executed event). The date in the
 * line is copy only.
 */
export const RUN_BEHAVIOUR_VERSION = 1;
const KREA2_BOARD_STRENGTHS_VERSION = 1;
export const KREA2_BOARD_STRENGTHS_CHANGED = '2026-10-20';
export const KREA2_BOARD_STRENGTHS_REPLAY_NOTE = 'Krea 2 moodboard strengths now add up to the moodboard’s strength '
  + `(changed ${KREA2_BOARD_STRENGTHS_CHANGED}), so this replay can differ from the original.`;

/** The part of a run recipe the replay lines read. */
interface ReplayableSnapshot {
  nodes: ReadonlyArray<{ id: string; definitionId: unknown }>;
  edges: ReadonlyArray<{ source: string; target: string; targetHandle?: string | null }>;
}

/** Nodes that hand their input on unchanged (backend/execution/engine.py
 * `router`, `reroute`), so a board wired through them still reaches Krea 2. */
const PASS_THROUGH_NODES = new Set(['reroute', 'router']);

/** The one-time lines a replay of a recipe first run at `behaviourVersion`
 * (the record's stamp; missing is 0) should show, by node id. Empty when
 * nothing it replays has changed. */
export function runReplayNotes(snapshot: ReplayableSnapshot, behaviourVersion: number): Record<string, string[]> {
  const notes: Record<string, string[]> = {};
  if (!(behaviourVersion < KREA2_BOARD_STRENGTHS_VERSION)) return notes;
  const kinds = new Map(snapshot.nodes.map((node) => [node.id, node.definitionId]));
  const fedByBoard = (target: string, port: string, seen: Set<string>): boolean =>
    snapshot.edges.some((edge) => {
      if (edge.target !== target || edge.targetHandle !== port) return false;
      const kind = kinds.get(edge.source);
      if (kind === 'nebula-moodboard') return true;
      if (typeof kind !== 'string' || !PASS_THROUGH_NODES.has(kind) || seen.has(edge.source)) return false;
      seen.add(edge.source);
      return fedByBoard(edge.source, 'input', seen);
    });
  for (const node of snapshot.nodes) {
    if (node.definitionId !== 'krea-2-generate') continue;
    if (fedByBoard(node.id, 'moodboard', new Set())) notes[node.id] = [KREA2_BOARD_STRENGTHS_REPLAY_NOTE];
  }
  return notes;
}
