export * from './spatial';
import type {
  CameraPose, CameraPath, SpatialContext, DepthMap, DepthSequence,
  PointCloud, SensorRig, SensorStream, SpatialSessionMetadata, WorldValueV2,
} from './spatial';
import type { PaperSourceSnapshot } from '../lib/paperSource';

export type PortDataType =
  | 'Text'
  | 'Image'
  | 'Video'
  | 'Audio'
  | 'Mask'
  | 'Array'
  | 'SVG'
  | 'Mesh'
  | 'World'
  | 'CameraPose'
  | 'CameraPath'
  | 'SpatialContext'
  | 'DepthMap'
  | 'DepthSequence'
  | 'PointCloud'
  | 'SensorRig'
  | 'SensorStream'
  | 'SpatialSession'
  | 'Character'
  | 'Moodboard'
  | 'CameraRig'
  | 'ReferenceSet'
  | 'Any';

export type NodeCategory =
  | 'image-gen'
  | 'video-gen'
  | 'text-gen'
  | 'audio-gen'
  | '3d-gen'
  | 'transform'
  | 'analyzer'
  | 'utility'
  | 'universal'
  | 'cinematic'
  | 'character'
  | 'moodboard';

/** `skipped`: the run reached this node, but a gate upstream withheld its
 *  input, so it never started and cost nothing. */
export type NodeState = 'idle' | 'queued' | 'executing' | 'complete' | 'error' | 'skipped';

export type ExecutionPattern = 'sync' | 'async-poll' | 'stream';

export type APIProvider =
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'runway'
  | 'kling'
  | 'elevenlabs'
  | 'replicate'
  | 'fal'
  | 'bytedance'
  | 'minimax'
  | 'luma'
  | 'xai'
  | 'recraft'
  | 'ideogram'
  | 'openrouter'
  | 'bfl'
  | 'higgsfield'
  | 'meshy'
  | 'quiver'
  | 'krea'
  | 'worldlabs'
  | 'nous'
  | 'typesafe'
  | 'exa'
  | 'speridlabs'
  | 'huggingface'
  | 'utility';

export interface PortDefinition {
  id: string;
  label: string;
  dataType: PortDataType;
  required: boolean;
  multiple?: boolean;
  maxConnections?: number;
  /** Semantic reference role (one of REFERENCE_ROLES: style, identity,
   *  composition, pose, lighting, subject, background). Advisory metadata only
   *  — never affects port compatibility. Drives UI role badges and handler
   *  intelligence for image reference ports. */
  role?: string;
  /** Advisory reference weight, 0.0-1.0. Absent behaves as 1.0. Displayed as a
   *  filled bar indicator; consumed by reference-bundle packing. */
  weight?: number;
  /** Output ports only: a gate port that carries a value on some runs and is
   *  withheld on others. Nodes wired to a withheld port are skipped
   *  (backend/execution/gating.py). */
  conditional?: boolean;
}

export interface ParamOption {
  label: string;
  value: string | number;
  /** Show this option only when another param's value is in the given list. */
  visibleWhen?: Record<string, (string | number | boolean)[]>;
}

export interface ParamDefinition {
  key: string;
  label: string;
  /** `moodboard` / `character`: the id of a saved asset, chosen in the
   *  Inspector's picker (backend services/agent_params.py). */
  type: 'string' | 'integer' | 'float' | 'boolean' | 'enum' | 'textarea' | 'file' | 'palette' | 'moodboard' | 'character';
  required: boolean;
  default?: unknown;
  /** A different default for some values of one other param, e.g.
   *  { model: { 'claude-opus-5-5': 64000 } }. `default` covers every value not
   *  listed, including the other param's own default (scripts/check-node-contracts.mjs
   *  checks that), so code that writes `default` for a new node stays right.
   *  lib/paramDefaults.ts applies it when that param changes; backend
   *  services/param_defaults.py is the same rule. */
  defaultBy?: Record<string, Record<string, unknown>>;
  options?: ParamOption[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  /** A validated example for a JSON control. Never a saved or sent default. */
  jsonExample?: string;
  condition?: string;
  /** Show this param only when another param's value is in the given list.
   *  e.g. { model: ['gemini-3.1-flash-image', 'gemini-3-pro-image'] } */
  visibleWhen?: Record<string, (string | number | boolean)[]>;
  /** Internal/editor-managed param. Declared so the backend validator accepts
   *  it as a known key (see backend/main.py::_valid_param_keys), but never
   *  rendered as an editable field in the Inspector. Used for complex state
   *  that has a dedicated editor surface — e.g. cinema-scene's `scene` spec,
   *  authored via the Cinema Studio rather than a generic param control. */
  hidden?: boolean;
  /** Stored for compatibility, but unavailable in the current model adapter. */
  disabledReason?: string;
}

export interface ModelNodeDefinition {
  id: string;
  displayName: string;
  /** What the node does, in words people and agents search for. The agent
   *  find_nodes tool matches against it (backend/main.py agent_find_nodes). */
  description?: string;
  category: NodeCategory;
  apiProvider: APIProvider;
  apiEndpoint: string;
  envKeyName: string | string[];
  executionPattern: ExecutionPattern;
  /** Short, user-facing provider limitation shown in both Canvas and Create. */
  capabilityNote?: string;
  inputPorts: PortDefinition[];
  outputPorts: PortDefinition[];
  /** Values a node keeps in its outputs only to show them on the card, with no
   *  handle to wire from. Image Compare keeps its two inputs here to draw the
   *  before/after slider. Saving accepts these handles; edges never do. */
  displayOutputs?: PortDefinition[];
  params: ParamDefinition[];
  /** Dual-route nodes: a fal or Krea copy that also runs on its maker's API
   *  with the person's key. Inspector and Create render sharedParams plus the
   *  group of the route the run takes (lib/directRoute.ts selectRoute, the
   *  backend's services/node_route.py): directParams on the maker key,
   *  falParams on the fal or Krea copy (for a Krea node, its Krea-only
   *  fields) and on the Krea plan. A Krea node keeps its full list in
   *  `params` too; other dual-route nodes leave `params` empty. */
  sharedParams?: ParamDefinition[];
  falParams?: ParamDefinition[];
  directParams?: ParamDefinition[];
  /** Which env key name selects the "direct" route (vs fal or Krea). e.g.
   *  'MESHY_API_KEY' or 'GOOGLE_API_KEY'. A list means any of them, tried in
   *  order (Veo: Vertex, then Gemini API). */
  directKeyName?: string | string[];
  /** A dual-route node's maker-route rules (lib/directRoute.ts directBlock,
   *  backend services/node_route.py direct_block, one rule set on both). A
   *  generated Krea node (scripts/sync-krea-catalog.py DIRECT_ROUTES) names
   *  the backend translation and the maker's model id; a fal node may carry
   *  only the rules. What keeps a run on the copy:
   *  - `blockedBy`: copy-only params the maker can't honor, set or wired;
   *  - `accepts`: the values the maker takes for a param (any other blocks);
   *  - `rejects`: values of a param the maker doesn't take;
   *  - `rejectsWhen`: combinations it doesn't take ("(set)" = set or wired,
   *    "(unset)" = neither);
   *  - `size`: the maker's documented output size limits.
   *  `snap` isn't a rule: a maker that takes a fixed size list gets the
   *  nearest entry on its route (lib/makerSizes.ts). Nor is `startShape`:
   *  a maker that keeps a start image's shape (lib/makerSizes.ts).
   *  A rule never blocks a param's default. `setup: 'fallback'` points setup
   *  at the copy's key when no key is set (BytePlus, which doesn't serve the
   *  United States and needs each model activated, is not the key to suggest
   *  first; lib/providerReadiness.ts). */
  directRoute?: {
    translation?: string; model?: string; blockedBy?: string[]; setup?: 'fallback';
    accepts?: Record<string, DirectAcceptRule>;
    rejects?: Record<string, ReadonlyArray<string | number | boolean>>;
    rejectsWhen?: DirectRejectsWhenRule[];
    size?: DirectSizeLimits;
    snap?: DirectSizeSnap;
    startShape?: DirectStartShape;
  };
  /** A route-table node: one node per model whose routes run on the
   *  maker's API and on each aggregator, in Auto order (RouteSpec,
   *  docs/PROVIDER-ROUTES.md). Its saved `_provider` picks one, or "auto"
   *  (lib/directRoute.ts selectRoute, backend services/node_route.py).
   *  `directParams`, `falParams` and `directRoute` never sit next to it, and
   *  `envKeyName` is the ordered union of its routes' keys. */
  routes?: RouteSpec[];
  docUrl?: string;
  /** A local (utility) node that still calls a provider. `utility` only means
   *  "no top-level key"; this says what the node really needs. Readiness, the
   *  missing-key badge, the run estimate and the agent surfaces all read it
   *  (lib/nodeKeys.ts, backend services/node_readiness.py). */
  providerVia?: ProviderVia;
}

/** Which client runs a route (backend execution/route_clients.py). */
export type RouteHandler = 'bfl' | 'fal' | 'ideogram' | 'replicate-model' | 'openrouter-images' | 'openrouter-videos' | 'krea'
  | 'hf-space';

/** One provider route of a route-table node (ModelNodeDefinition.routes;
 *  backend services/node_route.py RouteSpec has the field notes). */
export interface RouteSpec {
  /** Unique in the node; the saved `_provider` names it. Equals `provider`
   *  unless a node has two routes on one provider. */
  id: string;
  /** Who bills a run on this route. */
  provider: APIProvider;
  /** The model maker's own API: at most one route, and it is routes[0]. */
  maker?: true;
  /** Any of these keys runs it, tried in order. */
  keys: string[];
  /** A keyless route (a maker's free Hugging Face Space): it runs with no
   *  key, and uses the first of these that is set (the person's own quota).
   *  `keys` is then [], and these stay out of `envKeyName`. */
  optionalKeys?: string[];
  /** A keyed route whose run can't start without its key, in the person's
   *  words ("You can run X after you add your Hugging Face token in
   *  Settings."; Idol's in PR #203). Without the key, Run is disabled with this
   *  as its reason, the engine and the router refuse agent and CLI runs with it
   *  before anything is sent. */
  missingKeyLine?: string;
  /** A keyless route whose run, with one of its `optionalKeys` set, can bill
   *  the key owner's own account past a free allowance (Idol: a Hugging Face
   *  PRO, Team or Enterprise account's prepaid credits). Its price stays the
   *  sourced one; the chips say "may cost", and an agent must propose such a
   *  run (lib/directRoute.ts keyBilling, backend node_route.key_billing and
   *  agent_spend.may_bill_nodes). */
  mayBillWithKey?: true;
  /** A Krea route that can bill the signed-in plan: 'optional' when
   *  `_kreaAuth` is 'mcp', 'only' always. */
  plan?: 'optional' | 'only';
  handler: RouteHandler;
  endpoint?: string;
  /** First match wins; `when` uses the rejectsWhen grammar ("(set)" and
   *  "(unset)" count wired ports). */
  endpointWhen?: { when: Record<string, string | number | boolean>; endpoint: string }[];
  /** Fill omitted visible settings so the request uses the same defaults as the price. */
  sendDefaults?: boolean;
  /** Params only this route takes. */
  params?: ParamDefinition[];
  /** A param key -> the provider's field name. */
  rename?: Record<string, string>;
  /** A param key -> {our value: the provider's value}. A value it doesn't
   *  list is one this route doesn't take. */
  valueMap?: Record<string, Record<string, unknown>>;
  rules?: RouteRules;
  /** Which settings this route offers, by param key: `false` (never; the
   *  param leaves the route's list) or `{controller: [values]}` (only while
   *  every controller holds one of them), ANDed with the param's own
   *  `visibleWhen` (routeParamDefinitions merges them). A hidden setting is
   *  never sent; a saved non-default value of it stops the run only when
   *  another route would honor it (rule H, docs/PROVIDER-ROUTES.md). */
  paramVisibleWhen?: Record<string, false | Record<string, (string | number | boolean)[]>>;
  /** Its key under model_pricing.json `routes` (default: id). */
  pricing?: string;
  /** Readiness copy for this route. */
  note?: string;
}

/** The most inputs a route takes on a wired port (`max: 0` refuses any).
 *  With `of`, the entry caps several ports together, its key naming the
 *  group and `label` how messages name it (FLUX 3 Video's ten images in all,
 *  start image, keyframes and end image together). */
export interface RoutePortLimit {
  max: number;
  of?: string[];
  label?: string;
}

/** A route's rules: the directRoute grammar, plus `ports`, the most inputs
 *  the route takes on a wired port (`max: 0` refuses any). Computed specs of
 *  older dual-route nodes (lib/directRoute.ts routesOf) also carry
 *  `requires` and `retires`. */
export interface RouteRules {
  blockedBy?: string[];
  accepts?: Record<string, DirectAcceptRule>;
  rejects?: Record<string, ReadonlyArray<string | number | boolean>>;
  rejectsWhen?: DirectRejectsWhenRule[];
  size?: DirectSizeLimits;
  ports?: Record<string, RoutePortLimit>;
  requires?: string;
  retires?: { on: string; param?: string; values?: readonly string[] };
}

/** The values a maker takes for one param (directRoute.accepts); any other
 * saved or default value keeps the run on the copy. */
export interface DirectAcceptRule {
  values?: readonly (string | number | boolean)[];
  min?: number;
  max?: number;
  integer?: boolean;
}

/** A combination of param values the maker doesn't take
 * (directRoute.rejectsWhen): it blocks when every `match` entry holds, where
 * "(set)" means saved non-empty or wired into its port and "(unset)" means
 * neither. `label` says what it
 * is in readiness ("1080p at 10 seconds"). */
export interface DirectRejectsWhenRule {
  match: Readonly<Record<string, string | number | boolean>>;
  label: string;
}

/** A maker that takes a fixed size list on its direct route (backend
 *  services/maker_sizes.py SNAPS, copied here by scripts/sync-krea-catalog.py).
 *  `kind` 'size': the choices are exact pixel sizes (Ideogram 3, Runway Gen-4
 *  Image); 'shape': aspect ratios, and the maker picks the pixels (Ideogram
 *  2a). `sep` is how the maker spells a choice ("1312x736", "1360:768"), and
 *  `field` the request field it goes in. */
export interface DirectSizeSnap {
  widthParam: string;
  heightParam: string;
  maker: string;
  field: string;
  kind: 'size' | 'shape';
  sep: string;
  choices: string[];
}

/** A maker that doesn't use the aspect ratio on a start-image run, and makes
 *  the video in the start image's shape (Seedance 2.5 on BytePlus; backend
 *  services/maker_sizes.py START_SHAPES, copied here by
 *  scripts/sync-krea-catalog.py). */
export interface DirectStartShape {
  maker: string;
  model: string;
  ratioParam: string;
  imageParam: string;
}

/** A maker's documented output size rules for its direct route
 *  (backend services/node_route.py _size_block). `widthParam`/`heightParam`
 *  name an explicit size (a Krea copy's width/height); `param` names a size
 *  choice whose `unsupported` values, or a `{width, height}` outside the
 *  limits, keep the run on the copy. */
export interface DirectSizeLimits {
  minPixels?: number;
  maxPixels?: number;
  maxAspect?: number;
  widthParam?: string;
  heightParam?: string;
  param?: string;
  unsupported?: string[];
}

/** How a utility node reaches a provider.
 *  - `model`: it runs another node's handler, picked by the value at `path`
 *    (cinema-scene's scene.base.model). Keys come from that model's own
 *    definition. `models` is the allowlist, `default` what an empty value
 *    runs, `fallbackFor` the values that also run the default. The backend
 *    handler's own constants stay the security boundary; a parity test pins
 *    this list to them.
 *  - `param`: one param picks local or provider work. Only the values in
 *    `freeWhen` run locally; any other value (including an empty or unknown
 *    one) needs one of `anyKey`. `byValue` gives a value its own keys and
 *    provider (QC Jev mode: TYPESAFE_API_KEY). A paid value has a list price
 *    only when the node's price entry has a row for it (lib/pricing.ts). */
export type ProviderVia =
  | { kind: 'model'; path: string[]; models: string[]; default: string; fallbackFor: string[] }
  | { kind: 'param'; param: string; freeWhen: string[]; anyKey: string[]; provider: string;
      byValue?: Record<string, { anyKey: string[]; provider: string }> };

/** A single shot within a cinema-scene storyboard. Each shot carries its own
 *  prompt and (optionally) overrides the shared palette/look, and produces one
 *  dynamic Image output port keyed off its id. */
export interface CinemaShot {
  id: string;
  prompt: string;
  /** Per-shot composition refs (optional), layered on top of the shared character refs. */
  refImageUrls?: string[];
  /** Lets one shot deviate from the shared palette/look without breaking the rest. */
  overrides?: { palette?: Partial<CinemaSceneSpec['palette']>; look?: Partial<CinemaSceneSpec['look']> };
  /** `error` is the text agents read. The error* fields are how the Cinema
   *  panel reads a failure, as a node card reads its run error: the
   *  classifier's category and line, the handler's person line, and the full
   *  raw text for Details when `error` was cut. */
  output?: { imageUrl?: string; status: 'idle' | 'running' | 'done' | 'error'; error?: string; hash?: string;
    errorCategory?: string; errorFriendly?: string; errorPerson?: string; errorProviderText?: boolean;
    /** The provider the shot's base model called: the general line (design) names it. */
    errorProvider?: string; errorRaw?: string };
  /** Candidate variations of this shot (one base-model run per distinct seed).
   *  The canonical image (output.imageUrl, the dynamic port, Send-to-motion) is
   *  the `selectedVariation`. Persists on the scene spec so save/load keeps them. */
  variations?: { url: string; seed: number }[];
  selectedVariation?: number;
}

/** The editor-managed spec stored on `cinema-scene` node's `data.params.scene`
 *  — exactly how `remotion-node` stores `data.params.manifest`. Shared
 *  character/palette/look across many shots; each shot has its own prompt. */
export interface CinemaSceneSpec {
  version: 1;
  /** e.g. 'seedream-4-5' | 'nano-banana' | 'flux-kontext'. */
  base: { model: string; params?: Record<string, unknown> };
  /** Shared character identity via reference-edit. */
  character?: { refImageUrls: string[]; strength: number; sheetUrl?: string };
  palette?: { swatches: string[]; sourceImageUrl?: string; strength: number; method: 'lab-transfer' | 'reinhard' | 'histogram' };
  look?: {
    /** 'kodak-portra' | 'fuji-400h' | 'cinestill-800t' | 'bw-tri-x' | 'teal-orange' | 'custom'. */
    preset?: string;
    /** Sliders are 'custom'-mode only. A named preset omits them so they can't
     *  clobber the preset's grade in the backend (which lets explicit floats
     *  override a preset). Optional for that reason. */
    grain?: number; halation?: number; vignette?: number;
    contrast?: number; saturation?: number; temperature?: number;
    /** Optional .cube LUT id. */
    lutId?: string;
  };
  /** '16:9' | '2.39:1' | '4:5' | '1:1' | '9:16'. */
  aspectRatio: string;
  shots: CinemaShot[];
}

/** A persistent, reusable identity asset that flows through the graph on a
 *  Character-typed port. The frozenTraitString is re-emitted VERBATIM into
 *  prompts — paraphrase breaks identity (Seedance finding). */
export interface Character {
  id: string;
  name: string;
  version: number;
  subjectType: 'human' | 'non-human' | 'stylized';
  referenceViews: string[];        // the multi-view bundle (required, >=3); /api/outputs or /api/uploads URLs
  frozenTraitString: string;       // re-emitted VERBATIM into prompts — paraphrase breaks identity (Seedance finding)
  seed: number;                    // fixed seed for repeatability (Pheme "seed 84" pattern)
  consistencyStrength: number;     // retained metadata; current reference adapters expose no adherence control
  thumbnail: string;               // auto-picked from referenceViews
  projectId?: string;              // project-scoped; absent = global
  createdAt: string;
  updatedAt: string;
}

/** Lightweight bundle passed on a Character port between nodes.
 *
 *  The identity fields (characterId..consistencyStrength) come VERBATIM from the
 *  stored Character. The optional override* fields are the PER-USE override
 *  layer read from the `character` node's own params (override_prompt /
 *  override_refs / strength_override) — pose/expression/wardrobe/framing
 *  direction layered on top of the stored asset. They are applied by the
 *  consumer (cinema-scene / edit nodes) via expand_character, not by the
 *  character node itself. Absent/empty = no override for that field. */
export interface CharacterBundle {
  characterId: string;
  name: string;
  referenceViews: string[];
  frozenTraitString: string;
  seed: number;
  consistencyStrength: number;
  /** Per-use prompt direction folded in AFTER the base prompt (empty = none). */
  overridePrompt?: string;
  /** Per-use extra reference images, appended after referenceViews (empty = none). */
  overrideRefs?: string[];
  /** Retained per-use strength metadata; current reference adapters do not apply it.
   *  null/absent = inherit the stored metadata. */
  strengthOverride?: number | null;
}

/** Typed bundle emitted by the camera-rig utility node on its CameraRig port.
 *  Cinema translates these inspectable values into labeled prompt guidance;
 *  they are not native model camera controls. */
export interface CameraRigBundle {
  height: number;          // camera height in meters
  pitch: number;           // degrees, -90 (straight down) to 90 (straight up)
  yaw: number;             // degrees, 0 to 360 around the subject
  roll: number;            // degrees, -45 to 45 (Dutch angle)
  focalLength: number;     // mm, 10 to 200
  subjectDistance: number; // meters, 0.5 to 50
  focusDistance: number;   // meters, 0.5 to 100
  subjectScreenX: number;  // 0 to 1 (normalized subject position in frame)
  subjectScreenY: number;  // 0 to 1 (normalized subject position in frame)
}

/** Typed bundle emitted by the reference-set utility node on its ReferenceSet
 *  port. Each item pairs an image URL with the semantic role of the port it
 *  was connected to and that port's weight. Items are sorted by weight
 *  (descending) so downstream handlers can read precedence directly. */
export interface ReferenceSetBundle {
  items: Array<{
    url: string;    // image URL or local path
    role: string;   // one of the 7 standard roles (see referenceRoles.ts)
    weight: number; // 0.0-1.0
  }>;
}

/** A locally materialized World Labs environment.
 *
 * The World port deliberately stays structured: the splat, navigation link,
 * panorama, collider, scale, and coordinate convention describe one spatial
 * result and must not drift apart as separate graph values. Provider URLs are
 * materialized by the backend before this value reaches the canvas. */
export interface WorldValue {
  schemaVersion: 1;
  provider: 'worldlabs';
  worldId: string;
  model: string;
  displayName: string;
  marbleUrl?: string;
  promptType: 'text' | 'image' | 'multi-image' | 'video' | string;
  assets: {
    splats: Record<string, string | undefined> & {
      '100k'?: string;
      '150k'?: string;
      '500k'?: string;
      full_res?: string;
    };
    panorama?: string;
    colliderMesh?: string;
    thumbnail?: string;
  };
  semantics: {
    metricScaleFactor?: number;
    groundPlaneOffset?: number;
    coordinateFrame: 'marble_raw_opencv' | string;
  };
  caption?: string;
  cost?: Record<string, unknown> | number;
}

/** One card of an image on the board canvas (backend services/moodboard_layout.py).
 *  Coordinates are absolute board pixels; `w * h` is `weight * 129600` (a
 *  480x270 card is full weight). The server writes `w`/`h`, `placedBy` and
 *  `placedAt`. */
export interface MoodboardPlacement {
  id: string;
  /** The frame (look) it is in; null when it is in none. */
  frameId: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  /** This card's weight (per frame). The image's `weight` is still the one that steers. */
  weight: number;
  placedBy: 'person' | 'agent' | 'analyze';
  placedAt: string;
}

export interface MoodboardImage {
  id: string;
  url: string;
  weight: number;
  /** Steers: the analysis and the brief read it. */
  notes: string;
  /** The person's own label ("PAINTERLY (liked)"). Never sent anywhere: not
   * the analysis, the brief, a generator or the node's outputs. */
  privateNote?: string;
  /** The Set aside switch: still read for its colours, never steers. The
   *  Studio also shows weight 0 as set aside (`isSetAside`). */
  excluded: boolean;
  /** Where its cards sit. Every board read by id has them (an old board is
   *  laid out on read); lists may not. A PUT keeps the saved ones for images
   *  already on the board, whatever it sends. */
  placements?: MoodboardPlacement[];
}

/** A look the person (or an agent, or Analyze) drew on the board. */
export interface MoodboardFrame {
  id: string;
  name: string;
  kind: 'look' | 'unsorted';
  x: number;
  y: number;
  w: number;
  h: number;
  createdBy?: string;
  namedBy: 'person' | 'agent' | 'analyze';
  createdAt?: string;
}

export interface MoodboardAnalysis {
  version: number;
  sourceHash: string;
  mode: 'look' | 'world' | 'subject';
  modeIntent: string;
  strength: number;
  summary: string;
  tasteProfile: string;
  styleBrief: string;
  negativePrompt: string;
  keywords: string[];
  avoids: string[];
  /** Dominant colours, ranked by image weight × share of pixels. */
  palette: string[];
  /** Small saturated colours kept apart from the palette (analysis version 2 on). */
  accents?: string[];
  colors?: MoodboardColor[];
  lighting: string;
  composition: string;
  materials: string[];
  textures: string[];
  motifs: string[];
  subjectBias: string[];
  representativeImages: string[];
  providerHints: Record<string, unknown>;
  /** Each analyzed image. `number` (version 4 on) is its place among all
   *  the board's images, set-aside ones included. From version 5 set-aside
   *  (excluded) images are listed too, with `setAside` and their colours;
   *  they never steer. */
  images: Array<MoodboardAnalysisImage & Record<string, unknown>>;
  warnings: string[];
  /** Set on read, never saved by the analyzer: why this saved analysis is
   *  out of date (one made before alpha counted, on a board with transparent
   *  images). */
  outdated?: string;
}

/** One image a board colour comes from (analysis version 4 on). */
export interface MoodboardColorSource {
  /** The image's number on the board, 1-based, counting every image in board order. */
  number: number;
  id: string;
  /** This colour's share of that image's pixels. */
  share: number;
  /** The image's part of the board weight × `share`: what it adds to the board share. */
  contribution: number;
}

export interface MoodboardColor {
  hex: string;
  /** The part of the weighted board this colour covers. */
  share: number;
  role: 'dominant' | 'accent';
  /** How many images it comes from. */
  images: number;
  /** The images it comes from, largest contribution first. Missing before version 4. */
  sources?: MoodboardColorSource[];
}

export interface MoodboardAnalysisImage {
  number?: number;
  id: string;
  url: string;
  weight: number;
  /** `outside`: an image link from outside Nebula on a board saved before
   *  board images were checked (contract 07 §1.19), never fetched. */
  status: 'analyzed' | 'unresolved' | 'error' | 'outside';
  /** Set aside (version 5 on): measured, never steers. Absent otherwise. */
  setAside?: boolean;
  colors?: Array<{ hex: string; share: number; accent: boolean }>;
}

/** Hex colours the person pinned: ones that must appear, ones kept out. */
export interface MoodboardPinnedColors {
  include: string[];
  exclude: string[];
}

/** What generators get from a board (backend services/moodboard_brief.compose).
 *  The API computes it on every read; it is never saved or sent back. */
export interface MoodboardBrief {
  /** The hand-written override when there is one, else the generated brief. */
  styleBrief: string;
  generatedStyleBrief: string;
  /** Defects plus the Avoid list, for a model's negative-prompt field. */
  negativePrompt: string;
  avoid: string[];
  /** The sentence instruction-following models get (GPT Image, Nano Banana, Krea 2). */
  avoidPrompt: string;
  direction: string;
  pinnedColors: MoodboardPinnedColors;
  palette: string[];
  accents: string[];
  override: { active: boolean; stale: boolean };
  needsAnalysis: boolean;
  /** Gap 18, from a backend that checks the words against the measured
   *  colours (absent on an older one). Colours generators don't get, each
   *  with why; colours that still go but may clash; the person's Keep
   *  anyway; pinned colours that clash (they always go); whole-palette
   *  findings (hex null). */
  leftOut?: MoodboardClash[];
  mayClash?: MoodboardClash[];
  kept?: MoodboardClash[];
  pinnedClashes?: MoodboardClash[];
  paletteClashes?: MoodboardClash[];
  clashMode?: MoodboardClashMode;
  /** Whether the board's notes went to generators (off unless opted in). */
  notesSent?: boolean;
  /** Set on read when the saved analysis's colours are out of date
   *  (MoodboardAnalysis.outdated): this brief is built from them, and the
   *  next run analyzes the board again and sends an updated one. */
  outdated?: string;
}

/** What a board does when its words clash with a measured colour. */
export type MoodboardClashMode = 'leave-out' | 'flag' | 'no-measured' | 'keep-all';

/** One colour the brief left out or flagged (backend moodboard_brief.compose). */
export interface MoodboardClash {
  /** null: a finding about the whole palette, such as a cast. */
  hex: string | null;
  role: 'palette' | 'accent' | 'pinned';
  share?: number | null;
  /** 'off': left out because the board sends no measured colours. */
  level: 'conflict' | 'warning' | 'off';
  /** The first reason, in plain words ("Avoid: red flowers"). */
  reason: string;
  reasons: string[];
  /** Left out by the check, by the person's choice, or by the clash mode. */
  why: 'check' | 'choice' | 'mode';
  /** Which checks found it ("words" today; a second check adds its name). */
  foundBy: string[];
}

export interface Moodboard {
  id: string;
  name: string;
  version: number;
  images: MoodboardImage[];
  notes: string;
  mode: 'look' | 'world' | 'subject';
  strength: number;
  analysis: MoodboardAnalysis | null;
  /** The person's direction, kept on the board so analyzing again keeps it. */
  direction?: string;
  avoid?: string[];
  pinnedColors?: MoodboardPinnedColors;
  /** A hand-written brief that replaces the generated one. The server stamps
   *  the basis and who wrote it (`by`, from the person gate); clients send
   *  only the text. Only the person may replace, remove or Keep text the
   *  person wrote (a missing `by` counts as the person's). */
  briefOverride?: { text: string; basis?: string; updatedAt?: string; by?: 'person' | 'agent' } | null;
  brief?: MoodboardBrief;
  /** Gap 18 (absent on an older backend). `colorChoices` holds the person's
   *  Keep anyway and Leave out; `sendNotes` is off unless the person turns it
   *  on; `colorCheck` is the server's, never sent back. */
  clashMode?: MoodboardClashMode;
  colorChoices?: { keep: string[]; leaveOut: string[] };
  sendNotes?: boolean;
  colorCheck?: unknown;
  /** The board's layout. Written only by board edits and by the server
   *  placing new images, never sent back on a save (the backend refuses it). */
  layoutVersion?: number;
  frames?: MoodboardFrame[];
  suggestions?: Array<Record<string, unknown>>;
  readings?: Record<string, Record<string, unknown>>;
  /** The id of the image the board opens on (lib/moodboardCover); null or
   *  absent: it opens on #1. A pick, not a reorder: no image changes number,
   *  and nothing that generates reads it. Set with the `cover` op. */
  coverImageId?: string | null;
  /** The server's: the cover image's url, else #1's. */
  thumbnail: string;
  /** The server's, on read only: ids of images that are links to another
   *  site (a board saved before images were checked). Never loaded: the app
   *  draws board images through lib/storedImage.ts. */
  outsideImages?: string[];
  projectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PortValue {
  type: PortDataType;
  value: string | string[] | { url: string; mimeType: string } | WorldValue
    | CameraPose | CameraPath | SpatialContext | DepthMap | DepthSequence
    | PointCloud | SensorRig | SensorStream | SpatialSessionMetadata | WorldValueV2
    | Record<string, unknown> | ArrayBuffer | null;
}

export interface PaperRunInput {
  nodeId: string;
  sourceId: string;
  snapshot: PaperSourceSnapshot;
}

/** Attribution of the visible output, independent of mutable source previews. */
export interface PaperOutputFreshness {
  runId?: string;
  recipeRevision?: string;
  paperInputs: PaperRunInput[];
  outOfDateReasons: string[];
}

/** A repeated invocation's display attribution. Canonical port values stay scalar. */
export interface VariantScope {
  index: number;
  label: string;
  lineage: Array<{
    source_node_id: string;
    source_label: string;
    index: number;
    item_label: string;
  }>;
}

export interface NodeData {
  [key: string]: unknown;
  label: string;
  definitionId: string;
  params: Record<string, unknown>;
  state: NodeState;
  progress?: number;
  /** UI-only: when this node's current run started (ms since epoch). */
  runStartedAt?: number;
  outputs: Record<string, PortValue>;
  /** UI-only cumulative previews; excluded from recipe and graph-file data. */
  batchOutputs?: Array<Record<string, PortValue>>;
  batchVariants?: VariantScope[];
  batchRunId?: string;
  /** What the last run said beside its outputs (the executed event's
   *  notes), kept with the results like `outputs`, never part of the recipe; e.g. "Ideogram made 1312x736, the closest it could get
   *  to your 1000x560." */
  runNotes?: string[];
  outputFreshness?: PaperOutputFreshness;
  error?: string;
  /** Friendly classification of `error` (see backend error_classifier). `error`
   *  still holds the raw provider string for the expandable debug details. */
  errorCategory?: string;
  errorFriendly?: string;
  /** The person's line for a run error (design: "the canvas shows the written
   *  line"): the handler wrote it, with no ids or record names. `error` keeps
   *  the specific text for agents; the card never shows it beside this line
   *  (lib/nodeErrorCopy.ts). */
  errorPerson?: string;
  /** That line was written for a provider's answer (design: "Raw provider text
   *  stays behind Details in every case."): the card keeps `error`, the
   *  provider's words, behind Details. */
  errorProviderText?: boolean;
  /** The provider the run called, from the route the backend took (the
   *  ErrorEvent's `provider`): the card's general line says "Details shows
   *  what {Provider} said." Never read from `error`'s text. */
  errorProvider?: string;
  /** Nebula refused the run before it started (the pre-call check): the
   *  card's heading is "Nebula couldn’t start the run." (design, PR #203),
   *  the Agent log's. Card-only (node_errors.card), like errorPerson. */
  errorNotStarted?: boolean;
  /** The error is a missing-key one (ErrorEvent `missing_credential`, a pre-call check's
   *  `missing_key`; node_errors.card): the card draws it neutral. */
  errorMissingKey?: boolean;
  /** UI-only: why the latest run skipped this node, e.g. "Jev Decide failed
   *  (answered no, 0.12)", and the gate node that caused it. */
  skipReason?: string;
  skipGateNodeId?: string;
  /** An agent's placeholder: the backend's flag with its owner, while the
   *  agent sets the node up. Runs skip it; only the backend changes it
   *  (lib/pendingNodes.ts). */
  pending?: import('../lib/pendingNodes').PendingFlag;
  /** UI-only: output ports the latest run withheld (port -> reason). Wires
   *  from them draw as inactive. */
  withheldPorts?: Record<string, string>;
  keyStatus?: 'ok' | 'missing';
  streamingText?: string;
  streamingPartials?: { index: number; src: string }[];
  /** Latest partial SVG markup during a Quiver Arrow stream. Replaced
   *  by the final SVG once the `content` event lands. Stored as raw
   *  markup; ModelNode renders inline via a data URI so no disk write
   *  is needed for the progressive preview. */
  streamingSvg?: { index: number; svg: string; isFinal: boolean };
  /** Marks Edit nodes that were auto-spawned this session. Used by
   *  graphStore.removeEmptyEditNode (Task 10) to auto-remove no-op
   *  Edit nodes when the editor is exited without making real edits. */
  spawnedThisSession?: boolean;
  _createOrigin?: CreateOriginTag;
}

export interface CreateOriginTag {
  sessionId: string;
  genId: string;
  ts: number;
  prompt: string;
}

export interface GenerationRequest {
  definitionId: string;
  /** The next variation's random seed, held only while composing. */
  autoSeed?: number;
  prompt: string;
  params: Record<string, unknown>;
  refPaths: string[];
  quantity: number;
  sessionId: string;
  genId: string;
  layoutOrigin: { x: number; y: number };
}

export interface DynamicPortDefinition {
  id: string;
  label: string;
  dataType: PortDataType;
  required: boolean;
  multiple?: boolean;
  maxConnections?: number;
  /** Semantic reference role — advisory metadata, same contract as
   *  PortDefinition.role. */
  role?: string;
  /** Advisory reference weight, 0.0-1.0. Absent behaves as 1.0. */
  weight?: number;
}

export interface DynamicParamDefinition {
  key: string;
  label: string;
  type: 'string' | 'integer' | 'float' | 'boolean' | 'enum' | 'textarea' | 'file';
  required: boolean;
  default?: unknown;
  options?: Array<{ label: string; value: string | number }>;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}

export interface DynamicNodeData extends NodeData {
  [key: string]: unknown;
  isDynamic: true;
  providerType: 'openrouter' | 'replicate' | 'fal' | 'nous';
  modelId?: string;
  dynamicInputPorts: DynamicPortDefinition[];
  dynamicOutputPorts: DynamicPortDefinition[];
  dynamicParams: DynamicParamDefinition[];
  /** Provider-specific metadata (e.g. Replicate version_id, FAL endpoint_id) */
  providerMeta: Record<string, unknown>;
}

export type CanvasMode =
  | 'idle'
  | 'panning'
  | 'node-dragging'
  | 'port-connecting'
  | 'rubber-band-select'
  | 'node-resizing'
  | 'context-menu';
