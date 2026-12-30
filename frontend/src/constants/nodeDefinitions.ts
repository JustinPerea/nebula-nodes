import type { ModelNodeDefinition, ParamDefinition, ProviderVia } from '../types';

// The Video QC nodes run locally in heuristic and opencv mode. Vision LLM mode
// calls the first vision model with a key set (backend services/vision_llm.py
// VISION_PROVIDERS) and has no list price; Jev mode asks TypeSafe Jev one typed
// question per check (backend services/qc_jev.py), priced per request.
const QC_PROVIDER_VIA: ProviderVia = {
  kind: 'param', param: 'mode', freeWhen: ['heuristic', 'opencv'],
  anyKey: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GOOGLE_API_KEY'], provider: 'vision',
  byValue: { jev: { anyKey: ['TYPESAFE_API_KEY'], provider: 'typesafe' } },
};
const QC_JEV_PARAMS: ParamDefinition[] = [
  { key: 'model', label: 'Jev model', type: 'enum', required: false, default: 'jev-1.14.0', options: [
    { label: 'Jev 1.14.0 · pinned', value: 'jev-1.14.0' },
    { label: 'Jev 1.13.0 · pinned', value: 'jev-1.13.0' },
    { label: 'jev-latest · updates itself, so check thresholds again', value: 'jev-latest' },
    { label: 'jev-preview · updates itself', value: 'jev-preview' },
  ], visibleWhen: { mode: ['jev'] } },
  { key: 'min_confidence', label: 'Jev minimum confidence', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05, visibleWhen: { mode: ['jev'] } },
];

export const NODE_DEFINITIONS: Record<string, ModelNodeDefinition> = {
  'paper-source': {
    id: 'paper-source',
    displayName: 'Paper source',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [{ id: 'image', label: 'Image', dataType: 'Image', required: false }],
    params: [],
  },
  'gpt-image-1-generate': {
    id: 'gpt-image-1-generate',
    displayName: 'GPT Image 1',
    category: 'image-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/images/generations',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'gpt-image-2.5-flare',
        options: [
          { label: 'GPT Image 1 · shuts down October 23, 2026', value: 'gpt-image-1' },
          { label: 'GPT Image 1.5 · shuts down December 1, 2026', value: 'gpt-image-1.5' },
          { label: 'GPT Image 1 Mini · shuts down December 1, 2026', value: 'gpt-image-1-mini' },
          { label: 'GPT Image 2.5 Flare · fastest', value: 'gpt-image-2.5-flare' },
          { label: 'GPT Image 2.5 Sunburst · most precise edits', value: 'gpt-image-2.5-sunburst' },
        ],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Extra high', value: 'xhigh', visibleWhen: { model: ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'] } },
          { label: 'Max', value: 'max', visibleWhen: { model: ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'] } },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Transparent', value: 'transparent' },
          { label: 'Opaque', value: 'opaque' },
        ],
      },
    ],
  },

  'claude-chat': {
    id: 'claude-chat',
    displayName: 'Claude',
    category: 'text-gen',
    apiProvider: 'anthropic',
    apiEndpoint: '/v1/messages',
    envKeyName: 'ANTHROPIC_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'messages', label: 'Messages', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'claude-opus-5-5',
        options: [
          { label: 'Claude Fable 5.1 · flagship', value: 'claude-fable-5-1' },
          { label: 'Claude Opus 5.5', value: 'claude-opus-5-5' },
          { label: 'Claude Sonnet 5.5', value: 'claude-sonnet-5-5' },
          { label: 'Claude Haiku 5.5', value: 'claude-haiku-5-5' },
          { label: 'Claude Fable 5', value: 'claude-fable-5' },
          { label: 'Claude Opus 4.8', value: 'claude-opus-4-8' },
          { label: 'Claude Sonnet 4.6', value: 'claude-sonnet-4-6' },
          { label: 'Claude Haiku 4.5', value: 'claude-haiku-4-5-20251001' },
          { label: 'Claude Opus 4.7 · legacy', value: 'claude-opus-4-7' },
          { label: 'Claude Opus 4.6 · legacy', value: 'claude-opus-4-6' },
        ],
      },
      {
        key: 'max_tokens',
        label: 'Max Tokens',
        type: 'integer',
        required: true,
        // Claude 5.x always think, and Opus 4.6-4.8 / Sonnet 4.6 think adaptively
        // when Extended Thinking is on; thinking counts toward max_tokens. Anthropic
        // says to start around 64K at high effort and above; 128K is every listed
        // model's synchronous output cap except Haiku 4.5 (64K). `default` is the
        // default model's (Opus 5.5); Fable 5 and Haiku 4.5 keep 4096.
        default: 64000,
        defaultBy: { model: { 'claude-fable-5': 4096, 'claude-haiku-4-5-20251001': 4096 } },
        min: 1,
        max: 128000,
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 1,
        min: 0,
        max: 1,
        step: 0.1,
        // Claude 5.5-generation models, Fable 5.1, Fable 5 and Opus 4.7/4.8 reject non-default sampling params.
        // Opus 4.6 / Sonnet 4.6 still take them (temperature is forced to 1 while thinking is on).
        visibleWhen: { model: ['claude-sonnet-4-6', 'claude-haiku-4-5-20251001', 'claude-opus-4-6'] },
      },
      {
        key: 'system',
        label: 'System prompt',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: 'System instructions…',
      },
      {
        key: 'top_p',
        label: 'Top P',
        type: 'float',
        required: false,
        min: 0,
        max: 1,
        step: 0.05,
        placeholder: 'Default',
        visibleWhen: { model: ['claude-sonnet-4-6', 'claude-haiku-4-5-20251001', 'claude-opus-4-6'] },
      },
      {
        key: 'stop_sequences',
        label: 'Stop sequences',
        type: 'string',
        required: false,
        placeholder: 'Comma-separated',
      },
      {
        key: 'extended_thinking',
        label: 'Extended thinking',
        type: 'boolean',
        required: false,
        default: false,
        // Fable/Mythos 5 use always-on adaptive thinking — no extended-thinking param.
        // On Opus 4.6-4.8 and Sonnet 4.6 (thinking off by default) this turns on
        // thinking: {type: 'adaptive'} with no budget; Effort sets the depth.
        // Only Haiku 4.5 still sends a budget_tokens budget.
        visibleWhen: { model: ['claude-opus-4-8', 'claude-sonnet-4-6', 'claude-haiku-4-5-20251001', 'claude-opus-4-7', 'claude-opus-4-6'] },
      },
      {
        key: 'thinkingBudget',
        label: 'Thinking budget',
        type: 'integer',
        required: false,
        default: 10000,
        placeholder: 'Default (min 1024)',
        min: 1024,
        max: 200000,
        condition: 'extended_thinking',
        // Opus 4.7 and later return HTTP 400 for a manual budget_tokens; on the
        // 4.6 models it is deprecated, so they use adaptive thinking + Effort.
        visibleWhen: { model: ['claude-haiku-4-5-20251001'] },
      },
      {
        key: 'effort',
        label: 'Effort',
        type: 'enum',
        required: false,
        default: 'medium',
        // Sent as output_config.effort, with no thinking budget. Default leaves
        // each model at its own default effort (medium on Opus 5.5 and Haiku 5.5,
        // high on the others). Opus 4.6 / Sonnet 4.6 have no X-High.
        visibleWhen: { model: ['claude-fable-5-1', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-4-8', 'claude-sonnet-4-6', 'claude-opus-4-7', 'claude-opus-4-6'] },
        options: [
          { label: 'Default', value: '' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Extra high', value: 'xhigh', visibleWhen: { model: ['claude-fable-5-1', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-4-8', 'claude-opus-4-7'] } },
          { label: 'Max', value: 'max' },
        ],
      },
      {
        key: 'prompt_caching',
        label: 'Prompt caching',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'runway-video': {
    id: 'runway-video',
    displayName: 'Runway Video',
    category: 'video-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/image_to_video',
    envKeyName: 'RUNWAY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
      { id: 'image', label: 'Image', dataType: 'Image', required: false, role: 'style' },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'gen4.5',
        options: [
          { label: 'Gen-4.5', value: 'gen4.5' },
          { label: 'Seedance 2.0', value: 'seedance2' },
          { label: 'Seedance 2.0 Fast', value: 'seedance2_fast' },
          { label: 'HappyHorse 1.0', value: 'happyhorse_1_0' },
          { label: 'Gen-4 Turbo', value: 'gen4_turbo' },
          { label: 'Veo 3.1', value: 'veo3.1' },
          { label: 'Veo 3.1 Fast', value: 'veo3.1_fast' },
          { label: 'Seedance 2.0 Mini', value: 'seedance2_mini' },
          { label: 'Seedance 2.5', value: 'seedance2_5' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 5,
        options: [
          { label: '2 s', value: 2, visibleWhen: { model: ['gen4.5', 'gen4_turbo'] } },
          { label: '3 s', value: 3, visibleWhen: { model: ['gen4.5', 'happyhorse_1_0', 'gen4_turbo'] } },
          { label: '4 s', value: 4 },
          { label: '5 s', value: 5, visibleWhen: { model: ['gen4.5', 'seedance2', 'seedance2_fast', 'happyhorse_1_0', 'gen4_turbo', 'seedance2_mini', 'seedance2_5'] } },
          { label: '6 s', value: 6 },
          { label: '7 s', value: 7, visibleWhen: { model: ['gen4.5', 'seedance2', 'seedance2_fast', 'happyhorse_1_0', 'gen4_turbo', 'seedance2_mini', 'seedance2_5'] } },
          { label: '8 s', value: 8 },
          { label: '9 s', value: 9, visibleWhen: { model: ['gen4.5', 'seedance2', 'seedance2_fast', 'happyhorse_1_0', 'gen4_turbo', 'seedance2_mini', 'seedance2_5'] } },
          { label: '10 s', value: 10, visibleWhen: { model: ['gen4.5', 'seedance2', 'seedance2_fast', 'happyhorse_1_0', 'gen4_turbo', 'seedance2_mini', 'seedance2_5'] } },
          { label: '11 s', value: 11, visibleWhen: { model: ['seedance2', 'seedance2_fast', 'happyhorse_1_0', 'seedance2_mini', 'seedance2_5'] } },
          { label: '12 s', value: 12, visibleWhen: { model: ['seedance2', 'seedance2_fast', 'happyhorse_1_0', 'seedance2_mini', 'seedance2_5'] } },
          { label: '13 s', value: 13, visibleWhen: { model: ['seedance2', 'seedance2_fast', 'happyhorse_1_0', 'seedance2_mini', 'seedance2_5'] } },
          { label: '14 s', value: 14, visibleWhen: { model: ['seedance2', 'seedance2_fast', 'happyhorse_1_0', 'seedance2_mini', 'seedance2_5'] } },
          { label: '15 s', value: 15, visibleWhen: { model: ['seedance2', 'seedance2_fast', 'happyhorse_1_0', 'seedance2_mini', 'seedance2_5'] } },
          { label: '16 s', value: 16, visibleWhen: { model: ['seedance2_5'] } },
          { label: '17 s', value: 17, visibleWhen: { model: ['seedance2_5'] } },
          { label: '18 s', value: 18, visibleWhen: { model: ['seedance2_5'] } },
          { label: '19 s', value: 19, visibleWhen: { model: ['seedance2_5'] } },
          { label: '20 s', value: 20, visibleWhen: { model: ['seedance2_5'] } },
          { label: '21 s', value: 21, visibleWhen: { model: ['seedance2_5'] } },
          { label: '22 s', value: 22, visibleWhen: { model: ['seedance2_5'] } },
          { label: '23 s', value: 23, visibleWhen: { model: ['seedance2_5'] } },
          { label: '24 s', value: 24, visibleWhen: { model: ['seedance2_5'] } },
          { label: '25 s', value: 25, visibleWhen: { model: ['seedance2_5'] } },
          { label: '26 s', value: 26, visibleWhen: { model: ['seedance2_5'] } },
          { label: '27 s', value: 27, visibleWhen: { model: ['seedance2_5'] } },
          { label: '28 s', value: 28, visibleWhen: { model: ['seedance2_5'] } },
          { label: '29 s', value: 29, visibleWhen: { model: ['seedance2_5'] } },
          { label: '30 s', value: 30, visibleWhen: { model: ['seedance2_5'] } },
          { label: 'Auto', value: 'auto', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
        ],
      },
      {
        key: 'ratio',
        label: 'Ratio',
        type: 'enum',
        required: false,
        default: '1280:720',
        options: [
          { label: '1280 × 720 (16:9)', value: '1280:720' },
          { label: '720 × 1280 (9:16)', value: '720:1280' },
          { label: '1104 × 832 (4:3)', value: '1104:832', visibleWhen: { model: ['gen4.5', 'gen4_turbo'] } },
          { label: '832 × 1104 (3:4)', value: '832:1104', visibleWhen: { model: ['gen4.5', 'gen4_turbo'] } },
          { label: '960 × 960 (1:1)', value: '960:960', visibleWhen: { model: ['gen4.5', 'seedance2', 'seedance2_fast', 'happyhorse_1_0', 'gen4_turbo', 'seedance2_mini', 'seedance2_5'] } },
          { label: '1584 × 672 (21:9)', value: '1584:672', visibleWhen: { model: ['gen4.5', 'gen4_turbo'] } },
          { label: '1080 × 1920 (9:16)', value: '1080:1920', visibleWhen: { model: ['seedance2', 'happyhorse_1_0', 'veo3.1', 'veo3.1_fast', 'seedance2_5'] } },
          { label: '1920 × 1080 (16:9)', value: '1920:1080', visibleWhen: { model: ['seedance2', 'happyhorse_1_0', 'veo3.1', 'veo3.1_fast', 'seedance2_5'] } },
          { label: '1108 × 832 (4:3)', value: '1108:832', visibleWhen: { model: ['happyhorse_1_0'] } },
          { label: '832 × 1108 (3:4)', value: '832:1108', visibleWhen: { model: ['happyhorse_1_0'] } },
          { label: '1440 × 1440 (1:1)', value: '1440:1440', visibleWhen: { model: ['seedance2', 'happyhorse_1_0', 'seedance2_5'] } },
          { label: '1662 × 1248 (4:3)', value: '1662:1248', visibleWhen: { model: ['happyhorse_1_0'] } },
          { label: '1248 × 1662 (3:4)', value: '1248:1662', visibleWhen: { model: ['happyhorse_1_0'] } },
          { label: '992 × 432 (21:9)', value: '992:432', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '864 × 496 (16:9)', value: '864:496', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini'] } },
          { label: '752 × 560 (4:3)', value: '752:560', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '640 × 640 (1:1)', value: '640:640', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '560 × 752 (3:4)', value: '560:752', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '496 × 864 (9:16)', value: '496:864', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini'] } },
          { label: '1470 × 630 (21:9)', value: '1470:630', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '1112 × 834 (4:3)', value: '1112:834', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '834 × 1112 (3:4)', value: '834:1112', visibleWhen: { model: ['seedance2', 'seedance2_fast', 'seedance2_mini', 'seedance2_5'] } },
          { label: '2206 × 946 (21:9)', value: '2206:946', visibleWhen: { model: ['seedance2', 'seedance2_5'] } },
          { label: '1664 × 1248 (4:3)', value: '1664:1248', visibleWhen: { model: ['seedance2', 'seedance2_5'] } },
          { label: '1248 × 1664 (3:4)', value: '1248:1664', visibleWhen: { model: ['seedance2', 'seedance2_5'] } },
          { label: '3840 × 1646 (21:9)', value: '3840:1646', visibleWhen: { model: ['seedance2'] } },
          { label: '3840 × 2160 (16:9)', value: '3840:2160', visibleWhen: { model: ['seedance2'] } },
          { label: '3840 × 2880 (4:3)', value: '3840:2880', visibleWhen: { model: ['seedance2'] } },
          { label: '3840 × 3840 (1:1)', value: '3840:3840', visibleWhen: { model: ['seedance2'] } },
          { label: '2880 × 3840 (3:4)', value: '2880:3840', visibleWhen: { model: ['seedance2'] } },
          { label: '2160 × 3840 (9:16)', value: '2160:3840', visibleWhen: { model: ['seedance2'] } },
          { label: '854 × 480 (16:9)', value: '854:480', visibleWhen: { model: ['seedance2_5'] } },
          { label: '480 × 854 (9:16)', value: '480:854', visibleWhen: { model: ['seedance2_5'] } },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
        min: 0,
        max: 4294967295,
        visibleWhen: { model: ['gen4.5', 'seedance2', 'seedance2_fast', 'gen4_turbo', 'veo3.1', 'veo3.1_fast', 'seedance2_mini', 'seedance2_5'] },
      },
      {
        key: 'resolution',
        label: 'Resolution · with image',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
        visibleWhen: { model: ['happyhorse_1_0'] },
      },
      {
        key: 'audio',
        label: 'Audio',
        type: 'boolean',
        required: false,
        default: true,
        visibleWhen: { model: ['seedance2', 'seedance2_fast', 'veo3.1', 'veo3.1_fast', 'seedance2_mini', 'seedance2_5'] },
      },
    ],
  },

  'runway-aleph': {
    id: 'runway-aleph',
    displayName: 'Runway Aleph',
    category: 'video-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/video_to_video',
    envKeyName: 'RUNWAY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'reference', label: 'Reference image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'aleph2',
        options: [
          { label: 'Aleph 2.0', value: 'aleph2' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
        min: 0,
        max: 4294967295,
      },
    ],
  },

  'runway-image': {
    id: 'runway-image',
    displayName: 'Runway Image',
    category: 'image-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/text_to_image',
    envKeyName: 'RUNWAY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: false, multiple: true, role: 'subject' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'gen4_image',
        options: [
          { label: 'Gen-4 Image', value: 'gen4_image' },
          { label: 'Gen-4 Image Turbo', value: 'gen4_image_turbo' },
          { label: 'Nano Banana Pro · Gemini 3', value: 'gemini_image3_pro' },
          { label: 'GPT Image 2', value: 'gpt_image_2' },
          { label: 'Gemini 2.5 Flash', value: 'gemini_2.5_flash' },
          { label: 'Seedream 5.0 Pro', value: 'seedream5_pro' },
          { label: 'Seedream 5.0 Lite', value: 'seedream5_lite' },
        ],
      },
      {
        key: 'ratio',
        label: 'Ratio',
        type: 'enum',
        required: false,
        default: '1360:768',
        options: [
          { label: '1360 × 768 (16:9)', value: '1360:768', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '720 × 1280 (9:16)', value: '720:1280', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1024 × 1024 (1:1)', value: '1024:1024', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo', 'gemini_image3_pro', 'gemini_2.5_flash', 'seedream5_pro'] } },
          { label: '1080 × 1080', value: '1080:1080', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1168 × 880', value: '1168:880', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1440 × 1080', value: '1440:1080', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1080 × 1440', value: '1080:1440', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1920 × 1080', value: '1920:1080', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1080 × 1920', value: '1080:1920', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1808 × 768', value: '1808:768', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '2112 × 912', value: '2112:912', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1280 × 720 (16:9)', value: '1280:720', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '720 × 720 (1:1)', value: '720:720', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '960 × 720 (4:3)', value: '960:720', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '720 × 960 (3:4)', value: '720:960', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '1680 × 720 (21:9)', value: '1680:720', visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] } },
          { label: '2048 × 880 (21:9)', value: '2048:880', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1920 × 1088 (16:9)', value: '1920:1088', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1920 × 1280 (3:2)', value: '1920:1280', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1920 × 1440 (4:3)', value: '1920:1440', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1920 × 1536 (5:4)', value: '1920:1536', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1920 × 1920 (1:1)', value: '1920:1920', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1536 × 1920 (4:5)', value: '1536:1920', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1440 × 1920 (3:4)', value: '1440:1920', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1280 × 1920 (2:3)', value: '1280:1920', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1088 × 1920 (9:16)', value: '1088:1920', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2912 × 1248 (21:9)', value: '2912:1248', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2560 × 1440 (16:9)', value: '2560:1440', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2560 × 1712 (3:2)', value: '2560:1712', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2560 × 1920 (4:3)', value: '2560:1920', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2560 × 2048 (5:4)', value: '2560:2048', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2560 × 2560 (1:1)', value: '2560:2560', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2048 × 2560 (4:5)', value: '2048:2560', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1920 × 2560 (3:4)', value: '1920:2560', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1712 × 2560 (2:3)', value: '1712:2560', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1440 × 2560 (9:16)', value: '1440:2560', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '3840 × 1648 (21:9)', value: '3840:1648', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '3840 × 2160 (16:9)', value: '3840:2160', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '3504 × 2336 (3:2)', value: '3504:2336', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '3264 × 2448 (4:3)', value: '3264:2448', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '3200 × 2560 (5:4)', value: '3200:2560', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2880 × 2880 (1:1)', value: '2880:2880', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2560 × 3200 (4:5)', value: '2560:3200', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2448 × 3264 (3:4)', value: '2448:3264', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2336 × 3504 (2:3)', value: '2336:3504', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '2160 × 3840 (9:16)', value: '2160:3840', visibleWhen: { model: ['gpt_image_2'] } },
          { label: 'Auto · model picks', value: 'auto', visibleWhen: { model: ['gpt_image_2'] } },
          { label: '1344 × 768 (16:9)', value: '1344:768', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '768 × 1344 (9:16)', value: '768:1344', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '1184 × 864 (4:3)', value: '1184:864', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '864 × 1184 (3:4)', value: '864:1184', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '1536 × 672 (21:9)', value: '1536:672', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '832 × 1248 (2:3)', value: '832:1248', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '1248 × 832 (3:2)', value: '1248:832', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '896 × 1152 (4:5)', value: '896:1152', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '1152 × 896 (5:4)', value: '1152:896', visibleWhen: { model: ['gemini_image3_pro', 'gemini_2.5_flash'] } },
          { label: '2048 × 2048 (1:1)', value: '2048:2048', visibleWhen: { model: ['gemini_image3_pro', 'seedream5_pro', 'seedream5_lite'] } },
          { label: '1696 × 2528 (2:3)', value: '1696:2528', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '2528 × 1696 (3:2)', value: '2528:1696', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '1792 × 2400 (3:4)', value: '1792:2400', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '2400 × 1792 (4:3)', value: '2400:1792', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '1856 × 2304 (4:5)', value: '1856:2304', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '2304 × 1856 (5:4)', value: '2304:1856', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '1536 × 2752 (9:16)', value: '1536:2752', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '2752 × 1536 (16:9)', value: '2752:1536', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '3168 × 1344 (21:9)', value: '3168:1344', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '4096 × 4096 (1:1)', value: '4096:4096', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '3392 × 5056 (2:3)', value: '3392:5056', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '5056 × 3392 (3:2)', value: '5056:3392', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '3584 × 4800 (3:4)', value: '3584:4800', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '4800 × 3584 (4:3)', value: '4800:3584', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '3712 × 4608 (4:5)', value: '3712:4608', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '4608 × 3712 (5:4)', value: '4608:3712', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '3072 × 5504 (9:16)', value: '3072:5504', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '5504 × 3072 (16:9)', value: '5504:3072', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '6336 × 2688 (21:9)', value: '6336:2688', visibleWhen: { model: ['gemini_image3_pro'] } },
          { label: '1184 × 896 (4:3)', value: '1184:896', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '896 × 1184 (3:4)', value: '896:1184', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '1376 × 768 (16:9)', value: '1376:768', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '768 × 1376 (9:16)', value: '768:1376', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '1296 × 864 (3:2)', value: '1296:864', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '864 × 1296 (2:3)', value: '864:1296', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '2304 × 1728 (4:3)', value: '2304:1728', visibleWhen: { model: ['seedream5_pro', 'seedream5_lite'] } },
          { label: '1728 × 2304 (3:4)', value: '1728:2304', visibleWhen: { model: ['seedream5_pro', 'seedream5_lite'] } },
          { label: '2720 × 1530 (16:9)', value: '2720:1530', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '1530 × 2720 (9:16)', value: '1530:2720', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '2496 × 1664 (3:2)', value: '2496:1664', visibleWhen: { model: ['seedream5_pro', 'seedream5_lite'] } },
          { label: '1664 × 2496 (2:3)', value: '1664:2496', visibleWhen: { model: ['seedream5_pro', 'seedream5_lite'] } },
          { label: 'Auto 1K', value: 'auto_1k', visibleWhen: { model: ['seedream5_pro'] } },
          { label: 'Auto 2K', value: 'auto_2k', visibleWhen: { model: ['seedream5_pro'] } },
          { label: '2848 × 1600 (16:9)', value: '2848:1600', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '1600 × 2848 (9:16)', value: '1600:2848', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '3136 × 1344 (21:9)', value: '3136:1344', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '3072 × 3072 (1:1)', value: '3072:3072', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '3456 × 2592 (4:3)', value: '3456:2592', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '2592 × 3456 (3:4)', value: '2592:3456', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '4096 × 2304 (16:9)', value: '4096:2304', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '2304 × 4096 (9:16)', value: '2304:4096', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '3744 × 2496 (3:2)', value: '3744:2496', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '2496 × 3744 (2:3)', value: '2496:3744', visibleWhen: { model: ['seedream5_lite'] } },
          { label: '4704 × 2016 (21:9)', value: '4704:2016', visibleWhen: { model: ['seedream5_lite'] } },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
        min: 0,
        max: 4294967295,
        visibleWhen: { model: ['gen4_image', 'gen4_image_turbo'] },
      },
      {
        key: 'grounding',
        label: 'Web grounding',
        type: 'boolean',
        required: false,
        default: false,
        visibleWhen: { model: ['seedream5_pro', 'seedream5_lite'] },
      },
    ],
  },

  'runway-upscale': {
    id: 'runway-upscale',
    displayName: 'Runway Upscale',
    category: 'transform',
    apiProvider: 'runway',
    apiEndpoint: '/v1/image_upscale',
    envKeyName: 'RUNWAY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'scaleFactor',
        label: 'Scale factor',
        type: 'enum',
        required: false,
        default: 2,
        options: [
          { label: '2x', value: 2 },
          { label: '4x', value: 4 },
          { label: '8x', value: 8 },
          { label: '16x', value: 16 },
        ],
      },
      {
        key: 'flavor',
        label: 'Flavor',
        type: 'enum',
        required: false,
        default: 'photo',
        options: [
          { label: 'Photo', value: 'photo' },
          { label: 'Photo denoiser', value: 'photo_denoiser' },
          { label: 'Sublime · illustration', value: 'sublime' },
        ],
      },
      {
        key: 'sharpen',
        label: 'Sharpen',
        type: 'integer',
        required: false,
        min: 0,
        max: 100,
        placeholder: '0-100 (default none)',
      },
      {
        key: 'smartGrain',
        label: 'Smart grain',
        type: 'integer',
        required: false,
        min: 0,
        max: 100,
        placeholder: '0-100 (default none)',
      },
      {
        key: 'ultraDetail',
        label: 'Ultra detail',
        type: 'integer',
        required: false,
        min: 0,
        max: 100,
        placeholder: '0-100 (default none)',
      },
    ],
  },

  'runway-act-two': {
    id: 'runway-act-two',
    displayName: 'Runway Act-Two',
    category: 'video-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/character_performance',
    envKeyName: 'RUNWAY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'character_image', label: 'Character image', dataType: 'Image', required: false, role: 'identity' },
      { id: 'character_video', label: 'Character video', dataType: 'Video', required: false },
      { id: 'reference', label: 'Performance video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'bodyControl',
        label: 'Body control',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'expressionIntensity',
        label: 'Expression intensity',
        type: 'integer',
        required: false,
        default: 3,
        min: 1,
        max: 5,
      },
      {
        key: 'ratio',
        label: 'Ratio',
        type: 'enum',
        required: false,
        default: '1280:720',
        options: [
          { label: '1280 × 720 (16:9)', value: '1280:720' },
          { label: '720 × 1280 (9:16)', value: '720:1280' },
          { label: '960 × 960 (1:1)', value: '960:960' },
          { label: '1104 × 832 (4:3)', value: '1104:832' },
          { label: '832 × 1104 (3:4)', value: '832:1104' },
          { label: '1584 × 672 (21:9)', value: '1584:672' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
        min: 0,
        max: 4294967295,
      },
    ],
  },

  'runway-tts': {
    id: 'runway-tts',
    displayName: 'Runway TTS',
    category: 'audio-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/text_to_speech',
    envKeyName: ['ELEVENLABS_API_KEY', 'RUNWAY_API_KEY'],
    directKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [],
    sharedParams: [],
    falParams: [
      {
        key: 'voiceId',
        label: 'Voice',
        type: 'enum',
        required: false,
        default: 'Maya',
        options: [
          { label: 'Maya', value: 'Maya' },
          { label: 'Arjun', value: 'Arjun' },
          { label: 'Serene', value: 'Serene' },
          { label: 'Bernard', value: 'Bernard' },
          { label: 'Billy', value: 'Billy' },
          { label: 'Mark', value: 'Mark' },
          { label: 'Clint', value: 'Clint' },
          { label: 'Mabel', value: 'Mabel' },
          { label: 'Chad', value: 'Chad' },
          { label: 'Leslie', value: 'Leslie' },
          { label: 'Eleanor', value: 'Eleanor' },
          { label: 'Elias', value: 'Elias' },
          { label: 'Elliot', value: 'Elliot' },
          { label: 'Brodie', value: 'Brodie' },
          { label: 'Sandra', value: 'Sandra' },
          { label: 'Kirk', value: 'Kirk' },
          { label: 'Kylie', value: 'Kylie' },
          { label: 'Lara', value: 'Lara' },
          { label: 'Lisa', value: 'Lisa' },
          { label: 'Maggie', value: 'Maggie' },
          { label: 'Jack', value: 'Jack' },
          { label: 'Katie', value: 'Katie' },
          { label: 'Noah', value: 'Noah' },
          { label: 'James', value: 'James' },
          { label: 'Rina', value: 'Rina' },
          { label: 'Ella', value: 'Ella' },
          { label: 'Frank', value: 'Frank' },
          { label: 'Rachel', value: 'Rachel' },
          { label: 'Tom', value: 'Tom' },
          { label: 'Benjamin', value: 'Benjamin' },
        ],
      },
    ],
    directParams: [
      {
        key: 'voice_id',
        label: 'ElevenLabs voice ID',
        type: 'string',
        required: false,
        placeholder: 'ElevenLabs voice ID · runs on your ElevenLabs key',
      },
    ],
  },

  'runway-sts': {
    id: 'runway-sts',
    displayName: 'Runway Speech-to-Speech',
    category: 'audio-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/speech_to_speech',
    envKeyName: ['ELEVENLABS_API_KEY', 'RUNWAY_API_KEY'],
    directKeyName: 'ELEVENLABS_API_KEY',
    // ElevenLabs' speech-to-speech takes only an `audio` file ("The audio file
    // which holds the content and emotion that will control the generated
    // speech", api-reference/speech-to-speech/convert, read 2026-10-14), so a
    // run with only Runway's video input stays on Runway.
    directRoute: {
      rejectsWhen: [{ match: { video: '(set)', audio: '(unset)' }, label: 'a video input without an audio input' }],
    },
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'removeBackgroundNoise',
        label: 'Remove background noise',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
    falParams: [
      {
        key: 'voiceId',
        label: 'Voice',
        type: 'enum',
        required: false,
        default: 'Maya',
        options: [
          { label: 'Maya', value: 'Maya' },
          { label: 'Arjun', value: 'Arjun' },
          { label: 'Serene', value: 'Serene' },
          { label: 'Bernard', value: 'Bernard' },
          { label: 'Billy', value: 'Billy' },
          { label: 'Mark', value: 'Mark' },
          { label: 'Clint', value: 'Clint' },
          { label: 'Mabel', value: 'Mabel' },
          { label: 'Chad', value: 'Chad' },
          { label: 'Leslie', value: 'Leslie' },
          { label: 'Eleanor', value: 'Eleanor' },
          { label: 'Maggie', value: 'Maggie' },
          { label: 'Jack', value: 'Jack' },
          { label: 'Noah', value: 'Noah' },
          { label: 'James', value: 'James' },
          { label: 'Ella', value: 'Ella' },
          { label: 'Frank', value: 'Frank' },
          { label: 'Rachel', value: 'Rachel' },
          { label: 'Tom', value: 'Tom' },
        ],
      },
    ],
    directParams: [
      {
        key: 'voice_id',
        label: 'ElevenLabs voice ID',
        type: 'string',
        required: false,
        placeholder: 'ElevenLabs voice ID · runs on your ElevenLabs key',
      },
    ],
  },

  'runway-dubbing': {
    id: 'runway-dubbing',
    displayName: 'Runway Voice Dubbing',
    category: 'audio-gen',
    apiProvider: 'runway',
    apiEndpoint: '/v1/voice_dubbing',
    envKeyName: ['ELEVENLABS_API_KEY', 'RUNWAY_API_KEY'],
    directKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'targetLang',
        label: 'Target language',
        type: 'enum',
        required: true,
        default: 'es',
        options: [
          { label: 'English', value: 'en' },
          { label: 'Spanish', value: 'es' },
          { label: 'French', value: 'fr' },
          { label: 'German', value: 'de' },
          { label: 'Italian', value: 'it' },
          { label: 'Portuguese', value: 'pt' },
          { label: 'Japanese', value: 'ja' },
          { label: 'Korean', value: 'ko' },
          { label: 'Chinese', value: 'zh' },
          { label: 'Arabic', value: 'ar' },
          { label: 'Russian', value: 'ru' },
          { label: 'Hindi', value: 'hi' },
          { label: 'Dutch', value: 'nl' },
          { label: 'Turkish', value: 'tr' },
          { label: 'Polish', value: 'pl' },
          { label: 'Swedish', value: 'sv' },
          { label: 'Filipino', value: 'fil' },
          { label: 'Indonesian', value: 'id' },
          { label: 'Romanian', value: 'ro' },
          { label: 'Ukrainian', value: 'uk' },
          { label: 'Greek', value: 'el' },
          { label: 'Czech', value: 'cs' },
          { label: 'Danish', value: 'da' },
          { label: 'Finnish', value: 'fi' },
          { label: 'Bulgarian', value: 'bg' },
          { label: 'Croatian', value: 'hr' },
          { label: 'Slovak', value: 'sk' },
          { label: 'Tamil', value: 'ta' },
        ],
      },
      {
        key: 'disableVoiceCloning',
        label: 'Disable voice cloning',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'dropBackgroundAudio',
        label: 'Drop background audio',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'numSpeakers',
        label: 'Number of speakers',
        type: 'integer',
        required: false,
        placeholder: 'Auto-detect',
        min: 1,
        max: 10,
      },
    ],
    falParams: [],
    directParams: [],
  },

  'elevenlabs-tts': {
    id: 'elevenlabs-tts',
    displayName: 'ElevenLabs TTS',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/text-to-speech/{voice_id}',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'model_id',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'eleven_multilingual_v2',
        options: [
          { label: 'v3 · highest quality', value: 'eleven_v3' },
          { label: 'Multilingual v2', value: 'eleven_multilingual_v2' },
          { label: 'Turbo v2.5 · deprecated, use Flash v2.5', value: 'eleven_turbo_v2_5' },
          { label: 'Flash v2.5 · fastest', value: 'eleven_flash_v2_5' },
          { label: 'Turbo v2 · deprecated, use Flash v2', value: 'eleven_turbo_v2' },
          { label: 'Flash v2', value: 'eleven_flash_v2' },
        ],
      },
      {
        key: 'stability',
        label: 'Stability',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'voice_id',
        label: 'Voice ID',
        type: 'string',
        required: false,
        default: '21m00Tcm4TlvDq8ikWAM',
        placeholder: 'Rachel · default',
      },
      {
        key: 'similarity_boost',
        label: 'Similarity boost',
        type: 'float',
        required: false,
        default: 0.75,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'style',
        label: 'Style',
        type: 'float',
        required: false,
        default: 0,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'use_speaker_boost',
        label: 'Speaker boost',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'speed',
        label: 'Speed',
        type: 'float',
        required: false,
        default: 1.0,
        min: 0.7,
        max: 1.2,
        step: 0.05,
      },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'mp3_44100_128',
        options: [
          { label: 'MP3 44.1kHz', value: 'mp3_44100_128' },
          { label: 'MP3 22kHz', value: 'mp3_22050_32' },
          { label: 'PCM 16kHz', value: 'pcm_16000' },
          { label: 'PCM 24kHz', value: 'pcm_24000' },
          { label: 'PCM 44.1kHz', value: 'pcm_44100' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  // ElevenLabs Text to Dialogue (POST /v1/text-to-dialogue). Eleven v4 runs
  // only on this endpoint (ElevenLabs models page, read 2026-10-16). The script
  // is one line per turn, "<voice name>: text"; the backend handler looks the
  // names up in the person's ElevenLabs voices (handlers/elevenlabs.py
  // resolve_dialogue_voices) before the paid call.
  'elevenlabs-dialogue': {
    id: 'elevenlabs-dialogue',
    displayName: 'ElevenLabs Text to Dialogue',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/text-to-dialogue',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    description: "A conversation between several ElevenLabs voices in one audio file, using Eleven v4 by default. The script input is one line per turn, “<voice name>: <text>”, for example “Rachel: Hello there.” then “Adam: Hi!”. The speaker is everything before the first colon. Use names from the person’s ElevenLabs voice library. They match ignoring case, and a voice ID works in place of a name. Before the paid call Nebula looks the names up in their voices, which is a free call. A name that matches no voice, or more than one, stops the run without generating, and the error lists the candidate voices with their IDs. Up to 10 different voices and 2,000 characters per run. Audio tags such as [whispering] go in the text.",
    capabilityNote: "Write one line per turn as Name: text, with voice names from your ElevenLabs voices (for example Rachel: Hi there. then Adam: Hey!). Nebula looks the names up before generating. If a name matches no voice, or more than one, the run stops and lists the voices with their IDs; you can write a voice ID in place of the name. Up to 10 voices and 2,000 characters per run.",
    inputPorts: [
      { id: 'script', label: 'Script', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'model_id',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'eleven_v4',
        options: [
          { label: 'Eleven v4', value: 'eleven_v4' },
          { label: 'Eleven v3', value: 'eleven_v3' },
        ],
      },
      { key: 'stability', label: 'Stability', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05 },
      { key: 'similarity', label: 'Similarity', type: 'float', required: false, default: 0.75, min: 0, max: 1, step: 0.05 },
      { key: 'language_code', label: 'Language Code', type: 'string', required: false, placeholder: 'Auto, or a code such as en' },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'mp3_44100_128',
        options: [
          { label: 'MP3 44.1kHz', value: 'mp3_44100_128' },
          { label: 'MP3 22kHz', value: 'mp3_22050_32' },
          { label: 'PCM 16kHz', value: 'pcm_16000' },
          { label: 'PCM 24kHz', value: 'pcm_24000' },
          { label: 'PCM 44.1kHz', value: 'pcm_44100' },
        ],
      },
      { key: 'seed', label: 'Seed', type: 'integer', required: false, min: 0, max: 4294967295, placeholder: 'Random' },
    ],
  },

  'openai-stt': {
    id: 'openai-stt',
    displayName: 'OpenAI Whisper STT',
    category: 'audio-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/audio/transcriptions',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'whisper-1',
        options: [
          { label: 'Whisper 1', value: 'whisper-1' },
          { label: 'GPT-4o Transcribe', value: 'gpt-4o-transcribe' },
          { label: 'GPT-4o Mini Transcribe', value: 'gpt-4o-mini-transcribe' },
        ],
      },
      {
        key: 'language',
        label: 'Language',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto-detect', value: 'auto' },
          { label: 'English', value: 'en' },
          { label: 'Spanish', value: 'es' },
          { label: 'French', value: 'fr' },
          { label: 'German', value: 'de' },
          { label: 'Italian', value: 'it' },
          { label: 'Portuguese', value: 'pt' },
          { label: 'Japanese', value: 'ja' },
          { label: 'Korean', value: 'ko' },
          { label: 'Chinese', value: 'zh' },
          { label: 'Arabic', value: 'ar' },
          { label: 'Russian', value: 'ru' },
          { label: 'Hindi', value: 'hi' },
        ],
      },
      {
        key: 'response_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'text',
        options: [
          { label: 'Text', value: 'text' },
          { label: 'JSON', value: 'json' },
          { label: 'Verbose JSON', value: 'verbose_json' },
          { label: 'SRT subtitles', value: 'srt' },
          { label: 'VTT subtitles', value: 'vtt' },
        ],
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 0,
        min: 0,
        max: 1,
        step: 0.1,
      },
      {
        key: 'prompt',
        label: 'Prompt',
        type: 'string',
        required: false,
        placeholder: 'Guide the model · optional',
      },
    ],
  },

  'openai-translate': {
    id: 'openai-translate',
    displayName: 'OpenAI Audio Translate',
    category: 'audio-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/audio/translations',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'text', label: 'English text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'response_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'text',
        options: [
          { label: 'Text', value: 'text' },
          { label: 'JSON', value: 'json' },
          { label: 'Verbose JSON', value: 'verbose_json' },
          { label: 'SRT subtitles', value: 'srt' },
          { label: 'VTT subtitles', value: 'vtt' },
        ],
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 0,
        min: 0,
        max: 1,
        step: 0.1,
      },
      {
        key: 'prompt',
        label: 'Prompt',
        type: 'string',
        required: false,
        placeholder: 'Guide the model in English',
      },
    ],
  },

  'openai-tts': {
    id: 'openai-tts',
    displayName: 'OpenAI TTS',
    category: 'audio-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/audio/speech',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'tts-1',
        options: [
          { label: 'TTS-1', value: 'tts-1' },
          { label: 'TTS-1 HD', value: 'tts-1-hd' },
          { label: 'GPT-4o Mini TTS', value: 'gpt-4o-mini-tts' },
        ],
      },
      {
        key: 'voice',
        label: 'Voice',
        type: 'enum',
        required: false,
        default: 'alloy',
        options: [
          { label: 'Alloy', value: 'alloy' },
          { label: 'Ash', value: 'ash' },
          { label: 'Ballad', value: 'ballad' },
          { label: 'Cedar', value: 'cedar' },
          { label: 'Coral', value: 'coral' },
          { label: 'Echo', value: 'echo' },
          { label: 'Fable', value: 'fable' },
          { label: 'Marin', value: 'marin' },
          { label: 'Nova', value: 'nova' },
          { label: 'Onyx', value: 'onyx' },
          { label: 'Sage', value: 'sage' },
          { label: 'Shimmer', value: 'shimmer' },
          { label: 'Verse', value: 'verse' },
        ],
      },
      {
        key: 'speed',
        label: 'Speed',
        type: 'float',
        required: false,
        default: 1.0,
        min: 0.25,
        max: 4.0,
        step: 0.25,
      },
      {
        key: 'response_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'mp3',
        options: [
          { label: 'MP3', value: 'mp3' },
          { label: 'WAV', value: 'wav' },
          { label: 'FLAC', value: 'flac' },
          { label: 'Opus', value: 'opus' },
          { label: 'AAC', value: 'aac' },
          { label: 'PCM', value: 'pcm' },
        ],
      },
      {
        key: 'instructions',
        label: 'Voice instructions · gpt-4o-mini-tts only',
        type: 'string',
        required: false,
        placeholder: 'Speak slowly with warmth',
      },
    ],
  },

  'elevenlabs-sfx': {
    id: 'elevenlabs-sfx',
    displayName: 'ElevenLabs Sound Effects',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/sound-generation',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'duration_seconds',
        label: 'Duration (sec)',
        type: 'float',
        required: false,
        placeholder: 'Auto',
        min: 0.5,
        max: 30,
        step: 0.5,
      },
      {
        key: 'prompt_influence',
        label: 'Prompt influence',
        type: 'float',
        required: false,
        default: 0.3,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'loop',
        label: 'Seamless loop',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'mp3_44100_128',
        options: [
          { label: 'MP3 44.1kHz', value: 'mp3_44100_128' },
          { label: 'MP3 22kHz', value: 'mp3_22050_32' },
          { label: 'PCM 44.1kHz', value: 'pcm_44100' },
          { label: 'PCM 24kHz', value: 'pcm_24000' },
        ],
      },
    ],
  },

  'elevenlabs-sts': {
    id: 'elevenlabs-sts',
    displayName: 'ElevenLabs Speech-to-Speech',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/speech-to-speech/{voice_id}',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'voice_id',
        label: 'Voice ID',
        type: 'string',
        required: false,
        default: '21m00Tcm4TlvDq8ikWAM',
        placeholder: 'Rachel · default',
      },
      {
        key: 'model_id',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'eleven_english_sts_v2',
        options: [
          { label: 'English STS v2', value: 'eleven_english_sts_v2' },
          { label: 'Multilingual STS v2', value: 'eleven_multilingual_sts_v2' },
        ],
      },
      {
        key: 'stability',
        label: 'Stability',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'similarity_boost',
        label: 'Similarity boost',
        type: 'float',
        required: false,
        default: 0.75,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'remove_background_noise',
        label: 'Remove background noise',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'mp3_44100_128',
        options: [
          { label: 'MP3 44.1kHz', value: 'mp3_44100_128' },
          { label: 'MP3 22kHz', value: 'mp3_22050_32' },
          { label: 'PCM 44.1kHz', value: 'pcm_44100' },
          { label: 'PCM 24kHz', value: 'pcm_24000' },
        ],
      },
    ],
  },

  'elevenlabs-isolation': {
    id: 'elevenlabs-isolation',
    displayName: 'ElevenLabs Audio Isolation',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/audio-isolation',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Isolated audio', dataType: 'Audio', required: false },
    ],
    params: [],
  },

  'elevenlabs-dubbing': {
    id: 'elevenlabs-dubbing',
    displayName: 'ElevenLabs Dubbing',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/dubbing',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Dubbed audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'target_lang',
        label: 'Target language',
        type: 'enum',
        required: true,
        default: 'es',
        options: [
          { label: 'English', value: 'en' },
          { label: 'Spanish', value: 'es' },
          { label: 'French', value: 'fr' },
          { label: 'German', value: 'de' },
          { label: 'Italian', value: 'it' },
          { label: 'Portuguese', value: 'pt' },
          { label: 'Japanese', value: 'ja' },
          { label: 'Korean', value: 'ko' },
          { label: 'Chinese', value: 'zh' },
          { label: 'Arabic', value: 'ar' },
          { label: 'Russian', value: 'ru' },
          { label: 'Hindi', value: 'hi' },
          { label: 'Dutch', value: 'nl' },
          { label: 'Turkish', value: 'tr' },
          { label: 'Polish', value: 'pl' },
          { label: 'Swedish', value: 'sv' },
        ],
      },
      {
        key: 'source_lang',
        label: 'Source language',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto-detect', value: 'auto' },
          { label: 'English', value: 'en' },
          { label: 'Spanish', value: 'es' },
          { label: 'French', value: 'fr' },
          { label: 'German', value: 'de' },
          { label: 'Japanese', value: 'ja' },
          { label: 'Chinese', value: 'zh' },
        ],
      },
      {
        key: 'num_speakers',
        label: 'Number of speakers',
        type: 'integer',
        required: false,
        placeholder: 'Auto-detect',
        min: 0,
        max: 10,
      },
      {
        key: 'drop_background_audio',
        label: 'Drop background audio',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'disable_voice_cloning',
        label: 'Disable voice cloning',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'elevenlabs-stt': {
    id: 'elevenlabs-stt',
    displayName: 'ElevenLabs STT',
    category: 'audio-gen',
    apiProvider: 'elevenlabs',
    apiEndpoint: '/v1/speech-to-text',
    envKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model_id',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'scribe_v1',
        options: [
          { label: 'Scribe v1', value: 'scribe_v1' },
          { label: 'Scribe v2', value: 'scribe_v2' },
        ],
      },
      {
        key: 'language_code',
        label: 'Language',
        type: 'string',
        required: false,
        placeholder: 'Auto-detect, or an ISO code such as en',
      },
      {
        key: 'diarize',
        label: 'Diarize · label speakers',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'num_speakers',
        label: 'Max speakers',
        type: 'integer',
        required: false,
        placeholder: 'Auto',
        min: 1,
        max: 32,
      },
      {
        key: 'tag_audio_events',
        label: 'Tag audio events',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'transcript_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'text',
        options: [
          { label: 'Plain text', value: 'text' },
          { label: 'SRT subtitles', value: 'srt' },
          { label: 'VTT subtitles', value: 'vtt' },
        ],
      },
    ],
  },

  'demucs': {
    id: 'demucs',
    displayName: 'Demucs (Stem Separation)',
    category: 'audio-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/demucs',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'vocals', label: 'Vocals', dataType: 'Audio', required: false },
      { id: 'drums', label: 'Drums', dataType: 'Audio', required: false },
      { id: 'bass', label: 'Bass', dataType: 'Audio', required: false },
      { id: 'other', label: 'Other', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'htdemucs_ft',
        options: [
          { label: 'HT-Demucs FT · best 4-stem', value: 'htdemucs_ft' },
          { label: 'HT-Demucs', value: 'htdemucs' },
          { label: 'HDemucs MMI', value: 'hdemucs_mmi' },
          { label: 'MDX', value: 'mdx' },
          { label: 'MDX Extra', value: 'mdx_extra' },
        ],
      },
      {
        key: 'shifts',
        label: 'Quality · shifts',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 10,
      },
      {
        key: 'overlap',
        label: 'Overlap',
        type: 'float',
        required: false,
        default: 0.25,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'mp3',
        options: [
          { label: 'MP3', value: 'mp3' },
          { label: 'WAV', value: 'wav' },
        ],
      },
    ],
  },

  'mmaudio-v2': {
    id: 'mmaudio-v2',
    displayName: 'MMAudio V2 (Video Foley)',
    category: 'audio-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/mmaudio-v2',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'prompt', label: 'Audio prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video · with audio', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'music, talking, static',
      },
      {
        key: 'duration',
        label: 'Duration (seconds)',
        type: 'integer',
        required: false,
        default: 8,
        min: 1,
        max: 30,
      },
      {
        key: 'num_steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 25,
        min: 10,
        max: 100,
      },
      {
        key: 'cfg_strength',
        label: 'Guidance · CFG',
        type: 'float',
        required: false,
        default: 4.5,
        min: 1,
        max: 20,
        step: 0.5,
      },
      {
        key: 'mask_away_clip',
        label: 'Replace existing audio',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'ace-step': {
    id: 'ace-step',
    displayName: 'ACE-Step (Music + Vocals)',
    category: 'audio-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ace-step',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'tags',
        label: 'Style tags',
        type: 'string',
        required: true,
        placeholder: 'lofi hiphop, chill, jazzy piano, 90 BPM',
      },
      {
        key: 'lyrics',
        label: 'Lyrics',
        type: 'textarea',
        required: false,
        default: '[instrumental]',
        placeholder: '[Verse] lyrics, or [instrumental] for no vocals',
      },
      {
        key: 'duration',
        label: 'Duration (seconds)',
        type: 'integer',
        required: false,
        default: 30,
        min: 5,
        max: 60,
      },
      {
        key: 'number_of_steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 27,
        min: 1,
        max: 200,
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 15,
        min: 1,
        max: 30,
        step: 0.5,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'stable-audio-25': {
    id: 'stable-audio-25',
    displayName: 'Stable Audio 2.5',
    category: 'audio-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/stable-audio-25/text-to-audio',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'seconds_total',
        label: 'Duration (seconds)',
        type: 'integer',
        required: false,
        default: 60,
        min: 1,
        max: 190,
      },
      {
        key: 'num_inference_steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 8,
        min: 1,
        max: 50,
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 7.5,
        min: 0,
        max: 20,
        step: 0.5,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'flux-1-1-ultra': {
    id: 'flux-1-1-ultra',
    displayName: 'FLUX 1.1 Ultra',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/flux-pro/v1.1-ultra',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image guide', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '3:2', value: '3:2' },
          { label: '1:1', value: '1:1' },
          { label: '2:3', value: '2:3' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
          { label: '9:21', value: '9:21' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
    ],
    falParams: [
      {
        key: 'safety_tolerance',
        label: 'Safety tolerance',
        type: 'enum',
        required: false,
        default: '2',
        options: [
          { label: '1 · strict', value: '1' },
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
          { label: '5', value: '5' },
          { label: '6 · permissive', value: '6' },
        ],
      },
      {
        key: 'enhance_prompt',
        label: 'Enhance prompt',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'image_prompt_strength',
        label: 'Image influence',
        type: 'float',
        required: false,
        default: 0.1,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
  },

  'text-input': {
    id: 'text-input',
    displayName: 'Text Input',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'value',
        label: 'Text',
        type: 'textarea',
        required: true,
        default: '',
        placeholder: 'Enter text or prompt…',
      },
    ],
  },

  'image-input': {
    id: 'image-input',
    displayName: 'Image Input',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'filePath',
        label: 'File',
        type: 'file',
        required: true,
        default: '',
      },
    ],
  },

  'document-input': {
    id: 'document-input',
    displayName: 'Document Input',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'filePath',
        label: 'Document · PDF or text',
        type: 'file',
        required: true,
        default: '',
      },
    ],
  },

  'style-reference': {
    id: 'style-reference',
    displayName: 'Style Reference',
    category: 'utility',
    apiProvider: 'google',
    apiEndpoint: '/v1beta/models/gemini-2.5-flash:generateContent',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'image', label: 'Reference', dataType: 'Image', required: false },
      { id: 'style_description', label: 'Style', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'filePath', label: 'Reference Image', type: 'file', required: true, default: '' },
      {
        key: 'mode',
        label: 'Description Mode',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto · Gemini', value: 'auto' },
          { label: 'Manual', value: 'manual' },
          { label: 'Image only', value: 'passthrough' },
        ],
      },
      {
        key: 'manual_description',
        label: 'Description',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: 'wabi-sabi minimalism, warm tungsten lighting, grainy 35mm film',
        visibleWhen: { mode: ['manual'] },
      },
      {
        key: 'focus',
        label: 'Focus',
        type: 'enum',
        required: false,
        default: 'all',
        visibleWhen: { mode: ['auto'] },
        options: [
          { label: 'All · palette, lighting, medium and mood', value: 'all' },
          { label: 'Palette only', value: 'palette' },
          { label: 'Lighting only', value: 'lighting' },
          { label: 'Medium / texture only', value: 'medium' },
        ],
      },
      { key: 'strength', label: 'Strength', type: 'float', required: false, default: 0.7, min: 0, max: 1, step: 0.05 },
    ],
  },

  'video-edit': {
    id: 'video-edit',
    displayName: 'Video edit',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video_in', label: 'Source video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Edited video', dataType: 'Video', required: false },
    ],
    params: [
      // Runtime editor state. These stay hidden from the generic inspector,
      // but must be declared so POST/PUT /api/graph/node can persist edits.
      { key: 'clips', label: 'Clips', type: 'string', required: false, hidden: true },
      { key: 'sourceDuration', label: 'Source duration', type: 'float', required: false, hidden: true },
      { key: 'sourceFps', label: 'Source FPS', type: 'float', required: false, hidden: true },
      { key: 'sourceIsVfr', label: 'Source is VFR', type: 'boolean', required: false, hidden: true },
    ],
  },

  'remotion-node': {
    id: 'remotion-node',
    displayName: 'Remotion composition',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'sources', label: 'Track sources', dataType: 'Any', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Rendered video', dataType: 'Video', required: false },
    ],
    params: [
      // Structured composition state is edited by the dedicated Remotion UI.
      { key: 'manifest', label: 'Manifest', type: 'string', required: false, hidden: true },
    ],
  },

  'cinema-color': {
    id: 'cinema-color',
    displayName: 'Cinema Color',
    category: 'cinematic',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      { key: 'palette', label: 'Palette', type: 'palette', required: false, default: [] },
      { key: 'strength', label: 'Strength', type: 'float', required: false, default: 0.7, min: 0, max: 1, step: 0.05 },
      {
        key: 'method',
        label: 'Method',
        type: 'enum',
        required: false,
        default: 'lab-transfer',
        options: [
          { label: 'Lab transfer', value: 'lab-transfer' },
          { label: 'Reinhard', value: 'reinhard' },
          { label: 'Histogram', value: 'histogram' },
        ],
      },
      { key: 'source_image', label: 'Palette source', type: 'file', required: false, default: '' },
    ],
  },

  'cinema-look': {
    id: 'cinema-look',
    displayName: 'Cinema Look',
    category: 'cinematic',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'preset',
        label: 'Preset',
        type: 'enum',
        required: false,
        default: 'custom',
        options: [
          { label: 'Kodak Portra', value: 'kodak-portra' },
          { label: 'Fuji 400H', value: 'fuji-400h' },
          { label: 'CineStill 800T', value: 'cinestill-800t' },
          { label: 'B&W Tri-X', value: 'bw-tri-x' },
          { label: 'Teal & Orange', value: 'teal-orange' },
          { label: 'Custom', value: 'custom' },
        ],
      },
      { key: 'grain', label: 'Grain', type: 'float', required: false, default: 0.2, min: 0, max: 1, step: 0.05, visibleWhen: { preset: ['custom'] } },
      { key: 'halation', label: 'Halation', type: 'float', required: false, default: 0.2, min: 0, max: 1, step: 0.05, visibleWhen: { preset: ['custom'] } },
      { key: 'vignette', label: 'Vignette', type: 'float', required: false, default: 0.25, min: 0, max: 1, step: 0.05, visibleWhen: { preset: ['custom'] } },
      { key: 'contrast', label: 'Contrast', type: 'float', required: false, default: 0, min: -1, max: 1, step: 0.05, visibleWhen: { preset: ['custom'] } },
      { key: 'saturation', label: 'Saturation', type: 'float', required: false, default: 0, min: -1, max: 1, step: 0.05, visibleWhen: { preset: ['custom'] } },
      { key: 'temperature', label: 'Temperature', type: 'float', required: false, default: 0, min: -1, max: 1, step: 0.05, visibleWhen: { preset: ['custom'] } },
      { key: 'lut', label: 'LUT · .cube', type: 'file', required: false, default: '' },
    ],
  },

  'cinema-scene': {
    id: 'cinema-scene',
    displayName: 'Cinema scene',
    category: 'cinematic',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'async-poll',
    capabilityNote: 'Camera rig adds prompt guidance. Reference set sends ordered images with role guidance. Neither provides a native camera or reference-strength control.',
    inputPorts: [
      { id: 'character_refs', label: 'Character refs', dataType: 'Image', required: false, multiple: true, role: 'identity' },
      { id: 'character', label: 'Character', dataType: 'Character', required: false },
      { id: 'camera_rig', label: 'Camera rig', dataType: 'CameraRig', required: false },
      { id: 'reference_set', label: 'Reference set', dataType: 'ReferenceSet', required: false },
    ],
    // Output ports are dynamic — one Image port per shot, written at runtime from
    // the editor-managed scene spec. Starts empty (mirrors remotion-node).
    outputPorts: [],
    // The `scene` spec (a complex object: base model, aspect ratio, shots) is
    // authored via the Cinema Studio, not a generic param control. It's declared
    // here so the backend validator (_valid_param_keys) accepts it as a known key
    // — agents and the Studio both persist it via PUT/POST /api/graph/node — and
    // marked `hidden` so the Inspector never renders it as a broken editable
    // field. The handler (cinema_scene.py) reads params.get("scene") unchanged.
    params: [
      { key: 'scene', label: 'Scene', type: 'string', required: false, hidden: true },
    ],
    // Runs its base image model's own handler once per shot. Mirrors
    // backend handlers/cinema_scene.py (_COMMERCIAL_OK_DEFAULT_BASES,
    // _DEFAULT_BASE_MODEL, _NONCOMMERCIAL_BASES); a backend test pins them.
    providerVia: {
      kind: 'model', path: ['scene', 'base', 'model'],
      models: ['seedream-4-5', 'nano-banana', 'nano-banana-fal-edit', 'flux-kontext'],
      default: 'seedream-4-5', fallbackFor: ['flux-1-dev', 'flux.1-dev', 'flux-dev'],
    },
  },

  'character': {
    id: 'character',
    displayName: 'Character',
    description: "A saved character’s identity, including reference views, frozen traits and seed, for cinematic and edit nodes. Set character to a character id. GET /api/characters lists them.",
    category: 'character',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    // No inputs — the identity asset is loaded from the Character store by the
    // id in the `character` param (picked in the Inspector, or set by an
    // agent), not wired in on a port.
    inputPorts: [],
    outputPorts: [
      { id: 'character', label: 'Character', dataType: 'Character', required: false },
    ],
    params: [
      { key: 'character', label: 'Character', type: 'character', required: true },
      {
        key: 'override_prompt',
        label: 'Override prompt',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: 'Optional per-shot direction covering pose, expression, wardrobe and framing',
      },
      // Optional extra Image refs layered on top of the stored referenceViews.
      { key: 'override_refs', label: 'Override refs', type: 'file', required: false, default: '' },
      // Empty string = inherit the Character's stored consistencyStrength.
      { key: 'strength_override', label: 'Strength override', type: 'float', required: false, default: '', min: 0, max: 1, step: 0.05,
        disabledReason: 'Unavailable: current Character consumers use reference images and traits without a consistency-strength control. Your stored value is retained.' },
    ],
  },

  'nebula-moodboard': {
    id: 'nebula-moodboard',
    displayName: 'Moodboard',
    description: 'A saved Nebula moodboard as creative direction, with its style brief, negative prompt, palette and representative images. Set moodboard to a board id. GET /api/moodboards lists the boards.',
    category: 'moodboard',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false },
      { id: 'style_brief', label: 'Style brief', dataType: 'Text', required: false },
      { id: 'negative_prompt', label: 'Negative prompt', dataType: 'Text', required: false },
      { id: 'representative_images', label: 'Images', dataType: 'Array', required: false },
      { id: 'palette', label: 'Palette', dataType: 'Array', required: false },
    ],
    params: [
      { key: 'moodboard', label: 'Moodboard', type: 'moodboard', required: true },
      // Board notes reach generators only on opt-in (gap 18): "board" follows
      // the board's own switch. Opening it is the person's call (agents propose).
      { key: 'send_notes', label: 'Moodboard notes to generators', type: 'enum', required: false, default: 'board', options: [
        { label: 'As the moodboard says', value: 'board' },
        { label: 'Send', value: 'yes' },
        { label: "Don’t send", value: 'no' },
      ] },
    ],
  },

  'preview': {
    id: 'preview',
    displayName: 'Preview',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'input', label: 'Input', dataType: 'Any', required: true },
    ],
    outputPorts: [],
    displayOutputs: [
      { id: 'input', label: 'Input', dataType: 'Any', required: false },
    ],
    params: [],
  },

  'camera-rig': {
    id: 'camera-rig',
    displayName: 'Camera rig',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    // No inputs — every value is a numeric slider param, packed into the
    // CameraRigBundle emitted on the camera_rig output port.
    inputPorts: [],
    outputPorts: [
      { id: 'camera_rig', label: 'Camera rig', dataType: 'CameraRig', required: false },
    ],
    params: [
      { key: 'height', label: 'Height (m)', type: 'float', required: false, default: 1.7, min: 0.1, max: 10, step: 0.1 },
      { key: 'pitch', label: 'Pitch (°)', type: 'float', required: false, default: 0, min: -90, max: 90, step: 1 },
      { key: 'yaw', label: 'Yaw (°)', type: 'float', required: false, default: 0, min: 0, max: 360, step: 1 },
      { key: 'roll', label: 'Roll (°)', type: 'float', required: false, default: 0, min: -45, max: 45, step: 1 },
      { key: 'focalLength', label: 'Focal length (mm)', type: 'float', required: false, default: 35, min: 10, max: 200, step: 1 },
      { key: 'subjectDistance', label: 'Subject distance (m)', type: 'float', required: false, default: 3, min: 0.5, max: 50, step: 0.1 },
      { key: 'focusDistance', label: 'Focus distance (m)', type: 'float', required: false, default: 3, min: 0.5, max: 100, step: 0.1 },
      { key: 'subjectScreenX', label: 'Subject screen X', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.01 },
      { key: 'subjectScreenY', label: 'Subject screen Y', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.01 },
    ],
  },

  'camera-pose': {
    id: 'camera-pose',
    displayName: 'Camera Pose',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    capabilityNote: 'Authors a provider-neutral, versioned camera transform locally. No provider request is made.',
    inputPorts: [],
    outputPorts: [
      { id: 'pose', label: 'Camera pose', dataType: 'CameraPose', required: false },
    ],
    params: [
      { key: 'pose_id', label: 'Pose ID', type: 'string', required: false, default: '', placeholder: 'Defaults to node ID' },
      { key: 'coordinate_system_id', label: 'Coordinate system ID', type: 'string', required: false, default: 'nebula-world' },
      { key: 'handedness', label: 'Handedness', type: 'enum', required: false, default: 'right', options: [
        { label: 'Right-handed', value: 'right' }, { label: 'Left-handed', value: 'left' },
      ] },
      { key: 'up_axis', label: 'Up axis', type: 'enum', required: false, default: 'y', options: [
        { label: '+X', value: 'x' }, { label: '-X', value: '-x' }, { label: '+Y', value: 'y' },
        { label: '-Y', value: '-y' }, { label: '+Z', value: 'z' }, { label: '-Z', value: '-z' },
      ] },
      { key: 'forward_axis', label: 'Forward axis', type: 'enum', required: false, default: '-z', options: [
        { label: '+X', value: 'x' }, { label: '-X', value: '-x' }, { label: '+Y', value: 'y' },
        { label: '-Y', value: '-y' }, { label: '+Z', value: 'z' }, { label: '-Z', value: '-z' },
      ] },
      { key: 'unit', label: 'Spatial unit', type: 'enum', required: false, default: 'meters', options: [
        { label: 'Meters', value: 'meters' }, { label: 'Centimeters', value: 'centimeters' },
        { label: 'Millimeters', value: 'millimeters' }, { label: 'Custom', value: 'custom' },
      ] },
      { key: 'meters_per_unit', label: 'Meters per custom unit', type: 'float', required: false, default: 1, min: 0.000001, step: 0.001, visibleWhen: { unit: ['custom'] } },
      { key: 'origin_x', label: 'Origin X (m)', type: 'float', required: false, default: 0, step: 0.01 },
      { key: 'origin_y', label: 'Origin Y (m)', type: 'float', required: false, default: 0, step: 0.01 },
      { key: 'origin_z', label: 'Origin Z (m)', type: 'float', required: false, default: 0, step: 0.01 },
      { key: 'position_x', label: 'Position X', type: 'float', required: false, default: 0, step: 0.01 },
      { key: 'position_y', label: 'Position Y', type: 'float', required: false, default: 1.7, step: 0.01 },
      { key: 'position_z', label: 'Position Z', type: 'float', required: false, default: 0, step: 0.01 },
      { key: 'orientation_x', label: 'Quaternion X', type: 'float', required: false, default: 0, min: -1, max: 1, step: 0.01 },
      { key: 'orientation_y', label: 'Quaternion Y', type: 'float', required: false, default: 0, min: -1, max: 1, step: 0.01 },
      { key: 'orientation_z', label: 'Quaternion Z', type: 'float', required: false, default: 0, min: -1, max: 1, step: 0.01 },
      { key: 'orientation_w', label: 'Quaternion W', type: 'float', required: false, default: 1, min: -1, max: 1, step: 0.01 },
      { key: 'timestamp_seconds', label: 'Timestamp (s)', type: 'float', required: false, default: 0, min: 0, step: 0.01 },
      { key: 'include_intrinsics', label: 'Include pinhole intrinsics', type: 'boolean', required: false, default: true },
      { key: 'image_width', label: 'Image width', type: 'integer', required: false, default: 1920, min: 1, max: 32768, visibleWhen: { include_intrinsics: [true] } },
      { key: 'image_height', label: 'Image height', type: 'integer', required: false, default: 1080, min: 1, max: 32768, visibleWhen: { include_intrinsics: [true] } },
      { key: 'fx', label: 'Focal X', type: 'float', required: false, default: 1000, min: 0.000001, max: 10000000, step: 0.1, visibleWhen: { include_intrinsics: [true] } },
      { key: 'fy', label: 'Focal Y', type: 'float', required: false, default: 1000, min: 0.000001, max: 10000000, step: 0.1, visibleWhen: { include_intrinsics: [true] } },
      { key: 'cx', label: 'Principal X', type: 'float', required: false, default: 960, min: 0, max: 32768, step: 0.1, visibleWhen: { include_intrinsics: [true] } },
      { key: 'cy', label: 'Principal Y', type: 'float', required: false, default: 540, min: 0, max: 32768, step: 0.1, visibleWhen: { include_intrinsics: [true] } },
      { key: 'skew', label: 'Skew', type: 'float', required: false, default: 0, min: -10000000, max: 10000000, step: 0.01, visibleWhen: { include_intrinsics: [true] } },
    ],
  },

  'camera-path': {
    id: 'camera-path',
    displayName: 'Camera Path',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    capabilityNote: 'Combines timestamped Camera Pose values locally; timestamps and coordinate systems are validated.',
    inputPorts: [
      { id: 'poses', label: 'Camera poses', dataType: 'CameraPose', required: true, multiple: true, maxConnections: 10000 },
    ],
    outputPorts: [
      { id: 'path', label: 'Camera Path', dataType: 'CameraPath', required: false },
    ],
    params: [
      { key: 'path_id', label: 'Path ID', type: 'string', required: false, default: '', placeholder: 'Defaults to node ID' },
      { key: 'interpolation', label: 'Interpolation', type: 'enum', required: false, default: 'linear', options: [
        { label: 'Linear', value: 'linear' }, { label: 'Step', value: 'step' }, { label: 'Catmull-Rom', value: 'catmull-rom' },
      ] },
      { key: 'closed', label: 'Closed path', type: 'boolean', required: false, default: false },
    ],
  },

  'spatial-context': {
    id: 'spatial-context',
    displayName: 'Spatial Context',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    capabilityNote: 'Pairs local image outputs with Camera Pose anchors. Remote or signed asset URLs are rejected.',
    inputPorts: [
      { id: 'poses', label: 'Camera poses', dataType: 'CameraPose', required: true, multiple: true, maxConnections: 4096 },
      { id: 'assets', label: 'Local images', dataType: 'Image', required: true, multiple: true, maxConnections: 4096 },
    ],
    outputPorts: [
      { id: 'context', label: 'Spatial Context', dataType: 'SpatialContext', required: false },
    ],
    params: [
      { key: 'context_id', label: 'Context ID', type: 'string', required: false, default: '', placeholder: 'Defaults to node ID' },
      { key: 'role', label: 'Anchor role', type: 'enum', required: false, default: 'reference', options: [
        { label: 'Reference', value: 'reference' }, { label: 'Observation', value: 'observation' }, { label: 'Target', value: 'target' },
      ] },
    ],
  },

  'sensor-rig': {
    id: 'sensor-rig',
    displayName: 'Sensor Rig',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    capabilityNote: 'Builds a local sensor-rig description from Camera Pose inputs; optical and non-optical intrinsics rules are enforced.',
    inputPorts: [
      { id: 'poses', label: 'Sensor poses', dataType: 'CameraPose', required: true, multiple: true, maxConnections: 256 },
    ],
    outputPorts: [
      { id: 'rig', label: 'Sensor Rig', dataType: 'SensorRig', required: false },
    ],
    params: [
      { key: 'rig_id', label: 'Rig ID', type: 'string', required: false, default: '', placeholder: 'Defaults to node ID' },
      { key: 'modality', label: 'Sensor modality', type: 'enum', required: false, default: 'rgb', options: [
        { label: 'RGB', value: 'rgb' }, { label: 'Depth', value: 'depth' }, { label: 'RGB and depth', value: 'rgbd' },
        { label: 'LiDAR', value: 'lidar' }, { label: 'IMU', value: 'imu' },
      ] },
    ],
  },

  'spatial-value-validate': {
    id: 'spatial-value-validate',
    displayName: 'Spatial Value Validate',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    capabilityNote: 'Strictly validates a versioned spatial value locally. Legacy World v1 values are adapted to World v2 in memory only.',
    inputPorts: [
      { id: 'input', label: 'Spatial value', dataType: 'Any', required: true },
    ],
    outputPorts: [
      { id: 'value', label: 'Validated value', dataType: 'Any', required: false },
      { id: 'summary', label: 'Validation summary', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'expected_type', label: 'Expected type', type: 'enum', required: true, default: 'CameraPose', options: [
        { label: 'Camera pose', value: 'CameraPose' }, { label: 'Camera path', value: 'CameraPath' },
        { label: 'Spatial context', value: 'SpatialContext' }, { label: 'Depth map', value: 'DepthMap' },
        { label: 'Depth sequence', value: 'DepthSequence' }, { label: 'Point cloud', value: 'PointCloud' },
        { label: 'Sensor rig', value: 'SensorRig' }, { label: 'Sensor stream', value: 'SensorStream' },
        { label: 'Spatial session', value: 'SpatialSession' }, { label: 'World', value: 'World' },
      ] },
    ],
  },

  'reference-set': {
    id: 'reference-set',
    displayName: 'Reference set',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    // Seven role-labeled Image inputs (one per semantic reference role). The
    // handler packs connected images into a ReferenceSetBundle tagged with
    // each port's role and priority, sorted by priority descending; zero excludes.
    inputPorts: [
      { id: 'style', label: 'Style', dataType: 'Image', required: false },
      { id: 'identity', label: 'Identity', dataType: 'Image', required: false },
      { id: 'composition', label: 'Composition', dataType: 'Image', required: false },
      { id: 'pose', label: 'Pose', dataType: 'Image', required: false },
      { id: 'lighting', label: 'Lighting', dataType: 'Image', required: false },
      { id: 'subject', label: 'Subject', dataType: 'Image', required: false },
      { id: 'background', label: 'Background', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'reference_set', label: 'Reference set', dataType: 'ReferenceSet', required: false },
    ],
    params: [
      { key: 'style_weight', label: 'Style priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
      { key: 'identity_weight', label: 'Identity priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
      { key: 'composition_weight', label: 'Composition priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
      { key: 'pose_weight', label: 'Pose priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
      { key: 'lighting_weight', label: 'Lighting priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
      { key: 'subject_weight', label: 'Subject priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
      { key: 'background_weight', label: 'Background priority', type: 'float', required: false, default: 1.0, min: 0.0, max: 1.0, step: 0.05 },
    ],
  },

  'combine-text': {
    id: 'combine-text',
    displayName: 'Combine Text',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'text1', label: 'Text 1', dataType: 'Text', required: true },
      { id: 'text2', label: 'Text 2', dataType: 'Text', required: false },
      { id: 'text3', label: 'Text 3', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'separator',
        label: 'Separator',
        type: 'string',
        required: false,
        default: '\\n',
        placeholder: 'e.g. \\n or " | " or ", "', // copy-lint-ignore: shows the literal separator characters a person types
      },
      {
        key: 'template',
        label: 'Template',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: 'Optional. Use {text1}, {text2}, {text3} placeholders.',
      },
    ],
  },

  'router': {
    id: 'router',
    displayName: 'Router',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'input', label: 'Input', dataType: 'Any', required: true },
    ],
    outputPorts: [
      { id: 'out1', label: 'Out 1', dataType: 'Any', required: false },
      { id: 'out2', label: 'Out 2', dataType: 'Any', required: false },
      { id: 'out3', label: 'Out 3', dataType: 'Any', required: false },
    ],
    params: [],
  },

  'reroute': {
    id: 'reroute',
    displayName: 'Reroute',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'input', label: 'Input', dataType: 'Any', required: true },
    ],
    outputPorts: [
      { id: 'output', label: 'Output', dataType: 'Any', required: false },
    ],
    params: [],
  },

  'openrouter-universal': {
    id: 'openrouter-universal',
    displayName: 'OpenRouter',
    category: 'universal',
    apiProvider: 'openrouter',
    apiEndpoint: 'https://openrouter.ai/api/v1/chat/completions',
    envKeyName: 'OPENROUTER_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'messages', label: 'Messages', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'string',
        required: true,
        default: '',
        placeholder: 'Loading models…',
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 1.0,
        min: 0,
        max: 2,
        step: 0.1,
      },
      {
        key: 'max_tokens',
        label: 'Max tokens',
        type: 'integer',
        required: false,
        default: 4096,
        min: 1,
        max: 200000,
      },
      {
        key: 'response_format',
        label: 'Response format',
        type: 'enum',
        required: false,
        default: 'text',
        options: [
          { label: 'Text', value: 'text' },
          { label: 'JSON', value: 'json_object' },
        ],
      },
      {
        key: 'prompt_caching',
        label: 'Prompt caching',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'nous-portal-universal': {
    id: 'nous-portal-universal',
    displayName: 'Nous Portal',
    category: 'universal',
    apiProvider: 'nous',
    apiEndpoint: 'https://inference-api.nousresearch.com/v1/chat/completions',
    // No env-key field — auth is OAuth, stored by Hermes (active profile, then
    // ~/.hermes/auth.json) after `hermes model`. The backend reads it; the frontend doesn't need a key.
    envKeyName: [],
    executionPattern: 'stream',
    inputPorts: [
      { id: 'messages', label: 'Messages', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'string',
        required: true,
        default: '',
        placeholder: 'Loading models…',
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 1.0,
        min: 0,
        max: 2,
        step: 0.1,
      },
      {
        key: 'max_tokens',
        label: 'Max tokens',
        type: 'integer',
        required: false,
        default: 4096,
        min: 1,
        max: 200000,
      },
    ],
  },

  'replicate-universal': {
    id: 'replicate-universal',
    displayName: 'Replicate',
    category: 'universal',
    apiProvider: 'replicate',
    apiEndpoint: 'https://api.replicate.com/v1/predictions',
    envKeyName: 'REPLICATE_API_TOKEN',
    executionPattern: 'async-poll',
    inputPorts: [],
    outputPorts: [],
    params: [
      {
        key: 'model_id',
        label: 'Model ID',
        type: 'string',
        required: true,
        default: '',
        placeholder: 'owner/name, such as stability-ai/sdxl',
      },
    ],
  },

  'fal-universal': {
    id: 'fal-universal',
    displayName: 'FAL',
    category: 'universal',
    apiProvider: 'fal',
    apiEndpoint: 'https://queue.fal.run',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'endpoint_id',
        label: 'Endpoint',
        type: 'string',
        required: true,
        default: 'fal-ai/flux-pro/v1.1-ultra',
        placeholder: 'fal-ai/flux-pro/v1.1-ultra',
      },
    ],
  },

  // dalle-3-generate removed 2026-06: OpenAI shut down dall-e-2/dall-e-3 on 2026-05-12.
  // gpt-image-1 / gpt-image-1.5 / gpt-image-2 nodes are the replacements.

  'gpt-4o-chat': {
    id: 'gpt-4o-chat',
    displayName: 'OpenAI Chat',
    category: 'text-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/chat/completions',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'messages', label: 'Messages', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'gpt-6.1-sol',
        options: [
          { label: 'GPT-6 Astra · flagship', value: 'gpt-6-astra' },
          { label: 'GPT-6.1 Sol', value: 'gpt-6.1-sol' },
          { label: 'GPT-6 Sol', value: 'gpt-6-sol' },
          { label: 'GPT-6 Luna', value: 'gpt-6-luna' },
          { label: 'GPT-5.6 Sol', value: 'gpt-5.6-sol' },
          { label: 'GPT-5.6 Terra', value: 'gpt-5.6-terra' },
          { label: 'GPT-5.6 Luna', value: 'gpt-5.6-luna' },
          { label: 'GPT-5.5', value: 'gpt-5.5' },
          { label: 'GPT-5.4', value: 'gpt-5.4' },
          { label: 'GPT-5.4 Mini', value: 'gpt-5.4-mini' },
          { label: 'GPT-5.4 nano · shuts down April 1, 2027', value: 'gpt-5.4-nano' },
          { label: 'GPT-4o · shuts down January 14, 2027', value: 'gpt-4o' },
          { label: 'GPT-4o Mini · shuts down January 14, 2027', value: 'gpt-4o-mini' },
          { label: 'GPT-4.1 · shuts down January 14, 2027', value: 'gpt-4.1' },
          { label: 'GPT-4.1 Mini · shuts down January 14, 2027', value: 'gpt-4.1-mini' },
          { label: 'GPT-4.1 nano · shuts down October 23, 2026', value: 'gpt-4.1-nano' },
        ],
      },
      {
        key: 'reasoning_effort',
        label: 'Reasoning Effort',
        type: 'enum',
        required: false,
        default: 'medium',
        options: [
          // GPT-6 Astra and GPT-6.1 Sol return HTTP 400 for "none".
          { label: 'None', value: 'none', visibleWhen: { model: ['gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano'] } },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Extra high', value: 'xhigh' },
          // GPT-5.5 and older list no "max" (OpenAI's gpt-5.5 page).
          { label: 'Max', value: 'max', visibleWhen: { model: ['gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna'] } },
        ],
        visibleWhen: { model: ['gpt-6-astra', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5', 'gpt-5.4', 'gpt-5.4-mini', 'gpt-5.4-nano'] },
      },
      {
        key: 'max_completion_tokens',
        label: 'Max tokens',
        type: 'integer',
        required: false,
        // Reasoning tokens count toward max_completion_tokens. OpenAI's reasoning
        // guide recommends reserving at least 25,000 for reasoning and output.
        // `default` is the GPT-6 and GPT-5.6 value (the default is GPT-6.1 Sol);
        // the older models keep 4096.
        default: 25000,
        defaultBy: { model: { 'gpt-5.5': 4096, 'gpt-5.4': 4096, 'gpt-5.4-mini': 4096, 'gpt-5.4-nano': 4096, 'gpt-4o': 4096, 'gpt-4o-mini': 4096, 'gpt-4.1': 4096, 'gpt-4.1-mini': 4096, 'gpt-4.1-nano': 4096 } },
        min: 1,
        max: 128000,
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 1,
        min: 0,
        max: 2,
        step: 0.1,
        visibleWhen: { model: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano'] },
      },
      {
        key: 'top_p',
        label: 'Top P',
        type: 'float',
        required: false,
        min: 0,
        max: 1,
        step: 0.05,
        placeholder: 'Default',
        visibleWhen: { model: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano'] },
      },
      {
        key: 'frequency_penalty',
        label: 'Frequency penalty',
        type: 'float',
        required: false,
        default: 0,
        min: -2,
        max: 2,
        step: 0.1,
        visibleWhen: { model: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano'] },
      },
      {
        key: 'presence_penalty',
        label: 'Presence penalty',
        type: 'float',
        required: false,
        default: 0,
        min: -2,
        max: 2,
        step: 0.1,
        visibleWhen: { model: ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4.1-nano'] },
      },
      {
        key: 'response_format',
        label: 'Response format',
        type: 'enum',
        required: false,
        default: 'text',
        options: [
          { label: 'Text', value: 'text' },
          { label: 'JSON', value: 'json_object' },
        ],
      },
    ],
  },

  'gemini-chat': {
    id: 'gemini-chat',
    displayName: 'Gemini',
    category: 'text-gen',
    apiProvider: 'google',
    apiEndpoint: '/v1beta/models/{model}:streamGenerateContent',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'messages', label: 'Messages', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'gemini-4-argon',
        options: [
          { label: 'Gemini 4 Argon', value: 'gemini-4-argon' },
          { label: 'Gemini 3.8 Flash', value: 'gemini-3.8-flash' },
          { label: 'Gemini 3.6 Flash', value: 'gemini-3.6-flash' },
          { label: 'Gemini 3.5 Flash-Lite', value: 'gemini-3.5-flash-lite' },
          // Deprecated 2026-10-08; Google routes this id to gemini-3.6-flash.
          { label: 'Gemini 3.5 Flash · deprecated, runs Gemini 3.6 Flash', value: 'gemini-3.5-flash' },
          { label: 'Gemini 3.1 Pro · preview', value: 'gemini-3.1-pro-preview' },
          { label: 'Gemini 3 Flash · preview', value: 'gemini-3-flash-preview' },
          { label: 'Gemini 3.1 Flash-Lite · shuts down May 7, 2027', value: 'gemini-3.1-flash-lite' },
          { label: 'Gemini 2.5 Pro', value: 'gemini-2.5-pro' },
          { label: 'Gemini 2.5 Flash', value: 'gemini-2.5-flash' },
          { label: 'Gemini 2.5 Flash-Lite', value: 'gemini-2.5-flash-lite' },
        ],
      },
      {
        key: 'max_tokens',
        label: 'Max tokens',
        type: 'integer',
        required: false,
        // Gemini 4 Argon spends more of the limit on thinking; for standard tasks
        // Google says "Keep the default of 65,536 or don't set any value"
        // (ai.google.dev/gemini-api/docs/latest-model). 65,536 is also every
        // Gemini chat model's output cap. `default` is Argon's (the default
        // model); the other models keep 8192.
        default: 65536,
        defaultBy: { model: { 'gemini-3.8-flash': 8192, 'gemini-3.6-flash': 8192, 'gemini-3.5-flash-lite': 8192, 'gemini-3.5-flash': 8192, 'gemini-3.1-pro-preview': 8192, 'gemini-3-flash-preview': 8192, 'gemini-3.1-flash-lite': 8192, 'gemini-2.5-pro': 8192, 'gemini-2.5-flash': 8192, 'gemini-2.5-flash-lite': 8192 } },
        min: 1,
        max: 65536,
      },
      {
        key: 'temperature',
        label: 'Temperature',
        type: 'float',
        required: false,
        default: 1,
        min: 0,
        max: 2,
        step: 0.1,
        // Gemini 3.6 Flash, 3.5 Flash-Lite and later ignore sampling params, and
        // Google says future models will return HTTP 400 for them. Deprecated
        // 3.5 Flash is routed to 3.6 Flash, so it is hidden there too.
        visibleWhen: { model: ['gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'] },
      },
      {
        key: 'system',
        label: 'System prompt',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: 'System instructions…',
      },
      {
        key: 'thinkingLevel',
        label: 'Thinking Level',
        type: 'enum',
        required: false,
        // Shown for the models listed here (2.5 uses Thinking Budget). On 2.5 a
        // level is sent only with no budget and a non-default value (a saved one).
        default: 'medium',
        visibleWhen: { model: ['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite'] },
        options: [
          { label: 'Default', value: '' },
          // Gemini 4 Argon and Gemini 3.8 Flash reject "minimal".
          { label: 'Minimal', value: 'minimal', visibleWhen: { model: ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite'] } },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'thinkingBudget',
        label: 'Thinking budget',
        type: 'integer',
        required: false,
        visibleWhen: { model: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'] },
        placeholder: 'Token budget for thinking',
        min: 0,
        max: 65536,
      },
      {
        key: 'top_p',
        label: 'Top P',
        type: 'float',
        required: false,
        min: 0,
        max: 1,
        step: 0.05,
        placeholder: 'Default',
        visibleWhen: { model: ['gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'] },
      },
      {
        key: 'top_k',
        label: 'Top K',
        type: 'integer',
        required: false,
        placeholder: '64',
        visibleWhen: { model: ['gemini-3.1-pro-preview', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'] },
      },
      {
        key: 'stop_sequences',
        label: 'Stop sequences',
        type: 'string',
        required: false,
        placeholder: 'Comma-separated',
      },
      {
        key: 'response_format',
        label: 'Response format',
        type: 'enum',
        required: false,
        default: 'text/plain',
        options: [
          { label: 'Text', value: 'text/plain' },
          { label: 'JSON', value: 'application/json' },
        ],
      },
    ],
  },

  'kling-v2-1': {
    id: 'kling-v2-1',
    displayName: 'Kling v2.1',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/v2.1/pro/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
      { id: 'tail_image', label: 'End frame', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '5 seconds', value: '5' },
          { label: '10 seconds', value: '10' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        default: 'blur, distort, and low quality',
      },
      {
        key: 'cfg_scale',
        label: 'CFG scale',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.1,
      },
    ],
  },


  'nano-banana': {
    id: 'nano-banana',
    displayName: 'Nano Banana',
    category: 'image-gen',
    apiProvider: 'google',
    apiEndpoint: '/v1beta/models/{model}:generateContent',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true, role: 'identity' },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'gemini-3.1-flash-image',
        options: [
          { label: 'Nano Banana 2.1', value: 'gemini-nano-banana-2.1' },
          { label: 'Nano Banana 2 · 3.1 Flash', value: 'gemini-3.1-flash-image' },
          { label: 'Nano Banana 2 Lite · 3.1 Flash-Lite', value: 'gemini-3.1-flash-lite-image' },
          { label: 'Nano Banana Pro · 3 Pro', value: 'gemini-3-pro-image' },
          { label: 'Nano Banana · 2.5 Flash', value: 'gemini-2.5-flash-image' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1:1',
        options: [
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '3:2', value: '3:2' },
          { label: '2:3', value: '2:3' },
          { label: '5:4', value: '5:4' },
          { label: '4:5', value: '4:5' },
          { label: '21:9', value: '21:9' },
          { label: '1:4', value: '1:4', visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image'] } },
          { label: '4:1', value: '4:1', visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image'] } },
          { label: '1:8', value: '1:8', visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image'] } },
          { label: '8:1', value: '8:1', visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image'] } },
        ],
      },
      {
        key: 'imageSize',
        label: 'Image size',
        type: 'enum',
        required: false,
        default: '1K',
        visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image'] },
        options: [
          { label: '512', value: '512', visibleWhen: { model: ['gemini-3.1-flash-image'] } },
          { label: '1K', value: '1K' },
          { label: '2K', value: '2K', visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-3-pro-image'] } },
          { label: '4K', value: '4K', visibleWhen: { model: ['gemini-nano-banana-2.1', 'gemini-3.1-flash-image', 'gemini-3-pro-image'] } },
        ],
      },
    ],
  },

  'nano-banana-fal': {
    id: 'nano-banana-fal',
    displayName: 'Nano Banana (FAL)',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/nano-banana-2',
    envKeyName: ['GOOGLE_API_KEY', 'FAL_KEY'],
    directKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'nano-banana-2',
        options: [
          { label: 'Nano Banana 2', value: 'nano-banana-2' },
          { label: 'Nano Banana Pro', value: 'nano-banana-pro' },
          { label: 'Nano Banana · 2.5 Flash', value: 'nano-banana' },
          { label: 'Gemini 2.5 Flash Image', value: 'gemini-25-flash-image' },
          { label: 'Gemini 3 Pro Image', value: 'gemini-3-pro-image' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1:1',
        options: [
          { label: 'Auto', value: 'auto', visibleWhen: { model: ['nano-banana-2', 'nano-banana-pro'] } },
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '3:2', value: '3:2' },
          { label: '2:3', value: '2:3' },
          { label: '5:4', value: '5:4' },
          { label: '4:5', value: '4:5' },
          { label: '21:9', value: '21:9' },
          { label: '1:4', value: '1:4', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '4:1', value: '4:1', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '1:8', value: '1:8', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '8:1', value: '8:1', visibleWhen: { model: ['nano-banana-2'] } },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1K',
        visibleWhen: { model: ['nano-banana-2', 'nano-banana-pro'] },
        options: [
          { label: '0.5K', value: '0.5K', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '1K', value: '1K' },
          { label: '2K', value: '2K' },
          { label: '4K', value: '4K' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'thinking_level',
        label: 'Thinking level',
        type: 'enum',
        required: false,
        default: '',
        visibleWhen: { model: ['nano-banana-2'] },
        options: [
          { label: 'Off', value: '' },
          { label: 'Minimal', value: 'minimal' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'enable_web_search',
        label: 'Web search',
        type: 'boolean',
        required: false,
        default: false,
        visibleWhen: { model: ['nano-banana-2', 'nano-banana-pro'] },
      },
    ],
    falParams: [
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
  },

  'nano-banana-fal-edit': {
    id: 'nano-banana-fal-edit',
    displayName: 'Nano Banana Edit (FAL)',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/nano-banana-2/edit',
    envKeyName: ['GOOGLE_API_KEY', 'FAL_KEY'],
    directKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: true, multiple: true, role: 'identity' },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'nano-banana-2',
        options: [
          { label: 'Nano Banana 2', value: 'nano-banana-2' },
          { label: 'Nano Banana Pro', value: 'nano-banana-pro' },
          { label: 'Nano Banana · 2.5 Flash', value: 'nano-banana' },
          { label: 'Gemini 2.5 Flash Image', value: 'gemini-25-flash-image' },
          { label: 'Gemini 3 Pro Image', value: 'gemini-3-pro-image' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto', visibleWhen: { model: ['nano-banana-2', 'nano-banana-pro'] } },
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '3:2', value: '3:2' },
          { label: '2:3', value: '2:3' },
          { label: '5:4', value: '5:4' },
          { label: '4:5', value: '4:5' },
          { label: '21:9', value: '21:9' },
          { label: '1:4', value: '1:4', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '4:1', value: '4:1', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '1:8', value: '1:8', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '8:1', value: '8:1', visibleWhen: { model: ['nano-banana-2'] } },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1K',
        visibleWhen: { model: ['nano-banana-2', 'nano-banana-pro'] },
        options: [
          { label: '0.5K', value: '0.5K', visibleWhen: { model: ['nano-banana-2'] } },
          { label: '1K', value: '1K' },
          { label: '2K', value: '2K' },
          { label: '4K', value: '4K' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'thinking_level',
        label: 'Thinking level',
        type: 'enum',
        required: false,
        default: '',
        visibleWhen: { model: ['nano-banana-2'] },
        options: [
          { label: 'Off', value: '' },
          { label: 'Minimal', value: 'minimal' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'enable_web_search',
        label: 'Web search',
        type: 'boolean',
        required: false,
        default: false,
        visibleWhen: { model: ['nano-banana-2', 'nano-banana-pro'] },
      },
    ],
    falParams: [
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
  },

  'lyria-3': {
    id: 'lyria-3',
    displayName: 'Lyria 3',
    category: 'audio-gen',
    apiProvider: 'google',
    apiEndpoint: '/v1beta/models/{model}:generateContent',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
      { id: 'text', label: 'Lyrics', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'lyria-3-clip-preview',
        options: [
          { label: 'Lyria 3 Clip · 30s', value: 'lyria-3-clip-preview' },
          { label: 'Lyria 3 Pro · full song', value: 'lyria-3-pro-preview' },
        ],
      },
      {
        key: 'outputFormat',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'mp3',
        visibleWhen: { model: ['lyria-3-pro-preview'] },
        options: [
          { label: 'MP3', value: 'mp3' },
          { label: 'WAV', value: 'wav' },
        ],
      },
    ],
  },

  'gemini-tts': {
    id: 'gemini-tts',
    displayName: 'Gemini TTS',
    category: 'audio-gen',
    apiProvider: 'google',
    apiEndpoint: '/v1beta/models/{model}:generateContent',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'gemini-3.8-flash-tts',
        options: [
          { label: '3.1 Flash TTS · preview, shuts down November 17, 2026', value: 'gemini-3.1-flash-tts-preview' },
          { label: '2.5 Flash TTS · shuts down November 17, 2026', value: 'gemini-2.5-flash-preview-tts' },
          { label: '2.5 Pro TTS · shuts down November 17, 2026', value: 'gemini-2.5-pro-preview-tts' },
          { label: '3.8 Flash TTS', value: 'gemini-3.8-flash-tts' },
          { label: '3.8 Flash-Lite TTS', value: 'gemini-3.8-flash-lite-tts' },
        ],
      },
      {
        key: 'voiceName',
        label: 'Voice',
        type: 'enum',
        required: false,
        default: 'Kore',
        options: [
          { label: 'Zephyr · bright', value: 'Zephyr' },
          { label: 'Puck · upbeat', value: 'Puck' },
          { label: 'Charon · informative', value: 'Charon' },
          { label: 'Kore · firm', value: 'Kore' },
          { label: 'Fenrir · excitable', value: 'Fenrir' },
          { label: 'Leda · youthful', value: 'Leda' },
          { label: 'Orus · firm', value: 'Orus' },
          { label: 'Aoede · breezy', value: 'Aoede' },
          { label: 'Callirrhoe · easy-going', value: 'Callirrhoe' },
          { label: 'Autonoe · bright', value: 'Autonoe' },
          { label: 'Enceladus · breathy', value: 'Enceladus' },
          { label: 'Iapetus · clear', value: 'Iapetus' },
          { label: 'Umbriel · easy-going', value: 'Umbriel' },
          { label: 'Algieba · smooth', value: 'Algieba' },
          { label: 'Despina · smooth', value: 'Despina' },
          { label: 'Erinome · clear', value: 'Erinome' },
          { label: 'Algenib · gravelly', value: 'Algenib' },
          { label: 'Rasalgethi · informative', value: 'Rasalgethi' },
          { label: 'Laomedeia · upbeat', value: 'Laomedeia' },
          { label: 'Achernar · soft', value: 'Achernar' },
          { label: 'Alnilam · firm', value: 'Alnilam' },
          { label: 'Schedar · even', value: 'Schedar' },
          { label: 'Gacrux · mature', value: 'Gacrux' },
          { label: 'Pulcherrima · forward', value: 'Pulcherrima' },
          { label: 'Achird · friendly', value: 'Achird' },
          { label: 'Zubenelgenubi · casual', value: 'Zubenelgenubi' },
          { label: 'Vindemiatrix · gentle', value: 'Vindemiatrix' },
          { label: 'Sadachbia · lively', value: 'Sadachbia' },
          { label: 'Sadaltager · knowledgeable', value: 'Sadaltager' },
          { label: 'Sulafat · warm', value: 'Sulafat' },
        ],
      },
    ],
  },

  'gemini-embeddings': {
    id: 'gemini-embeddings',
    displayName: 'Gemini Embeddings',
    category: 'utility',
    apiProvider: 'google',
    apiEndpoint: '/v1beta/models/{model}:embedContent',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'embedding', label: 'Embedding', dataType: 'Text', required: false },
      { id: 'dimensions', label: 'Dimensions', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'gemini-embedding-001',
        options: [
          { label: 'Embedding 001 · text', value: 'gemini-embedding-001' },
          { label: 'Embedding 2 · multimodal', value: 'gemini-embedding-2-preview' },
        ],
      },
      {
        key: 'taskType',
        label: 'Task type',
        type: 'enum',
        required: false,
        default: 'SEMANTIC_SIMILARITY',
        options: [
          { label: 'Semantic similarity', value: 'SEMANTIC_SIMILARITY' },
          { label: 'Retrieval query', value: 'RETRIEVAL_QUERY' },
          { label: 'Retrieval document', value: 'RETRIEVAL_DOCUMENT' },
          { label: 'Classification', value: 'CLASSIFICATION' },
          { label: 'Clustering', value: 'CLUSTERING' },
          { label: 'Code retrieval', value: 'CODE_RETRIEVAL_QUERY' },
          { label: 'Question answering', value: 'QUESTION_ANSWERING' },
          { label: 'Fact verification', value: 'FACT_VERIFICATION' },
        ],
      },
      {
        key: 'outputDimensionality',
        label: 'Dimensions',
        type: 'enum',
        required: false,
        default: '768',
        options: [
          { label: '768', value: '768' },
          { label: '1536', value: '1536' },
          { label: '3072', value: '3072' },
        ],
      },
    ],
  },

  'gemini-omni-flash': {
    id: 'gemini-omni-flash',
    displayName: 'Gemini Omni Flash',
    category: 'video-gen',
    apiProvider: 'google',
    apiEndpoint: 'gemini-omni-1.1-flash',
    envKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'async-poll',
    capabilityNote: 'Stateful prompts edit the existing clip in place. Gemini Omni cannot extend duration; use Veo 3.1 for video extension.',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: false, multiple: true },
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
      { id: 'previous_interaction_id', label: 'Previous interaction', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
      { id: 'interaction_id', label: 'Interaction ID', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'task',
        label: 'Task',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'Auto · infer', value: '' },
          { label: 'Text to video', value: 'text_to_video' },
          { label: 'Image to video', value: 'image_to_video' },
          { label: 'Reference to video', value: 'reference_to_video' },
          { label: 'Edit', value: 'edit' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'delivery',
        label: 'Delivery',
        type: 'enum',
        required: false,
        default: 'uri',
        options: [
          { label: 'URI · recommended', value: 'uri' },
          { label: 'Inline', value: 'inline' },
        ],
      },
      {
        key: 'previous_interaction_id',
        label: 'Previous interaction',
        type: 'string',
        required: false,
        placeholder: 'Paste an ID or connect the Previous Interaction input',
      },
    ],
  },

  'veo-3': {
    id: 'veo-3',
    displayName: 'Veo 3.1',
    category: 'video-gen',
    apiProvider: 'google',
    apiEndpoint: 'veo-3.1-generate-001',
    envKeyName: ['GOOGLE_VERTEX_CREDENTIALS', 'GOOGLE_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: ['GOOGLE_VERTEX_CREDENTIALS', 'GOOGLE_API_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'First frame', dataType: 'Image', required: false, role: 'subject' },
      { id: 'last_frame', label: 'Last frame', dataType: 'Image', required: false },
      { id: 'video', label: 'Extend Video', dataType: 'Video', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
      { id: 'source_uri', label: 'Source URI', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspectRatio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '8',
        options: [
          { label: '4 seconds', value: '4' },
          { label: '6 seconds', value: '6' },
          { label: '8 seconds', value: '8' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
          { label: '4K', value: '4k', visibleWhen: { model: ['veo-3.1-generate-001', 'veo-3.1-fast-generate-001'] } },
        ],
      },
      {
        key: 'personGeneration',
        label: 'Person generation',
        type: 'enum',
        required: false,
        default: 'allow_adult',
        options: [
          { label: 'Allow all', value: 'allow_all' },
          { label: 'Allow adult', value: 'allow_adult' },
          { label: "Don’t allow", value: 'dont_allow' },
        ],
      },
    ],
    directParams: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'veo-3.1-generate-001',
        options: [
          { label: 'Veo 3.1', value: 'veo-3.1-generate-001' },
          { label: 'Veo 3.1 Fast', value: 'veo-3.1-fast-generate-001' },
          { label: 'Veo 3.1 Lite · preview on Vertex', value: 'veo-3.1-lite-generate-001' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'safety_tolerance',
        label: 'Safety tolerance',
        type: 'enum',
        required: false,
        default: '4',
        options: [
          { label: '1 · strict', value: '1' },
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
          { label: '5', value: '5' },
          { label: '6 · permissive', value: '6' },
        ],
      },
    ],
  },

  'flux-schnell': {
    id: 'flux-schnell',
    displayName: 'FLUX Schnell',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/flux/schnell',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Image size',
        type: 'enum',
        required: false,
        default: 'landscape_4_3',
        options: [
          { label: 'Square HD · 1024 × 1024', value: 'square_hd' },
          { label: 'Square · 512 × 512', value: 'square' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
        ],
      },
      {
        key: 'num_inference_steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 4,
        min: 1,
        max: 4,
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 3.5,
        min: 1.0,
        max: 5.0,
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'acceleration',
        label: 'Acceleration',
        type: 'enum',
        required: false,
        default: 'none',
        options: [
          { label: 'None', value: 'none' },
          { label: 'Regular', value: 'regular' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        min: 0,
        max: 2147483647,
      },
    ],
  },

  'flux-fill-inpaint': {
    id: 'flux-fill-inpaint',
    displayName: 'FLUX Fill (Inpaint)',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/flux-pro/v1/fill',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Base image', dataType: 'Image', required: true },
      { id: 'mask', label: 'Mask · white means edit', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      { key: 'num_images', label: 'Count', type: 'integer', required: false, default: 1, min: 1, max: 4 },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
        ],
      },
      { key: 'enhance_prompt', label: 'Enhance prompt', type: 'boolean', required: false, default: false },
      { key: 'seed', label: 'Seed', type: 'integer', required: false, placeholder: 'Random' },
    ],
  },

  'fast-sdxl': {
    id: 'fast-sdxl',
    displayName: 'Fast SDXL',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/fast-sdxl',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Image size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'num_inference_steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 25,
        min: 1,
        max: 50,
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 7.5,
        min: 1,
        max: 20,
        step: 0.5,
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'What to avoid in the image…',
      },
      {
        key: 'expand_prompt',
        label: 'Expand prompt',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'loras',
        label: 'LoRAs · JSON',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: '[{"path":"https://...safetensors","scale":1.0}]',
      },
      {
        key: 'embeddings',
        label: 'Embeddings · JSON',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: '[{"path":"https://...","tokens":["<s0>"]}]',
      },
      {
        key: 'format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
        ],
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'safety_checker_version',
        label: 'Safety checker version',
        type: 'enum',
        required: false,
        default: 'v1',
        options: [
          { label: 'v1 · default', value: 'v1' },
          { label: 'v2 · ViT', value: 'v2' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        min: 0,
        max: 4294967295,
      },
    ],
  },

  'wan-2-6-t2v': {
    id: 'wan-2-6-t2v',
    displayName: 'Wan 2.6 T2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'wan/v2.6/text-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: '2.6',
        options: [
          { label: 'WAN 2.6', value: '2.6' },
          { label: 'WAN 2.7', value: '2.7' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 5,
        options: [
          { label: '5 seconds', value: 5 },
          { label: '10 seconds', value: 10 },
          { label: '15 seconds', value: 15 },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_prompt_expansion',
        label: 'Prompt expansion',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'multi_shots',
        label: 'Multi-Shot',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'luma-ray2-t2v': {
    id: 'luma-ray2-t2v',
    displayName: 'Luma Ray 2',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/luma-dream-machine/ray-2',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '21:9', value: '21:9' },
          { label: '9:21', value: '9:21' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5s',
        options: [
          { label: '5 seconds', value: '5s' },
          { label: '9 seconds', value: '9s' },
        ],
      },
      {
        key: 'loop',
        label: 'Seamless loop',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '540p',
        options: [
          { label: '540p', value: '540p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
    ],
  },

  'ltx-video-2': {
    id: 'ltx-video-2',
    displayName: 'LTX Video 2',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ltx-2/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '6',
        options: [
          { label: '6 seconds', value: '6' },
          { label: '8 seconds', value: '8' },
          { label: '10 seconds', value: '10' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        options: [
          { label: '1080p', value: '1080p' },
          { label: '1440p', value: '1440p' },
          { label: '2160p', value: '2160p' },
        ],
      },
      {
        key: 'fps',
        label: 'FPS',
        type: 'enum',
        required: false,
        default: '25',
        options: [
          { label: '25', value: '25' },
          { label: '50', value: '50' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'worldlabs-environment': {
    id: 'worldlabs-environment',
    displayName: 'World Labs Environment',
    category: '3d-gen',
    apiProvider: 'worldlabs',
    apiEndpoint: '/marble/v1/worlds:generate',
    envKeyName: 'WORLDLABS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt / guidance', dataType: 'Text', required: false },
      { id: 'images', label: 'Image(s)', dataType: 'Image', required: false, multiple: true, role: 'composition' },
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    outputPorts: [
      { id: 'world', label: 'World', dataType: 'World', required: false },
      { id: 'panorama', label: 'Panorama', dataType: 'Image', required: false },
      { id: 'collider', label: 'Collider', dataType: 'Mesh', required: false },
      { id: 'thumbnail', label: 'Thumbnail', dataType: 'Image', required: false },
      { id: 'caption', label: 'Caption', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Marble model',
        type: 'enum',
        required: false,
        default: 'marble-1.1',
        options: [
          { label: 'Marble 1.0 Draft', value: 'marble-1.0-draft' },
          { label: 'Marble 1.0', value: 'marble-1.0' },
          { label: 'Marble 1.1', value: 'marble-1.1' },
          { label: 'Marble 1.1 Plus', value: 'marble-1.1-plus' },
        ],
      },
      {
        key: 'display_name',
        label: 'World Name',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'Optional name (64 characters max)',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        default: '',
        min: 0,
        max: 4294967295,
        placeholder: 'Random',
      },
      {
        key: 'is_pano',
        label: 'Single image is panorama',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto detect', value: 'auto' },
          { label: 'Yes', value: 'true' },
          { label: 'No', value: 'false' },
        ],
      },
      {
        key: 'reconstruct_images',
        label: 'Reconstruct Image Set',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'azimuths',
        label: 'Image Azimuths',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'Optional, such as 0, 90, 180, 270',
      },
      {
        key: 'disable_recaption',
        label: 'Use prompt verbatim',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'tags',
        label: 'Tags',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'Optional comma-separated tags',
      },
      {
        key: 'resume_operation_id',
        label: 'Resume Operation ID',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'Recover an accepted generation without starting another',
      },
      {
        key: 'existing_world_id',
        label: 'Existing World ID',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'Fetch an existing Marble world without generating another',
      },
    ],
  },

  'worldlabs-world-export': {
    id: 'worldlabs-world-export',
    displayName: 'World Labs Export',
    category: 'transform',
    apiProvider: 'worldlabs',
    apiEndpoint: '/marble/v1/worlds/{world_id}:export',
    envKeyName: 'WORLDLABS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'world', label: 'World', dataType: 'World', required: true },
    ],
    outputPorts: [
      { id: 'file', label: 'Exported 3D file', dataType: 'Mesh', required: false },
      { id: 'format', label: 'Format', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'format',
        label: 'Export format',
        type: 'enum',
        required: false,
        default: 'ply',
        options: [
          { label: 'Gaussian splat · PLY', value: 'ply' },
          { label: 'High-quality mesh · GLB', value: 'glb' },
        ],
      },
      {
        key: 'resolution',
        label: 'PLY resolution',
        type: 'enum',
        required: false,
        default: 'full_res',
        visibleWhen: { format: ['ply'] },
        options: [
          { label: 'Full resolution', value: 'full_res' },
          { label: '500K', value: '500k' },
          { label: '150K', value: '150k' },
          { label: '100K', value: '100k' },
        ],
      },
      {
        key: 'mesh_variant',
        label: 'GLB mesh variant',
        type: 'enum',
        required: false,
        default: 'textured',
        visibleWhen: { format: ['glb'] },
        options: [
          { label: 'Textured', value: 'textured' },
          { label: 'Vertex colored', value: 'vertex_colored' },
        ],
      },
      {
        key: 'resume_operation_id',
        label: 'Resume Export Operation ID',
        type: 'string',
        required: false,
        default: '',
        placeholder: 'Recover an accepted export without starting another',
      },
    ],
  },

  // Speridlabs' Idol: one image to a 3D Gaussian splat. Its maker runs it on
  // a free Hugging Face Space (ZeroGPU). Its one route is keyless: the first
  // live call (2026-10-30) ran with no token in 27.6 s. HF_TOKEN is optional
  // and gives the run the person's own ZeroGPU allowance; with it set, a run
  // may bill a PRO, Team or Enterprise account's prepaid credits past that
  // allowance (mayBillWithKey), so agents propose it instead of running it
  // (docs/model-providers/speridlabs/idol.md). Speridlabs' own Platform API
  // isn't open yet (speridlabs.com/platform, 2026-10-29); it becomes
  // routes[0] when it is. Params are the Space's /run inputs
  // (https://speridlabs-idol.hf.space/gradio_api/info, read 2026-10-29),
  // minus Random seed: the run cache would replay a random-seed run.
  'speridlabs-idol': {
    id: 'speridlabs-idol',
    displayName: 'Idol',
    // Design, PR #203, word for word.
    description: 'Turns one image into a 3D Gaussian splat you can explore. Made by Speridlabs, it runs free on Hugging Face. '
      + 'Add a Hugging Face token to use your own allowance.',
    category: '3d-gen',
    apiProvider: 'speridlabs',
    apiEndpoint: 'speridlabs/idol',
    envKeyName: [],
    directKeyName: [],
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'world', label: 'World', dataType: 'World', required: false },
    ],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'hf-space', value: 'hf-space' },
        ],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'mode',
        label: 'Input type',
        type: 'enum',
        required: false,
        default: 'synthetic',
        options: [
          { label: 'Synthetic', value: 'synthetic' },
          { label: 'Real photo', value: 'real' },
        ],
      },
      {
        key: 'gaussians',
        label: 'Gaussians',
        type: 'enum',
        required: false,
        default: 262144,
        options: [
          { label: '65,536', value: 65536 },
          { label: '131,072', value: 131072 },
          { label: '262,144', value: 262144 },
          { label: '524,288', value: 524288 },
          { label: '1,048,576', value: 1048576 },
        ],
      },
      {
        key: 'steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 50,
        min: 10,
        max: 100,
        step: 1,
      },
      {
        key: 'cfg_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 3,
        min: 0,
        max: 10,
        step: 0.1,
      },
      {
        key: 'rescale_t',
        label: 'Time shift',
        type: 'float',
        required: false,
        default: 3,
        min: 1,
        max: 6,
        step: 0.1,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        default: 42,
        min: 0,
        max: 2147483647,
      },
    ],
    routes: [
      {
        id: 'hf-space',
        provider: 'speridlabs',
        maker: true,
        keys: [],
        optionalKeys: ['HF_TOKEN'],
        mayBillWithKey: true,
        handler: 'hf-space',
        endpoint: 'speridlabs/idol',
        valueMap: {
          mode: { synthetic: 'Synthetic', real: 'Real photo' },
          gaussians: {
            65536: '65,536', 131072: '131,072', 262144: '262,144', 524288: '524,288', 1048576: '1,048,576',
          },
        },
      },
    ],
  },

  'meshy-text-to-3d': {
    id: 'meshy-text-to-3d',
    displayName: 'Meshy 6 Text-to-3D',
    category: '3d-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/meshy/v6/text-to-3d',
    envKeyName: ['MESHY_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'MESHY_API_KEY',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
      { id: 'model_url', label: 'Model URL', dataType: 'Text', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'enum',
        required: false,
        default: 'full',
        options: [
          { label: 'Preview', value: 'preview' },
          { label: 'Full', value: 'full' },
        ],
      },
      {
        key: 'model_type',
        label: 'Mesh type',
        type: 'enum',
        required: false,
        default: 'standard',
        options: [
          { label: 'Standard', value: 'standard' },
          { label: 'Low poly · shuts down October 30, 2026', value: 'lowpoly' },
          { label: 'Smart topology · Meshy T2', value: 'smart-topology' },
        ],
      },
      {
        key: 'should_remesh',
        label: 'Remesh',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'topology',
        label: 'Topology',
        type: 'enum',
        required: false,
        default: 'triangle',
        options: [
          { label: 'Triangle', value: 'triangle' },
          { label: 'Quad', value: 'quad' },
        ],
      },
      {
        key: 'target_polycount',
        label: 'Polycount',
        type: 'integer',
        required: false,
        default: 30000,
        min: 100,
        max: 300000,
      },
      {
        key: 'symmetry_mode',
        label: 'Symmetry',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Off', value: 'off' },
          { label: 'Auto', value: 'auto' },
          { label: 'On', value: 'on' },
        ],
      },
      {
        key: 'enable_pbr',
        label: 'PBR materials',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'pose_mode',
        label: 'Pose mode',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'None', value: '' },
          { label: 'A-Pose', value: 'a-pose' },
          { label: 'T-Pose', value: 't-pose' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [
      {
        key: 'ai_model',
        label: 'AI model',
        type: 'enum',
        required: false,
        default: 'latest',
        options: [
          { label: 'Latest · Meshy 7.1', value: 'latest' },
          { label: 'Meshy 6', value: 'meshy-6' },
          { label: 'Meshy 6 Lite · 2K textures', value: 'meshy-6-lite' },
          { label: 'Meshy 7.1 · needs access from Meshy', value: 'meshy-7.1' },
        ],
      },
      {
        key: 'hd_texture',
        label: 'HD Texture (4K)',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'remove_lighting',
        label: 'Remove lighting',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'target_formats',
        label: 'Output formats',
        type: 'string',
        required: false,
        default: 'glb',
        placeholder: 'glb,fbx,obj,usdz',
      },
    ],
    falParams: [
      {
        key: 'texture_prompt',
        label: 'Texture prompt',
        type: 'string',
        required: false,
        placeholder: 'Guide the texturing process',
      },
      {
        key: 'enable_prompt_expansion',
        label: 'Enhance prompt',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'meshy-image-to-3d': {
    id: 'meshy-image-to-3d',
    displayName: 'Meshy 6 Image-to-3D',
    category: '3d-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/meshy/v6/image-to-3d',
    envKeyName: ['MESHY_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'MESHY_API_KEY',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
      { id: 'model_url', label: 'Model URL', dataType: 'Text', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'topology',
        label: 'Topology',
        type: 'enum',
        required: false,
        default: 'triangle',
        options: [
          { label: 'Triangle', value: 'triangle' },
          { label: 'Quad', value: 'quad' },
        ],
      },
      {
        key: 'target_polycount',
        label: 'Polycount',
        type: 'integer',
        required: false,
        default: 30000,
        min: 100,
        max: 300000,
      },
      {
        key: 'symmetry_mode',
        label: 'Symmetry',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Off', value: 'off' },
          { label: 'Auto', value: 'auto' },
          { label: 'On', value: 'on' },
        ],
      },
      {
        key: 'should_remesh',
        label: 'Remesh',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'should_texture',
        label: 'Texture',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_pbr',
        label: 'PBR materials',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'pose_mode',
        label: 'Pose mode',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'None', value: '' },
          { label: 'A-Pose', value: 'a-pose' },
          { label: 'T-Pose', value: 't-pose' },
        ],
      },
      {
        key: 'texture_prompt',
        label: 'Texture prompt',
        type: 'string',
        required: false,
        placeholder: 'Guide the texturing process',
      },
    ],
    directParams: [
      {
        key: 'ai_model',
        label: 'AI model',
        type: 'enum',
        required: false,
        default: 'latest',
        options: [
          { label: 'Latest · Meshy 7.1', value: 'latest' },
          { label: 'Meshy 6', value: 'meshy-6' },
          { label: 'Meshy 6 Lite · 2K textures', value: 'meshy-6-lite' },
          { label: 'Meshy 7.1 · needs access from Meshy', value: 'meshy-7.1' },
        ],
      },
      {
        key: 'model_type',
        label: 'Mesh type',
        type: 'enum',
        required: false,
        default: 'standard',
        options: [
          { label: 'Standard', value: 'standard' },
          { label: 'Low poly · shuts down October 30, 2026', value: 'lowpoly' },
          { label: 'Smart topology · Meshy T2', value: 'smart-topology' },
        ],
      },
      {
        key: 'hd_texture',
        label: 'HD Texture (4K)',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'image_enhancement',
        label: 'Image enhancement',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'remove_lighting',
        label: 'Remove lighting',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'target_formats',
        label: 'Output formats',
        type: 'string',
        required: false,
        default: 'glb',
        placeholder: 'glb,fbx,obj,usdz',
      },
    ],
    falParams: [
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'meshy-multi-image-to-3d': {
    id: 'meshy-multi-image-to-3d',
    displayName: 'Meshy Multi-Image-to-3D',
    category: '3d-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/multi-image-to-3d',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'images', label: 'Images (1-4)', dataType: 'Image', required: true, multiple: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'ai_model',
        label: 'AI model',
        type: 'enum',
        required: false,
        default: 'latest',
        options: [
          { label: 'Latest · Meshy 7.1', value: 'latest' },
          { label: 'Meshy 6', value: 'meshy-6' },
          { label: 'Meshy 6 Lite · 2K textures', value: 'meshy-6-lite' },
          { label: 'Meshy 7.1 · needs access from Meshy', value: 'meshy-7.1' },
        ],
      },
      {
        key: 'should_remesh',
        label: 'Remesh',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'topology',
        label: 'Topology',
        type: 'enum',
        required: false,
        default: 'triangle',
        options: [
          { label: 'Triangle', value: 'triangle' },
          { label: 'Quad', value: 'quad' },
        ],
      },
      {
        key: 'target_polycount',
        label: 'Polycount',
        type: 'integer',
        required: false,
        default: 30000,
        min: 100,
        max: 300000,
      },
      {
        key: 'symmetry_mode',
        label: 'Symmetry · deprecated',
        type: 'enum',
        required: false,
        default: 'auto',
        hidden: true,
        options: [
          { label: 'Off', value: 'off' },
          { label: 'Auto', value: 'auto' },
          { label: 'On', value: 'on' },
        ],
      },
      {
        key: 'should_texture',
        label: 'Texture',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_pbr',
        label: 'PBR materials',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'pose_mode',
        label: 'Pose mode',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'None', value: '' },
          { label: 'A-Pose', value: 'a-pose' },
          { label: 'T-Pose', value: 't-pose' },
        ],
      },
      {
        key: 'hd_texture',
        label: 'HD Texture (4K)',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'image_enhancement',
        label: 'Image enhancement',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'remove_lighting',
        label: 'Remove lighting',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'meshy-retexture': {
    id: 'meshy-retexture',
    displayName: 'Meshy Retexture',
    category: '3d-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/retexture',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'model_url', label: 'Model URL', dataType: 'Text', required: true },
      { id: 'prompt', label: 'Style prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'ai_model',
        label: 'AI model',
        type: 'enum',
        required: false,
        default: 'latest',
        options: [
          { label: 'Latest · Meshy 7', value: 'latest' },
          { label: 'Meshy 6', value: 'meshy-6' },
          { label: 'Meshy 6 Lite', value: 'meshy-6-lite' },
          { label: 'Meshy 7 · needs access from Meshy', value: 'meshy-7' },
        ],
      },
      {
        key: 'enable_original_uv',
        label: 'Keep original UV',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_pbr',
        label: 'PBR materials',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'remove_lighting',
        label: 'Remove lighting',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'meshy-rigging': {
    id: 'meshy-rigging',
    displayName: 'Meshy Auto-Rig',
    category: '3d-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/rigging',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'model_url', label: 'Model URL', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Rigged mesh', dataType: 'Mesh', required: false },
      { id: 'task_id', label: 'Rig task ID', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'height_meters',
        label: 'Height (meters)',
        type: 'float',
        required: false,
        default: 1.7,
        min: 0.1,
        max: 5.0,
        step: 0.1,
      },
    ],
  },

  'meshy-animate': {
    id: 'meshy-animate',
    displayName: 'Meshy Animate',
    category: '3d-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/animations',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'rig_task_id', label: 'Rig Task ID', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Animated mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'action_id',
        label: 'Animation',
        type: 'enum',
        required: true,
        default: '92',
        options: [
          { label: 'Idle', value: '1' },
          { label: 'Walking', value: '2' },
          { label: 'Running', value: '3' },
          { label: 'Jumping', value: '7' },
          { label: 'Dancing', value: '10' },
          { label: 'Waving', value: '15' },
          { label: 'Sitting', value: '20' },
          { label: 'Clapping', value: '25' },
          { label: 'Punching', value: '30' },
          { label: 'Kicking', value: '35' },
          { label: 'Sword swing', value: '92' },
        ],
      },
      {
        key: 'fps',
        label: 'Output FPS',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'Default · 30', value: '' },
          { label: '24 fps', value: '24' },
          { label: '25 fps', value: '25' },
          { label: '30 fps', value: '30' },
          { label: '60 fps', value: '60' },
        ],
      },
    ],
  },

  'meshy-remesh': {
    id: 'meshy-remesh',
    displayName: 'Meshy Remesh',
    category: '3d-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/remesh',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'model_url', label: 'Model URL', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'topology',
        label: 'Topology',
        type: 'enum',
        required: false,
        default: 'triangle',
        options: [
          { label: 'Triangle', value: 'triangle' },
          { label: 'Quad', value: 'quad' },
        ],
      },
      {
        key: 'target_polycount',
        label: 'Polycount',
        type: 'integer',
        required: false,
        default: 30000,
        min: 100,
        max: 300000,
      },
      {
        key: 'target_formats',
        label: 'Output formats',
        type: 'string',
        required: false,
        default: 'glb',
        placeholder: 'glb,fbx,obj,usdz,blend,stl',
      },
      {
        key: 'resize_height',
        label: 'Resize height (m)',
        type: 'float',
        required: false,
        default: 0,
        min: 0,
        max: 100,
        step: 0.1,
        placeholder: '0 = no resize',
      },
      {
        key: 'convert_format_only',
        label: 'Convert format only',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'meshy-text-to-image': {
    id: 'meshy-text-to-image',
    displayName: 'Meshy Text-to-Image',
    category: 'image-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/text-to-image',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'ai_model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'nano-banana',
        options: [
          { label: 'Nano Banana', value: 'nano-banana' },
          { label: 'Nano Banana 2', value: 'nano-banana-2' },
          { label: 'Nano Banana Pro', value: 'nano-banana-pro' },
          { label: 'GPT Image 2', value: 'gpt-image-2' },
        ],
      },
      {
        key: 'generate_multi_view',
        label: 'Multi-View',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1:1',
        visibleWhen: { generate_multi_view: [false] },
        options: [
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
        ],
      },
      {
        key: 'pose_mode',
        label: 'Pose mode',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'None', value: '' },
          { label: 'A-Pose', value: 'a-pose' },
          { label: 'T-Pose', value: 't-pose' },
        ],
      },
    ],
  },

  'meshy-image-to-image': {
    id: 'meshy-image-to-image',
    displayName: 'Meshy Image-to-Image',
    category: 'image-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/image-to-image',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: true, multiple: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'ai_model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'nano-banana',
        options: [
          { label: 'Nano Banana', value: 'nano-banana' },
          { label: 'Nano Banana 2', value: 'nano-banana-2' },
          { label: 'Nano Banana Pro', value: 'nano-banana-pro' },
          { label: 'GPT Image 2', value: 'gpt-image-2' },
        ],
      },
      {
        key: 'generate_multi_view',
        label: 'Multi-View',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'meshy-3d-print': {
    id: 'meshy-3d-print',
    displayName: 'Meshy 3D Print',
    category: '3d-gen',
    apiProvider: 'meshy',
    apiEndpoint: '/openapi/v1/print/multi-color',
    envKeyName: 'MESHY_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'task_id', label: 'Task ID', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Print file', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'max_colors',
        label: 'Max colors',
        type: 'integer',
        required: false,
        default: 4,
        min: 1,
        max: 16,
      },
      {
        key: 'max_depth',
        label: 'Color depth',
        type: 'integer',
        required: false,
        default: 4,
        min: 3,
        max: 6,
      },
    ],
  },

  'hunyuan3d-text-to-3d': {
    id: 'hunyuan3d-text-to-3d',
    displayName: 'Hunyuan3D V3 Text-to-3D',
    category: '3d-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/hunyuan3d-v3/text-to-3d',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'generate_type',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'Normal',
        options: [
          { label: 'Normal', value: 'Normal' },
          { label: 'Low poly', value: 'LowPoly' },
          { label: 'Geometry only', value: 'Geometry' },
        ],
      },
      {
        key: 'face_count',
        label: 'Face count',
        type: 'integer',
        required: false,
        default: 500000,
        min: 40000,
        max: 1500000,
      },
      {
        key: 'enable_pbr',
        label: 'PBR materials',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'polygon_type',
        label: 'Polygon type',
        type: 'enum',
        required: false,
        default: 'triangle',
        options: [
          { label: 'Triangle', value: 'triangle' },
          { label: 'Quadrilateral', value: 'quadrilateral' },
        ],
      },
    ],
  },

  'hunyuan3d-image-to-3d': {
    id: 'hunyuan3d-image-to-3d',
    displayName: 'Hunyuan3D V3 Image-to-3D',
    category: '3d-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/hunyuan3d-v3/image-to-3d',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'front_image', label: 'Front image', dataType: 'Image', required: true },
      { id: 'back_image', label: 'Back image', dataType: 'Image', required: false },
      { id: 'left_image', label: 'Left image', dataType: 'Image', required: false },
      { id: 'right_image', label: 'Right image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'mesh', label: 'Mesh', dataType: 'Mesh', required: false },
    ],
    params: [
      {
        key: 'generate_type',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'Normal',
        options: [
          { label: 'Normal', value: 'Normal' },
          { label: 'Low poly', value: 'LowPoly' },
          { label: 'Geometry only', value: 'Geometry' },
        ],
      },
      {
        key: 'face_count',
        label: 'Face count',
        type: 'integer',
        required: false,
        default: 500000,
        min: 40000,
        max: 1500000,
      },
      {
        key: 'enable_pbr',
        label: 'PBR materials',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'polygon_type',
        label: 'Polygon type',
        type: 'enum',
        required: false,
        default: 'triangle',
        options: [
          { label: 'Triangle', value: 'triangle' },
          { label: 'Quadrilateral', value: 'quadrilateral' },
        ],
      },
    ],
  },

  'gpt-image-1-edit': {
    id: 'gpt-image-1-edit',
    displayName: 'GPT Image 1 Edit',
    category: 'image-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/images/edits',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'mask', label: 'Mask', dataType: 'Mask', required: false },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'images', label: 'All images', dataType: 'Array', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'gpt-image-2.5-sunburst',
        options: [
          { label: 'GPT Image 1 · shuts down October 23, 2026', value: 'gpt-image-1' },
          { label: 'GPT Image 1.5 · shuts down December 1, 2026', value: 'gpt-image-1.5' },
          { label: 'GPT Image 1 Mini · shuts down December 1, 2026', value: 'gpt-image-1-mini' },
          { label: 'GPT Image 2.5 Flare · fastest', value: 'gpt-image-2.5-flare' },
          { label: 'GPT Image 2.5 Sunburst · most precise edits', value: 'gpt-image-2.5-sunburst' },
        ],
      },
      {
        key: 'n',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 10,
      },
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Extra high', value: 'xhigh', visibleWhen: { model: ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'] } },
          { label: 'Max', value: 'max', visibleWhen: { model: ['gpt-image-2.5-flare', 'gpt-image-2.5-sunburst'] } },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Transparent', value: 'transparent' },
          { label: 'Opaque', value: 'opaque' },
        ],
      },
    ],
  },

  'remove-background': {
    id: 'remove-background',
    displayName: 'Remove Background',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/imageutils/rembg',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'crop_to_bbox',
        label: 'Crop to subject',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'recraft-v4-raster': {
    id: 'recraft-v4-raster',
    displayName: 'Recraft V4',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/recraft/v4/text-to-image',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'style_id',
        label: 'Style ID',
        type: 'string',
        required: false,
        placeholder: 'Custom style ID · Recraft style reference',
      },
      {
        key: 'colors',
        label: 'Color palette',
        type: 'string',
        required: false,
        placeholder: '[{"r":255,"g":0,"b":0},{"r":0,"g":255,"b":0}]',
      },
      {
        key: 'background_color',
        label: 'Background color',
        type: 'string',
        required: false,
        placeholder: '{"r":255,"g":255,"b":255}',
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'recraft-v4-svg': {
    id: 'recraft-v4-svg',
    displayName: 'Recraft V4 SVG',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/recraft/v4/text-to-vector',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'svg', label: 'SVG', dataType: 'SVG', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'style_id',
        label: 'Style ID',
        type: 'string',
        required: false,
        placeholder: 'Custom style ID · Recraft style reference',
      },
      {
        key: 'colors',
        label: 'Color palette',
        type: 'string',
        required: false,
        placeholder: '[{"r":255,"g":0,"b":0},{"r":0,"g":255,"b":0}]',
      },
      {
        key: 'background_color',
        label: 'Background color',
        type: 'string',
        required: false,
        placeholder: '{"r":255,"g":255,"b":255}',
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'quiver-arrow-generate': {
    id: 'quiver-arrow-generate',
    displayName: 'Quiver Arrow Generate',
    category: 'image-gen',
    apiProvider: 'quiver',
    apiEndpoint: '/v1/svgs/generations',
    envKeyName: 'QUIVER_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      // maxConnections:16 is the arrow-1.1-max ceiling; arrow-1 and arrow-1.1 only allow 4 refs at runtime — the backend returns 400 if exceeded.
      { id: 'references', label: 'References', dataType: 'Image', required: false, multiple: true, maxConnections: 16 },
    ],
    outputPorts: [
      { id: 'svg', label: 'SVG', dataType: 'SVG', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'arrow-1.1',
        options: [
          { label: 'Arrow 1.1 · 20 credits', value: 'arrow-1.1' },
          { label: 'Arrow 1.1 max · 25 credits', value: 'arrow-1.1-max' },
          { label: 'Arrow 1 · 30 credits, legacy', value: 'arrow-1' },
        ],
      },
      { key: 'n', label: 'Outputs', type: 'integer', required: false, default: 1, min: 1, max: 16 },
      {
        key: 'instructions',
        label: 'Instructions',
        type: 'textarea',
        required: false,
        placeholder: 'Optional style or formatting guidance, such as “thin uniform stroke, no fill”',
      },
      { key: 'temperature', label: 'Temperature', type: 'float', required: false, default: 1.0, min: 0, max: 2, step: 0.1 },
      { key: 'top_p', label: 'Top P', type: 'float', required: false, default: 1.0, min: 0, max: 1, step: 0.05 },
      { key: 'presence_penalty', label: 'Presence penalty', type: 'float', required: false, default: 0.0, min: -2, max: 2, step: 0.1 },
      { key: 'max_output_tokens', label: 'Max output tokens', type: 'integer', required: false, default: 16384, min: 1, max: 131072 },
    ],
  },

  'quiver-arrow-vectorize': {
    id: 'quiver-arrow-vectorize',
    displayName: 'Quiver Arrow Vectorize',
    category: 'image-gen',
    apiProvider: 'quiver',
    apiEndpoint: '/v1/svgs/vectorizations',
    envKeyName: 'QUIVER_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'svg', label: 'SVG', dataType: 'SVG', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'arrow-1.1',
        options: [
          { label: 'Arrow 1.1 · 15 credits', value: 'arrow-1.1' },
          { label: 'Arrow 1.1 max · 20 credits', value: 'arrow-1.1-max' },
          { label: 'Arrow 1 · 30 credits, legacy', value: 'arrow-1' },
        ],
      },
      { key: 'auto_crop', label: 'Auto-crop to subject', type: 'boolean', required: false, default: false },
      { key: 'target_size', label: 'Target size (px)', type: 'integer', required: false, default: 1024, min: 128, max: 4096 },
      { key: 'temperature', label: 'Temperature', type: 'float', required: false, default: 1.0, min: 0, max: 2, step: 0.1 },
      { key: 'top_p', label: 'Top P', type: 'float', required: false, default: 1.0, min: 0, max: 1, step: 0.05 },
      { key: 'presence_penalty', label: 'Presence penalty', type: 'float', required: false, default: 0.0, min: -2, max: 2, step: 0.1 },
      { key: 'max_output_tokens', label: 'Max output tokens', type: 'integer', required: false, default: 16384, min: 1, max: 131072 },
    ],
  },

  'minimax-t2v': {
    id: 'minimax-t2v',
    displayName: 'MiniMax T2V',
    category: 'video-gen',
    apiProvider: 'minimax',
    apiEndpoint: 'https://api.minimaxi.com/v1/video_generation',
    envKeyName: 'MINIMAX_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'MiniMax-Hailuo-2.3',
        options: [
          { label: 'Hailuo 2.3', value: 'MiniMax-Hailuo-2.3' },
          { label: 'Hailuo 2.3 Fast', value: 'MiniMax-Hailuo-2.3-Fast' },
          { label: 'Hailuo 02 · legacy', value: 'MiniMax-Hailuo-02' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 6,
        options: [
          { label: '6 seconds', value: 6 },
          { label: '10 seconds', value: 10 },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '768P',
        options: [
          { label: '768P', value: '768P' },
          { label: '1080P', value: '1080P' },
        ],
      },
    ],
  },

  'minimax-i2v': {
    id: 'minimax-i2v',
    displayName: 'MiniMax I2V',
    category: 'video-gen',
    apiProvider: 'minimax',
    apiEndpoint: 'https://api.minimaxi.com/v1/video_generation',
    envKeyName: 'MINIMAX_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'first_frame_image', label: 'First frame', dataType: 'Image', required: true, role: 'subject' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'MiniMax-Hailuo-2.3',
        options: [
          { label: 'Hailuo 2.3', value: 'MiniMax-Hailuo-2.3' },
          { label: 'Hailuo 2.3 Fast', value: 'MiniMax-Hailuo-2.3-Fast' },
          { label: 'Hailuo 02 · legacy', value: 'MiniMax-Hailuo-02' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 6,
        options: [
          { label: '6 seconds', value: 6 },
          { label: '10 seconds', value: 10 },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '768P',
        options: [
          { label: '768P', value: '768P' },
          { label: '1080P', value: '1080P' },
        ],
      },
    ],
  },

  'minimax-s2v': {
    id: 'minimax-s2v',
    displayName: 'MiniMax S2V',
    category: 'video-gen',
    apiProvider: 'minimax',
    apiEndpoint: 'https://api.minimaxi.com/v1/video_generation',
    envKeyName: 'MINIMAX_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'subject_reference', label: 'Character image', dataType: 'Image', required: true, role: 'identity' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'S2V-01',
        options: [
          { label: 'S2V-01', value: 'S2V-01' },
        ],
      },
    ],
  },

  'kling-v3': {
    id: 'kling-v3',
    displayName: 'Kling V3',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/v3/standard/text-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Start image', dataType: 'Image', required: false, role: 'subject' },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'standard',
        options: [
          { label: 'Standard', value: 'standard' },
          { label: 'Pro', value: 'pro' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '3 seconds', value: '3' },
          { label: '5 seconds', value: '5' },
          { label: '10 seconds', value: '10' },
          { label: '15 seconds', value: '15' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        default: 'blur, distort, and low quality',
      },
      {
        key: 'shot_type',
        label: 'Shot type',
        type: 'enum',
        required: false,
        default: 'customize',
        options: [
          { label: 'Customize', value: 'customize' },
          { label: 'Intelligent · auto', value: 'intelligent' },
        ],
      },
      {
        key: 'multi_prompt',
        label: 'Multi-Shot · JSON',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: '[{"prompt":"shot 1","duration":3},{"prompt":"shot 2","duration":4}]',
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'cfg_scale',
        label: 'CFG scale',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.1,
      },
    ],
  },

  'luma-ray2-i2v': {
    id: 'luma-ray2-i2v',
    displayName: 'Luma Ray 2 I2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/luma-dream-machine/ray-2/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '21:9', value: '21:9' },
          { label: '9:21', value: '9:21' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '540p',
        options: [
          { label: '540p', value: '540p' },
          { label: '720p · 2x cost', value: '720p' },
          { label: '1080p · 4x cost', value: '1080p' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5s',
        options: [
          { label: '5 seconds', value: '5s' },
          { label: '9 seconds', value: '9s' },
        ],
      },
      {
        key: 'loop',
        label: 'Seamless loop',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'wan-2-6-i2v': {
    id: 'wan-2-6-i2v',
    displayName: 'Wan 2.6 I2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'wan/v2.6/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 5,
        options: [
          { label: '5 seconds', value: 5 },
          { label: '10 seconds', value: 10 },
          { label: '15 seconds', value: 15 },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_prompt_expansion',
        label: 'Prompt expansion',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'multi_shots',
        label: 'Multi-Shot',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'video-input': {
    id: 'video-input',
    displayName: 'Video Input',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'filePath',
        label: 'File',
        type: 'file',
        required: true,
        default: '',
      },
    ],
  },
  'audio-input': {
    id: 'audio-input',
    displayName: 'Audio Input',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'filePath',
        label: 'File',
        type: 'file',
        required: true,
        default: '',
      },
    ],
  },
  'sticky-note': {
    id: 'sticky-note',
    displayName: 'Sticky Note',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [],
    params: [
      {
        key: 'content',
        label: 'Note',
        type: 'textarea',
        required: false,
        default: '',
        placeholder: 'Add a note…',
      },
      {
        key: 'color',
        label: 'Color',
        type: 'enum',
        required: false,
        default: 'yellow',
        options: [
          { label: 'Yellow', value: 'yellow' },
          { label: 'Blue', value: 'blue' },
          { label: 'Green', value: 'green' },
          { label: 'Pink', value: 'pink' },
          { label: 'Grey', value: 'grey' },
        ],
      },
    ],
  },
  'luma-ray2-flash-modify': {
    id: 'luma-ray2-flash-modify',
    displayName: 'Luma Ray 2 Flash Modify',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/luma-dream-machine/ray-2-flash/modify',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
      { id: 'image', label: 'Reference image', dataType: 'Image', required: false, role: 'style' },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'mode',
        label: 'Modification mode',
        type: 'enum',
        required: false,
        default: 'flex_1',
        options: [
          { label: 'Adhere 1 · least', value: 'adhere_1' },
          { label: 'Adhere 2', value: 'adhere_2' },
          { label: 'Adhere 3', value: 'adhere_3' },
          { label: 'Flex 1', value: 'flex_1' },
          { label: 'Flex 2', value: 'flex_2' },
          { label: 'Flex 3', value: 'flex_3' },
          { label: 'Reimagine 1', value: 'reimagine_1' },
          { label: 'Reimagine 2', value: 'reimagine_2' },
          { label: 'Reimagine 3 · most', value: 'reimagine_3' },
        ],
      },
    ],
  },
  'wan-2-6-r2v': {
    id: 'wan-2-6-r2v',
    displayName: 'Wan 2.6 R2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'wan/v2.6/reference-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'video1', label: 'Video 1', dataType: 'Video', required: true },
      { id: 'video2', label: 'Video 2', dataType: 'Video', required: false },
      { id: 'video3', label: 'Video 3', dataType: 'Video', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 5,
        options: [
          { label: '5 seconds', value: 5 },
          { label: '10 seconds', value: 10 },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'enable_prompt_expansion',
        label: 'Prompt expansion',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'multi_shots',
        label: 'Multi-Shot',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'pixverse-v4-5': {
    id: 'pixverse-v4-5',
    displayName: 'PixVerse V4.5',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/pixverse/v4.5/text-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 5,
        options: [
          { label: '5 seconds', value: 5 },
          { label: '8 seconds', value: 8 },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '360p', value: '360p' },
          { label: '540p', value: '540p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'style',
        label: 'Style',
        type: 'enum',
        required: false,
        options: [
          { label: 'None', value: '' },
          { label: 'Anime', value: 'anime' },
          { label: '3D animation', value: '3d_animation' },
          { label: 'Clay', value: 'clay' },
          { label: 'Comic', value: 'comic' },
          { label: 'Cyberpunk', value: 'cyberpunk' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },
  'seedance-v1-5': {
    id: 'seedance-v1-5',
    displayName: 'Seedance V1.5 Pro (I2V)',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/bytedance/seedance/v1.5/pro/image-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: '1.5',
        options: [
          { label: 'Seedance 1.5 Pro', value: '1.5' },
          { label: 'Seedance 1.0 Pro', value: '1.0' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '4 seconds', value: '4' },
          { label: '5 seconds', value: '5' },
          { label: '6 seconds', value: '6' },
          { label: '7 seconds', value: '7' },
          { label: '8 seconds', value: '8' },
          { label: '9 seconds', value: '9' },
          { label: '10 seconds', value: '10' },
          { label: '11 seconds', value: '11' },
          { label: '12 seconds', value: '12' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
          { label: '21:9', value: '21:9' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: 'Auto', value: 'auto' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'camera_fixed',
        label: 'Camera fixed',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py) with
    // BYTEPLUS_API_KEY, else fal. With no key set, setup suggests the fal key
    // (BytePlus doesn't serve the US and each model must be activated first).
    directRoute: { setup: 'fallback' },
  },
  'kling-o3': {
    id: 'kling-o3',
    displayName: 'Kling Omni 3',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/o3/standard/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
      { id: 'end_image', label: 'End frame', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'standard',
        options: [
          { label: 'Standard', value: 'standard' },
          { label: 'Pro', value: 'pro' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '3 seconds', value: '3' },
          { label: '5 seconds', value: '5' },
          { label: '10 seconds', value: '10' },
          { label: '15 seconds', value: '15' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        default: 'blur, distort, and low quality',
      },
      {
        key: 'cfg_scale',
        label: 'CFG scale',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.1,
      },
      {
        key: 'shot_type',
        label: 'Shot type',
        type: 'enum',
        required: false,
        default: 'customize',
        options: [
          { label: 'Customize', value: 'customize' },
          { label: 'Intelligent · auto', value: 'intelligent' },
        ],
      },
    ],
  },
  'ltx-2-3': {
    id: 'ltx-2-3',
    displayName: 'LTX 2.3',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ltx-2.3/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '6',
        options: [
          { label: '6 seconds', value: '6' },
          { label: '8 seconds', value: '8' },
          { label: '10 seconds', value: '10' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        options: [
          { label: '1080p', value: '1080p' },
          { label: '1440p', value: '1440p' },
          { label: '2160p', value: '2160p' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'fps',
        label: 'FPS',
        type: 'enum',
        required: false,
        default: '25',
        options: [
          { label: '24', value: '24' },
          { label: '25', value: '25' },
          { label: '48', value: '48' },
          { label: '50', value: '50' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'frame-extractor': {
    id: 'frame-extractor',
    displayName: 'Frame Extractor',
    category: 'transform',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'enum',
        required: false,
        default: 'first_frame',
        options: [
          { label: 'First frame', value: 'first_frame' },
          { label: 'Last frame', value: 'last_frame' },
          { label: 'Middle frame', value: 'middle_frame' },
          { label: 'At timestamp', value: 'timestamp' },
        ],
      },
      {
        key: 'timestamp',
        label: 'Timestamp (s)',
        type: 'float',
        required: false,
        default: 0,
        min: 0,
        step: 0.1,
        placeholder: '0.0',
      },
    ],
  },

  'array-builder': {
    id: 'array-builder',
    displayName: 'Array Builder',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'item1', label: 'Item 1', dataType: 'Any', required: true },
      { id: 'item2', label: 'Item 2', dataType: 'Any', required: false },
      { id: 'item3', label: 'Item 3', dataType: 'Any', required: false },
      { id: 'item4', label: 'Item 4', dataType: 'Any', required: false },
      { id: 'item5', label: 'Item 5', dataType: 'Any', required: false },
      { id: 'item6', label: 'Item 6', dataType: 'Any', required: false },
      { id: 'item7', label: 'Item 7', dataType: 'Any', required: false },
      { id: 'item8', label: 'Item 8', dataType: 'Any', required: false },
    ],
    outputPorts: [
      { id: 'array', label: 'Array', dataType: 'Array', required: false },
    ],
    params: [],
  },

  'array-selector': {
    id: 'array-selector',
    displayName: 'Array Selector',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'array', label: 'Array', dataType: 'Array', required: true },
    ],
    outputPorts: [
      { id: 'item', label: 'Item', dataType: 'Any', required: false },
    ],
    params: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'enum',
        required: false,
        default: 'first',
        options: [
          { label: 'First', value: 'first' },
          { label: 'Last', value: 'last' },
          { label: 'Random', value: 'random' },
          { label: 'By index', value: 'index' },
        ],
      },
      {
        key: 'index',
        label: 'Index',
        type: 'integer',
        required: false,
        default: 0,
        min: 0,
      },
    ],
  },

  'image-compare': {
    id: 'image-compare',
    displayName: 'Image Compare',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'imageA', label: 'Image A', dataType: 'Image', required: true },
      { id: 'imageB', label: 'Image B', dataType: 'Image', required: true },
    ],
    outputPorts: [],
    displayOutputs: [
      { id: 'imageA', label: 'Image A', dataType: 'Image', required: false },
      { id: 'imageB', label: 'Image B', dataType: 'Image', required: false },
    ],
    params: [],
  },

  'grok-imagine-video': {
    id: 'grok-imagine-video',
    displayName: 'Grok Imagine Video',
    category: 'video-gen',
    apiProvider: 'xai',
    apiEndpoint: 'https://api.x.ai/v1/videos/generations',
    envKeyName: 'XAI_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'integer',
        required: false,
        default: 5,
        min: 1,
        max: 15,
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '3:2', value: '3:2' },
          { label: '2:3', value: '2:3' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '480p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
        ],
      },
    ],
  },

  'higgsfield': {
    id: 'higgsfield',
    displayName: 'Higgsfield',
    category: 'video-gen',
    apiProvider: 'higgsfield',
    apiEndpoint: 'https://platform.higgsfield.ai/higgsfield-ai/dop/standard',
    envKeyName: 'HIGGSFIELD_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'higgsfield-ai/dop/standard',
        options: [
          { label: 'DoP Standard · text and image to video', value: 'higgsfield-ai/dop/standard' },
          { label: 'DoP Preview', value: 'higgsfield-ai/dop/preview' },
          { label: 'Kling v2.1 Pro · image to video', value: 'kling-video/v2.1/pro/image-to-video' },
          { label: 'Seedance v1 Pro · image to video', value: 'bytedance/seedance/v1/pro/image-to-video' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'integer',
        required: false,
        default: 5,
        min: 1,
        max: 15,
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
        ],
      },
    ],
  },

  'seedance-2-t2v': {
    id: 'seedance-2-t2v',
    displayName: 'Seedance 2.0 Text-to-Video',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'bytedance/seedance-2.0/text-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '4s', value: '4' },
          { label: '5s', value: '5' },
          { label: '6s', value: '6' },
          { label: '8s', value: '8' },
          { label: '10s', value: '10' },
          { label: '12s', value: '12' },
          { label: '15s', value: '15' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    falParams: [
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py): a saved
    // seed keeps the run on fal (BytePlus documents seed for Seedance 1.x
    // only). With no key set, setup suggests the fal key (BytePlus doesn't
    // serve the US and each model must be activated first).
    directRoute: { setup: 'fallback', blockedBy: ['seed'] },
  },

  'seedance-2-i2v': {
    id: 'seedance-2-i2v',
    displayName: 'Seedance 2.0 I2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'bytedance/seedance-2.0/image-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'end_image', label: 'End frame', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '4s', value: '4' },
          { label: '5s', value: '5' },
          { label: '6s', value: '6' },
          { label: '8s', value: '8' },
          { label: '10s', value: '10' },
          { label: '12s', value: '12' },
          { label: '15s', value: '15' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    falParams: [
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py): a saved
    // seed keeps the run on fal (BytePlus documents seed for Seedance 1.x
    // only). With no key set, setup suggests the fal key (BytePlus doesn't
    // serve the US and each model must be activated first).
    directRoute: { setup: 'fallback', blockedBy: ['seed'] },
  },

  'seedance-2-r2v': {
    id: 'seedance-2-r2v',
    displayName: 'Seedance 2.0 R2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'bytedance/seedance-2.0/reference-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: true, multiple: true, role: 'identity' },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '4s', value: '4' },
          { label: '6s', value: '6' },
          { label: '8s', value: '8' },
          { label: '10s', value: '10' },
          { label: '15s', value: '15' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    falParams: [
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py): a saved
    // seed keeps the run on fal (BytePlus documents seed for Seedance 1.x
    // only). With no key set, setup suggests the fal key (BytePlus doesn't
    // serve the US and each model must be activated first).
    directRoute: { setup: 'fallback', blockedBy: ['seed'] },
  },

  'seedance-2-fast-t2v': {
    id: 'seedance-2-fast-t2v',
    displayName: 'Seedance 2.0 Fast T2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'bytedance/seedance-2.0/fast/text-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '4s', value: '4' },
          { label: '5s', value: '5' },
          { label: '6s', value: '6' },
          { label: '8s', value: '8' },
          { label: '10s', value: '10' },
          { label: '12s', value: '12' },
          { label: '15s', value: '15' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    falParams: [
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py): a saved
    // seed keeps the run on fal (BytePlus documents seed for Seedance 1.x
    // only). With no key set, setup suggests the fal key (BytePlus doesn't
    // serve the US and each model must be activated first).
    directRoute: { setup: 'fallback', blockedBy: ['seed'] },
  },

  'seedance-2-fast-i2v': {
    id: 'seedance-2-fast-i2v',
    displayName: 'Seedance 2.0 Fast I2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'bytedance/seedance-2.0/fast/image-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'end_image', label: 'End frame', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '4s', value: '4' },
          { label: '5s', value: '5' },
          { label: '6s', value: '6' },
          { label: '8s', value: '8' },
          { label: '10s', value: '10' },
          { label: '12s', value: '12' },
          { label: '15s', value: '15' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    falParams: [
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py): a saved
    // seed keeps the run on fal (BytePlus documents seed for Seedance 1.x
    // only). With no key set, setup suggests the fal key (BytePlus doesn't
    // serve the US and each model must be activated first).
    directRoute: { setup: 'fallback', blockedBy: ['seed'] },
  },

  'flux-kontext': {
    id: 'flux-kontext',
    displayName: 'FLUX Kontext',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/flux-pro/kontext',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'subject' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'base',
        options: [
          { label: 'Kontext', value: 'base' },
          { label: 'Kontext Max', value: 'max' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1:1',
        options: [
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '3:2', value: '3:2' },
          { label: '2:3', value: '2:3' },
          { label: '21:9', value: '21:9' },
          { label: '9:21', value: '9:21' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 3.5,
        min: 1,
        max: 20,
        step: 0.5,
      },
      {
        key: 'enhance_prompt',
        label: 'Enhance prompt',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
        ],
      },
      {
        key: 'safety_tolerance',
        label: 'Safety',
        type: 'enum',
        required: false,
        default: '2',
        options: [
          { label: '1 · strict', value: '1' },
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
          { label: '5', value: '5' },
          { label: '6 · permissive', value: '6' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'flux-2-pro': {
    id: 'flux-2-pro',
    displayName: 'FLUX.2',
    description: "Black Forest Labs’ FLUX.2 family for text to image, covering FLUX.2 [pro], [max], [flex], [klein] 9B and [klein] 4B, plus fal’s FLUX 2 Flash. Runs on BFL or fal.ai.",
    category: 'image-gen',
    apiProvider: 'bfl',
    apiEndpoint: '/v1/flux-2-pro',
    executionPattern: 'async-poll',
    envKeyName: ['BFL_API_KEY', 'FAL_KEY'],
    directKeyName: ['BFL_API_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Black Forest Labs', value: 'bfl' },
          { label: 'fal.ai', value: 'fal' },
        ],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'pro',
        options: [
          { label: 'FLUX.2 [pro]', value: 'pro' },
          { label: 'FLUX.2 [max]', value: 'max' },
          { label: 'FLUX 2 Flash', value: 'flash' },
          { label: 'FLUX.2 [flex]', value: 'flex' },
          { label: 'FLUX.2 [klein] 9B', value: 'klein-9b' },
          { label: 'FLUX.2 [klein] 4B', value: 'klein-4b' },
        ],
      },
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'landscape_4_3',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
        ],
      },
      {
        key: 'safety_tolerance',
        label: 'Safety',
        type: 'enum',
        required: false,
        default: '2',
        options: [
          { label: '1 · strict', value: '1' },
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
          { label: '5 · permissive', value: '5' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'num_inference_steps',
        label: 'Steps · flex only',
        type: 'integer',
        required: false,
        min: 1,
        max: 50,
        step: 1,
        placeholder: 'Provider default',
        visibleWhen: { model: ['flex'] },
      },
      {
        key: 'guidance_scale',
        label: 'Guidance · flex only',
        type: 'float',
        required: false,
        min: 1.5,
        max: 10,
        step: 0.1,
        placeholder: 'Provider default',
        visibleWhen: { model: ['flex'] },
      },
    ],
    routes: [
      {
        id: 'bfl',
        provider: 'bfl',
        maker: true,
        keys: ['BFL_API_KEY'],
        handler: 'bfl',
        endpoint: '/v1/flux-2-pro',
        endpointWhen: [
          { when: { model: 'max' }, endpoint: '/v1/flux-2-max' },
          { when: { model: 'flex' }, endpoint: '/v1/flux-2-flex' },
          { when: { model: 'klein-9b' }, endpoint: '/v1/flux-2-klein-9b' },
          { when: { model: 'klein-4b' }, endpoint: '/v1/flux-2-klein-4b' },
        ],
        rename: { num_inference_steps: 'steps', guidance_scale: 'guidance' },
        valueMap: {
          safety_tolerance: { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 },
          image_size: {
            square_hd: { width: 1024, height: 1024 },
            square: { width: 512, height: 512 },
            portrait_4_3: { width: 768, height: 1024 },
            portrait_16_9: { width: 576, height: 1024 },
            landscape_4_3: { width: 1024, height: 768 },
            landscape_16_9: { width: 1024, height: 576 },
          },
        },
        rules: {
          accepts: { model: { values: ['pro', 'max', 'flex', 'klein-9b', 'klein-4b'] } },
        },
        note: 'BFL has no FLUX 2 Flash and no safety-checker switch.',
      },
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'fal-ai/flux-2-pro',
        endpointWhen: [
          { when: { model: 'max' }, endpoint: 'fal-ai/flux-2-max' },
          { when: { model: 'flash' }, endpoint: 'fal-ai/flux-2/flash' },
          { when: { model: 'flex' }, endpoint: 'fal-ai/flux-2-flex' },
          { when: { model: 'klein-9b' }, endpoint: 'fal-ai/flux-2/klein/9b' },
          { when: { model: 'klein-4b' }, endpoint: 'fal-ai/flux-2/klein/4b' },
        ],
        params: [
          {
            key: 'enable_safety_checker',
            label: 'Safety checker',
            type: 'boolean',
            required: false,
            default: true,
          },
        ],
        rules: {
          accepts: {
            model: { values: ['pro', 'max', 'flash', 'flex', 'klein-9b', 'klein-4b'] },
            num_inference_steps: { min: 2, max: 50, integer: true },
          },
        },
        paramVisibleWhen: { safety_tolerance: { model: ['pro', 'max', 'flex'] } },
      },
    ],
  },

  'gpt-image-1-5': {
    id: 'gpt-image-1-5',
    displayName: 'GPT Image 1.5',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/gpt-image-1.5',
    envKeyName: ['OPENAI_API_KEY', 'FAL_KEY'],
    directKeyName: 'OPENAI_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: '1024x1024',
        options: [
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'high',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Transparent', value: 'transparent' },
          { label: 'Opaque', value: 'opaque' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
    ],
  },

  'gpt-image-1-5-edit': {
    id: 'gpt-image-1-5-edit',
    displayName: 'GPT Image 1.5 Edit',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/gpt-image-1.5/edit',
    envKeyName: ['OPENAI_API_KEY', 'FAL_KEY'],
    directKeyName: 'OPENAI_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: true, multiple: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'high',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'input_fidelity',
        label: 'Input fidelity',
        type: 'enum',
        required: false,
        default: 'high',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Transparent', value: 'transparent' },
          { label: 'Opaque', value: 'opaque' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
    ],
  },

  'gpt-image-2-generate': {
    id: 'gpt-image-2-generate',
    displayName: 'GPT Image 2',
    category: 'image-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/images/generations',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
          { label: '2048 × 2048', value: '2048x2048' },
          { label: '2048 × 1152', value: '2048x1152' },
          { label: '3840 × 2160 · 4K landscape', value: '3840x2160' },
          { label: '2160 × 3840 · 4K portrait', value: '2160x3840' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'output_compression',
        label: 'Compression',
        type: 'integer',
        required: false,
        default: 90,
        min: 0,
        max: 100,
      },
      {
        key: 'moderation',
        label: 'Moderation',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
        ],
      },
    ],
  },

  'gpt-image-2-edit': {
    id: 'gpt-image-2-edit',
    displayName: 'GPT Image 2 Edit',
    category: 'image-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/images/edits',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      { id: 'images', label: 'Images', dataType: 'Image', required: true, multiple: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'mask', label: 'Mask', dataType: 'Mask', required: false },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
          { label: '2048 × 2048', value: '2048x2048' },
          { label: '2048 × 1152', value: '2048x1152' },
          { label: '3840 × 2160 · 4K landscape', value: '3840x2160' },
          { label: '2160 × 3840 · 4K portrait', value: '2160x3840' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'output_compression',
        label: 'Compression',
        type: 'integer',
        required: false,
        default: 90,
        min: 0,
        max: 100,
      },
      {
        key: 'moderation',
        label: 'Moderation',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
        ],
      },
    ],
  },

  'gpt-image-2-5-generate': {
    id: 'gpt-image-2-5-generate',
    displayName: 'GPT Image 2.5',
    category: 'image-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/images/generations',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      {
        id: 'prompt',
        label: 'Prompt',
        dataType: 'Text',
        required: true,
      },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      {
        id: 'image',
        label: 'Image',
        dataType: 'Image',
        required: false,
      },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'gpt-image-2.5-flare',
        options: [
          { label: 'Flare · fast', value: 'gpt-image-2.5-flare' },
          { label: 'Sunburst · most precise', value: 'gpt-image-2.5-sunburst' },
        ],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
          { label: '2048 × 2048', value: '2048x2048' },
          { label: '2048 × 1152', value: '2048x1152' },
          { label: '2560 × 1440', value: '2560x1440' },
          { label: '3840 × 2160 · 4K landscape, experimental', value: '3840x2160' },
          { label: '2160 × 3840 · 4K portrait, experimental', value: '2160x3840' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Extra high', value: 'xhigh' },
          { label: 'Max', value: 'max' },
        ],
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Opaque', value: 'opaque' },
          { label: 'Transparent · PNG or WebP', value: 'transparent' },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'output_compression',
        label: 'Compression',
        type: 'integer',
        required: false,
        default: 90,
        min: 0,
        max: 100,
      },
      {
        key: 'moderation',
        label: 'Moderation',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
        ],
      },
    ],
  },

  'gpt-image-2-5-edit': {
    id: 'gpt-image-2-5-edit',
    displayName: 'GPT Image 2.5 Edit',
    category: 'image-gen',
    apiProvider: 'openai',
    apiEndpoint: '/v1/images/edits',
    envKeyName: 'OPENAI_API_KEY',
    executionPattern: 'stream',
    inputPorts: [
      {
        id: 'images',
        label: 'Images',
        dataType: 'Image',
        required: true,
        multiple: true,
      },
      {
        id: 'prompt',
        label: 'Prompt',
        dataType: 'Text',
        required: true,
      },
      {
        id: 'mask',
        label: 'Mask',
        dataType: 'Mask',
        required: false,
      },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      {
        id: 'image',
        label: 'Image',
        dataType: 'Image',
        required: false,
      },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'gpt-image-2.5-flare',
        options: [
          { label: 'Flare · fast', value: 'gpt-image-2.5-flare' },
          { label: 'Sunburst · most precise', value: 'gpt-image-2.5-sunburst' },
        ],
      },
      {
        key: 'size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1536 × 1024', value: '1536x1024' },
          { label: '1024 × 1536', value: '1024x1536' },
          { label: '2048 × 2048', value: '2048x2048' },
          { label: '2048 × 1152', value: '2048x1152' },
          { label: '2560 × 1440', value: '2560x1440' },
          { label: '3840 × 2160 · 4K landscape, experimental', value: '3840x2160' },
          { label: '2160 × 3840 · 4K portrait, experimental', value: '2160x3840' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Extra high', value: 'xhigh' },
          { label: 'Max', value: 'max' },
        ],
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Opaque', value: 'opaque' },
          { label: 'Transparent · PNG or WebP', value: 'transparent' },
        ],
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'output_compression',
        label: 'Compression',
        type: 'integer',
        required: false,
        default: 90,
        min: 0,
        max: 100,
      },
      {
        key: 'moderation',
        label: 'Moderation',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
        ],
      },
    ],
  },

  'gpt-image-2-fal-generate': {
    id: 'gpt-image-2-fal-generate',
    displayName: 'GPT Image 2 (FAL)',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'openai/gpt-image-2',
    envKeyName: ['OPENAI_API_KEY', 'FAL_KEY'],
    directKeyName: 'OPENAI_API_KEY',
    directRoute: { rejects: { image_size: ['square', 'portrait_16_9', 'landscape_16_9'] } },
    executionPattern: 'stream',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'landscape_4_3',
        options: [
          { label: 'Square HD · 1024 × 1024', value: 'square_hd' },
          { label: 'Square · 512 × 512', value: 'square' },
          { label: 'Portrait 4:3 · 768 × 1024', value: 'portrait_4_3' },
          { label: 'Portrait 16:9 · 576 × 1024', value: 'portrait_16_9' },
          { label: 'Landscape 4:3 · 1024 × 768', value: 'landscape_4_3' },
          { label: 'Landscape 16:9 · 1024 × 576', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'high',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'partial_images',
        label: 'Preview frames',
        type: 'integer',
        required: false,
        default: 2,
        min: 0,
        max: 3,
      },
    ],
  },

  'gpt-image-2-fal-edit': {
    id: 'gpt-image-2-fal-edit',
    displayName: 'GPT Image 2 Edit (FAL)',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'openai/gpt-image-2/edit',
    envKeyName: ['OPENAI_API_KEY', 'FAL_KEY'],
    directKeyName: 'OPENAI_API_KEY',
    directRoute: { rejects: { image_size: ['square', 'portrait_16_9', 'landscape_16_9'] } },
    executionPattern: 'stream',
    inputPorts: [
      { id: 'images', label: 'Reference images', dataType: 'Image', required: true, multiple: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Square HD · 1024 × 1024', value: 'square_hd' },
          { label: 'Square · 512 × 512', value: 'square' },
          { label: 'Portrait 4:3 · 768 × 1024', value: 'portrait_4_3' },
          { label: 'Portrait 16:9 · 576 × 1024', value: 'portrait_16_9' },
          { label: 'Landscape 4:3 · 1024 × 768', value: 'landscape_4_3' },
          { label: 'Landscape 16:9 · 1024 × 576', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'quality',
        label: 'Quality',
        type: 'enum',
        required: false,
        default: 'high',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'num_images',
        label: 'Count',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'partial_images',
        label: 'Preview frames',
        type: 'integer',
        required: false,
        default: 2,
        min: 0,
        max: 3,
      },
    ],
  },

  'krea-2-generate': {
    id: 'krea-2-generate',
    displayName: 'Krea 2',
    category: 'image-gen',
    apiProvider: 'krea',
    apiEndpoint: '/generate/image/krea/krea-2/{variant}',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'style_images', label: 'Style images', dataType: 'Image', required: false, multiple: true, maxConnections: 10, role: 'style' },
      { id: 'image_style_references', label: 'Image style refs', dataType: 'Any', required: false, multiple: true, maxConnections: 10 },
      { id: 'styles', label: 'Styles', dataType: 'Any', required: false, multiple: true },
      { id: 'moodboard', label: 'Moodboard', dataType: 'Moodboard', required: false, maxConnections: 1 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'job', label: 'Job', dataType: 'Any', required: false },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'api-token',
            label: 'API key · API balance',
          },
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'api-token',
      },
      {
        key: 'variant',
        label: 'Variant',
        type: 'enum',
        required: false,
        default: 'medium',
        options: [
          { label: 'Medium', value: 'medium' },
          { label: 'Large', value: 'large' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1:1',
        options: [
          { label: '1:1', value: '1:1' },
          { label: '4:3', value: '4:3' },
          { label: '3:2', value: '3:2' },
          { label: '16:9', value: '16:9' },
          { label: '2.35:1', value: '2.35:1' },
          { label: '4:5', value: '4:5' },
          { label: '2:3', value: '2:3' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1K',
        options: [
          { label: '1K', value: '1K' },
        ],
      },
      {
        key: 'creativity',
        label: 'Creativity',
        type: 'enum',
        required: false,
        default: 'medium',
        options: [
          { label: 'Raw', value: 'raw' },
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        min: 0,
        max: 2147483647,
        placeholder: 'Random',
      },
      {
        key: 'style_reference_strength',
        label: 'Style ref strength',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'style_id',
        label: 'Style ID',
        type: 'string',
        required: false,
        placeholder: 'Existing Krea style ID',
      },
      {
        key: 'style_strength',
        label: 'Style strength',
        type: 'float',
        required: false,
        default: 1,
        min: -2,
        max: 2,
        step: 0.1,
      },
      {
        key: 'moodboard_id',
        label: 'Moodboard ID',
        type: 'string',
        required: false,
        placeholder: 'Existing Krea moodboard ID',
      },
      {
        key: 'moodboard_strength',
        label: 'Moodboard strength',
        type: 'float',
        required: false,
        default: 0.23,
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-image-style-reference': {
    id: 'krea-image-style-reference',
    displayName: 'Krea Image Style Ref',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'style' },
    ],
    outputPorts: [
      { id: 'image_style_reference', label: 'Image style ref', dataType: 'Any', required: false },
    ],
    params: [
      {
        key: 'strength',
        label: 'Strength',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.05,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-style': {
    id: 'krea-style',
    displayName: 'Krea Style',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'style', label: 'Style', dataType: 'Any', required: false },
      { id: 'style_id', label: 'Style ID', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'style_id',
        label: 'Style ID',
        type: 'string',
        required: true,
        placeholder: 'Krea style ID',
      },
      {
        key: 'strength',
        label: 'Strength',
        type: 'float',
        required: false,
        default: 1,
        min: -2,
        max: 2,
        step: 0.1,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-moodboard': {
    id: 'krea-moodboard',
    displayName: 'Krea Moodboard',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'moodboard', label: 'Moodboard', dataType: 'Any', required: false },
      { id: 'moodboard_id', label: 'Moodboard ID', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'moodboard_id',
        label: 'Moodboard ID',
        type: 'string',
        required: true,
        placeholder: 'Krea moodboard ID',
      },
      {
        key: 'strength',
        label: 'Strength',
        type: 'float',
        required: false,
        default: 0.23,
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-style-search': {
    id: 'krea-style-search',
    displayName: 'Krea Style Search',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: '/styles',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      { id: 'styles', label: 'Styles', dataType: 'Array', required: false },
      { id: 'text', label: 'Summary', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'api-token',
            label: 'API key · API balance',
          },
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'api-token',
      },
      {
        key: 'filter',
        label: 'Filter',
        type: 'enum',
        required: false,
        default: 'all',
        options: [
          { label: 'All', value: 'all' },
          { label: 'User', value: 'user' },
          { label: 'Community', value: 'community' },
          { label: 'Krea', value: 'krea' },
          { label: 'Shared', value: 'shared' },
          { label: 'Public', value: 'public' },
          { label: 'Gallery', value: 'gallery' },
        ],
      },
      {
        key: 'model',
        label: 'Model',
        type: 'string',
        required: false,
        placeholder: 'flux_dev, qwen, z-image, wan',
      },
      {
        key: 'ids',
        label: 'IDs',
        type: 'string',
        required: false,
        placeholder: 'Comma-separated style IDs',
      },
      {
        key: 'user',
        label: 'User',
        type: 'string',
        required: false,
      },
      {
        key: 'liked',
        label: 'Liked only',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'limit',
        label: 'Limit',
        type: 'integer',
        required: false,
        default: 25,
        min: 1,
        max: 1000,
      },
      {
        key: 'cursor',
        label: 'Cursor',
        type: 'string',
        required: false,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-style-train': {
    id: 'krea-style-train',
    displayName: 'Krea Style Train',
    category: 'image-gen',
    apiProvider: 'krea',
    apiEndpoint: '/styles/train',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'images', label: 'Training images', dataType: 'Image', required: true, multiple: true },
    ],
    outputPorts: [
      { id: 'style', label: 'Style', dataType: 'Any', required: false },
      { id: 'style_id', label: 'Style ID', dataType: 'Text', required: false },
      { id: 'job', label: 'Job', dataType: 'Any', required: false },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'api-token',
            label: 'API key · API balance',
          },
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'api-token',
      },
      {
        key: 'name',
        label: 'Name',
        type: 'string',
        required: true,
        placeholder: 'Style name',
      },
      {
        key: 'model',
        label: 'Training model',
        type: 'enum',
        required: false,
        default: 'flux_dev',
        options: [
          { label: 'FLUX Dev', value: 'flux_dev' },
          { label: 'FLUX Schnell', value: 'flux_schnell' },
          { label: 'Wan', value: 'wan' },
          { label: 'Wan 2.2', value: 'wan22' },
          { label: 'Qwen', value: 'qwen' },
          { label: 'Z-Image', value: 'z-image' },
          { label: 'Krea 2', value: 'k2' },
          { label: 'Krea 2 Large', value: 'k2-large' },
          { label: 'Krea 1 · Krea account', value: 'k1' },
          { label: 'LTX 2.3 22B · Krea account', value: 'ltx-23-22b' },
        ],
      },
      {
        key: 'training_type',
        label: 'Type',
        type: 'enum',
        required: false,
        default: 'Style',
        options: [
          { label: 'Style', value: 'Style' },
          { label: 'Object', value: 'Object' },
          { label: 'Character', value: 'Character' },
          { label: 'Default', value: 'Default' },
        ],
      },
      {
        key: 'trigger_word',
        label: 'Trigger word',
        type: 'string',
        required: false,
      },
      {
        key: 'max_train_steps',
        label: 'Max steps',
        type: 'integer',
        required: false,
        min: 1,
        max: 2000,
      },
      {
        key: 'learning_rate',
        label: 'Learning rate',
        type: 'float',
        required: false,
        visibleWhen: { model: ['flux_dev', 'flux_schnell', 'wan', 'wan22'] },
      },
      {
        key: 'batch_size',
        label: 'Batch size',
        type: 'integer',
        required: false,
        min: 1,
        visibleWhen: { model: ['flux_dev', 'flux_schnell', 'wan', 'wan22'] },
      },
      {
        key: 'generation_strength',
        label: 'Output strength',
        type: 'float',
        required: false,
        default: 1,
        min: -2,
        max: 2,
        step: 0.1,
      },
      {
        key: 'share_with_workspace',
        label: 'Share workspace',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-moodboard-search': {
    id: 'krea-moodboard-search',
    displayName: 'Krea Moodboards',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:list_moodboards',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      {
        id: 'moodboard',
        label: 'Moodboard',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'moodboard_id',
        label: 'Moodboard ID',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'moodboards',
        label: 'Moodboards',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'name',
        label: 'Name contains',
        type: 'string',
        required: false,
        placeholder: 'Any moodboard',
      },
      {
        key: 'strength',
        label: 'Strength',
        type: 'float',
        required: false,
        default: 0.23,
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-moodboard-create': {
    id: 'krea-moodboard-create',
    displayName: 'Krea Moodboard Create',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:create_moodboard',
    envKeyName: [],
    executionPattern: 'async-poll',
    inputPorts: [
      {
        id: 'images',
        label: 'Images',
        dataType: 'Image',
        required: true,
        multiple: true,
      },
    ],
    outputPorts: [
      {
        id: 'moodboard',
        label: 'Moodboard',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'moodboard_id',
        label: 'Moodboard ID',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'job',
        label: 'Job',
        dataType: 'Any',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'name',
        label: 'Name',
        type: 'string',
        required: false,
        placeholder: 'Moodboard name',
      },
      {
        key: 'strength',
        label: 'Strength',
        type: 'float',
        required: false,
        default: 0.23,
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-library-manage': {
    id: 'krea-library-manage',
    displayName: 'Krea Library Manage',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: '/styles/{id}',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'sync',
    inputPorts: [
      {
        id: 'id',
        label: 'Style or moodboard',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'id',
        label: 'ID',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'result',
        label: 'Result',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'api-token',
            label: 'API key · API balance',
          },
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'api-token',
      },
      {
        key: 'action',
        label: 'Action',
        type: 'enum',
        required: true,
        default: 'rename-style',
        options: [
          {
            label: 'Rename style',
            value: 'rename-style',
          },
          {
            label: 'Delete style',
            value: 'delete-style',
          },
          {
            label: 'Rename moodboard',
            value: 'rename-moodboard',
          },
          {
            label: 'Delete moodboard',
            value: 'delete-moodboard',
          },
        ],
      },
      {
        key: 'item_id',
        label: 'ID',
        type: 'string',
        required: false,
        placeholder: 'Or connect a style / moodboard',
      },
      {
        key: 'new_name',
        label: 'New name',
        type: 'string',
        required: false,
        visibleWhen: {
          action: [
            'rename-style',
            'rename-moodboard',
          ],
        },
      },
      {
        key: 'confirm_delete',
        label: 'Confirm delete',
        type: 'string',
        required: false,
        placeholder: 'Type the ID again',
        visibleWhen: {
          action: [
            'delete-style',
            'delete-moodboard',
          ],
        },
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-2.md',
  },

  'krea-3d-export': {
    id: 'krea-3d-export',
    displayName: 'Krea 3D Export',
    category: 'transform',
    apiProvider: 'krea',
    apiEndpoint: '/export/3d',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'sync',
    inputPorts: [
      {
        id: 'job',
        label: 'Krea 3D job',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'mesh',
        label: 'Mesh',
        dataType: 'Mesh',
        required: false,
      },
      {
        id: 'file',
        label: 'Model file',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'files',
        label: 'Files',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'archive',
        label: 'ZIP',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: 'file_format',
        label: 'Format',
        type: 'enum',
        required: true,
        default: 'obj',
        options: [
          {
            label: 'OBJ',
            value: 'obj',
          },
          {
            label: 'FBX',
            value: 'fbx',
          },
          {
            label: 'STL',
            value: 'stl',
          },
          {
            label: 'PLY',
            value: 'ply',
          },
        ],
      },
      {
        key: 'job_id',
        label: 'Job ID',
        type: 'string',
        required: false,
        placeholder: 'Or connect a Krea 3D job',
      },
      {
        key: 'node_app_key',
        label: 'Node app output key',
        type: 'string',
        required: false,
        placeholder: 'Only for node app jobs',
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-gateway.md#3d-export',
  },

  'krea-job-history': {
    id: 'krea-job-history',
    displayName: 'Krea Job History',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: '/jobs',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'sync',
    inputPorts: [
      {
        id: 'job',
        label: 'Job',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'jobs',
        label: 'Jobs',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'job',
        label: 'Job',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'media',
        label: 'Media',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'image',
        label: 'Image',
        dataType: 'Image',
        required: false,
      },
      {
        id: 'video',
        label: 'Video',
        dataType: 'Video',
        required: false,
      },
      {
        id: 'audio',
        label: 'Audio',
        dataType: 'Audio',
        required: false,
      },
      {
        id: 'mesh',
        label: 'Mesh',
        dataType: 'Mesh',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'api-token',
            label: 'API key · API balance',
          },
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'api-token',
      },
      {
        key: 'job_id',
        label: 'Job ID',
        type: 'string',
        required: false,
        placeholder: 'Blank lists recent jobs (API key)',
      },
      {
        key: 'status',
        label: 'Status',
        type: 'enum',
        required: false,
        default: 'any',
        options: [
          {
            label: 'Any',
            value: 'any',
          },
          {
            label: 'Completed',
            value: 'completed',
          },
          {
            label: 'Failed',
            value: 'failed',
          },
          {
            label: 'Canceled',
            value: 'cancelled',
          },
          {
            label: 'Processing',
            value: 'processing',
          },
          {
            label: 'Queued',
            value: 'queued',
          },
        ],
      },
      {
        key: 'types',
        label: 'Job types',
        type: 'string',
        required: false,
        placeholder: 'flux,k1,externalImage',
      },
      {
        key: 'limit',
        label: 'Limit',
        type: 'integer',
        required: false,
        default: 20,
        min: 1,
        max: 1000,
      },
      {
        key: 'cursor',
        label: 'Before',
        type: 'string',
        required: false,
        placeholder: 'ISO time cursor',
      },
      {
        key: 'download',
        label: 'Save media',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'download_limit',
        label: 'Save up to (jobs)',
        type: 'integer',
        required: false,
        default: 10,
        min: 1,
        max: 100,
        visibleWhen: {
          download: [
            true,
          ],
        },
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-node-app': {
    id: 'krea-node-app',
    displayName: 'Krea Node App',
    category: 'universal',
    apiProvider: 'krea',
    apiEndpoint: '/node-apps/{id}/execute',
    envKeyName: 'KREA_API_TOKEN',
    executionPattern: 'async-poll',
    inputPorts: [
      {
        id: 'images',
        label: 'Images',
        dataType: 'Image',
        required: false,
        multiple: true,
      },
      {
        id: 'text',
        label: 'Text',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'inputs',
        label: 'Inputs',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'outputs',
        label: 'Outputs',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'media',
        label: 'Media',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'image',
        label: 'Image',
        dataType: 'Image',
        required: false,
      },
      {
        id: 'video',
        label: 'Video',
        dataType: 'Video',
        required: false,
      },
      {
        id: 'audio',
        label: 'Audio',
        dataType: 'Audio',
        required: false,
      },
      {
        id: 'mesh',
        label: 'Mesh',
        dataType: 'Mesh',
        required: false,
      },
      {
        id: 'jobs',
        label: 'Jobs',
        dataType: 'Array',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'api-token',
            label: 'API key · API balance',
          },
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'api-token',
      },
      {
        key: 'node_app_version_id',
        label: 'Version',
        type: 'string',
        required: true,
        placeholder: 'Version ID from Krea, or ask your agent to list node apps',
      },
      {
        key: 'input',
        label: 'Input · JSON',
        type: 'textarea',
        required: false,
        placeholder: '{"idea": "..."}',
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-files': {
    id: 'krea-files',
    displayName: 'Krea Files',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:list_files',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      {
        id: 'files',
        label: 'Files',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'media',
        label: 'Media',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'image',
        label: 'Image',
        dataType: 'Image',
        required: false,
      },
      {
        id: 'video',
        label: 'Video',
        dataType: 'Video',
        required: false,
      },
      {
        id: 'audio',
        label: 'Audio',
        dataType: 'Audio',
        required: false,
      },
      {
        id: 'mesh',
        label: 'Mesh',
        dataType: 'Mesh',
        required: false,
      },
      {
        id: 'text',
        label: 'Text',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'summary',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'scope',
        label: 'Scope',
        type: 'enum',
        required: false,
        default: 'user',
        options: [
          {
            label: 'My files',
            value: 'user',
          },
          {
            label: 'Workspace',
            value: 'workspace',
          },
        ],
      },
      {
        key: 'file_type',
        label: 'Type',
        type: 'enum',
        required: false,
        default: 'file',
        options: [
          {
            label: 'Files',
            value: 'file',
          },
          {
            label: 'Assets',
            value: 'asset',
          },
          {
            label: 'Folders',
            value: 'folder',
          },
          {
            label: 'Moodboards',
            value: 'moodboard',
          },
          {
            label: 'Styles',
            value: 'style',
          },
          {
            label: 'Sessions',
            value: 'session',
          },
          {
            label: 'Collections',
            value: 'collection',
          },
          {
            label: 'Anything',
            value: 'any',
          },
        ],
      },
      {
        key: 'filename',
        label: 'Name contains',
        type: 'string',
        required: false,
      },
      {
        key: 'tags',
        label: 'Tags · all of',
        type: 'string',
        required: false,
        placeholder: 'comma,separated',
      },
      {
        key: 'folder_uri',
        label: 'Folder',
        type: 'string',
        required: false,
        placeholder: 'folder:<uuid>',
      },
      {
        key: 'limit',
        label: 'Limit',
        type: 'integer',
        required: false,
        default: 25,
        min: 1,
        max: 200,
      },
      {
        key: 'download',
        label: 'Bring contents in',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-files-save': {
    id: 'krea-files-save',
    displayName: 'Save to Krea Files',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:write_files_upload',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      {
        id: 'media',
        label: 'Media',
        dataType: 'Any',
        required: false,
        multiple: true,
      },
      {
        id: 'text',
        label: 'Text',
        dataType: 'Text',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'uris',
        label: 'Krea Files',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'name',
        label: 'Name',
        type: 'string',
        required: false,
        placeholder: 'Keeps the file name when blank',
      },
      {
        key: 'folder',
        label: 'Folder',
        type: 'string',
        required: false,
        placeholder: 'Created if missing',
      },
      {
        key: 'scope',
        label: 'Scope',
        type: 'enum',
        required: false,
        default: 'user',
        options: [
          {
            label: 'My files',
            value: 'user',
          },
          {
            label: 'Workspace',
            value: 'workspace',
          },
        ],
      },
      {
        key: 'tags',
        label: 'Tags',
        type: 'string',
        required: false,
        placeholder: 'comma,separated',
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-nodes-workflow': {
    id: 'krea-nodes-workflow',
    displayName: 'Krea Nodes Workflow',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:create_node_workflow',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      {
        id: 'workflow',
        label: 'Workflow spec',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'workflow',
        label: 'Workflow',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'url',
        label: 'Link',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'action',
        label: 'Action',
        type: 'enum',
        required: true,
        default: 'create',
        options: [
          {
            label: 'Create in Krea Nodes',
            value: 'create',
          },
          {
            label: 'Read a workflow',
            value: 'read',
          },
          {
            label: 'Edit a workflow',
            value: 'update',
          },
        ],
      },
      {
        key: 'name',
        label: 'Name',
        type: 'string',
        required: false,
        visibleWhen: {
          action: [
            'create',
          ],
        },
      },
      {
        key: 'spec',
        label: 'Nodes and edges · JSON',
        type: 'textarea',
        required: false,
        placeholder: '{"nodes": [...], "edges": [...]}',
        visibleWhen: {
          action: [
            'create',
          ],
        },
      },
      {
        key: 'workflow_id',
        label: 'Workflow ID or link',
        type: 'string',
        required: false,
        visibleWhen: {
          action: [
            'read',
            'update',
          ],
        },
      },
      {
        key: 'read_mode',
        label: 'Detail',
        type: 'enum',
        required: false,
        default: 'list',
        options: [
          {
            label: 'Summary',
            value: 'summary',
          },
          {
            label: 'Nodes',
            value: 'list',
          },
          {
            label: 'Full',
            value: 'detail',
          },
        ],
        visibleWhen: {
          action: [
            'read',
          ],
        },
      },
      {
        key: 'operations',
        label: 'Operations (JSON)',
        type: 'textarea',
        required: false,
        visibleWhen: {
          action: [
            'update',
          ],
        },
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-agent': {
    id: 'krea-agent',
    displayName: 'Krea Agent',
    category: 'universal',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:send_agent_message',
    envKeyName: [],
    executionPattern: 'async-poll',
    inputPorts: [
      {
        id: 'prompt',
        label: 'Prompt',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'attachments',
        label: 'Attachments',
        dataType: 'Image',
        required: false,
        multiple: true,
        maxConnections: 20,
      },
      {
        id: 'session',
        label: 'Continue session',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'media',
        label: 'Media',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'image',
        label: 'Image',
        dataType: 'Image',
        required: false,
      },
      {
        id: 'video',
        label: 'Video',
        dataType: 'Video',
        required: false,
      },
      {
        id: 'audio',
        label: 'Audio',
        dataType: 'Audio',
        required: false,
      },
      {
        id: 'mesh',
        label: 'Mesh',
        dataType: 'Mesh',
        required: false,
      },
      {
        id: 'text',
        label: 'Reply',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'session',
        label: 'Session',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'url',
        label: 'Session link',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'prompt',
        label: 'Prompt',
        type: 'textarea',
        required: false,
      },
      {
        key: 'name',
        label: 'Session name',
        type: 'string',
        required: false,
      },
      {
        key: 'session_id',
        label: 'Session ID',
        type: 'string',
        required: false,
        placeholder: 'Continue an existing session',
      },
      {
        key: 'effort',
        label: 'Effort',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          {
            label: 'Auto',
            value: 'auto',
          },
          {
            label: 'Fast',
            value: 'fast',
          },
          {
            label: 'Default',
            value: 'default',
          },
          {
            label: 'High',
            value: 'high',
          },
          {
            label: 'Extra high',
            value: 'xhigh',
          },
        ],
      },
      {
        key: 'model',
        label: 'Model',
        type: 'string',
        required: false,
        placeholder: 'Auto; must be in your plan',
      },
      {
        key: 'wait_seconds',
        label: 'Wait up to (s)',
        type: 'integer',
        required: false,
        default: 900,
        min: 30,
        max: 3600,
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-desktop': {
    id: 'krea-desktop',
    displayName: 'Krea Desktop Apps',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: 'mcp:call_desktop_tool',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      {
        id: 'job',
        label: 'Krea job',
        dataType: 'Any',
        required: false,
      },
    ],
    outputPorts: [
      {
        id: 'result',
        label: 'Result',
        dataType: 'Any',
        required: false,
      },
      {
        id: 'image',
        label: 'Frame',
        dataType: 'Image',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        options: [
          {
            value: 'mcp',
            label: 'Krea account · workspace compute',
          },
        ],
        default: 'mcp',
      },
      {
        key: 'action',
        label: 'Action',
        type: 'enum',
        required: true,
        default: 'list-apps',
        options: [
          {
            label: 'List connected apps',
            value: 'list-apps',
          },
          {
            label: 'List an app’s tools',
            value: 'list-tools',
          },
          {
            label: 'Run a tool',
            value: 'call-tool',
          },
        ],
      },
      {
        key: 'app_id',
        label: 'App ID',
        type: 'string',
        required: false,
        visibleWhen: {
          action: [
            'list-tools',
            'call-tool',
          ],
        },
      },
      {
        key: 'tool',
        label: 'Tool',
        type: 'string',
        required: false,
        placeholder: 'ae.addLayer',
        visibleWhen: {
          action: [
            'call-tool',
          ],
        },
      },
      {
        key: 'input',
        label: 'Tool input · JSON',
        type: 'textarea',
        required: false,
        visibleWhen: {
          action: [
            'call-tool',
          ],
        },
      },
      {
        key: 'output_index',
        label: 'Job output index',
        type: 'integer',
        required: false,
        default: 0,
        min: 0,
        visibleWhen: {
          action: [
            'call-tool',
          ],
        },
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'krea-usage': {
    id: 'krea-usage',
    displayName: 'Krea Usage',
    category: 'analyzer',
    apiProvider: 'krea',
    apiEndpoint: '/usage',
    envKeyName: 'KREA_USAGE_KEY',
    executionPattern: 'sync',
    inputPorts: [],
    outputPorts: [
      {
        id: 'jobs',
        label: 'Jobs',
        dataType: 'Array',
        required: false,
      },
      {
        id: 'total',
        label: 'Compute units',
        dataType: 'Text',
        required: false,
      },
      {
        id: 'text',
        label: 'Summary',
        dataType: 'Text',
        required: false,
      },
    ],
    params: [
      {
        key: 'start_date',
        label: 'From',
        type: 'string',
        required: false,
        placeholder: '2026-10-01 (default: 7 days ago)',
      },
      {
        key: 'end_date',
        label: 'To',
        type: 'string',
        required: false,
        placeholder: 'Default: now',
      },
    ],
    docUrl: 'docs/model-providers/krea/krea-workspace.md',
  },

  'clarity-upscaler': {
    id: 'clarity-upscaler',
    displayName: 'Clarity Upscaler',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/clarity-upscaler',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'prompt',
        label: 'Enhancement prompt',
        type: 'string',
        required: false,
        default: 'masterpiece, best quality, highres',
      },
      {
        key: 'upscale_factor',
        label: 'Upscale factor',
        type: 'float',
        required: false,
        default: 2,
        min: 1,
        max: 4,
        step: 0.5,
      },
      {
        key: 'creativity',
        label: 'Creativity · added detail',
        type: 'float',
        required: false,
        default: 0.35,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'resemblance',
        label: 'Resemblance · fidelity',
        type: 'float',
        required: false,
        default: 0.6,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'num_inference_steps',
        label: 'Steps',
        type: 'integer',
        required: false,
        default: 18,
        min: 10,
        max: 50,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'seedvr-video-upscale': {
    id: 'seedvr-video-upscale',
    displayName: 'SeedVR2 Video Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/seedvr/upscale/video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'upscale_mode',
        label: 'Mode',
        type: 'enum',
        required: false,
        default: 'factor',
        options: [
          { label: 'Factor · multiplier', value: 'factor' },
          { label: 'Target resolution', value: 'target' },
        ],
      },
      {
        key: 'upscale_factor',
        label: 'Upscale factor',
        type: 'float',
        required: false,
        default: 2,
        min: 1,
        max: 4,
        step: 0.5,
      },
      {
        key: 'target_resolution',
        label: 'Target resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
          { label: '1440p', value: '1440p' },
          { label: '2160p · 4K', value: '2160p' },
        ],
      },
      {
        key: 'noise_scale',
        label: 'Noise scale',
        type: 'float',
        required: false,
        default: 0.1,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'output_quality',
        label: 'Output quality',
        type: 'enum',
        required: false,
        default: 'high',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
          { label: 'Maximum', value: 'maximum' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'seedvr2-upscale': {
    id: 'seedvr2-upscale',
    displayName: 'SeedVR2 Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/seedvr/upscale/image',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Upscaled image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'upscale_mode',
        label: 'Mode',
        type: 'enum',
        required: false,
        default: 'factor',
        options: [
          { label: 'Factor', value: 'factor' },
          { label: 'Target resolution', value: 'target' },
        ],
      },
      {
        key: 'upscale_factor',
        label: 'Factor',
        type: 'float',
        required: false,
        default: 2,
        min: 1,
        max: 4,
        step: 0.5,
        visibleWhen: { upscale_mode: ['factor'] },
      },
      {
        key: 'target_resolution',
        label: 'Target resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        visibleWhen: { upscale_mode: ['target'] },
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
          { label: '1440p', value: '1440p' },
          { label: '2160p · 4K', value: '2160p' },
        ],
      },
      {
        key: 'noise_scale',
        label: 'Noise scale',
        type: 'float',
        required: false,
        default: 0.1,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'jpg',
        options: [
          { label: 'JPG', value: 'jpg' },
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'seedream-4-5': {
    id: 'seedream-4-5',
    displayName: 'Seedream 4.5',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/bytedance/seedream/v4.5/text-to-image',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'References', dataType: 'Image', required: false, multiple: true, maxConnections: 10 },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: '4.5',
        options: [
          { label: 'Seedream 4.5', value: '4.5' },
          { label: 'Seedream 5.0 Lite', value: '5.0-lite' },
        ],
      },
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD · 2048 × 2048', value: 'square_hd' },
          { label: 'Square · 512 × 512', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
          { label: 'Auto 2K', value: 'auto_2K' },
          { label: 'Auto 4K', value: 'auto_4K' },
          { label: 'Auto 3K', value: 'auto_3K', visibleWhen: { model: ['5.0-lite'] } },
        ],
      },
      {
        key: 'num_images',
        label: 'Generations',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 6,
      },
      {
        key: 'max_images',
        label: 'Images per generation',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 6,
      },
    ],
    falParams: [
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'seed',
        visibleWhen: { model: ['4.5'] },
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus.py): a saved seed
    // keeps the run on fal (ModelArk has no seed), and so does a size
    // ModelArk can't render exactly: 4.5 and 5.0 lite take "WxH" with
    // 3,686,400 to 16,777,216 pixels and a 1/16 to 16 ratio. With no key
    // set, setup suggests the fal key (BytePlus doesn't serve the US).
    directRoute: {
      setup: 'fallback',
      blockedBy: ['seed'],
      size: { param: 'image_size', minPixels: 3686400, maxPixels: 16777216, maxAspect: 16, unsupported: ['square'] },
      // ModelArk always runs its own content filter, so fal's safety checker
      // switched off keeps the run on fal.
      accepts: { enable_safety_checker: { values: [true] } },
    },
  },

  'ideogram-v4': {
    id: 'ideogram-v4',
    displayName: 'Ideogram 4',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'ideogram/v4',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [],
    falParams: [
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'BALANCED',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Balanced', value: 'BALANCED' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'expansion_model',
        label: 'Prompt expansion',
        type: 'enum',
        required: false,
        default: 'Medium',
        options: [
          { label: 'None · no expansion fee', value: 'None' },
          { label: 'Medium', value: 'Medium' },
          { label: 'Large', value: 'Large' },
        ],
      },
      {
        key: 'acceleration',
        label: 'Acceleration',
        type: 'enum',
        required: false,
        default: 'none',
        options: [
          { label: 'None', value: 'none' },
          { label: 'Low', value: 'low' },
          { label: 'Regular', value: 'regular' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
        ],
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    directParams: [
      {
        key: 'resolution',
        label: 'Resolution (2K)',
        type: 'enum',
        required: false,
        default: '2048x2048',
        options: [
          { label: '2048 × 2048', value: '2048x2048' },
          { label: '1440 × 2880', value: '1440x2880' },
          { label: '2880 × 1440', value: '2880x1440' },
          { label: '1664 × 2496', value: '1664x2496' },
          { label: '2496 × 1664', value: '2496x1664' },
          { label: '1792 × 2240', value: '1792x2240' },
          { label: '2240 × 1792', value: '2240x1792' },
          { label: '1440 × 2560', value: '1440x2560' },
          { label: '2560 × 1440', value: '2560x1440' },
          { label: '1600 × 2560', value: '1600x2560' },
          { label: '2560 × 1600', value: '2560x1600' },
          { label: '1728 × 2304', value: '1728x2304' },
          { label: '2304 × 1728', value: '2304x1728' },
          { label: '1296 × 3168', value: '1296x3168' },
          { label: '3168 × 1296', value: '3168x1296' },
          { label: '1152 × 2944', value: '1152x2944' },
          { label: '2944 × 1152', value: '2944x1152' },
          { label: '1248 × 3328', value: '1248x3328' },
          { label: '3328 × 1248', value: '3328x1248' },
          { label: '1280 × 3072', value: '1280x3072' },
          { label: '3072 × 1280', value: '3072x1280' },
          { label: '1024 × 3072', value: '1024x3072' },
          { label: '3072 × 1024', value: '3072x1024' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'enable_copyright_detection',
        label: 'Copyright detection',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'ideogram-edit': {
    id: 'ideogram-edit',
    displayName: 'Ideogram Edit (Inpaint)',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ideogram/v3/edit',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Base Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'mask', label: 'Mask · black means edit', dataType: 'Image', required: true },
      { id: 'images', label: 'Style refs', dataType: 'Image', required: false, multiple: true, role: 'style' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'BALANCED',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Balanced', value: 'BALANCED' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'expand_prompt',
        label: 'Magic prompt',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    directParams: [
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'magic_prompt',
        label: 'Magic prompt',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'On', value: 'ON' },
          { label: 'Off', value: 'OFF' },
        ],
      },
    ],
  },

  'ideogram-remix': {
    id: 'ideogram-remix',
    displayName: 'Ideogram Remix',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ideogram/v3/remix',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Source Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'images', label: 'Style refs', dataType: 'Image', required: false, multiple: true, role: 'style' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [],
    falParams: [
      {
        key: 'strength',
        label: 'Image strength',
        type: 'float',
        required: false,
        default: 0.8,
        min: 0,
        max: 1,
        step: 0.05,
      },
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'style',
        label: 'Style',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'General', value: 'GENERAL' },
          { label: 'Realistic', value: 'REALISTIC' },
          { label: 'Design', value: 'DESIGN' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'BALANCED',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Balanced', value: 'BALANCED' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'expand_prompt',
        label: 'Magic prompt',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    directParams: [
      {
        key: 'image_weight',
        label: 'Image weight',
        type: 'integer',
        required: false,
        min: 1,
        max: 100,
        placeholder: 'Auto (from prompt)',
      },
      {
        key: 'resolution',
        label: 'Resolution (2K)',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'Auto', value: '' },
          { label: '2048 × 2048', value: '2048x2048' },
          { label: '1440 × 2880', value: '1440x2880' },
          { label: '2880 × 1440', value: '2880x1440' },
          { label: '1664 × 2496', value: '1664x2496' },
          { label: '2496 × 1664', value: '2496x1664' },
          { label: '1792 × 2240', value: '1792x2240' },
          { label: '2240 × 1792', value: '2240x1792' },
          { label: '1440 × 2560', value: '1440x2560' },
          { label: '2560 × 1440', value: '2560x1440' },
          { label: '1600 × 2560', value: '1600x2560' },
          { label: '2560 × 1600', value: '2560x1600' },
          { label: '1728 × 2304', value: '1728x2304' },
          { label: '2304 × 1728', value: '2304x1728' },
          { label: '1296 × 3168', value: '1296x3168' },
          { label: '3168 × 1296', value: '3168x1296' },
          { label: '1152 × 2944', value: '1152x2944' },
          { label: '2944 × 1152', value: '2944x1152' },
          { label: '1248 × 3328', value: '1248x3328' },
          { label: '3328 × 1248', value: '3328x1248' },
          { label: '1280 × 3072', value: '1280x3072' },
          { label: '3072 × 1280', value: '3072x1280' },
          { label: '1024 × 3072', value: '1024x3072' },
          { label: '3072 × 1024', value: '3072x1024' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'enable_copyright_detection',
        label: 'Copyright detection',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },

  'ideogram-reframe': {
    id: 'ideogram-reframe',
    displayName: 'Ideogram Reframe (Outpaint)',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ideogram/v3/reframe',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'image', label: 'Source Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'images', label: 'Style refs', dataType: 'Image', required: false, multiple: true, role: 'style' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'image_size',
        label: 'Target size',
        type: 'enum',
        required: true,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'style',
        label: 'Style',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'General', value: 'GENERAL' },
          { label: 'Realistic', value: 'REALISTIC' },
          { label: 'Design', value: 'DESIGN' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'BALANCED',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Balanced', value: 'BALANCED' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
    ],
    directParams: [
      {
        key: 'resolution',
        label: 'Target resolution',
        type: 'enum',
        required: true,
        default: '1024x1024',
        options: [
          { label: '1024 × 1024', value: '1024x1024' },
          { label: '1280 × 800', value: '1280x800' },
          { label: '800 × 1280', value: '800x1280' },
          { label: '1344 × 768', value: '1344x768' },
          { label: '768 × 1344', value: '768x1344' },
          { label: '1152 × 896', value: '1152x896' },
          { label: '896 × 1152', value: '896x1152' },
          { label: '1216 × 832', value: '1216x832' },
          { label: '832 × 1216', value: '832x1216' },
          { label: '1536 × 640', value: '1536x640' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
    ],
  },

  'ideogram-replace-background': {
    id: 'ideogram-replace-background',
    displayName: 'Ideogram Replace Background',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ideogram/v3/replace-background',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'prompt', label: 'New Background', dataType: 'Text', required: true },
      { id: 'image', label: 'Subject Image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'images', label: 'Style refs', dataType: 'Image', required: false, multiple: true, role: 'style' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'style',
        label: 'Style',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'General', value: 'GENERAL' },
          { label: 'Realistic', value: 'REALISTIC' },
          { label: 'Design', value: 'DESIGN' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'BALANCED',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Balanced', value: 'BALANCED' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'expand_prompt',
        label: 'Magic prompt',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    directParams: [
      {
        key: 'magic_prompt',
        label: 'Magic prompt',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'On', value: 'ON' },
          { label: 'Off', value: 'OFF' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
    ],
  },

  'ideogram-character': {
    id: 'ideogram-character',
    displayName: 'Ideogram Character',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ideogram/character',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'character', label: 'Character', dataType: 'Character', required: false },
      { id: 'reference_images', label: 'Character Refs', dataType: 'Image', required: false, multiple: true, role: 'identity' },
      { id: 'images', label: 'Style refs', dataType: 'Image', required: false, multiple: true, role: 'style' },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'style',
        label: 'Style',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'Realistic', value: 'REALISTIC' },
          { label: 'Fiction', value: 'FICTION' },
        ],
      },
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'BALANCED',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Balanced', value: 'BALANCED' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'expand_prompt',
        label: 'Magic prompt',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    directParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1x1',
        options: [
          { label: '1:1', value: '1x1' },
          { label: '16:9', value: '16x9' },
          { label: '9:16', value: '9x16' },
          { label: '4:3', value: '4x3' },
          { label: '3:4', value: '3x4' },
          { label: '3:2', value: '3x2' },
          { label: '2:3', value: '2x3' },
          { label: '16:10', value: '16x10' },
          { label: '10:16', value: '10x16' },
          { label: '5:4', value: '5x4' },
          { label: '4:5', value: '4x5' },
          { label: '2:1', value: '2x1' },
          { label: '1:2', value: '1x2' },
          { label: '3:1', value: '3x1' },
          { label: '1:3', value: '1x3' },
        ],
      },
      {
        key: 'style_type',
        label: 'Style type',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'Realistic', value: 'REALISTIC' },
          { label: 'Fiction', value: 'FICTION' },
        ],
      },
      {
        key: 'magic_prompt',
        label: 'Magic prompt',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'On', value: 'ON' },
          { label: 'Off', value: 'OFF' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'custom_model_uri',
        label: 'Custom model URI',
        type: 'string',
        required: false,
        placeholder: 'From an Ideogram Train Model node',
      },
    ],
  },

  'ideogram-upscale': {
    id: 'ideogram-upscale',
    displayName: 'Ideogram Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ideogram/upscale',
    envKeyName: ['IDEOGRAM_API_KEY', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'IDEOGRAM_API_KEY',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Guidance · optional', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'resemblance',
        label: 'Resemblance',
        type: 'integer',
        required: false,
        default: 50,
        min: 1,
        max: 100,
      },
      {
        key: 'detail',
        label: 'Detail',
        type: 'integer',
        required: false,
        default: 50,
        min: 1,
        max: 100,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'expand_prompt',
        label: 'Magic prompt',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
    directParams: [
      {
        key: 'magic_prompt',
        label: 'Magic prompt',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'On', value: 'ON' },
          { label: 'Off', value: 'OFF' },
        ],
      },
    ],
  },

  'ideogram-describe': {
    id: 'ideogram-describe',
    displayName: 'Ideogram Describe',
    category: 'analyzer',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/ideogram-v4/describe',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'description', label: 'Description', dataType: 'Text', required: false },
      { id: 'json_prompt', label: 'JSON prompt · v4', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'include_bbox',
        label: 'Include layout · bbox',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },

  'ideogram-magic-prompt': {
    id: 'ideogram-magic-prompt',
    displayName: 'Ideogram Magic Prompt',
    category: 'text-gen',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/ideogram-v4/magic-prompt',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'description', label: 'Expanded prompt', dataType: 'Text', required: false },
      { id: 'json_prompt', label: 'JSON prompt · v4', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'AUTO', value: 'AUTO' },
          { label: '1:1', value: '1x1' },
          { label: '16:9', value: '16x9' },
          { label: '9:16', value: '9x16' },
          { label: '4:3', value: '4x3' },
          { label: '3:4', value: '3x4' },
          { label: '3:2', value: '3x2' },
          { label: '2:3', value: '2x3' },
          { label: '16:10', value: '16x10' },
          { label: '10:16', value: '10x16' },
          { label: '5:4', value: '5x4' },
          { label: '4:5', value: '4x5' },
          { label: '2:1', value: '2x1' },
          { label: '1:2', value: '1x2' },
          { label: '3:1', value: '3x1' },
          { label: '1:3', value: '1x3' },
          { label: '1:4', value: '1x4' },
          { label: '4:1', value: '4x1' },
        ],
      },
    ],
  },

  'ideogram-transparent': {
    id: 'ideogram-transparent',
    displayName: 'Ideogram Transparent',
    category: 'image-gen',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/ideogram-v3/generate-transparent',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image · alpha', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1x1',
        options: [
          { label: '1:1', value: '1x1' },
          { label: '16:9', value: '16x9' },
          { label: '9:16', value: '9x16' },
          { label: '4:3', value: '4x3' },
          { label: '3:4', value: '3x4' },
          { label: '3:2', value: '3x2' },
          { label: '2:3', value: '2x3' },
          { label: '16:10', value: '16x10' },
          { label: '10:16', value: '10x16' },
          { label: '5:4', value: '5x4' },
          { label: '4:5', value: '4x5' },
          { label: '2:1', value: '2x1' },
          { label: '1:2', value: '1x2' },
          { label: '3:1', value: '3x1' },
          { label: '1:3', value: '1x3' },
        ],
      },
      {
        key: 'upscale_factor',
        label: 'Upscale',
        type: 'enum',
        required: false,
        default: 'X1',
        options: [
          { label: '1x', value: 'X1' },
          { label: '2x', value: 'X2' },
          { label: '4x', value: 'X4' },
        ],
      },
      {
        key: 'rendering_speed',
        label: 'Rendering speed',
        type: 'enum',
        required: false,
        default: 'DEFAULT',
        options: [
          { label: 'Turbo', value: 'TURBO' },
          { label: 'Default', value: 'DEFAULT' },
          { label: 'Quality', value: 'QUALITY' },
        ],
      },
      {
        key: 'magic_prompt',
        label: 'Magic prompt',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'On', value: 'ON' },
          { label: 'Off', value: 'OFF' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'ideogram-remove-background': {
    id: 'ideogram-remove-background',
    displayName: 'Ideogram Remove BG',
    category: 'transform',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/remove-background',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image · alpha', dataType: 'Image', required: false },
    ],
    params: [],
  },

  'ideogram-layerize': {
    id: 'ideogram-layerize',
    displayName: 'Ideogram Layerize Text',
    category: 'transform',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/ideogram-v3/layerize-text',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Guidance · optional', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'image', label: 'Base plate · text removed', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'ideogram-edit-prompt': {
    id: 'ideogram-edit-prompt',
    displayName: 'Ideogram Edit (Prompt)',
    category: 'image-gen',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/edit',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'sync',
    inputPorts: [
      { id: 'prompt', label: 'Edit instruction', dataType: 'Text', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'magic_prompt',
        label: 'Magic prompt',
        type: 'enum',
        required: false,
        default: 'AUTO',
        options: [
          { label: 'Auto', value: 'AUTO' },
          { label: 'On', value: 'ON' },
          { label: 'Off', value: 'OFF' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '',
        options: [
          { label: 'Keep input', value: '' },
          { label: '1:1', value: '1x1' },
          { label: '16:9', value: '16x9' },
          { label: '9:16', value: '9x16' },
          { label: '4:3', value: '4x3' },
          { label: '3:4', value: '3x4' },
          { label: '3:2', value: '3x2' },
          { label: '2:3', value: '2x3' },
          { label: '16:10', value: '16x10' },
          { label: '10:16', value: '10x16' },
          { label: '5:4', value: '5x4' },
          { label: '4:5', value: '4x5' },
          { label: '2:1', value: '2x1' },
          { label: '1:2', value: '1x2' },
          { label: '3:1', value: '3x1' },
          { label: '1:3', value: '1x3' },
        ],
      },
      {
        key: 'transparent_background',
        label: 'Transparent background',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'num_images',
        label: 'Images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
  },

  'ideogram-train-model': {
    id: 'ideogram-train-model',
    displayName: 'Ideogram Train Model',
    category: 'image-gen',
    apiProvider: 'ideogram',
    apiEndpoint: '/v1/ideogram-v3/train-model',
    envKeyName: 'IDEOGRAM_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'images', label: 'Training images', dataType: 'Image', required: true, multiple: true },
    ],
    outputPorts: [
      { id: 'custom_model_uri', label: 'Custom model URI', dataType: 'Text', required: false },
      { id: 'model_id', label: 'Model ID', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model_name',
        label: 'Model Name',
        type: 'string',
        required: true,
        placeholder: 'my-brand-style',
      },
    ],
  },

  'mask-painter': {
    id: 'mask-painter',
    displayName: 'Mask Painter',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'mask', label: 'Mask', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'polarity',
        label: 'Painted area means',
        type: 'enum',
        required: false,
        default: 'white-edit',
        options: [
          { label: 'White = edit · FLUX Fill', value: 'white-edit' },
          { label: 'Black = edit · Ideogram', value: 'black-edit' },
        ],
      },
    ],
  },

  'svg-rasterize': {
    id: 'svg-rasterize',
    displayName: 'SVG Rasterize',
    category: 'transform',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'svg', label: 'SVG', dataType: 'SVG', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'width',
        label: 'Width',
        type: 'integer',
        required: false,
        default: 1024,
        min: 1,
        max: 8192,
      },
      {
        key: 'height',
        label: 'Height',
        type: 'integer',
        required: false,
        default: 1024,
        min: 1,
        max: 8192,
      },
      {
        key: 'background',
        label: 'Background',
        type: 'enum',
        required: false,
        default: 'transparent',
        options: [
          { label: 'Transparent', value: 'transparent' },
          { label: 'White', value: 'white' },
        ],
      },
    ],
  },

  'batch': {
    id: 'batch',
    displayName: 'Batch',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    capabilityNote: 'Runs each text item through the downstream workflow when you press Run. Each model may charge per item; the item cap limits expansion.',
    inputPorts: [],
    outputPorts: [
      { id: 'set', label: 'Items', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'display_name', label: 'Name', type: 'string', required: false, default: 'Batch', placeholder: 'colors' },
      { key: 'items_text', label: 'Items', type: 'textarea', required: false, default: '', placeholder: 'one item per line' },
      {
        key: 'split_mode', label: 'Split mode', type: 'enum', required: false, default: 'by_line',
        options: [
          { label: 'By line · one item per line', value: 'by_line' },
          { label: 'None · the whole text is one item', value: 'none' },
        ],
      },
      { key: 'batch_size_cap', label: 'Item cap', type: 'integer', required: false, default: 10, min: 1, max: 25 },
    ],
  },

  'iterator-image': {
    id: 'iterator-image',
    displayName: 'Image Iterator',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'array', label: 'Images', dataType: 'Array', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'batch_size_cap',
        label: 'Batch Size Cap',
        type: 'integer',
        required: false,
        default: 10,
        min: 1,
        max: 25,
      },
    ],
  },

  'iterator-text': {
    id: 'iterator-text',
    displayName: 'Text Iterator',
    category: 'utility',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'array', label: 'Texts', dataType: 'Array', required: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'batch_size_cap',
        label: 'Batch Size Cap',
        type: 'integer',
        required: false,
        default: 10,
        min: 1,
        max: 25,
      },
    ],
  },

  'sync-lipsync': {
    id: 'sync-lipsync',
    displayName: 'Lipsync',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/sync-lipsync/v3',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'sync-3',
        options: [
          { label: 'Sync 3', value: 'sync-3' },
          { label: 'Sync Lipsync v2 Pro', value: 'sync-lipsync-v2-pro' },
          { label: 'VEED Lipsync', value: 'veed-lipsync' },
        ],
      },
      {
        key: 'sync_mode',
        label: 'Sync mode',
        type: 'enum',
        required: false,
        default: 'cut_off',
        options: [
          { label: 'Cut off', value: 'cut_off' },
          { label: 'Loop', value: 'loop' },
          { label: 'Bounce', value: 'bounce' },
          { label: 'Silence', value: 'silence' },
          { label: 'Remap', value: 'remap' },
        ],
      },
    ],
  },
  'topaz-image-upscale': {
    id: 'topaz-image-upscale',
    displayName: 'Topaz Image Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/topaz/upscale/image',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Prompt · Redefine only', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'Standard V2',
        options: [
          { label: 'Standard V2', value: 'Standard V2' },
          { label: 'High Fidelity V2', value: 'High Fidelity V2' },
          { label: 'Low Resolution V2', value: 'Low Resolution V2' },
          { label: 'Recovery V2', value: 'Recovery V2' },
          { label: 'Redefine', value: 'Redefine' },
          { label: 'CGI', value: 'CGI' },
          { label: 'Text Refine', value: 'Text Refine' },
          { label: 'Recovery', value: 'Recovery' },
        ],
      },
      {
        key: 'face_enhancement',
        label: 'Face enhancement',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'face_enhancement_strength',
        label: 'Face enhancement strength',
        type: 'float',
        required: false,
        default: 0.8,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'upscale_factor',
        label: 'Upscale factor',
        type: 'float',
        required: false,
        default: 2.0,
        min: 1.0,
        max: 6.0,
      },
      {
        key: 'sharpen',
        label: 'Sharpen',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'denoise',
        label: 'Denoise',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'fix_compression',
        label: 'Fix compression',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
        ],
      },
    ],
  },
  'veo-3-flf': {
    id: 'veo-3-flf',
    displayName: 'Veo 3.1 First-Last Frame',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/veo3.1/first-last-frame-to-video',
    envKeyName: ['GOOGLE_VERTEX_CREDENTIALS', 'FAL_KEY'],
    executionPattern: 'async-poll',
    directKeyName: 'GOOGLE_VERTEX_CREDENTIALS',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'First frame', dataType: 'Image', required: true, role: 'subject' },
      { id: 'end_image', label: 'Last frame', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '4s',
        options: [
          { label: '4s', value: '4s' },
          { label: '6s', value: '6s' },
          { label: '8s', value: '8s' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
          { label: '4K', value: '4k' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        placeholder: 'What to avoid',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
      {
        key: 'safety_tolerance',
        label: 'Safety tolerance',
        type: 'enum',
        required: false,
        default: '2',
        options: [
          { label: '1 · strict', value: '1' },
          { label: '2', value: '2' },
          { label: '3', value: '3' },
          { label: '4', value: '4' },
          { label: '5', value: '5' },
          { label: '6 · permissive', value: '6' },
        ],
      },
    ],
  },

  'kling-pro': {
    id: 'kling-pro',
    displayName: 'Kling Pro I2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/v2.6/pro/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Start image', dataType: 'Image', required: true, role: 'subject' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: true,
        default: 'v2.6-pro',
        options: [
          { label: 'Kling 2.6 Pro', value: 'v2.6-pro' },
          { label: 'Kling v3 Pro', value: 'v3-pro' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '3s', value: '3' },
          { label: '4s', value: '4' },
          { label: '5s', value: '5' },
          { label: '6s', value: '6' },
          { label: '7s', value: '7' },
          { label: '8s', value: '8' },
          { label: '9s', value: '9' },
          { label: '10s', value: '10' },
          { label: '11s', value: '11' },
          { label: '12s', value: '12' },
          { label: '13s', value: '13' },
          { label: '14s', value: '14' },
          { label: '15s', value: '15' },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        default: 'blur, distort, and low quality',
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'cfg_scale',
        label: 'CFG scale',
        type: 'float',
        required: false,
        default: 0.5,
        min: 0.0,
        max: 1.0,
      },
    ],
  },
  'kling-o3-ref': {
    id: 'kling-o3-ref',
    displayName: 'Kling O3 Pro Reference-to-Video',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/o3/pro/reference-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'image', label: 'Start image', dataType: 'Image', required: false, role: 'subject' },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
      { id: 'images', label: 'Reference images', dataType: 'Image', required: false, multiple: true, role: 'identity' },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '3 seconds', value: '3' },
          { label: '5 seconds', value: '5' },
          { label: '10 seconds', value: '10' },
          { label: '15 seconds', value: '15' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '1:1', value: '1:1' },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'shot_type',
        label: 'Shot type',
        type: 'enum',
        required: false,
        default: 'customize',
        options: [
          { label: 'Customize', value: 'customize' },
          { label: 'Intelligent', value: 'intelligent' },
        ],
      },
    ],
  },
  'kling-motion': {
    id: 'kling-motion',
    displayName: 'Kling v2.6 Pro Motion Control',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/v2.6/pro/motion-control',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Character image', dataType: 'Image', required: true, role: 'identity' },
      { id: 'video', label: 'Motion reference video', dataType: 'Video', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'character_orientation',
        label: 'Character orientation',
        type: 'enum',
        required: true,
        default: 'video',
        options: [
          { label: 'Image', value: 'image' },
          { label: 'Video', value: 'video' },
        ],
      },
      {
        key: 'keep_original_sound',
        label: 'Keep original sound',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'topaz-video-upscale': {
    id: 'topaz-video-upscale',
    displayName: 'Topaz Video Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/topaz/upscale/video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'Proteus',
        options: [
          { label: 'Proteus', value: 'Proteus' },
          { label: 'Artemis HQ', value: 'Artemis HQ' },
          { label: 'Artemis MQ', value: 'Artemis MQ' },
          { label: 'Artemis LQ', value: 'Artemis LQ' },
          { label: 'Nyx', value: 'Nyx' },
          { label: 'Nyx Fast', value: 'Nyx Fast' },
          { label: 'Nyx XL', value: 'Nyx XL' },
          { label: 'Nyx HF', value: 'Nyx HF' },
          { label: 'Gaia HQ', value: 'Gaia HQ' },
          { label: 'Gaia CG', value: 'Gaia CG' },
          { label: 'Iris', value: 'Iris' },
        ],
      },
      {
        key: 'upscale_factor',
        label: 'Upscale factor',
        type: 'float',
        required: false,
        default: 2.0,
        min: 1.0,
        max: 4.0,
      },
      {
        key: 'target_fps',
        label: 'Target FPS',
        type: 'integer',
        required: false,
        min: 16,
        max: 120,
      },
      {
        key: 'compression',
        label: 'Compression',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'noise',
        label: 'Noise',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'halo',
        label: 'Halo',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'grain',
        label: 'Grain',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'recover_detail',
        label: 'Recover detail',
        type: 'float',
        required: false,
        default: 0.0,
        min: 0.0,
        max: 1.0,
      },
      {
        key: 'H264_output',
        label: 'H264 output',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },
  'grok-imagine-image': {
    id: 'grok-imagine-image',
    displayName: 'Grok Imagine Image',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'xai/grok-imagine-image',
    envKeyName: ['XAI_API_KEY', 'FAL_KEY'],
    directKeyName: 'XAI_API_KEY',
    // xAI's images API has no output-format field (it returns JPEG), so a
    // recipe that asks fal for PNG or WebP stays on fal.
    directRoute: { accepts: { output_format: { values: ['jpeg'] } } },
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'num_images',
        label: 'Number of images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 4,
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '1:1',
        options: [
          { label: '1:1', value: '1:1' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
          { label: '4:3', value: '4:3' },
          { label: '3:4', value: '3:4' },
          { label: '3:2', value: '3:2' },
          { label: '2:3', value: '2:3' },
          { label: '2:1', value: '2:1' },
          { label: '1:2', value: '1:2' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1k',
        options: [
          { label: '1K', value: '1k' },
          { label: '2K', value: '2k' },
        ],
      },
    ],
    falParams: [
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
        ],
      },
    ],
    directParams: [],
  },
  'grok-imagine-image-edit': {
    id: 'grok-imagine-image-edit',
    displayName: 'Grok Imagine Image Edit',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'xai/grok-imagine-image/edit',
    envKeyName: ['XAI_API_KEY', 'FAL_KEY'],
    directKeyName: 'XAI_API_KEY',
    // xAI's images API has no output-format field (it returns JPEG), so a
    // recipe that asks fal for PNG or WebP stays on fal.
    directRoute: { accepts: { output_format: { values: ['jpeg'] } } },
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Source images', dataType: 'Image', required: true, multiple: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'num_images',
        label: 'Number of images',
        type: 'integer',
        required: false,
        default: 1,
        min: 1,
        max: 10,
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1k',
        options: [
          { label: '1K', value: '1k' },
          { label: '2K', value: '2k' },
        ],
      },
    ],
    falParams: [
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'jpeg',
        options: [
          { label: 'JPEG', value: 'jpeg' },
          { label: 'PNG', value: 'png' },
          { label: 'WebP', value: 'webp' },
        ],
      },
    ],
    directParams: [],
  },
  'esrgan-upscale': {
    id: 'esrgan-upscale',
    displayName: 'Real-ESRGAN Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/esrgan',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'RealESRGAN_x4plus',
        options: [
          { label: 'x4plus · general', value: 'RealESRGAN_x4plus' },
          { label: 'x2plus · general', value: 'RealESRGAN_x2plus' },
          { label: 'x4plus Anime 6B', value: 'RealESRGAN_x4plus_anime_6B' },
          { label: 'x4 v3 · general', value: 'RealESRGAN_x4_v3' },
          { label: 'x4 WDN v3 · denoise', value: 'RealESRGAN_x4_wdn_v3' },
          { label: 'x4 Anime v3', value: 'RealESRGAN_x4_anime_v3' },
        ],
      },
      {
        key: 'scale',
        label: 'Scale',
        type: 'float',
        required: false,
        default: 2,
        min: 1,
        max: 8,
      },
      {
        key: 'face',
        label: 'Face enhancement',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'tile',
        label: 'Tile size · 0 means none',
        type: 'integer',
        required: false,
        default: 0,
        min: 0,
        max: 1000,
      },
      {
        key: 'output_format',
        label: 'Output format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [
          { label: 'PNG', value: 'png' },
          { label: 'JPEG', value: 'jpeg' },
        ],
      },
    ],
  },
  'recraft-crisp-upscale': {
    id: 'recraft-crisp-upscale',
    displayName: 'Recraft Crisp Upscale',
    category: 'transform',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/recraft/upscale/crisp',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'pika-i2v': {
    id: 'pika-i2v',
    displayName: 'Pika 2.2 Image-to-Video',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/pika/v2.2/image-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: 5,
        options: [
          { label: '5s', value: 5 },
          { label: '10s', value: 10 },
        ],
      },
      {
        key: 'negative_prompt',
        label: 'Negative prompt',
        type: 'string',
        required: false,
        default: '',
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        default: null,
        placeholder: 'Random',
      },
    ],
  },
  'hunyuan-video': {
    id: 'hunyuan-video',
    displayName: 'HunyuanVideo T2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/hunyuan-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '720p',
        options: [
          { label: '480p', value: '480p' },
          { label: '580p', value: '580p' },
          { label: '720p', value: '720p' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'num_frames',
        label: 'Number of frames',
        type: 'enum',
        required: false,
        default: '129',
        options: [
          { label: '129 · ~5s', value: '129' },
          { label: '85 · ~3.5s', value: '85' },
        ],
      },
      {
        key: 'pro_mode',
        label: 'Pro mode',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        default: null,
        placeholder: 'Random',
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'elevenlabs-music': {
    id: 'elevenlabs-music',
    displayName: 'ElevenLabs Music',
    category: 'audio-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/elevenlabs/music',
    envKeyName: ['ELEVENLABS_API_KEY', 'FAL_KEY'],
    directKeyName: 'ELEVENLABS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'music_length_ms',
        label: 'Duration (ms)',
        type: 'integer',
        required: false,
        default: 30000,
        min: 3000,
        max: 600000,
      },
      {
        key: 'force_instrumental',
        label: 'Instrumental only',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
    falParams: [],
    directParams: [
      {
        key: 'model_id',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'music_v1',
        options: [
          { label: 'Music v1', value: 'music_v1' },
          { label: 'Music v2', value: 'music_v2' },
          { label: 'Music v2.5', value: 'music_v2_5' },
        ],
      },
    ],
  },
  'wan-animate-move': {
    id: 'wan-animate-move',
    displayName: 'WAN 2.2 Animate Move',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/wan/v2.2-14b/animate/move',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'identity' },
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '480p',
        options: [
          { label: '480p', value: '480p' },
          { label: '580p', value: '580p' },
          { label: '720p', value: '720p' },
        ],
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 1.0,
        min: 1.0,
        max: 20.0,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        default: null,
        placeholder: 'Random',
      },
      {
        key: 'num_inference_steps',
        label: 'Inference steps',
        type: 'integer',
        required: false,
        default: 20,
        min: 1,
        max: 50,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'wan-animate-replace': {
    id: 'wan-animate-replace',
    displayName: 'WAN 2.2 Animate Replace',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/wan/v2.2-14b/animate/replace',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'identity' },
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '480p',
        options: [
          { label: '480p', value: '480p' },
          { label: '580p', value: '580p' },
          { label: '720p', value: '720p' },
        ],
      },
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 1.0,
        min: 1.0,
        max: 20.0,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        default: null,
        placeholder: 'Random',
      },
      {
        key: 'num_inference_steps',
        label: 'Inference steps',
        type: 'integer',
        required: false,
        default: 20,
        min: 1,
        max: 50,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'kling-video-to-audio': {
    id: 'kling-video-to-audio',
    displayName: 'Kling Video-to-Audio',
    category: 'audio-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/video-to-audio',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: false },
    ],
    params: [
      {
        key: 'sound_effect_prompt',
        label: 'Sound effect prompt',
        type: 'string',
        required: false,
        default: '',
      },
      {
        key: 'background_music_prompt',
        label: 'Background music prompt',
        type: 'string',
        required: false,
        default: '',
      },
      {
        key: 'asmr_mode',
        label: 'ASMR mode',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },
  'seedance-1-0-t2v': {
    id: 'seedance-1-0-t2v',
    displayName: 'Seedance 1.0 Pro T2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/bytedance/seedance/v1/pro/text-to-video',
    envKeyName: ['BYTEPLUS_API_KEY', 'FAL_KEY'],
    directKeyName: 'BYTEPLUS_API_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '21:9', value: '21:9' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        options: [
          { label: '480p', value: '480p' },
          { label: '720p', value: '720p' },
          { label: '1080p', value: '1080p' },
        ],
      },
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '5',
        options: [
          { label: '2s', value: '2' },
          { label: '3s', value: '3' },
          { label: '4s', value: '4' },
          { label: '5s', value: '5' },
          { label: '6s', value: '6' },
          { label: '7s', value: '7' },
          { label: '8s', value: '8' },
          { label: '9s', value: '9' },
          { label: '10s', value: '10' },
          { label: '11s', value: '11' },
          { label: '12s', value: '12' },
        ],
      },
      {
        key: 'camera_fixed',
        label: 'Camera fixed',
        type: 'boolean',
        required: false,
        default: false,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        placeholder: 'Random',
      },
    ],
    falParams: [
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    directParams: [],
    // BytePlus ModelArk (execution/maker_routes_byteplus_seedance.py) with
    // BYTEPLUS_API_KEY, else fal. With no key set, setup suggests the fal key
    // (BytePlus doesn't serve the US and each model must be activated first).
    directRoute: { setup: 'fallback', accepts: { enable_safety_checker: { values: [true] } } },
  },
  'ltx-audio-to-video': {
    id: 'ltx-audio-to-video',
    displayName: 'LTX 2.3 Audio-to-Video',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ltx-2.3/audio-to-video',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'guidance_scale',
        label: 'Guidance scale',
        type: 'float',
        required: false,
        default: 5.0,
        min: 1.0,
        max: 50.0,
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
    ],
  },
  'video-understanding': {
    id: 'video-understanding',
    displayName: 'Video Understanding',
    category: 'analyzer',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/video-understanding',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'text', label: 'Text', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'detailed_analysis',
        label: 'Detailed analysis',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
  },
  'ltx-2-3-fast-t2v': {
    id: 'ltx-2-3-fast-t2v',
    displayName: 'LTX 2.3 Fast T2V',
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/ltx-2.3/text-to-video/fast',
    envKeyName: 'FAL_KEY',
    executionPattern: 'async-poll',
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
    ],
    outputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: false },
    ],
    params: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'enum',
        required: false,
        default: '6',
        options: [
          { label: '6s', value: '6' },
          { label: '8s', value: '8' },
          { label: '10s', value: '10' },
          { label: '12s', value: '12' },
          { label: '14s', value: '14' },
          { label: '16s', value: '16' },
          { label: '18s', value: '18' },
          { label: '20s', value: '20' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1080p',
        options: [
          { label: '1080p', value: '1080p' },
          { label: '1440p', value: '1440p' },
          { label: '2160p · 4K', value: '2160p' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: '16:9', value: '16:9' },
          { label: '9:16', value: '9:16' },
        ],
      },
      {
        key: 'fps',
        label: 'FPS',
        type: 'enum',
        required: false,
        default: 25,
        options: [
          { label: '24', value: 24 },
          { label: '25', value: 25 },
          { label: '48', value: 48 },
          { label: '50', value: 50 },
        ],
      },
      {
        key: 'generate_audio',
        label: 'Generate audio',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
  },
  'video-duration-check': {
    id: 'video-duration-check',
    displayName: 'Video Duration Check',
    category: 'analyzer',
    apiProvider: 'utility',
    apiEndpoint: '',
    envKeyName: [],
    executionPattern: 'sync',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      {
        id: 'requested_duration',
        label: 'Requested duration',
        dataType: 'Text',
        required: false,
      },
    ],
    outputPorts: [
      { id: 'text', label: 'Report', dataType: 'Text', required: false },
      { id: 'match', label: 'Match', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'requested_duration',
        label: 'Requested Duration (s)',
        type: 'float',
        required: false,
        default: '',
        min: 0,
        step: 0.1,
      },
    ],
  },

  'qc-loop-safety': {
    id: 'qc-loop-safety', displayName: 'QC Loop Safety', category: 'analyzer',
    apiProvider: 'utility', apiEndpoint: '', envKeyName: [], executionPattern: 'sync',
    inputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    outputPorts: [
      { id: 'frame', label: 'Annotated frame', dataType: 'Image', required: false },
      { id: 'text', label: 'QC report', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'mode', label: 'Analysis mode', type: 'enum', required: false, default: 'heuristic', options: [
        { label: 'Heuristic', value: 'heuristic' }, { label: 'Vision LLM', value: 'vision-llm' }, { label: 'OpenCV', value: 'opencv' },
        { label: 'Jev · TypeSafe, experimental', value: 'jev' },
      ] },
      { key: 'sample_density', label: 'Sample density', type: 'integer', required: false, default: 5, min: 2, max: 12, step: 1 },
      ...QC_JEV_PARAMS,
    ],
    providerVia: QC_PROVIDER_VIA,
  },
  'qc-frame-review': {
    id: 'qc-frame-review', displayName: 'QC Frame Review', category: 'analyzer',
    apiProvider: 'utility', apiEndpoint: '', envKeyName: [], executionPattern: 'sync',
    inputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    outputPorts: [
      { id: 'frame', label: 'Annotated frames', dataType: 'Image', required: false },
      { id: 'text', label: 'QC report', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'mode', label: 'Analysis mode', type: 'enum', required: false, default: 'heuristic', options: [
        { label: 'Heuristic', value: 'heuristic' }, { label: 'Vision LLM', value: 'vision-llm' }, { label: 'OpenCV', value: 'opencv' },
        { label: 'Jev · TypeSafe, experimental', value: 'jev' },
      ] },
      { key: 'sample_rate', label: 'Samples per second', type: 'float', required: false, default: 1, min: 0.1, max: 4, step: 0.1 },
      { key: 'track_faces', label: 'Track faces', type: 'boolean', required: false, default: true },
      ...QC_JEV_PARAMS,
    ],
    providerVia: QC_PROVIDER_VIA,
  },
  'qc-composited-look': {
    id: 'qc-composited-look', displayName: 'QC Composited Look', category: 'analyzer',
    apiProvider: 'utility', apiEndpoint: '', envKeyName: [], executionPattern: 'sync',
    inputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    outputPorts: [
      { id: 'frame', label: 'Annotated frames', dataType: 'Image', required: false },
      { id: 'text', label: 'QC report', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'mode', label: 'Analysis mode', type: 'enum', required: false, default: 'heuristic', options: [
        { label: 'Heuristic', value: 'heuristic' }, { label: 'Vision LLM', value: 'vision-llm' }, { label: 'OpenCV', value: 'opencv' },
        { label: 'Jev · TypeSafe, experimental', value: 'jev' },
      ] },
      { key: 'sample_density', label: 'Sample density', type: 'integer', required: false, default: 5, min: 2, max: 12, step: 1 },
      ...QC_JEV_PARAMS,
    ],
    providerVia: QC_PROVIDER_VIA,
  },
  'qc-camera-geometry': {
    id: 'qc-camera-geometry', displayName: 'QC Camera Geometry', category: 'analyzer',
    apiProvider: 'utility', apiEndpoint: '', envKeyName: [], executionPattern: 'sync',
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'reference', label: 'Reference frame', dataType: 'Image', required: false, role: 'composition' },
    ],
    outputPorts: [
      { id: 'frame', label: 'Annotated frames', dataType: 'Image', required: false },
      { id: 'text', label: 'QC report', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'mode', label: 'Analysis mode', type: 'enum', required: false, default: 'heuristic', options: [
        { label: 'Heuristic', value: 'heuristic' }, { label: 'Vision LLM', value: 'vision-llm' }, { label: 'OpenCV', value: 'opencv' },
        { label: 'Jev · TypeSafe, experimental', value: 'jev' },
      ] },
      { key: 'expected_angle', label: 'Expected angle', type: 'string', required: false, default: '', placeholder: 'low-angle push-in' },
      ...QC_JEV_PARAMS,
    ],
    providerVia: QC_PROVIDER_VIA,
  },

  'exa-search': {
    id: 'exa-search',
    displayName: 'Exa Search',
    description: 'Search the web for up to ten sources with Exa. Read titles, links and highlights as text or JSON. Connect the first link to Exa Contents to read that page. A connected query replaces the typed query.',
    category: 'analyzer',
    apiProvider: 'exa',
    apiEndpoint: '/search',
    envKeyName: 'EXA_API_KEY',
    executionPattern: 'sync',
    docUrl: 'docs/api-guides/exa.md',
    inputPorts: [
      { id: 'query', label: 'Query', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'text', label: 'Sources and highlights', dataType: 'Text', required: false },
      { id: 'url', label: 'First link', dataType: 'Text', required: false },
      { id: 'results', label: 'Results as JSON', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'query', label: 'Query', type: 'string', required: false, default: '', placeholder: 'What would you like to research?' },
      { key: 'num_results', label: 'Results', type: 'integer', required: false, default: 5, min: 1, max: 10, step: 1 },
    ],
  },

  'exa-contents': {
    id: 'exa-contents',
    displayName: 'Exa Contents',
    description: 'Read the text of one public HTTPS page with Exa. Connect a link or enter one here. The connected link takes priority.',
    category: 'analyzer',
    apiProvider: 'exa',
    apiEndpoint: '/contents',
    envKeyName: 'EXA_API_KEY',
    executionPattern: 'sync',
    docUrl: 'docs/api-guides/exa.md',
    inputPorts: [
      { id: 'url', label: 'Page link', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'text', label: 'Page text', dataType: 'Text', required: false },
      { id: 'title', label: 'Title', dataType: 'Text', required: false },
      { id: 'url', label: 'Source link', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'url', label: 'Page link', type: 'string', required: false, default: '', placeholder: 'https://example.com/article' },
      { key: 'max_characters', label: 'Character limit', type: 'integer', required: false, default: 10000, min: 1, max: 20000, step: 1 },
    ],
  },

  // TypeSafe Jev answers typed questions with probabilities and writes no text.
  // Output formats: docs/api-guides/typesafe.md (lib/jev.ts parses them).
  'jev-decide': {
    id: 'jev-decide',
    displayName: 'Jev Decide (judge / classify / yes-no)',
    description: 'Judge, classify or score text and images with one typed question. The question can be yes/no, pick one option, or rate on a scale. Returns the answer, its probability, confidence and a pass / fail / unsure verdict. It also works as a gate. Whatever is connected to “Through” comes out of “On pass” or “On fail”, and the nodes on the other branch are skipped. TypeSafe Jev makes decisions only, no text generation. Image input is experimental.',
    category: 'analyzer',
    apiProvider: 'typesafe',
    apiEndpoint: '/v1/systemone',
    envKeyName: 'TYPESAFE_API_KEY',
    executionPattern: 'sync',
    capabilityNote: 'Image input is experimental at TypeSafe: the request format and accuracy can change between releases.',
    docUrl: 'docs/api-guides/typesafe.md',
    inputPorts: [
      { id: 'state', label: 'Context', dataType: 'Text', required: false },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true, maxConnections: 16 },
      // The gate's passenger: comes out of On Pass or On Fail unchanged.
      { id: 'through', label: 'Through', dataType: 'Any', required: false },
    ],
    outputPorts: [
      { id: 'answer', label: 'Answer', dataType: 'Text', required: false },
      { id: 'pass', label: 'Pass', dataType: 'Text', required: false },
      { id: 'probability', label: 'Probability', dataType: 'Text', required: false },
      { id: 'confidence', label: 'Confidence', dataType: 'Text', required: false },
      { id: 'probabilities', label: 'Probabilities · JSON', dataType: 'Text', required: false },
      { id: 'report', label: 'Report', dataType: 'Text', required: false },
      // Exactly one carries a value; nodes wired to the other are skipped
      // (backend/execution/gating.py).
      { id: 'on_pass', label: 'On pass', dataType: 'Any', required: false, conditional: true },
      { id: 'on_fail', label: 'On fail', dataType: 'Any', required: false, conditional: true },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'jev-1.14.0',
        options: [
          { label: 'Jev 1.14.0 · pinned', value: 'jev-1.14.0' },
          { label: 'Jev 1.13.0 · pinned', value: 'jev-1.13.0' },
          { label: 'jev-latest · updates itself, so check thresholds again', value: 'jev-latest' },
          { label: 'jev-preview · updates itself', value: 'jev-preview' },
        ],
      },
      {
        key: 'answer_type',
        label: 'Answer type',
        type: 'enum',
        required: false,
        default: 'yes_no',
        options: [
          { label: 'Yes / no', value: 'yes_no' },
          { label: 'Pick one option', value: 'choice' },
          { label: 'Score on a scale', value: 'score' },
        ],
      },
      { key: 'question', label: 'Question', type: 'textarea', required: true, placeholder: 'Is the product on a plain white background?' },
      { key: 'yes_means', label: 'Yes means · optional', type: 'string', required: false, default: '', visibleWhen: { answer_type: ['yes_no'] } },
      { key: 'no_means', label: 'No means · optional', type: 'string', required: false, default: '', visibleWhen: { answer_type: ['yes_no'] } },
      { key: 'options', label: 'Options · one per line', type: 'textarea', required: false, default: '', placeholder: 'Product photo\nLifestyle shot\nIllustration', visibleWhen: { answer_type: ['choice'] } },
      { key: 'pass_when', label: 'Passing options · one per line', type: 'textarea', required: false, default: '', visibleWhen: { answer_type: ['choice'] } },
      { key: 'levels', label: 'Levels, low to high · one per line', type: 'textarea', required: false, default: '', placeholder: 'Off brief\nPartly on brief\nOn brief', visibleWhen: { answer_type: ['score'] } },
      { key: 'threshold', label: 'Pass Threshold', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05, visibleWhen: { answer_type: ['yes_no', 'score'] } },
      { key: 'min_confidence', label: 'Minimum Confidence', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05 },
      {
        key: 'when_unsure',
        label: 'When unsure',
        type: 'enum',
        required: false,
        default: 'fail',
        options: [
          { label: 'Take the fail branch', value: 'fail' },
          { label: 'Take the pass branch', value: 'pass' },
          { label: 'Take neither branch', value: 'neither' },
        ],
      },
      { key: 'long_context', label: 'Long context · slower, less accurate', type: 'boolean', required: false, default: false },
    ],
  },

  // Picks the best of several candidate images; `winner` is the original value.
  'jev-pick-best': {
    id: 'jev-pick-best',
    displayName: 'Jev Pick Best (rank / choose best image)',
    description: 'Pick the best of several candidate images against a brief, in one typed Choice. Returns the winning image itself, its index, every candidate’s probability and how confident the pick is. Low confidence means the candidates are close. TypeSafe Jev makes decisions only, no text generation. Image input is experimental.',
    category: 'analyzer',
    apiProvider: 'typesafe',
    apiEndpoint: '/v1/systemone',
    envKeyName: 'TYPESAFE_API_KEY',
    executionPattern: 'sync',
    capabilityNote: 'Image input is experimental at TypeSafe: the request format and accuracy can change between releases. Up to 10 candidates per node.',
    docUrl: 'docs/api-guides/typesafe.md',
    inputPorts: [
      { id: 'candidates', label: 'Candidates', dataType: 'Image', required: true, multiple: true, maxConnections: 10 },
      { id: 'brief', label: 'Brief', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'winner', label: 'Winner', dataType: 'Image', required: false },
      { id: 'index', label: 'Index', dataType: 'Text', required: false },
      { id: 'probabilities', label: 'Probabilities · JSON', dataType: 'Text', required: false },
      { id: 'confidence', label: 'Confidence', dataType: 'Text', required: false },
      { id: 'report', label: 'Report', dataType: 'Text', required: false },
    ],
    params: [
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'jev-1.14.0',
        options: [
          { label: 'Jev 1.14.0 · pinned', value: 'jev-1.14.0' },
          { label: 'Jev 1.13.0 · pinned', value: 'jev-1.13.0' },
          { label: 'jev-latest · updates itself, so check thresholds again', value: 'jev-latest' },
          { label: 'jev-preview · updates itself', value: 'jev-preview' },
        ],
      },
      { key: 'question', label: 'Question', type: 'textarea', required: false, default: 'Which image best matches the brief?', placeholder: 'Which image best matches the brief?' },
      { key: 'min_confidence', label: 'Minimum Confidence', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05 },
    ],
  },

  // Finds one thing in an image. Only a confident 'found' produces crop / mask / annotated.
  'jev-box': {
    id: 'jev-box',
    displayName: 'Jev Box · experimental',
    description: 'Find one thing in an image and get its bounding box, a crop and a rectangle mask for inpainting. A presence check runs in the same request, so a missing target gives found false, no crop, and the nodes connected to “Crop”, “Mask” or “Annotated” are skipped. TypeSafe Jev makes decisions only, no text generation. Experimental at TypeSafe.',
    category: 'analyzer',
    apiProvider: 'typesafe',
    apiEndpoint: '/v1/systemone',
    envKeyName: 'TYPESAFE_API_KEY',
    executionPattern: 'sync',
    capabilityNote: 'Box questions and image input are experimental at TypeSafe: the format, limits and accuracy can change between releases. Needs Jev 1.14.',
    docUrl: 'docs/api-guides/typesafe.md',
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'target', label: 'Target', dataType: 'Text', required: false },
    ],
    outputPorts: [
      { id: 'found', label: 'Found', dataType: 'Text', required: false },
      { id: 'box', label: 'Box · JSON', dataType: 'Text', required: false },
      { id: 'crop', label: 'Crop', dataType: 'Image', required: false, conditional: true },
      { id: 'mask', label: 'Mask', dataType: 'Mask', required: false, conditional: true },
      { id: 'annotated', label: 'Annotated', dataType: 'Image', required: false, conditional: true },
      { id: 'report', label: 'Report', dataType: 'Text', required: false },
    ],
    params: [
      { key: 'target', label: 'Target', type: 'string', required: false, default: '', placeholder: 'the red car' },
      {
        key: 'model',
        label: 'Model',
        type: 'enum',
        required: false,
        default: 'jev-1.14.0',
        options: [
          { label: 'Jev 1.14.0 · pinned', value: 'jev-1.14.0' },
          { label: 'jev-preview · updates itself', value: 'jev-preview' },
        ],
      },
      { key: 'presence_threshold', label: 'Presence Threshold', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05 },
      { key: 'min_confidence', label: 'Minimum Confidence', type: 'float', required: false, default: 0.5, min: 0, max: 1, step: 0.05 },
      { key: 'pad', label: 'Crop padding · fraction of image', type: 'float', required: false, default: 0.05, min: 0, max: 0.5, step: 0.01 },
    ],
  },

  'identity-edit': {
    id: 'identity-edit',
    displayName: 'Identity Edit',
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/nano-banana-2/edit',
    envKeyName: ['GOOGLE_API_KEY', 'FAL_KEY'],
    directKeyName: 'GOOGLE_API_KEY',
    executionPattern: 'async-poll',
    capabilityNote: 'Identity guidance uses Character reference images and traits. This model has no identity-strength or mask control.',
    // nano-banana-2/edit with optional Character-bundle identity preservation:
    // when a Character is wired in, its trait string leads the prompt and its
    // reference views ride as additional images behind the base edit target.
    // With a Google key it runs on the Gemini API (gemini-3.1-flash-image,
    // backend execution/maker_routes_google.py); otherwise on fal.
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true, role: 'identity' },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'character', label: 'Character', dataType: 'Character', required: false },
      { id: 'mask', label: 'Mask · unavailable', dataType: 'Mask', required: false },
    ],
    outputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: false },
    ],
    params: [],
    sharedParams: [
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1024',
        options: [
          { label: '1024', value: '1024' },
          { label: '2048', value: '2048' },
        ],
      },
      {
        key: 'thinking_level',
        label: 'Thinking level',
        type: 'enum',
        required: false,
        default: 'low',
        options: [
          { label: 'Low', value: 'low' },
          { label: 'Medium', value: 'medium' },
          { label: 'High', value: 'high' },
        ],
      },
      {
        key: 'identity_strength',
        label: 'Identity strength',
        disabledReason: 'Unavailable: this model uses reference images and traits without an identity-strength control. Your stored value is retained.',
        type: 'float',
        required: false,
        default: 0.8,
        min: 0.0,
        max: 1.0,
        step: 0.05,
      },
    ],
    falParams: [],
    directParams: [],
  },
  // Route-table nodes (docs/PROVIDER-ROUTES.md): one node per model, run on
  // its maker's API and the aggregators that serve it, in `routes` order. The
  // saved `_provider` picks one, or Auto. Request shapes are pinned in
  // backend/tests/fixtures/provider_schemas/.
  'flux-3-image': {
    id: 'flux-3-image',
    displayName: 'FLUX 3 Image',
    description: "Black Forest Labs’ FLUX 3 image model for text to image, or to edit and combine up to 10 reference images. Runs on BFL, fal.ai, Replicate or OpenRouter.",
    category: 'image-gen',
    apiProvider: 'bfl',
    apiEndpoint: '/v1/flux-3-image',
    executionPattern: 'async-poll',
    envKeyName: ['BFL_API_KEY', 'FAL_KEY', 'REPLICATE_API_TOKEN', 'OPENROUTER_API_KEY'],
    directKeyName: ['BFL_API_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      {
        id: 'images',
        label: 'Images',
        dataType: 'Image',
        required: false,
        multiple: true,
        maxConnections: 10,
      },
    ],
    outputPorts: [{ id: 'image', label: 'Image', dataType: 'Image', required: false }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Black Forest Labs', value: 'bfl' },
          { label: 'fal.ai', value: 'fal' },
          { label: 'Replicate', value: 'replicate' },
          { label: 'OpenRouter', value: 'openrouter' },
        ],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '2:1', value: '2:1' },
          { label: '16:9', value: '16:9' },
          { label: '3:2', value: '3:2' },
          { label: '7:5', value: '7:5' },
          { label: '4:3', value: '4:3' },
          { label: '5:4', value: '5:4' },
          { label: '1:1', value: '1:1' },
          { label: '4:5', value: '4:5' },
          { label: '3:4', value: '3:4' },
          { label: '5:7', value: '5:7' },
          { label: '2:3', value: '2:3' },
          { label: '9:16', value: '9:16' },
          { label: '1:2', value: '1:2' },
          { label: '9:21', value: '9:21' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1k',
        options: [
          { label: '768 × 768', value: '768sq' },
          { label: '1K', value: '1k' },
          { label: '1.5K', value: '1.5k' },
          { label: '2K', value: '2k' },
          { label: '4K', value: '4k' },
        ],
      },
      {
        key: 'safety_tolerance',
        label: 'Safety tolerance',
        type: 'integer',
        required: false,
        default: 2,
        min: 0,
        max: 4,
        step: 1,
      },
    ],
    routes: [
      {
        id: 'bfl',
        provider: 'bfl',
        maker: true,
        keys: ['BFL_API_KEY'],
        handler: 'bfl',
        endpoint: '/v1/flux-3-image',
        params: [
          {
            key: 'grounding',
            label: 'Grounding · web and image search',
            type: 'boolean',
            required: false,
            default: true,
          },
        ],
        rules: { ports: { images: { max: 10 } } },
      },
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'blackforestlabs/flux-3/text-to-image',
        endpointWhen: [{ when: { images: '(set)' }, endpoint: 'blackforestlabs/flux-3/edit-image' }],
        params: [
          {
            key: 'enable_prompt_expansion',
            label: 'Prompt expansion',
            type: 'boolean',
            required: false,
            default: false,
          },
        ],
        valueMap: {
          resolution: { '768sq': '768sq', '1k': '1k', '2k': '2k', '4k': '4k' },
          aspect_ratio: {
            auto: 'auto',
            '21:9': '21:9',
            '2:1': '2:1',
            '16:9': '16:9',
            '3:2': '3:2',
            '7:5': '7:5',
            '4:3': '4:3',
            '5:4': '5:4',
            '1:1': '1:1',
            '4:5': '4:5',
            '3:4': '3:4',
            '5:7': '5:7',
            '2:3': '2:3',
            '9:16': '9:16',
            '1:2': '1:2',
          },
        },
        rules: { ports: { images: { max: 10 } } },
        note: 'fal.ai has no 1.5k or 9:21.',
      },
      {
        id: 'replicate',
        provider: 'replicate',
        keys: ['REPLICATE_API_TOKEN'],
        handler: 'replicate-model',
        endpoint: 'black-forest-labs/flux-3-image',
        params: [
          {
            key: 'grounding',
            label: 'Grounding · web and image search',
            type: 'boolean',
            required: false,
            default: true,
          },
        ],
        rules: { ports: { images: { max: 10 } } },
      },
      {
        id: 'openrouter',
        provider: 'openrouter',
        keys: ['OPENROUTER_API_KEY'],
        handler: 'openrouter-images',
        endpoint: 'black-forest-labs/flux-3-image',
        valueMap: { resolution: { '768sq': '768', '1k': '1K', '1.5k': '1.5K', '2k': '2K', '4k': '4K' } },
        rules: { ports: { images: { max: 10 } } },
      },
    ],
  },
  'flux-3-image-klein': {
    id: 'flux-3-image-klein',
    displayName: 'FLUX 3 Image Klein',
    description: "Black Forest Labs’ fast open-weights FLUX 3 Image Klein, 5.6B and distilled, for text to image or to edit with up to 10 reference images. Runs on BFL or OpenRouter.",
    category: 'image-gen',
    apiProvider: 'bfl',
    apiEndpoint: '/v1/flux-3-image-klein',
    executionPattern: 'async-poll',
    envKeyName: ['BFL_API_KEY', 'OPENROUTER_API_KEY'],
    directKeyName: ['BFL_API_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      {
        id: 'images',
        label: 'Images',
        dataType: 'Image',
        required: false,
        multiple: true,
        maxConnections: 10,
      },
    ],
    outputPorts: [{ id: 'image', label: 'Image', dataType: 'Image', required: false }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Black Forest Labs', value: 'bfl' },
          { label: 'OpenRouter', value: 'openrouter' },
        ],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '2:1', value: '2:1' },
          { label: '16:9', value: '16:9' },
          { label: '3:2', value: '3:2' },
          { label: '7:5', value: '7:5' },
          { label: '4:3', value: '4:3' },
          { label: '5:4', value: '5:4' },
          { label: '1:1', value: '1:1' },
          { label: '4:5', value: '4:5' },
          { label: '3:4', value: '3:4' },
          { label: '5:7', value: '5:7' },
          { label: '2:3', value: '2:3' },
          { label: '9:16', value: '9:16' },
          { label: '1:2', value: '1:2' },
          { label: '9:21', value: '9:21' },
        ],
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: '1k',
        options: [
          { label: '768 × 768', value: '768sq' },
          { label: '1K', value: '1k' },
          { label: '1.5K', value: '1.5k' },
          { label: '2K', value: '2k' },
          { label: '4K', value: '4k' },
        ],
      },
      {
        key: 'safety_tolerance',
        label: 'Safety tolerance',
        type: 'integer',
        required: false,
        default: 2,
        min: 0,
        max: 4,
        step: 1,
      },
      {
        key: 'seed',
        label: 'Seed',
        type: 'integer',
        required: false,
        min: 0,
        max: 4294967295,
        placeholder: 'Random',
      },
    ],
    routes: [
      {
        id: 'bfl',
        provider: 'bfl',
        maker: true,
        keys: ['BFL_API_KEY'],
        handler: 'bfl',
        endpoint: '/v1/flux-3-image-klein',
        params: [
          {
            key: 'steps',
            label: 'Steps',
            type: 'integer',
            required: false,
            default: 16,
            min: 1,
            max: 16,
            step: 1,
          },
          {
            key: 'output_format',
            label: 'Format',
            type: 'enum',
            required: false,
            default: 'jpeg',
            options: [{ label: 'JPEG', value: 'jpeg' }, { label: 'PNG', value: 'png' }],
          },
        ],
        rules: { ports: { images: { max: 10 } } },
      },
      {
        id: 'openrouter',
        provider: 'openrouter',
        keys: ['OPENROUTER_API_KEY'],
        handler: 'openrouter-images',
        endpoint: 'black-forest-labs/flux-3-image-klein',
        valueMap: { resolution: { '768sq': '768', '1k': '1K', '1.5k': '1.5K', '2k': '2K', '4k': '4K' } },
        rules: { ports: { images: { max: 10 } } },
        paramVisibleWhen: { seed: false },
        note: "OpenRouter can't take a seed.",
      },
    ],
  },
  'flux-3-image-klein-base': {
    id: 'flux-3-image-klein-base',
    displayName: 'FLUX 3 Image Klein Base',
    description: "FLUX 3 Image Klein Base, the undistilled 5.6B open-weights model at 50 steps, for LoRA and research. It does text to image or edit with up to 10 reference images. On fal.ai only. BFL’s API doesn’t serve it.",
    category: 'image-gen',
    apiProvider: 'fal',
    apiEndpoint: 'blackforestlabs/flux-3/klein/base/text-to-image',
    executionPattern: 'async-poll',
    envKeyName: ['FAL_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      {
        id: 'images',
        label: 'Images',
        dataType: 'Image',
        required: false,
        multiple: true,
        maxConnections: 10,
      },
    ],
    outputPorts: [{ id: 'image', label: 'Image', dataType: 'Image', required: false }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [{ label: 'Auto', value: 'auto' }, { label: 'fal.ai', value: 'fal' }],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'image_size',
        label: 'Size',
        type: 'enum',
        required: false,
        default: 'square_hd',
        options: [
          { label: 'Square HD', value: 'square_hd' },
          { label: 'Square', value: 'square' },
          { label: 'Portrait 4:3', value: 'portrait_4_3' },
          { label: 'Portrait 16:9', value: 'portrait_16_9' },
          { label: 'Landscape 4:3', value: 'landscape_4_3' },
          { label: 'Landscape 16:9', value: 'landscape_16_9' },
        ],
      },
      { key: 'seed', label: 'Seed', type: 'integer', required: false, placeholder: 'Random' },
      {
        key: 'output_format',
        label: 'Format',
        type: 'enum',
        required: false,
        default: 'png',
        options: [{ label: 'PNG', value: 'png' }, { label: 'JPEG', value: 'jpeg' }, { label: 'WebP', value: 'webp' }],
      },
      {
        key: 'enable_prompt_expansion',
        label: 'Prompt expansion',
        type: 'boolean',
        required: false,
        default: true,
      },
      {
        key: 'enable_safety_checker',
        label: 'Safety checker',
        type: 'boolean',
        required: false,
        default: true,
      },
    ],
    routes: [
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'blackforestlabs/flux-3/klein/base/text-to-image',
        endpointWhen: [{ when: { images: '(set)' }, endpoint: 'blackforestlabs/flux-3/klein/base/edit-image' }],
        rules: { ports: { images: { max: 10 } } },
      },
    ],
  },
  'flux-3-video': {
    id: 'flux-3-video',
    displayName: 'FLUX 3 Video',
    description: "Black Forest Labs’ FLUX 3 Video does text to video with sound, animates a start image, an end image or up to 10 keyframes, or continues a video clip. Runs on BFL, fal.ai, Replicate, OpenRouter or Krea.",
    category: 'video-gen',
    apiProvider: 'bfl',
    apiEndpoint: '/v1/flux-3-video',
    executionPattern: 'async-poll',
    envKeyName: ['BFL_API_KEY', 'FAL_KEY', 'REPLICATE_API_TOKEN', 'OPENROUTER_API_KEY', 'KREA_API_TOKEN'],
    directKeyName: ['BFL_API_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'start_image', label: 'Start image', dataType: 'Image', required: false },
      { id: 'end_image', label: 'End image', dataType: 'Image', required: false },
      { id: 'start_video', label: 'Start video', dataType: 'Video', required: false },
      {
        id: 'keyframes',
        label: 'Keyframes',
        dataType: 'Image',
        required: false,
        multiple: true,
        maxConnections: 10,
      },
    ],
    outputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Black Forest Labs', value: 'bfl' },
          { label: 'fal.ai', value: 'fal' },
          { label: 'Replicate', value: 'replicate' },
          { label: 'OpenRouter', value: 'openrouter' },
          { label: 'Krea', value: 'krea' },
        ],
        hidden: true,
      },
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        default: 'api-token',
        options: [
          { value: 'api-token', label: 'API key · API balance' },
          { value: 'mcp', label: 'Krea account · workspace compute' },
        ],
      },
    ],
    sharedParams: [
      {
        key: 'duration',
        label: 'Duration',
        type: 'integer',
        required: false,
        default: 5,
        min: 5,
        max: 20,
        step: 1,
      },
      {
        key: 'resolution',
        label: 'Resolution',
        type: 'enum',
        required: false,
        default: 'hd',
        options: [
          { label: 'HD · 720p', value: 'hd' },
          { label: 'Full HD · 1080p', value: 'fhd' },
          { label: 'QHD · 1440p', value: 'qhd' },
          { label: 'UHD · 4K', value: 'uhd' },
        ],
      },
      {
        key: 'aspect_ratio',
        label: 'Aspect ratio',
        type: 'enum',
        required: false,
        default: '16:9',
        options: [
          { label: 'auto', value: 'auto' },
          { label: '21:9', value: '21:9' },
          { label: '2:1', value: '2:1' },
          { label: '16:9', value: '16:9' },
          { label: '4:3', value: '4:3' },
          { label: '1:1', value: '1:1' },
          { label: '3:4', value: '3:4' },
          { label: '9:16', value: '9:16' },
          { label: '9:21', value: '9:21' },
        ],
      },
      { key: 'generate_audio', label: 'Generate audio', type: 'boolean', required: false, default: true },
    ],
    routes: [
      {
        id: 'bfl',
        provider: 'bfl',
        maker: true,
        keys: ['BFL_API_KEY'],
        handler: 'bfl',
        endpoint: '/v1/flux-3-video',
        params: [{ key: 'draft', label: 'Draft · fast preview', type: 'boolean', required: false, default: false }],
        paramVisibleWhen: { resolution: { draft: [false] } },
        rules: {
          rejectsWhen: [
            { match: { start_video: '(set)', duration: 16 }, label: 'a video continuation longer than 15 s' },
            { match: { start_video: '(set)', duration: 17 }, label: 'a video continuation longer than 15 s' },
            { match: { start_video: '(set)', duration: 18 }, label: 'a video continuation longer than 15 s' },
            { match: { start_video: '(set)', duration: 19 }, label: 'a video continuation longer than 15 s' },
            { match: { start_video: '(set)', duration: 20 }, label: 'a video continuation longer than 15 s' },
            {
              match: { start_video: '(set)', start_image: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { start_video: '(set)', keyframes: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { start_video: '(set)', end_image: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { end_image: '(set)', start_image: '(unset)', keyframes: '(unset)' },
              label: 'an end image without a start image or keyframes',
            },
          ],
          // BFL ("one to ten total", api.bfl.ai/openapi.json Flux3VideoI2VInputs.keyframes), fal
          // (keyframes-to-video keyframes maxItems 10) and Replicate (images "up to 10") cap the
          // start image, keyframes and end image together; all read 2026-10-15.
          ports: {
            keyframes: { max: 10 },
            frames: { max: 10, of: ['start_image', 'keyframes', 'end_image'], label: 'images (start, keyframes and end)' },
          },
        },
      },
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'blackforestlabs/flux-3/text-to-video',
        endpointWhen: [
          {
            when: { start_video: '(set)', draft: true },
            endpoint: 'blackforestlabs/flux-3/extend-video/draft',
          },
          { when: { start_video: '(set)' }, endpoint: 'blackforestlabs/flux-3/extend-video' },
          {
            when: { keyframes: '(set)', draft: true },
            endpoint: 'blackforestlabs/flux-3/keyframes-to-video/draft',
          },
          { when: { keyframes: '(set)' }, endpoint: 'blackforestlabs/flux-3/keyframes-to-video' },
          {
            when: { end_image: '(set)', draft: true },
            endpoint: 'blackforestlabs/flux-3/first-last-frame-to-video/draft',
          },
          { when: { end_image: '(set)' }, endpoint: 'blackforestlabs/flux-3/first-last-frame-to-video' },
          {
            when: { start_image: '(set)', draft: true },
            endpoint: 'blackforestlabs/flux-3/image-to-video/draft',
          },
          { when: { start_image: '(set)' }, endpoint: 'blackforestlabs/flux-3/image-to-video' },
          { when: { draft: true }, endpoint: 'blackforestlabs/flux-3/text-to-video/draft' },
        ],
        params: [{ key: 'draft', label: 'Draft · fast preview', type: 'boolean', required: false, default: false }],
        valueMap: { resolution: { hd: '720p', fhd: '1080p', qhd: '1440p', uhd: '2160p' } },
        paramVisibleWhen: { resolution: { draft: [false] } },
        rules: {
          accepts: { aspect_ratio: { values: ['auto', '21:9', '2:1', '16:9', '4:3', '1:1', '3:4', '9:16'] } },
          rejectsWhen: [
            {
              match: { start_video: '(set)', start_image: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { start_video: '(set)', keyframes: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { start_video: '(set)', end_image: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { end_image: '(set)', start_image: '(unset)', keyframes: '(unset)' },
              label: 'an end image without a start image or keyframes',
            },
          ],
          ports: {
            keyframes: { max: 10 },
            frames: { max: 10, of: ['start_image', 'keyframes', 'end_image'], label: 'images (start, keyframes and end)' },
          },
        },
      },
      {
        id: 'replicate',
        provider: 'replicate',
        keys: ['REPLICATE_API_TOKEN'],
        handler: 'replicate-model',
        endpoint: 'black-forest-labs/flux-3',
        params: [{ key: 'draft', label: 'Draft · fast preview', type: 'boolean', required: false, default: false }],
        valueMap: {
          resolution: { hd: '720p', fhd: '1080p' },
          duration: {
            '5': '5',
            '6': '6',
            '7': '7',
            '8': '8',
            '9': '9',
            '10': '10',
            '11': '11',
            '12': '12',
            '13': '13',
            '14': '14',
            '15': '15',
            '16': '16',
            '17': '17',
            '18': '18',
            '19': '19',
            '20': '20',
          },
        },
        paramVisibleWhen: { resolution: { draft: [false] } },
        rules: {
          accepts: { aspect_ratio: { values: ['auto', '21:9', '2:1', '16:9', '4:3', '1:1', '3:4', '9:16'] } },
          rejectsWhen: [
            {
              match: { start_video: '(set)', start_image: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { start_video: '(set)', keyframes: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { start_video: '(set)', end_image: '(set)' },
              label: 'a start video together with images',
            },
            {
              match: { end_image: '(set)', start_image: '(unset)', keyframes: '(unset)' },
              label: 'an end image without a start image or keyframes',
            },
          ],
          ports: {
            keyframes: { max: 10 },
            frames: { max: 10, of: ['start_image', 'keyframes', 'end_image'], label: 'images (start, keyframes and end)' },
          },
        },
      },
      {
        id: 'openrouter',
        provider: 'openrouter',
        keys: ['OPENROUTER_API_KEY'],
        handler: 'openrouter-videos',
        endpoint: 'black-forest-labs/flux-3-video',
        valueMap: { resolution: { hd: '720p', fhd: '1080p', qhd: '2K', uhd: '4K' } },
        rules: {
          accepts: { aspect_ratio: { values: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] } },
          rejectsWhen: [
            {
              match: { end_image: '(set)', start_image: '(unset)', keyframes: '(unset)' },
              label: 'an end image without a start image or keyframes',
            },
          ],
          ports: { keyframes: { max: 0 }, start_video: { max: 0 } },
        },
        note: "Start and end images go only as public http(s) URLs (a Nebula output can't be sent).",
      },
      {
        id: 'krea',
        provider: 'krea',
        keys: ['KREA_API_TOKEN'],
        plan: 'optional',
        handler: 'krea',
        endpoint: '/generate/video/black-forest-labs/flux-3-video',
        valueMap: { resolution: { hd: '720p', fhd: '1080p' } },
        rules: {
          accepts: { aspect_ratio: { values: ['21:9', '2:1', '16:9', '4:3', '1:1', '3:4', '9:16'] } },
          rejectsWhen: [
            {
              match: { end_image: '(set)', start_image: '(unset)', keyframes: '(unset)' },
              label: 'an end image without a start image or keyframes',
            },
          ],
          ports: { keyframes: { max: 0 } },
        },
      },
    ],
  },
  'flux-video-edit': {
    id: 'flux-video-edit',
    displayName: 'FLUX Video Edit [fast]',
    description: "Black Forest Labs’ FLUX Video Edit [fast] changes a video clip with a text prompt. The edit keeps the clip’s length. Runs on BFL, fal.ai or Krea.",
    category: 'video-gen',
    apiProvider: 'bfl',
    apiEndpoint: '/v1/flux-tools/video-edit-v1',
    executionPattern: 'async-poll',
    envKeyName: ['BFL_API_KEY', 'FAL_KEY', 'KREA_API_TOKEN'],
    directKeyName: ['BFL_API_KEY'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'start_video', label: 'Video', dataType: 'Video', required: true },
    ],
    outputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Black Forest Labs', value: 'bfl' },
          { label: 'fal.ai', value: 'fal' },
          { label: 'Krea', value: 'krea' },
        ],
        hidden: true,
      },
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        default: 'api-token',
        options: [
          { value: 'api-token', label: 'API key · API balance' },
          { value: 'mcp', label: 'Krea account · workspace compute' },
        ],
      },
    ],
    sharedParams: [],
    routes: [
      {
        id: 'bfl',
        provider: 'bfl',
        maker: true,
        keys: ['BFL_API_KEY'],
        handler: 'bfl',
        endpoint: '/v1/flux-tools/video-edit-v1',
      },
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'blackforestlabs/flux-3/edit-video',
      },
      {
        id: 'krea',
        provider: 'krea',
        keys: ['KREA_API_TOKEN'],
        plan: 'optional',
        handler: 'krea',
        endpoint: '/generate/video/black-forest-labs/flux-video-edit',
      },
    ],
  },
  'flux-video-upscale': {
    id: 'flux-video-upscale',
    displayName: 'FLUX Video Upscale',
    description: "Black Forest Labs’ FLUX Video Upscale upscales a video clip 1.5x to 3x, precise or creative, with an optional prompt. Runs on BFL, fal.ai, Replicate or Krea.",
    category: 'transform',
    apiProvider: 'bfl',
    apiEndpoint: '/v1/flux-tools/video-upscale-v1',
    executionPattern: 'async-poll',
    envKeyName: ['BFL_API_KEY', 'FAL_KEY', 'REPLICATE_API_TOKEN', 'KREA_API_TOKEN'],
    directKeyName: ['BFL_API_KEY'],
    inputPorts: [
      { id: 'video', label: 'Video', dataType: 'Video', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Black Forest Labs', value: 'bfl' },
          { label: 'fal.ai', value: 'fal' },
          { label: 'Replicate', value: 'replicate' },
          { label: 'Krea', value: 'krea' },
        ],
        hidden: true,
      },
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        default: 'api-token',
        options: [
          { value: 'api-token', label: 'API key · API balance' },
          { value: 'mcp', label: 'Krea account · workspace compute' },
        ],
      },
    ],
    sharedParams: [
      {
        key: 'creativity',
        label: 'Creativity',
        type: 'enum',
        required: false,
        default: 1,
        options: [{ label: 'Precise', value: 0 }, { label: 'Creative', value: 1 }],
      },
      {
        key: 'upscale_factor',
        label: 'Upscale factor',
        type: 'float',
        required: false,
        default: 2,
        min: 1.5,
        max: 3,
        step: 0.01,
      },
    ],
    routes: [
      {
        id: 'bfl',
        provider: 'bfl',
        maker: true,
        keys: ['BFL_API_KEY'],
        handler: 'bfl',
        endpoint: '/v1/flux-tools/video-upscale-v1',
      },
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'blackforestlabs/flux-video-upscale',
      },
      {
        id: 'replicate',
        provider: 'replicate',
        keys: ['REPLICATE_API_TOKEN'],
        handler: 'replicate-model',
        endpoint: 'black-forest-labs/flux-video-upscale',
      },
      {
        id: 'krea',
        provider: 'krea',
        keys: ['KREA_API_TOKEN'],
        plan: 'optional',
        handler: 'krea',
        endpoint: '/generate/enhance/black-forest-labs/flux-video-upscale',
        valueMap: { creativity: { '0': 'precise', '1': 'creative' } },
      },
    ],
  },
  'omnihuman-1-5': {
    id: 'omnihuman-1-5',
    displayName: 'OmniHuman 1.5',
    description: "Turns a portrait and an audio track into a talking video. Audio can run up to 30 s at 1080p or 60 s at 720p on fal.ai, and up to 35 s on Replicate.",
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/bytedance/omnihuman/v1.5',
    executionPattern: 'async-poll',
    envKeyName: ['FAL_KEY', 'REPLICATE_API_TOKEN'],
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'fal.ai', value: 'fal' },
          { label: 'Replicate', value: 'replicate' },
        ],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'fast_mode',
        label: 'Fast mode',
        type: 'boolean',
        required: false,
        default: false,
      },
    ],
    routes: [
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'fal-ai/bytedance/omnihuman/v1.5',
        rename: { fast_mode: 'turbo_mode' },
        params: [
          {
            key: 'resolution',
            label: 'Resolution',
            type: 'enum',
            required: false,
            default: '1080p',
            options: [
              { label: '1080p, audio up to 30 s', value: '1080p' },
              { label: '720p, audio up to 60 s', value: '720p' },
            ],
          },
        ],
      },
      {
        id: 'replicate',
        provider: 'replicate',
        keys: ['REPLICATE_API_TOKEN'],
        handler: 'replicate-model',
        endpoint: 'bytedance/omni-human-1.5',
        params: [{ key: 'seed', label: 'Seed', type: 'integer', required: false, placeholder: 'Random' }],
      },
    ],
  },
  'omnihuman-2': {
    id: 'omnihuman-2',
    displayName: 'OmniHuman 2.0',
    description: "Turns a portrait and an audio track into a talking video. It takes WAV or MP3 audio from 4 to 300 s, and runs on fal.ai only for now.",
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/bytedance/omnihuman/v2',
    executionPattern: 'async-poll',
    envKeyName: ['FAL_KEY'],
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [{ label: 'Auto', value: 'auto' }, { label: 'fal.ai', value: 'fal' }],
        hidden: true,
      },
    ],
    sharedParams: [],
    routes: [
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'fal-ai/bytedance/omnihuman/v2',
      },
    ],
  },
  'kling-ai-avatar-v2': {
    id: 'kling-ai-avatar-v2',
    displayName: 'Kling AI Avatar v2',
    description: "Turns a portrait and an audio track into a talking video. On Replicate, audio can be up to 5 MB and images up to 10 MB.",
    category: 'video-gen',
    apiProvider: 'fal',
    apiEndpoint: 'fal-ai/kling-video/ai-avatar/v2/standard',
    executionPattern: 'async-poll',
    envKeyName: ['FAL_KEY', 'REPLICATE_API_TOKEN'],
    inputPorts: [
      { id: 'image', label: 'Image', dataType: 'Image', required: true },
      { id: 'audio', label: 'Audio', dataType: 'Audio', required: true },
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: false },
    ],
    outputPorts: [{ id: 'video', label: 'Video', dataType: 'Video', required: true }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'fal.ai', value: 'fal' },
          { label: 'Replicate', value: 'replicate' },
        ],
        hidden: true,
      },
    ],
    sharedParams: [
      {
        key: 'mode',
        label: 'Mode',
        type: 'enum',
        required: false,
        default: 'std',
        options: [{ label: 'Standard', value: 'std' }, { label: 'Pro', value: 'pro' }],
      },
    ],
    routes: [
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'fal-ai/kling-video/ai-avatar/v2/standard',
        endpointWhen: [{ when: { mode: 'pro' }, endpoint: 'fal-ai/kling-video/ai-avatar/v2/pro' }],
      },
      {
        id: 'replicate',
        provider: 'replicate',
        keys: ['REPLICATE_API_TOKEN'],
        handler: 'replicate-model',
        endpoint: 'kwaivgi/kling-avatar-v2',
      },
    ],
  },
  'krea-3': {
    id: 'krea-3',
    displayName: 'Krea 3',
    description: "Krea’s own Krea 3 image model, for text to image or to edit with up to 8 reference images. Runs on Krea or fal.ai.",
    category: 'image-gen',
    apiProvider: 'krea',
    apiEndpoint: '/generate/image/krea/krea-3',
    executionPattern: 'async-poll',
    envKeyName: ['KREA_API_TOKEN', 'FAL_KEY'],
    directKeyName: ['KREA_API_TOKEN'],
    inputPorts: [
      { id: 'prompt', label: 'Prompt', dataType: 'Text', required: true },
      { id: 'images', label: 'Images', dataType: 'Image', required: false, multiple: true, maxConnections: 8 },
    ],
    outputPorts: [{ id: 'image', label: 'Image', dataType: 'Image', required: false }],
    params: [
      {
        key: '_provider',
        label: 'Provider',
        type: 'enum',
        required: false,
        default: 'auto',
        options: [{ label: 'Auto', value: 'auto' }, { label: 'Krea', value: 'krea' }, { label: 'fal.ai', value: 'fal' }],
        hidden: true,
      },
      {
        key: '_kreaAuth',
        label: 'Krea connection',
        type: 'enum',
        required: false,
        default: 'api-token',
        options: [
          { value: 'api-token', label: 'API key · API balance' },
          { value: 'mcp', label: 'Krea account · workspace compute' },
        ],
      },
    ],
    sharedParams: [{ key: 'seed', label: 'Seed', type: 'integer', required: false, step: 1 }],
    routes: [
      {
        id: 'krea',
        provider: 'krea',
        maker: true,
        keys: ['KREA_API_TOKEN'],
        plan: 'optional',
        handler: 'krea',
        endpoint: '/generate/image/krea/krea-3',
        params: [
          {
            key: 'thinking_mode',
            label: 'Thinking mode',
            type: 'enum',
            required: false,
            default: 'fast',
            options: [{ label: 'Fast', value: 'fast' }, { label: 'High', value: 'high' }],
          },
          {
            key: 'resolution',
            label: 'Resolution',
            type: 'enum',
            required: false,
            default: '1K',
            options: [{ label: '1K', value: '1K' }, { label: '2K', value: '2K' }, { label: '4K', value: '4K' }],
          },
          {
            key: 'aspect_ratio',
            label: 'Aspect ratio',
            type: 'enum',
            required: false,
            options: [
              { label: '1:1', value: '1:1' },
              { label: '4:5', value: '4:5' },
              { label: '3:4', value: '3:4' },
              { label: '2:3', value: '2:3' },
              { label: '9:16', value: '9:16' },
              { label: '5:4', value: '5:4' },
              { label: '4:3', value: '4:3' },
              { label: '3:2', value: '3:2' },
              { label: '16:9', value: '16:9' },
              { label: '21:9', value: '21:9' },
            ],
          },
          { key: 'regional_edit', label: 'Regional edit', type: 'boolean', required: false, default: false },
        ],
        rules: {
          ports: { images: { max: 8 } },
          rejectsWhen: [
            {
              match: { regional_edit: true, images: '(unset)' },
              label: 'a regional edit without a reference image',
            },
          ],
        },
      },
      {
        id: 'fal',
        provider: 'fal',
        keys: ['FAL_KEY'],
        handler: 'fal',
        endpoint: 'krea/v3/text-to-image',
        endpointWhen: [{ when: { images: '(set)' }, endpoint: 'krea/v3/edit' }],
        params: [
          {
            key: 'model',
            label: 'Model',
            type: 'enum',
            required: false,
            default: 'berry',
            options: [{ label: 'Berry · quality', value: 'berry' }, { label: 'Jam · speed', value: 'jam' }],
          },
          {
            key: 'reasoning_level',
            label: 'Reasoning level',
            type: 'enum',
            required: false,
            default: 'low',
            options: [
              { label: 'Low', value: 'low' },
              { label: 'Medium', value: 'medium' },
              { label: 'High', value: 'high' },
            ],
          },
          {
            key: 'image_size',
            label: 'Image size',
            type: 'enum',
            required: false,
            default: 'auto',
            options: [
              { label: 'Auto', value: 'auto' },
              { label: 'Square HD', value: 'square_hd' },
              { label: 'Square', value: 'square' },
              { label: 'Portrait 4:3', value: 'portrait_4_3' },
              { label: 'Portrait 16:9', value: 'portrait_16_9' },
              { label: 'Landscape 4:3', value: 'landscape_4_3' },
              { label: 'Landscape 16:9', value: 'landscape_16_9' },
            ],
          },
          {
            key: 'negative_prompt',
            label: 'Negative prompt',
            type: 'string',
            required: false,
            default: '',
            visibleWhen: { model: ['berry'] },
          },
          {
            key: 'output_format',
            label: 'Output format',
            type: 'enum',
            required: false,
            default: 'png',
            options: [{ label: 'PNG', value: 'png' }, { label: 'JPEG', value: 'jpeg' }],
          },
        ],
        rules: {
          ports: { images: { max: 8 } },
          rejectsWhen: [
            {
              match: { reasoning_level: 'high', images: '(unset)' },
              label: 'high reasoning without a reference image · fal.ai runs it only for edits',
            },
          ],
        },
      },
    ],
  },
  // BEGIN GENERATED KREA CATALOG (scripts/sync-krea-catalog.py)
  'krea-image-krea-krea-2-medium': {
    "id": "krea-image-krea-krea-2-medium",
    "displayName": "Krea 2 Medium (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/krea/krea-2/medium",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "image_style_references",
        "label": "Image style references",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "moodboards",
        "label": "Moodboards",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 1
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_style_references",
        "label": "Image style references · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2.35:1",
            "value": "2.35:1"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          }
        ]
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Raw",
            "value": "raw"
          },
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "low"
      },
      {
        "key": "intensity",
        "label": "Intensity",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "complexity",
        "label": "Complexity",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "movement",
        "label": "Movement",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "moodboards",
        "label": "Moodboards · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "strength",
        "label": "Strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.99
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-krea-krea-2-large': {
    "id": "krea-image-krea-krea-2-large",
    "displayName": "Krea 2 Large (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/krea/krea-2/large",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "image_style_references",
        "label": "Image style references",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "moodboards",
        "label": "Moodboards",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 1
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_style_references",
        "label": "Image style references · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2.35:1",
            "value": "2.35:1"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          }
        ]
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Raw",
            "value": "raw"
          },
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "low"
      },
      {
        "key": "intensity",
        "label": "Intensity",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "complexity",
        "label": "Complexity",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "movement",
        "label": "Movement",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "moodboards",
        "label": "Moodboards · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "strength",
        "label": "Strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.99
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-krea-krea-2-medium-turbo': {
    "id": "krea-image-krea-krea-2-medium-turbo",
    "displayName": "Krea 2 Turbo (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/krea/krea-2/medium-turbo",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "image_style_references",
        "label": "Image style references",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "moodboards",
        "label": "Moodboards",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 1
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_style_references",
        "label": "Image style references · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2.35:1",
            "value": "2.35:1"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          }
        ]
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Raw",
            "value": "raw"
          },
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "low"
      },
      {
        "key": "intensity",
        "label": "Intensity",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "complexity",
        "label": "Complexity",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "movement",
        "label": "Movement",
        "required": false,
        "type": "integer",
        "min": -100,
        "max": 100,
        "step": 1,
        "default": 0
      },
      {
        "key": "moodboards",
        "label": "Moodboards · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "strength",
        "label": "Strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.99
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-ideogram-ideogram-4-5': {
    "id": "krea-image-ideogram-ideogram-4-5",
    "displayName": "Ideogram 4.5 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/ideogram/ideogram-4.5",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 5
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Very low",
            "value": "very_low"
          },
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "high"
      },
      {
        "key": "preserve_source_size",
        "label": "Preserve source size",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "skip_prompt_expansion",
        "label": "Skip prompt expansion",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2.4:1",
            "value": "2.4:1"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "1:1"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "2K",
            "value": "2K"
          }
        ],
        "default": "2K"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-bfl-flux-1-dev': {
    "id": "krea-image-bfl-flux-1-dev",
    "displayName": "Flux.1 Dev (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bfl/flux-1-dev",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "image_style_references",
        "label": "Image style references",
        "dataType": "Any",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 764245906
      },
      {
        "key": "steps",
        "label": "Steps",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 100,
        "step": 1,
        "default": 25
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 2368,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 2368,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "strength",
        "label": "Strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "guidance_scale",
        "label": "Guidance scale",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 24,
        "step": 0.01,
        "default": 3
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "image_style_references",
        "label": "Image style references · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-bfl-flux-1-kontext-dev': {
    "id": "krea-image-bfl-flux-1-kontext-dev",
    "displayName": "Flux Kontext Dev (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bfl/flux-1-kontext-dev",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 1
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "steps",
        "label": "Steps",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 100,
        "step": 1,
        "default": 28
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "guidance_scale",
        "label": "Guidance scale",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 24,
        "step": 0.01,
        "default": 3
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "strength",
        "label": "Strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 1
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-google-nano-banana-pro': {
    "id": "krea-image-google-nano-banana-pro",
    "displayName": "Nano Banana Pro (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/google/nano-banana-pro",
    "envKeyName": [
      "GOOGLE_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "1K"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "1K"
      }
    ],
    "falParams": [
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-nano-banana",
      "model": "gemini-3-pro-image",
      "blockedBy": [
        "width",
        "height"
      ]
    }
  },
  'krea-image-google-nano-banana-2': {
    "id": "krea-image-google-nano-banana-2",
    "displayName": "Nano Banana 2 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/google/nano-banana-2",
    "envKeyName": [
      "GOOGLE_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4:1",
            "value": "4:1"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:4",
            "value": "1:4"
          },
          {
            "label": "1:8",
            "value": "1:8"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "1K"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4:1",
            "value": "4:1"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:4",
            "value": "1:4"
          },
          {
            "label": "1:8",
            "value": "1:8"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "1K"
      }
    ],
    "falParams": [
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-nano-banana",
      "model": "gemini-3.1-flash-image",
      "blockedBy": [
        "width",
        "height"
      ]
    }
  },
  'krea-image-google-nano-banana-2-1': {
    "id": "krea-image-google-nano-banana-2-1",
    "displayName": "Nano Banana 2.1 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/google/nano-banana-2.1",
    "envKeyName": [
      "GOOGLE_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4:1",
            "value": "4:1"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:4",
            "value": "1:4"
          },
          {
            "label": "1:8",
            "value": "1:8"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "1K"
      },
      {
        "key": "thinking_level",
        "label": "Thinking level",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Minimal",
            "value": "minimal"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "medium"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4:1",
            "value": "4:1"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:4",
            "value": "1:4"
          },
          {
            "label": "1:8",
            "value": "1:8"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "1K"
      },
      {
        "key": "thinking_level",
        "label": "Thinking level",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Minimal",
            "value": "minimal"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "medium"
      }
    ],
    "falParams": [
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-nano-banana-2-1",
      "model": "gemini-nano-banana-2.1",
      "blockedBy": [
        "width",
        "height"
      ]
    }
  },
  'krea-image-google-nano-banana-flash-lite': {
    "id": "krea-image-google-nano-banana-flash-lite",
    "displayName": "Nano Banana 2 Lite (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/google/nano-banana-flash-lite",
    "envKeyName": [
      "GOOGLE_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 14
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      }
    ],
    "falParams": [
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-nano-banana",
      "model": "gemini-3.1-flash-lite-image",
      "blockedBy": [
        "width",
        "height"
      ]
    }
  },
  'krea-image-google-nano-banana': {
    "id": "krea-image-google-nano-banana",
    "displayName": "Nano Banana (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/google/nano-banana",
    "envKeyName": [
      "GOOGLE_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "5:4",
            "value": "5:4"
          },
          {
            "label": "4:5",
            "value": "4:5"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      }
    ],
    "falParams": [
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-nano-banana",
      "model": "gemini-2.5-flash-image",
      "blockedBy": [
        "width",
        "height"
      ]
    }
  },
  'krea-image-bfl-flux-1-1-pro': {
    "id": "krea-image-bfl-flux-1-1-pro",
    "displayName": "Flux 1.1 Pro (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bfl/flux-1.1-pro",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 256,
        "max": 1440,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 256,
        "max": 1440,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-bfl-flux-1-1-pro-ultra': {
    "id": "krea-image-bfl-flux-1-1-pro-ultra",
    "displayName": "Flux 1.1 Pro Ultra (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bfl/flux-1.1-pro-ultra",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "raw",
        "label": "Raw",
        "required": false,
        "type": "boolean",
        "default": true
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-ideogram-ideogram-2-turbo': {
    "id": "krea-image-ideogram-ideogram-2-turbo",
    "displayName": "Ideogram 2.0A Turbo (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/ideogram/ideogram-2-turbo",
    "envKeyName": [
      "IDEOGRAM_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "IDEOGRAM_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-ideogram-2a",
      "model": "ideogram-2a",
      "snap": {
        "widthParam": "width",
        "heightParam": "height",
        "maker": "Ideogram",
        "field": "aspect_ratio",
        "kind": "shape",
        "sep": "x",
        "choices": [
          "1x1",
          "1x3",
          "3x1",
          "1x2",
          "2x1",
          "9x16",
          "16x9",
          "10x16",
          "16x10",
          "2x3",
          "3x2",
          "3x4",
          "4x3",
          "4x5",
          "5x4"
        ]
      }
    }
  },
  'krea-image-ideogram-ideogram-3': {
    "id": "krea-image-ideogram-ideogram-3",
    "displayName": "Ideogram 3.0 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/ideogram/ideogram-3",
    "envKeyName": [
      "IDEOGRAM_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "character_reference_images",
        "label": "Character reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "character_reference_images",
        "label": "Character reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "IDEOGRAM_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "character_reference_images",
        "label": "Character reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "falParams": [
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-ideogram-3",
      "model": "ideogram-v3",
      "blockedBy": [
        "style_images"
      ],
      "snap": {
        "widthParam": "width",
        "heightParam": "height",
        "maker": "Ideogram",
        "field": "resolution",
        "kind": "size",
        "sep": "x",
        "choices": [
          "512x1536",
          "576x1408",
          "576x1472",
          "576x1536",
          "640x1344",
          "640x1408",
          "640x1472",
          "640x1536",
          "704x1152",
          "704x1216",
          "704x1280",
          "704x1344",
          "704x1408",
          "704x1472",
          "736x1312",
          "768x1088",
          "768x1216",
          "768x1280",
          "768x1344",
          "800x1280",
          "832x960",
          "832x1024",
          "832x1088",
          "832x1152",
          "832x1216",
          "832x1248",
          "864x1152",
          "896x960",
          "896x1024",
          "896x1088",
          "896x1120",
          "896x1152",
          "960x832",
          "960x896",
          "960x1024",
          "960x1088",
          "1024x832",
          "1024x896",
          "1024x960",
          "1024x1024",
          "1088x768",
          "1088x832",
          "1088x896",
          "1088x960",
          "1120x896",
          "1152x704",
          "1152x832",
          "1152x864",
          "1152x896",
          "1216x704",
          "1216x768",
          "1216x832",
          "1248x832",
          "1280x704",
          "1280x768",
          "1280x800",
          "1312x736",
          "1344x640",
          "1344x704",
          "1344x768",
          "1408x576",
          "1408x640",
          "1408x704",
          "1472x576",
          "1472x640",
          "1472x704",
          "1536x512",
          "1536x576",
          "1536x640"
        ]
      }
    }
  },
  'krea-image-runway-gen-4-image': {
    "id": "krea-image-runway-gen-4-image",
    "displayName": "Runway Gen-4 Image (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/runway/gen-4-image",
    "envKeyName": [
      "RUNWAY_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": true,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "RUNWAY_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": true,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-runway-gen4-image",
      "model": "gen4_image",
      "snap": {
        "widthParam": "width",
        "heightParam": "height",
        "maker": "Runway",
        "field": "ratio",
        "kind": "size",
        "sep": ":",
        "choices": [
          "1024:1024",
          "1080:1080",
          "1168:880",
          "1360:768",
          "1440:1080",
          "1080:1440",
          "1808:768",
          "1920:1080",
          "1080:1920",
          "2112:912",
          "1280:720",
          "720:1280",
          "720:720",
          "960:720",
          "720:960",
          "1680:720"
        ]
      }
    }
  },
  'krea-image-openai-gpt-image': {
    "id": "krea-image-openai-gpt-image",
    "displayName": "ChatGPT Image (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/openai/gpt-image",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 15
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 5
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Auto",
            "value": "auto"
          }
        ],
        "default": "auto"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-openai-gpt-image-2': {
    "id": "krea-image-openai-gpt-image-2",
    "displayName": "GPT Image 2 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/openai/gpt-image-2",
    "envKeyName": [
      "OPENAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Auto",
            "value": "auto"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "1:2",
            "value": "1:2"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "OPENAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Auto",
            "value": "auto"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "1:2",
            "value": "1:2"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ]
      }
    ],
    "falParams": [
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-openai-image",
      "model": "gpt-image-2",
      "blockedBy": [
        "width",
        "height"
      ]
    }
  },
  'krea-image-openai-gpt-image-2-5-flare': {
    "id": "krea-image-openai-gpt-image-2-5-flare",
    "displayName": "GPT Image 2.5 Flare (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/openai/gpt-image-2.5-flare",
    "envKeyName": [
      "OPENAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Extra high",
            "value": "xhigh"
          },
          {
            "label": "Max",
            "value": "max"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "1:2",
            "value": "1:2"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ]
      },
      {
        "key": "background",
        "label": "Background",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Transparent",
            "value": "transparent"
          },
          {
            "label": "Opaque",
            "value": "opaque"
          },
          {
            "label": "Auto",
            "value": "auto"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "OPENAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Extra high",
            "value": "xhigh"
          },
          {
            "label": "Max",
            "value": "max"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "1:2",
            "value": "1:2"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ]
      },
      {
        "key": "background",
        "label": "Background",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Transparent",
            "value": "transparent"
          },
          {
            "label": "Opaque",
            "value": "opaque"
          },
          {
            "label": "Auto",
            "value": "auto"
          }
        ]
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-openai-image",
      "model": "gpt-image-2.5-flare"
    }
  },
  'krea-image-openai-gpt-image-2-5-sunburst': {
    "id": "krea-image-openai-gpt-image-2-5-sunburst",
    "displayName": "GPT Image 2.5 Sunburst (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/openai/gpt-image-2.5-sunburst",
    "envKeyName": [
      "OPENAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Extra high",
            "value": "xhigh"
          },
          {
            "label": "Max",
            "value": "max"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "1:2",
            "value": "1:2"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "OPENAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          },
          {
            "label": "Extra high",
            "value": "xhigh"
          },
          {
            "label": "Max",
            "value": "max"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "1:2",
            "value": "1:2"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ]
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-openai-image",
      "model": "gpt-image-2.5-sunburst"
    }
  },
  'krea-image-xai-grok-imagine-2': {
    "id": "krea-image-xai-grok-imagine-2",
    "displayName": "Grok Imagine 2.0 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/xai/grok-imagine-2",
    "envKeyName": [
      "XAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          }
        ],
        "default": "medium"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "20:9",
            "value": "20:9"
          },
          {
            "label": "19.5:9",
            "value": "19.5:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "9:19.5",
            "value": "9:19.5"
          },
          {
            "label": "9:20",
            "value": "9:20"
          },
          {
            "label": "1:2",
            "value": "1:2"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          }
        ]
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "XAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          }
        ],
        "default": "medium"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "2:1",
            "value": "2:1"
          },
          {
            "label": "20:9",
            "value": "20:9"
          },
          {
            "label": "19.5:9",
            "value": "19.5:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "9:19.5",
            "value": "9:19.5"
          },
          {
            "label": "9:20",
            "value": "9:20"
          },
          {
            "label": "1:2",
            "value": "1:2"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          }
        ]
      }
    ],
    "falParams": [
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-xai-image",
      "model": "grok-imagine-image-2.0",
      "blockedBy": [
        "style_images"
      ]
    }
  },
  'krea-image-xai-grok-imagine-2-edit': {
    "id": "krea-image-xai-grok-imagine-2-edit",
    "displayName": "Grok Imagine 2.0 Edit (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/xai/grok-imagine-2-edit",
    "envKeyName": [
      "XAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          }
        ],
        "default": "medium"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          }
        ],
        "default": "1K"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": true,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "XAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          }
        ],
        "default": "medium"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          },
          {
            "label": "2K",
            "value": "2K"
          }
        ],
        "default": "1K"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": true,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-xai-image",
      "model": "grok-imagine-image-2.0"
    }
  },
  'krea-image-meta-muse-image': {
    "id": "krea-image-meta-muse-image",
    "displayName": "Muse Image (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/meta/muse-image",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "9:21",
            "value": "9:21"
          }
        ]
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-alibaba-qwen-image-3': {
    "id": "krea-image-alibaba-qwen-image-3",
    "displayName": "Qwen Image 3 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/alibaba/qwen-image-3",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "integer",
        "min": 512,
        "max": 2048,
        "step": 1,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "integer",
        "min": 512,
        "max": 2048,
        "step": 1,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-alibaba-qwen-image-2-1': {
    "id": "krea-image-alibaba-qwen-image-2-1",
    "displayName": "Qwen Image 2.1 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/alibaba/qwen-image-2.1",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "integer",
        "min": 512,
        "max": 2048,
        "step": 1,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "integer",
        "min": 512,
        "max": 2048,
        "step": 1,
        "default": 1024
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "background",
        "label": "Background",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Transparent",
            "value": "transparent"
          },
          {
            "label": "Opaque",
            "value": "opaque"
          },
          {
            "label": "Auto",
            "value": "auto"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-luma-uni-1': {
    "id": "krea-image-luma-uni-1",
    "displayName": "Luma UNI-1 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/luma/uni-1",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 9
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 512,
        "max": 8192,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "mode",
        "label": "Mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Standard",
            "value": "standard"
          },
          {
            "label": "Max",
            "value": "max"
          }
        ],
        "default": "standard"
      },
      {
        "key": "style",
        "label": "Style",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Auto",
            "value": "auto"
          },
          {
            "label": "Manga",
            "value": "manga"
          }
        ],
        "default": "auto"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPEG",
            "value": "jpeg"
          }
        ]
      },
      {
        "key": "web_search",
        "label": "Web search",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-recraft-recraft-v4-1-flash': {
    "id": "krea-image-recraft-recraft-v4-1-flash",
    "displayName": "Recraft V4.1 Flash (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/recraft/recraft-v4.1-flash",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-bytedance-seedream-4': {
    "id": "krea-image-bytedance-seedream-4",
    "displayName": "Seedream 4 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bytedance/seedream-4",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedream",
      "model": "seedream-4-0-250828",
      "blockedBy": [
        "style_images"
      ],
      "accepts": {
        "seed": {
          "values": [
            1337
          ]
        }
      },
      "size": {
        "widthParam": "width",
        "heightParam": "height",
        "minPixels": 921600,
        "maxPixels": 16777216,
        "maxAspect": 16
      },
      "setup": "fallback"
    }
  },
  'krea-image-bytedance-seedream-5-lite': {
    "id": "krea-image-bytedance-seedream-5-lite",
    "displayName": "Seedream 5 Lite (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bytedance/seedream-5-lite",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 14
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedream",
      "model": "seedream-5-0-lite-260128",
      "blockedBy": [
        "style_images"
      ],
      "accepts": {
        "seed": {
          "values": [
            1337
          ]
        }
      },
      "size": {
        "widthParam": "width",
        "heightParam": "height",
        "minPixels": 3686400,
        "maxPixels": 16777216,
        "maxAspect": 16
      },
      "setup": "fallback"
    }
  },
  'krea-image-bytedance-seedream-5-pro': {
    "id": "krea-image-bytedance-seedream-5-pro",
    "displayName": "Seedream 5 Pro (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bytedance/seedream-5-pro",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "max": 4096,
        "step": 0.01
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedream",
      "model": "dola-seedream-5-0-pro-260628",
      "blockedBy": [
        "style_images"
      ],
      "accepts": {
        "seed": {
          "values": [
            1337
          ]
        }
      },
      "size": {
        "widthParam": "width",
        "heightParam": "height",
        "minPixels": 921600,
        "maxPixels": 4624220,
        "maxAspect": 16
      },
      "setup": "fallback"
    }
  },
  'krea-image-qwen-2512': {
    "id": "krea-image-qwen-2512",
    "displayName": "Qwen Image 2512 (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/qwen/2512",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "negative_prompt",
        "label": "Negative prompt",
        "required": false,
        "type": "string",
        "default": ""
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "float",
        "min": 256,
        "max": 4096,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "float",
        "min": 256,
        "max": 4096,
        "step": 0.01,
        "default": 1024
      },
      {
        "key": "num_inference_steps",
        "label": "Num inference steps",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 50,
        "step": 1,
        "default": 28
      },
      {
        "key": "cfg_scale",
        "label": "Cfg scale",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 4
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-z-image-z-image': {
    "id": "krea-image-z-image-z-image",
    "displayName": "Z Image (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/z-image/z-image",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "style_images",
        "label": "Style images",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 1
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "denoising_strength",
        "label": "Denoising strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.6
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "skip_prompt_expansion",
        "label": "Skip prompt expansion",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "2:3",
            "value": "2:3"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ]
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "1K",
            "value": "1K"
          }
        ]
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "style_images",
        "label": "Style images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-krea-enhance': {
    "id": "krea-enhance-krea-enhance",
    "displayName": "Krea Enhance (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/krea/enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 0.1,
        "step": 0.01,
        "default": 2
      },
      {
        "key": "rescale_color",
        "label": "Rescale color",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "ai_strength",
        "label": "AI strength",
        "required": false,
        "type": "float",
        "min": 0.1,
        "max": 1,
        "step": 0.01,
        "default": 0.4
      },
      {
        "key": "clarity_strength",
        "label": "Clarity strength",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 12,
        "step": 0.01,
        "default": 4
      },
      {
        "key": "resemblance_strength",
        "label": "Resemblance strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 2.5,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "sharpness",
        "label": "Sharpness",
        "required": false,
        "type": "float",
        "min": 0.1,
        "max": 1.5,
        "step": 0.01,
        "default": 0.5
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-krea-legacy-enhance': {
    "id": "krea-enhance-krea-legacy-enhance",
    "displayName": "Krea Enhance Legacy (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/krea/legacy-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 0.1,
        "step": 0.01,
        "default": 2
      },
      {
        "key": "rescale_color",
        "label": "Rescale color",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "ai_strength",
        "label": "AI strength",
        "required": false,
        "type": "float",
        "min": 0.1,
        "max": 1,
        "step": 0.01,
        "default": 0.6
      },
      {
        "key": "clarity_strength",
        "label": "Clarity strength",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 12,
        "step": 0.01,
        "default": 2.5
      },
      {
        "key": "resemblance_strength",
        "label": "Resemblance strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 2.5,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "scene_transfer",
        "label": "Scene transfer",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "scene_image_url",
        "label": "Scene image URL · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "\"\""
      },
      {
        "key": "scene_prompt",
        "label": "Scene prompt",
        "required": false,
        "type": "string",
        "default": ""
      },
      {
        "key": "scene_strength",
        "label": "Scene strength",
        "required": false,
        "type": "float",
        "min": 0.5,
        "max": 1,
        "step": 0.01,
        "default": 0.85
      },
      {
        "key": "switch_background",
        "label": "Switch background",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-generative-enhance': {
    "id": "krea-enhance-topaz-generative-enhance",
    "displayName": "Topaz Image Upscale (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/generative-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 32000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 32000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "model",
        "label": "Model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Redefine",
            "value": "Redefine"
          },
          {
            "label": "Recovery",
            "value": "Recovery"
          },
          {
            "label": "Recovery V2",
            "value": "Recovery V2"
          },
          {
            "label": "Reimagine",
            "value": "Reimagine"
          },
          {
            "label": "Wonder 3",
            "value": "Wonder 3"
          },
          {
            "label": "Standard MAX",
            "value": "Standard MAX"
          },
          {
            "label": "Recover 3",
            "value": "Recover 3"
          },
          {
            "label": "Detail",
            "value": "Detail"
          }
        ],
        "default": "Redefine"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "jpg"
      },
      {
        "key": "subject_detection",
        "label": "Subject detection",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "All",
            "value": "All"
          },
          {
            "label": "Foreground",
            "value": "Foreground"
          },
          {
            "label": "Background",
            "value": "Background"
          }
        ],
        "default": "All"
      },
      {
        "key": "face_enhancement",
        "label": "Face enhancement",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "face_enhancement_creativity",
        "label": "Face enhancement creativity",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "face_enhancement_strength",
        "label": "Face enhancement strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "crop_to_fill",
        "label": "Crop to fill",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 32,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 6,
        "step": 1,
        "default": 3
      },
      {
        "key": "texture",
        "label": "Texture",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 5,
        "step": 1,
        "default": 3
      },
      {
        "key": "sharpen",
        "label": "Sharpen",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "denoise",
        "label": "Denoise",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "detail",
        "label": "Detail",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-standard-enhance': {
    "id": "krea-enhance-topaz-standard-enhance",
    "displayName": "Topaz Standard (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/standard-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 32000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 32000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "model",
        "label": "Model",
        "required": true,
        "type": "enum",
        "options": [
          {
            "label": "Standard V2",
            "value": "Standard V2"
          },
          {
            "label": "Low Resolution V2",
            "value": "Low Resolution V2"
          },
          {
            "label": "CGI",
            "value": "CGI"
          },
          {
            "label": "High Fidelity V2",
            "value": "High Fidelity V2"
          },
          {
            "label": "Upscale High Fidelity V3",
            "value": "Upscale High Fidelity V3"
          },
          {
            "label": "Text Refine",
            "value": "Text Refine"
          }
        ]
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "jpg"
      },
      {
        "key": "subject_detection",
        "label": "Subject detection",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "All",
            "value": "All"
          },
          {
            "label": "Foreground",
            "value": "Foreground"
          },
          {
            "label": "Background",
            "value": "Background"
          }
        ],
        "default": "All"
      },
      {
        "key": "face_enhancement",
        "label": "Face enhancement",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "face_enhancement_creativity",
        "label": "Face enhancement creativity",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "face_enhancement_strength",
        "label": "Face enhancement strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "crop_to_fill",
        "label": "Crop to fill",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 32,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "sharpen",
        "label": "Sharpen",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "denoise",
        "label": "Denoise",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "fix_compression",
        "label": "Fix compression",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "strength",
        "label": "Strength",
        "required": false,
        "type": "float",
        "min": 0.01,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-bloom-enhance': {
    "id": "krea-enhance-topaz-bloom-enhance",
    "displayName": "Topaz Bloom (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/bloom-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "jpg"
      },
      {
        "key": "crop_to_fill",
        "label": "Crop to fill",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 9,
        "step": 1,
        "default": 3
      },
      {
        "key": "face_preservation",
        "label": "Face preservation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "color_preservation",
        "label": "Color preservation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 32,
        "step": 0.01,
        "default": 1
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-bloom-2-enhance': {
    "id": "krea-enhance-topaz-bloom-2-enhance",
    "displayName": "Topaz Bloom 2 (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/bloom-2-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_uri",
        "label": "Reference uri",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "jpg"
      },
      {
        "key": "crop_to_fill",
        "label": "Crop to fill",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 9,
        "step": 1,
        "default": 3
      },
      {
        "key": "autoprompt",
        "label": "Autoprompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "face_preservation",
        "label": "Face preservation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "color_preservation",
        "label": "Color preservation",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "grain",
        "label": "Grain",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "grain_model",
        "label": "Grain model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Silver",
            "value": "silver"
          },
          {
            "label": "Gaussian",
            "value": "gaussian"
          },
          {
            "label": "Grey",
            "value": "grey"
          }
        ],
        "default": "silver"
      },
      {
        "key": "grain_density",
        "label": "Grain density",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "grain_strength",
        "label": "Grain strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "grain_size",
        "label": "Grain size",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 5,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "reference_uri",
        "label": "Reference uri",
        "required": false,
        "type": "string"
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 32,
        "step": 0.01,
        "default": 1
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-wonder-35-enhance': {
    "id": "krea-enhance-topaz-wonder-35-enhance",
    "displayName": "Topaz Wonder 3.5 (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/wonder-35-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 16000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 16000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "jpg"
      },
      {
        "key": "crop_to_fill",
        "label": "Crop to fill",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "enhancement_strength",
        "label": "Enhancement strength",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "high"
      },
      {
        "key": "grain",
        "label": "Grain",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "grain_model",
        "label": "Grain model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Silver",
            "value": "silver"
          },
          {
            "label": "Gaussian",
            "value": "gaussian"
          },
          {
            "label": "Grey",
            "value": "grey"
          }
        ],
        "default": "silver"
      },
      {
        "key": "grain_density",
        "label": "Grain density",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "grain_strength",
        "label": "Grain strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "grain_size",
        "label": "Grain size",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 5,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 32,
        "step": 0.01,
        "default": 1
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-magnific-creative-enhance': {
    "id": "krea-enhance-magnific-creative-enhance",
    "displayName": "Magnific Creative (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/magnific/creative-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea",
        "default": ""
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "png"
      },
      {
        "key": "optimized_for",
        "label": "Optimized for",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Standard",
            "value": "standard"
          },
          {
            "label": "Soft portraits",
            "value": "soft_portraits"
          },
          {
            "label": "Hard portraits",
            "value": "hard_portraits"
          },
          {
            "label": "Art and illustration",
            "value": "art_n_illustration"
          },
          {
            "label": "Video game assets",
            "value": "videogame_assets"
          },
          {
            "label": "Nature and landscapes",
            "value": "nature_n_landscapes"
          },
          {
            "label": "Films and photography",
            "value": "films_n_photography"
          },
          {
            "label": "3D renders",
            "value": "3d_renders"
          },
          {
            "label": "Science fiction and horror",
            "value": "science_fiction_n_horror"
          }
        ],
        "default": "standard"
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "integer",
        "min": -10,
        "max": 10,
        "step": 1,
        "default": 0
      },
      {
        "key": "hdr",
        "label": "HDR",
        "required": false,
        "type": "integer",
        "min": -10,
        "max": 10,
        "step": 1,
        "default": 0
      },
      {
        "key": "resemblance",
        "label": "Resemblance",
        "required": false,
        "type": "integer",
        "min": -10,
        "max": 10,
        "step": 1,
        "default": 0
      },
      {
        "key": "fractality",
        "label": "Fractality",
        "required": false,
        "type": "integer",
        "min": -10,
        "max": 10,
        "step": 1,
        "default": 0
      },
      {
        "key": "engine",
        "label": "Engine",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Automatic",
            "value": "automatic"
          },
          {
            "label": "Magnific Illusio",
            "value": "magnific_illusio"
          },
          {
            "label": "Magnific Sharpy",
            "value": "magnific_sharpy"
          },
          {
            "label": "Magnific Sparkle",
            "value": "magnific_sparkle"
          }
        ],
        "default": "automatic"
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 2,
        "max": 16,
        "step": 0.01,
        "default": 2
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-magnific-precise-enhance': {
    "id": "krea-enhance-magnific-precise-enhance",
    "displayName": "Magnific Precise (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/magnific/precise-enhance",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "min": 1,
        "max": 10000,
        "step": 0.01
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "PNG",
            "value": "png"
          },
          {
            "label": "JPG",
            "value": "jpg"
          },
          {
            "label": "WebP",
            "value": "webp"
          }
        ],
        "default": "png"
      },
      {
        "key": "sharpen",
        "label": "Sharpen",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 100,
        "step": 1,
        "default": 7
      },
      {
        "key": "smart_grain",
        "label": "Smart grain",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 100,
        "step": 1,
        "default": 7
      },
      {
        "key": "ultra_detail",
        "label": "Ultra detail",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 100,
        "step": 1,
        "default": 30
      },
      {
        "key": "flavor",
        "label": "Flavor",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Sublime",
            "value": "sublime"
          },
          {
            "label": "Photo",
            "value": "photo"
          },
          {
            "label": "Photo denoiser",
            "value": "photo_denoiser"
          }
        ]
      },
      {
        "key": "upscaling_activated",
        "label": "Upscaling activated",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_scaling_factor",
        "label": "Image scaling factor",
        "required": false,
        "type": "float",
        "min": 2,
        "max": 16,
        "step": 0.01,
        "default": 2
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-kling-kling-2-5': {
    "id": "krea-video-kling-kling-2-5",
    "displayName": "Kling 2.5 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/kling/kling-2.5",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "5",
            "value": 5
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 5
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-kling-kling-2-6': {
    "id": "krea-video-kling-kling-2-6",
    "displayName": "Kling 2.6 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/kling/kling-2.6",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "5",
            "value": 5
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 5
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-kling-kling-3-0': {
    "id": "krea-video-kling-kling-3-0",
    "displayName": "Kling 3.0 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/kling/kling-3.0",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "multi_prompt",
        "label": "Multi prompt",
        "dataType": "Any",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 3,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "mode",
        "label": "Mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Standard",
            "value": "std"
          },
          {
            "label": "Pro",
            "value": "pro"
          },
          {
            "label": "4K",
            "value": "4k"
          }
        ],
        "default": "std"
      },
      {
        "key": "multi_prompt",
        "label": "Multi prompt · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-kling-kling-o1': {
    "id": "krea-video-kling-kling-o1",
    "displayName": "Kling o1 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/kling/kling-o1",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "style_references",
        "label": "Style references",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "element_references",
        "label": "Element references",
        "dataType": "Any",
        "required": false,
        "multiple": true
      },
      {
        "id": "video_reference",
        "label": "Video reference",
        "dataType": "Any",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 3,
        "max": 10,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "style_references",
        "label": "Style references · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "element_references",
        "label": "Element references · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "video_reference",
        "label": "Video reference · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-minimax-hailuo': {
    "id": "krea-video-minimax-hailuo",
    "displayName": "Hailuo (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/hailuo",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-minimax-hailuo-02': {
    "id": "krea-video-minimax-hailuo-02",
    "displayName": "Hailuo 02 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/hailuo-02",
    "envKeyName": [
      "MINIMAX_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "512p",
            "value": "512p"
          },
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 6,
        "max": 10,
        "step": 0.01,
        "default": 6
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "MINIMAX_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "512p",
            "value": "512p"
          },
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 6,
        "max": 10,
        "step": 0.01,
        "default": 6
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-minimax-hailuo",
      "model": "MiniMax-Hailuo-02",
      "accepts": {
        "duration": {
          "values": [
            6,
            10
          ]
        }
      },
      "rejectsWhen": [
        {
          "match": {
            "resolution": "1080p",
            "duration": 10
          },
          "label": "1080p at 10 seconds"
        }
      ]
    }
  },
  'krea-video-minimax-hailuo-2-3': {
    "id": "krea-video-minimax-hailuo-2-3",
    "displayName": "Hailuo 2.3 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/hailuo-2.3",
    "envKeyName": [
      "MINIMAX_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 6
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "MINIMAX_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 6
      }
    ],
    "falParams": [
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-minimax-hailuo",
      "model": "MiniMax-Hailuo-2.3",
      "blockedBy": [
        "end_image"
      ],
      "rejectsWhen": [
        {
          "match": {
            "resolution": "1080p",
            "duration": 10
          },
          "label": "1080p at 10 seconds"
        }
      ]
    }
  },
  'krea-video-minimax-hailuo-2-3-fast': {
    "id": "krea-video-minimax-hailuo-2-3-fast",
    "displayName": "Hailuo 2.3 Fast (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/hailuo-2.3-fast",
    "envKeyName": [
      "MINIMAX_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 6
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "MINIMAX_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "expand_prompt",
        "label": "Expand prompt",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 6
      }
    ],
    "falParams": [
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-minimax-hailuo",
      "model": "MiniMax-Hailuo-2.3-Fast",
      "blockedBy": [
        "end_image"
      ],
      "rejectsWhen": [
        {
          "match": {
            "resolution": "1080p",
            "duration": 10
          },
          "label": "1080p at 10 seconds"
        }
      ]
    }
  },
  'krea-video-minimax-hailuo-3': {
    "id": "krea-video-minimax-hailuo-3",
    "displayName": "MiniMax H3 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/hailuo-3",
    "envKeyName": [
      "MINIMAX_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 9
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Adaptive",
            "value": "adaptive"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_video_seconds",
        "label": "Reference video seconds",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 15,
        "step": 0.01
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 5,
        "max": 15,
        "step": 1,
        "default": 5
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "MINIMAX_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Adaptive",
            "value": "adaptive"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 5,
        "max": 15,
        "step": 1,
        "default": 5
      }
    ],
    "falParams": [
      {
        "key": "reference_video_seconds",
        "label": "Reference video seconds",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 15,
        "step": 0.01
      }
    ],
    "directParams": [
      {
        "key": "resolution",
        "label": "Resolution",
        "type": "enum",
        "required": false,
        "options": [
          {
            "label": "2K",
            "value": "2K"
          },
          {
            "label": "768P",
            "value": "768P"
          }
        ],
        "default": "2K"
      }
    ],
    "directRoute": {
      "translation": "krea-minimax-h3",
      "model": "MiniMax-H3",
      "blockedBy": [
        "reference_video_seconds"
      ]
    }
  },
  'krea-video-minimax-h3-max': {
    "id": "krea-video-minimax-h3-max",
    "displayName": "MiniMax H3 Max (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/h3-max",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 12
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 7
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 7
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 5,
        "max": 15,
        "step": 1,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "prompt_expansion_mode",
        "label": "Prompt expansion mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Disabled",
            "value": "disabled"
          },
          {
            "label": "Fast",
            "value": "fast"
          },
          {
            "label": "Balanced",
            "value": "balanced"
          },
          {
            "label": "Quality",
            "value": "quality"
          }
        ],
        "default": "balanced"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_video_seconds",
        "label": "Reference video seconds",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 15,
        "step": 0.01
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-minimax-h3-max-turbo': {
    "id": "krea-video-minimax-h3-max-turbo",
    "displayName": "MiniMax H3 Max Turbo (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/h3-max-turbo",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 5,
        "max": 15,
        "step": 1,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "prompt_expansion_mode",
        "label": "Prompt expansion mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Balanced",
            "value": "balanced"
          },
          {
            "label": "Quality",
            "value": "quality"
          }
        ],
        "default": "balanced"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-minimax-h3-max-camera-controls': {
    "id": "krea-video-minimax-h3-max-camera-controls",
    "displayName": "minimax_h3max_camera (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/minimax/h3-max-camera-controls",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "camera_trajectory",
        "label": "Camera trajectory",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 12
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": true,
        "type": "string"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "768p",
            "value": "768p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "768p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 5,
        "max": 15,
        "step": 1,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "prompt_expansion_mode",
        "label": "Prompt expansion mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Balanced",
            "value": "balanced"
          },
          {
            "label": "Quality",
            "value": "quality"
          }
        ],
        "default": "balanced"
      },
      {
        "key": "camera_trajectory",
        "label": "Camera trajectory · JSON",
        "required": true,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-alibaba-wan-2-1': {
    "id": "krea-video-alibaba-wan-2-1",
    "displayName": "Wan 2.1 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/alibaba/wan-2.1",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-alibaba-wan-2-2': {
    "id": "krea-video-alibaba-wan-2-2",
    "displayName": "Wan 2.2 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/alibaba/wan-2.2",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "width",
        "label": "Width",
        "required": true,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "height",
        "label": "Height",
        "required": true,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-alibaba-wan-2-5': {
    "id": "krea-video-alibaba-wan-2-5",
    "displayName": "Wan 2.5 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/alibaba/wan-2.5",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "audio_url",
        "label": "Audio URL",
        "dataType": "Audio",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "1080p"
      },
      {
        "key": "enable_prompt_expansion",
        "label": "Enable prompt expansion",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 5,
        "max": 10,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "audio_url",
        "label": "Audio URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-alibaba-wan-3-0': {
    "id": "krea-video-alibaba-wan-3-0",
    "displayName": "Wan 3.0 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/alibaba/wan-3.0",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 5
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 5
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Adaptive",
            "value": "adaptive"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "adaptive"
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 2,
        "max": 30,
        "step": 1,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "enable_prompt_expansion",
        "label": "Enable prompt expansion",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-google-veo-2': {
    "id": "krea-video-google-veo-2",
    "displayName": "Veo 2 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/veo-2",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "start_video",
        "label": "Start video",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 5,
        "max": 8,
        "step": 0.01,
        "default": 5
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-google-veo-3': {
    "id": "krea-video-google-veo-3",
    "displayName": "Veo 3 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/veo-3",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-google-veo-3-fast': {
    "id": "krea-video-google-veo-3-fast",
    "displayName": "Veo 3 Fast (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/veo-3-fast",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-google-veo-3-1': {
    "id": "krea-video-google-veo-3-1",
    "displayName": "Veo 3.1 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/veo-3.1",
    "envKeyName": [
      "GOOGLE_VERTEX_CREDENTIALS",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "720p"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_VERTEX_CREDENTIALS",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "720p"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-veo-vertex",
      "model": "veo-3.1-generate-001"
    }
  },
  'krea-video-google-veo-3-1-fast': {
    "id": "krea-video-google-veo-3-1-fast",
    "displayName": "Veo 3.1 Fast (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/veo-3.1-fast",
    "envKeyName": [
      "GOOGLE_VERTEX_CREDENTIALS",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "720p"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_VERTEX_CREDENTIALS",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "4K",
            "value": "4K"
          }
        ],
        "default": "720p"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-veo-vertex",
      "model": "veo-3.1-fast-generate-001",
      "rejects": {
        "resolution": [
          "4K"
        ]
      }
    }
  },
  'krea-video-google-veo-3-1-lite': {
    "id": "krea-video-google-veo-3-1-lite",
    "displayName": "Veo 3.1 Lite (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/veo-3.1-lite",
    "envKeyName": [
      "GOOGLE_VERTEX_CREDENTIALS",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_VERTEX_CREDENTIALS",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "4",
            "value": 4
          },
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          }
        ],
        "default": 8
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-veo-vertex",
      "model": "veo-3.1-lite-generate-001"
    }
  },
  'krea-video-google-gemini-omni-flash': {
    "id": "krea-video-google-gemini-omni-flash",
    "displayName": "Gemini Omni Flash (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/gemini-omni-flash",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 1
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 3,
        "max": 10,
        "step": 1,
        "default": 8
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-google-gemini-omni-flash-1-1': {
    "id": "krea-video-google-gemini-omni-flash-1-1",
    "displayName": "Gemini Omni Flash 1.1 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/google/gemini-omni-flash-1.1",
    "envKeyName": [
      "GOOGLE_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 3,
        "max": 10,
        "step": 1,
        "default": 8
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "GOOGLE_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "integer",
        "min": 3,
        "max": 10,
        "step": 1,
        "default": 8
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-gemini-omni",
      "model": "gemini-omni-1.1-flash"
    }
  },
  'krea-video-bytedance-seedance-1-0-pro': {
    "id": "krea-video-bytedance-seedance-1-0-pro",
    "displayName": "Seedance 1.0 Pro (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/bytedance/seedance-1.0-pro",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "start_video",
        "label": "Start video",
        "dataType": "Video",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 4
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "9:21",
            "value": "9:21"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "9:21",
            "value": "9:21"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      }
    ],
    "falParams": [
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedance",
      "model": "seedance-1-0-pro-250528",
      "blockedBy": [
        "start_video",
        "reference_images"
      ],
      "accepts": {
        "aspect_ratio": {
          "values": [
            "16:9",
            "4:3",
            "1:1",
            "3:4",
            "9:16",
            "21:9"
          ]
        },
        "duration": {
          "integer": true,
          "min": 2,
          "max": 12
        }
      },
      "setup": "fallback"
    }
  },
  'krea-video-bytedance-seedance-1-0-pro-fast': {
    "id": "krea-video-bytedance-seedance-1-0-pro-fast",
    "displayName": "Seedance 1.0 Pro Fast (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/bytedance/seedance-1.0-pro-fast",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "start_video",
        "label": "Start video",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "9:21",
            "value": "9:21"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 2,
        "max": 12,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "9:21",
            "value": "9:21"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 2,
        "max": 12,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      }
    ],
    "falParams": [
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedance",
      "model": "seedance-1-0-pro-fast-251015",
      "blockedBy": [
        "start_video"
      ],
      "accepts": {
        "aspect_ratio": {
          "values": [
            "16:9",
            "4:3",
            "1:1",
            "3:4",
            "9:16",
            "21:9"
          ]
        },
        "duration": {
          "integer": true,
          "min": 2,
          "max": 12
        }
      },
      "setup": "fallback"
    }
  },
  'krea-video-bytedance-seedance-2': {
    "id": "krea-video-bytedance-seedance-2",
    "displayName": "Seedance 2.0* (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/bytedance/seedance-2",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 9
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "effects",
        "label": "Effects",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 12
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "4K",
            "value": "4k"
          }
        ],
        "default": "720p"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      },
      {
        "key": "effects",
        "label": "Effects · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "upscale",
        "label": "Upscale",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "enhance_prompt",
        "label": "Enhance prompt",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "4K",
            "value": "4k"
          }
        ],
        "default": "720p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "effects",
        "label": "Effects · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "upscale",
        "label": "Upscale",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "enhance_prompt",
        "label": "Enhance prompt",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedance",
      "model": "dreamina-seedance-2-0-260128",
      "blockedBy": [
        "seed",
        "effects"
      ],
      "accepts": {
        "duration": {
          "integer": true,
          "min": 4,
          "max": 15
        },
        "upscale": {
          "values": [
            false
          ]
        },
        "enhance_prompt": {
          "values": [
            false
          ]
        }
      },
      "setup": "fallback"
    }
  },
  'krea-video-bytedance-seedance-2-fast': {
    "id": "krea-video-bytedance-seedance-2-fast",
    "displayName": "Seedance 2.0 Fast* (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/bytedance/seedance-2-fast",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 9
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "effects",
        "label": "Effects",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 12
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      },
      {
        "key": "effects",
        "label": "Effects · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "upscale",
        "label": "Upscale",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "enhance_prompt",
        "label": "Enhance prompt",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "effects",
        "label": "Effects · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "upscale",
        "label": "Upscale",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "enhance_prompt",
        "label": "Enhance prompt",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedance",
      "model": "dreamina-seedance-2-0-fast-260128",
      "blockedBy": [
        "seed",
        "effects"
      ],
      "accepts": {
        "duration": {
          "integer": true,
          "min": 4,
          "max": 15
        },
        "upscale": {
          "values": [
            false
          ]
        },
        "enhance_prompt": {
          "values": [
            false
          ]
        }
      },
      "setup": "fallback"
    }
  },
  'krea-video-bytedance-seedance-2-mini': {
    "id": "krea-video-bytedance-seedance-2-mini",
    "displayName": "Seedance 2.0 Mini (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/bytedance/seedance-2-mini",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 9
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 3
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 15,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedance",
      "model": "dreamina-seedance-2-0-mini-260615",
      "blockedBy": [
        "seed"
      ],
      "accepts": {
        "duration": {
          "integer": true,
          "min": 4,
          "max": 15
        }
      },
      "setup": "fallback"
    }
  },
  'krea-video-bytedance-seedance-2-5': {
    "id": "krea-video-bytedance-seedance-2-5",
    "displayName": "Seedance 2.5* (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/bytedance/seedance-2-5",
    "envKeyName": [
      "BYTEPLUS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 30
      },
      {
        "id": "reference_videos",
        "label": "Reference videos",
        "dataType": "Video",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "reference_audios",
        "label": "Reference audios",
        "dataType": "Audio",
        "required": false,
        "multiple": true,
        "maxConnections": 10
      },
      {
        "id": "effects",
        "label": "Effects",
        "dataType": "Any",
        "required": false,
        "multiple": true,
        "maxConnections": 12
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 30,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      },
      {
        "key": "effects",
        "label": "Effects · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "enhance_prompt",
        "label": "Enhance prompt",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "draft",
        "label": "Draft",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "BYTEPLUS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "21:9",
            "value": "21:9"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_videos",
        "label": "Reference videos · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "reference_audios",
        "label": "Reference audios · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 4,
        "max": 30,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean"
      }
    ],
    "falParams": [
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": -9007199254740991,
        "max": 9007199254740991,
        "step": 1
      },
      {
        "key": "effects",
        "label": "Effects · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "enhance_prompt",
        "label": "Enhance prompt",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "draft",
        "label": "Draft",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-seedance",
      "model": "dreamina-seedance-2-5-260628",
      "blockedBy": [
        "seed",
        "effects"
      ],
      "accepts": {
        "duration": {
          "integer": true,
          "min": 4,
          "max": 30
        },
        "enhance_prompt": {
          "values": [
            false
          ]
        },
        "draft": {
          "values": [
            false
          ]
        }
      },
      "startShape": {
        "maker": "BytePlus",
        "model": "Seedance 2.5",
        "ratioParam": "aspect_ratio",
        "imageParam": "start_image"
      },
      "setup": "fallback"
    }
  },
  'krea-video-lightricks-ltx-video-2-3-22b': {
    "id": "krea-video-lightricks-ltx-video-2-3-22b",
    "displayName": "LTX-2.3 22B (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/lightricks/ltx-video-2.3-22b",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "styles",
        "label": "Styles",
        "dataType": "Any",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "5",
            "value": 5
          },
          {
            "label": "10",
            "value": 10
          },
          {
            "label": "15",
            "value": 15
          },
          {
            "label": "20",
            "value": 20
          }
        ],
        "default": 5
      },
      {
        "key": "num_frames",
        "label": "Num frames",
        "required": false,
        "type": "integer",
        "min": 9,
        "max": 481,
        "step": 1
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      },
      {
        "key": "styles",
        "label": "Styles · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-lightricks-ltx-video-2-5-pro': {
    "id": "krea-video-lightricks-ltx-video-2-5-pro",
    "displayName": "LTX-2.5 Pro (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/lightricks/ltx-video-2.5-pro",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 6
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "1080p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "camera_motion",
        "label": "Camera motion",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Dolly in",
            "value": "dolly_in"
          },
          {
            "label": "Dolly out",
            "value": "dolly_out"
          },
          {
            "label": "Dolly left",
            "value": "dolly_left"
          },
          {
            "label": "Dolly right",
            "value": "dolly_right"
          },
          {
            "label": "Jib up",
            "value": "jib_up"
          },
          {
            "label": "Jib down",
            "value": "jib_down"
          },
          {
            "label": "Static",
            "value": "static"
          },
          {
            "label": "Focus shift",
            "value": "focus_shift"
          }
        ]
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-lightricks-ltx-video-2-5-fast': {
    "id": "krea-video-lightricks-ltx-video-2-5-fast",
    "displayName": "LTX-2.5 Fast (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/lightricks/ltx-video-2.5-fast",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "end_image",
        "label": "End image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "6",
            "value": 6
          },
          {
            "label": "8",
            "value": 8
          },
          {
            "label": "10",
            "value": 10
          },
          {
            "label": "12",
            "value": 12
          },
          {
            "label": "14",
            "value": 14
          },
          {
            "label": "16",
            "value": 16
          },
          {
            "label": "18",
            "value": 18
          },
          {
            "label": "20",
            "value": 20
          }
        ],
        "default": 6
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          },
          {
            "label": "1440p",
            "value": "1440p"
          },
          {
            "label": "4K",
            "value": "4k"
          }
        ],
        "default": "720p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "camera_motion",
        "label": "Camera motion",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Dolly in",
            "value": "dolly_in"
          },
          {
            "label": "Dolly out",
            "value": "dolly_out"
          },
          {
            "label": "Dolly left",
            "value": "dolly_left"
          },
          {
            "label": "Dolly right",
            "value": "dolly_right"
          },
          {
            "label": "Jib up",
            "value": "jib_up"
          },
          {
            "label": "Jib down",
            "value": "jib_down"
          },
          {
            "label": "Static",
            "value": "static"
          },
          {
            "label": "Focus shift",
            "value": "focus_shift"
          }
        ]
      },
      {
        "key": "end_image",
        "label": "End image",
        "required": false,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-vidu-q3': {
    "id": "krea-video-vidu-q3",
    "displayName": "Vidu Q3 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/vidu/q3",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 16,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "540p",
            "value": "540p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "generate_audio",
        "label": "Generate audio",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "movement_amplitude",
        "label": "Movement amplitude",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Auto",
            "value": "auto"
          },
          {
            "label": "Small",
            "value": "small"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "Large",
            "value": "large"
          }
        ],
        "default": "auto"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-luma-ray-2': {
    "id": "krea-video-luma-ray-2",
    "displayName": "Ray 2 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/luma/ray-2",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "21:9",
            "value": "21:9"
          },
          {
            "label": "9:21",
            "value": "9:21"
          }
        ],
        "default": "16:9"
      },
      {
        "key": "loop",
        "label": "Loop",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "width",
        "label": "Width",
        "required": false,
        "type": "integer",
        "min": 540,
        "max": 2520,
        "step": 1,
        "default": 960
      },
      {
        "key": "height",
        "label": "Height",
        "required": false,
        "type": "integer",
        "min": 540,
        "max": 2520,
        "step": 1,
        "default": 540
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-runway-gen-4-video': {
    "id": "krea-video-runway-gen-4-video",
    "displayName": "Runway Gen-4 Video (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/runway/gen-4-video",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1280:720",
            "value": "1280:720"
          },
          {
            "label": "720:1280",
            "value": "720:1280"
          }
        ],
        "default": "1280:720"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "5",
            "value": 5
          },
          {
            "label": "10",
            "value": 10
          }
        ],
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-video-runway-gen-4-5': {
    "id": "krea-video-runway-gen-4-5",
    "displayName": "Runway Gen-4.5 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/runway/gen-4.5",
    "envKeyName": [
      "RUNWAY_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1280:720",
            "value": "1280:720"
          },
          {
            "label": "720:1280",
            "value": "720:1280"
          },
          {
            "label": "1104:832",
            "value": "1104:832"
          },
          {
            "label": "832:1104",
            "value": "832:1104"
          },
          {
            "label": "960:960",
            "value": "960:960"
          },
          {
            "label": "1584:672",
            "value": "1584:672"
          },
          {
            "label": "672:1584",
            "value": "672:1584"
          }
        ],
        "default": "1280:720"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 2,
        "max": 10,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "RUNWAY_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1280:720",
            "value": "1280:720"
          },
          {
            "label": "720:1280",
            "value": "720:1280"
          },
          {
            "label": "1104:832",
            "value": "1104:832"
          },
          {
            "label": "832:1104",
            "value": "832:1104"
          },
          {
            "label": "960:960",
            "value": "960:960"
          },
          {
            "label": "1584:672",
            "value": "1584:672"
          },
          {
            "label": "672:1584",
            "value": "672:1584"
          }
        ],
        "default": "1280:720"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 2,
        "max": 10,
        "step": 0.01,
        "default": 5
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-runway-gen4-5",
      "model": "gen4.5",
      "rejects": {
        "aspect_ratio": [
          "672:1584"
        ]
      },
      "rejectsWhen": [
        {
          "match": {
            "aspect_ratio": "1104:832",
            "start_image": "(unset)"
          },
          "label": "text-to-video at 1104:832"
        },
        {
          "match": {
            "aspect_ratio": "832:1104",
            "start_image": "(unset)"
          },
          "label": "text-to-video at 832:1104"
        },
        {
          "match": {
            "aspect_ratio": "960:960",
            "start_image": "(unset)"
          },
          "label": "text-to-video at 960:960"
        },
        {
          "match": {
            "aspect_ratio": "1584:672",
            "start_image": "(unset)"
          },
          "label": "text-to-video at 1584:672"
        }
      ]
    }
  },
  'krea-video-xai-grok-video': {
    "id": "krea-video-xai-grok-video",
    "displayName": "Grok Imagine (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/xai/grok-video",
    "envKeyName": [
      "XAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "start_video",
        "label": "Start video",
        "dataType": "Video",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 7
      },
      {
        "id": "edit_video",
        "label": "Edit video",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 15,
        "step": 0.01,
        "default": 6
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          }
        ]
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "edit_video",
        "label": "Edit video",
        "required": false,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "XAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 15,
        "step": 0.01,
        "default": 6
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          },
          {
            "label": "4:3",
            "value": "4:3"
          },
          {
            "label": "3:4",
            "value": "3:4"
          },
          {
            "label": "3:2",
            "value": "3:2"
          },
          {
            "label": "2:3",
            "value": "2:3"
          }
        ]
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model"
      },
      {
        "key": "edit_video",
        "label": "Edit video",
        "required": false,
        "type": "string"
      }
    ],
    "falParams": [
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-xai-video",
      "model": "grok-imagine-video",
      "blockedBy": [
        "start_video"
      ],
      "accepts": {
        "duration": {
          "integer": true,
          "min": 1,
          "max": 15
        }
      },
      "rejectsWhen": [
        {
          "match": {
            "edit_video": "(set)",
            "start_image": "(set)"
          },
          "label": "an edit video with a start image"
        },
        {
          "match": {
            "edit_video": "(set)",
            "reference_images": "(set)"
          },
          "label": "an edit video with reference images"
        },
        {
          "match": {
            "start_image": "(set)",
            "reference_images": "(set)"
          },
          "label": "a start image with reference images"
        }
      ]
    }
  },
  'krea-video-xai-grok-video-1-5': {
    "id": "krea-video-xai-grok-video-1-5",
    "displayName": "Grok Imagine 1.5 (Krea)",
    "category": "video-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/video/xai/grok-video-1.5",
    "envKeyName": [
      "XAI_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "start_image",
        "label": "Start image",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "start_video",
        "label": "Start video",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 15,
        "step": 0.01,
        "default": 6
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "XAI_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "start_image",
        "label": "Start image",
        "required": false,
        "type": "string"
      },
      {
        "key": "duration",
        "label": "Duration",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 15,
        "step": 0.01,
        "default": 6
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "480p",
            "value": "480p"
          },
          {
            "label": "720p",
            "value": "720p"
          },
          {
            "label": "1080p",
            "value": "1080p"
          }
        ],
        "default": "720p"
      },
      {
        "key": "aspect_ratio",
        "label": "Aspect ratio",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "16:9",
            "value": "16:9"
          },
          {
            "label": "9:16",
            "value": "9:16"
          },
          {
            "label": "1:1",
            "value": "1:1"
          }
        ],
        "default": "16:9"
      }
    ],
    "falParams": [
      {
        "key": "start_video",
        "label": "Start video",
        "required": false,
        "type": "string"
      }
    ],
    "directParams": [],
    "directRoute": {
      "translation": "krea-xai-video",
      "model": "grok-imagine-video-1.5",
      "blockedBy": [
        "start_video"
      ],
      "accepts": {
        "duration": {
          "integer": true,
          "min": 1,
          "max": 15
        }
      }
    }
  },
  'krea-enhance-topaz-video-upscale': {
    "id": "krea-enhance-topaz-video-upscale",
    "displayName": "Topaz Video Upscale (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/video-upscale",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "crop_to_fit",
        "label": "Crop to fit",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "enhancement",
        "label": "Enhancement",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "enhancement_video_type",
        "label": "Enhancement video type",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Progressive",
            "value": "Progressive"
          },
          {
            "label": "Interlaced",
            "value": "Interlaced"
          },
          {
            "label": "Progressive interlaced",
            "value": "ProgressiveInterlaced"
          }
        ],
        "default": "Progressive"
      },
      {
        "key": "enhancement_model",
        "label": "Enhancement model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "aaa-9",
            "value": "aaa-9"
          },
          {
            "label": "ahq-12",
            "value": "ahq-12"
          },
          {
            "label": "alq-13",
            "value": "alq-13"
          },
          {
            "label": "alqs-2",
            "value": "alqs-2"
          },
          {
            "label": "amq-13",
            "value": "amq-13"
          },
          {
            "label": "amqs-2",
            "value": "amqs-2"
          },
          {
            "label": "ddv-3",
            "value": "ddv-3"
          },
          {
            "label": "dtd-4",
            "value": "dtd-4"
          },
          {
            "label": "dtds-2",
            "value": "dtds-2"
          },
          {
            "label": "dtv-4",
            "value": "dtv-4"
          },
          {
            "label": "dtvs-2",
            "value": "dtvs-2"
          },
          {
            "label": "gcg-5",
            "value": "gcg-5"
          },
          {
            "label": "ghq-5",
            "value": "ghq-5"
          },
          {
            "label": "iris-2",
            "value": "iris-2"
          },
          {
            "label": "iris-3",
            "value": "iris-3"
          },
          {
            "label": "nxf-1",
            "value": "nxf-1"
          },
          {
            "label": "nyx-3",
            "value": "nyx-3"
          },
          {
            "label": "prob-4",
            "value": "prob-4"
          },
          {
            "label": "rhea-1",
            "value": "rhea-1"
          },
          {
            "label": "sl-1",
            "value": "sl-1"
          },
          {
            "label": "thd-3",
            "value": "thd-3"
          },
          {
            "label": "thf-4",
            "value": "thf-4"
          },
          {
            "label": "thm-2",
            "value": "thm-2"
          }
        ],
        "default": "prob-4"
      },
      {
        "key": "enhancement_focus_fix",
        "label": "Enhancement focus fix",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "None",
            "value": "None"
          },
          {
            "label": "Normal",
            "value": "Normal"
          },
          {
            "label": "Strong",
            "value": "Strong"
          }
        ],
        "default": "None"
      },
      {
        "key": "enhancement_parameters",
        "label": "Enhancement parameters",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Auto",
            "value": "Auto"
          },
          {
            "label": "Manual",
            "value": "Manual"
          }
        ],
        "default": "Auto"
      },
      {
        "key": "enhancement_compression",
        "label": "Enhancement compression",
        "required": false,
        "type": "float",
        "min": -1,
        "max": 1,
        "step": 0.01,
        "default": 0.1
      },
      {
        "key": "enhancement_recover_details",
        "label": "Enhancement recover details",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.7
      },
      {
        "key": "enhancement_sharpen",
        "label": "Enhancement sharpen",
        "required": false,
        "type": "float",
        "min": -1,
        "max": 1,
        "step": 0.01,
        "default": 0.2
      },
      {
        "key": "enhancement_reduce_noise",
        "label": "Enhancement reduce noise",
        "required": false,
        "type": "float",
        "min": -1,
        "max": 1,
        "step": 0.01,
        "default": 0.3
      },
      {
        "key": "enhancement_reduce_halo",
        "label": "Enhancement reduce halo",
        "required": false,
        "type": "float",
        "min": -1,
        "max": 1,
        "step": 0.01,
        "default": 0.4
      },
      {
        "key": "enhancement_preblur",
        "label": "Enhancement preblur",
        "required": false,
        "type": "float",
        "min": -1,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "frame_interpolation",
        "label": "Frame interpolation",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_fps",
        "label": "Frame interpolation FPS",
        "required": false,
        "type": "integer",
        "min": 15,
        "max": 240,
        "step": 1,
        "default": 60
      },
      {
        "key": "frame_interpolation_model",
        "label": "Frame interpolation model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "apo-8",
            "value": "apo-8"
          },
          {
            "label": "apf-2",
            "value": "apf-2"
          },
          {
            "label": "chr-2",
            "value": "chr-2"
          },
          {
            "label": "chf-3",
            "value": "chf-3"
          }
        ],
        "default": "apo-8"
      },
      {
        "key": "frame_interpolation_slowmo",
        "label": "Frame interpolation slowmo",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 16,
        "step": 1,
        "default": 1
      },
      {
        "key": "frame_interpolation_fix_duplicate_frames",
        "label": "Frame interpolation fix duplicate frames",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_duplicate_sensitivity",
        "label": "Frame interpolation duplicate sensitivity",
        "required": false,
        "type": "float",
        "min": 0.001,
        "max": 0.1,
        "step": 0.01,
        "default": 0.01
      },
      {
        "key": "grain",
        "label": "Grain",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "grain_strength",
        "label": "Grain strength",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 0.1,
        "step": 0.01,
        "default": 0.02
      },
      {
        "key": "grain_size",
        "label": "Grain size",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 5,
        "step": 0.01,
        "default": 1
      },
      {
        "key": "video_output_preset",
        "label": "Video output preset",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "h264-high",
            "value": "h264-high"
          },
          {
            "label": "h265-main",
            "value": "h265-main"
          },
          {
            "label": "h265-main10",
            "value": "h265-main10"
          },
          {
            "label": "prores-422-proxy",
            "value": "prores-422-proxy"
          },
          {
            "label": "prores-422-lt",
            "value": "prores-422-lt"
          },
          {
            "label": "prores-422-std",
            "value": "prores-422-std"
          },
          {
            "label": "prores-422-hq",
            "value": "prores-422-hq"
          },
          {
            "label": "av1-8-bit",
            "value": "av1-8-bit"
          },
          {
            "label": "av1-10-bit",
            "value": "av1-10-bit"
          },
          {
            "label": "vp9-good",
            "value": "vp9-good"
          },
          {
            "label": "vp9-best",
            "value": "vp9-best"
          }
        ],
        "default": "h265-main"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-starlight-precise': {
    "id": "krea-enhance-topaz-starlight-precise",
    "displayName": "Topaz Starlight Precise (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/starlight-precise",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "crop_to_fit",
        "label": "Crop to fit",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "frame_interpolation",
        "label": "Frame interpolation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "frame_interpolation_fps",
        "label": "Frame interpolation FPS",
        "required": false,
        "type": "integer",
        "min": 15,
        "max": 240,
        "step": 1,
        "default": 60
      },
      {
        "key": "frame_interpolation_model",
        "label": "Frame interpolation model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "apo-8",
            "value": "apo-8"
          },
          {
            "label": "apf-2",
            "value": "apf-2"
          },
          {
            "label": "chr-2",
            "value": "chr-2"
          },
          {
            "label": "chf-3",
            "value": "chf-3"
          }
        ],
        "default": "apo-8"
      },
      {
        "key": "frame_interpolation_slowmo",
        "label": "Frame interpolation slowmo",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 16,
        "step": 1,
        "default": 1
      },
      {
        "key": "frame_interpolation_fix_duplicate_frames",
        "label": "Frame interpolation fix duplicate frames",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_duplicate_sensitivity",
        "label": "Frame interpolation duplicate sensitivity",
        "required": false,
        "type": "float",
        "min": 0.001,
        "max": 0.1,
        "step": 0.01,
        "default": 0.01
      },
      {
        "key": "video_output_preset",
        "label": "Video output preset",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "h264-high",
            "value": "h264-high"
          },
          {
            "label": "h265-main",
            "value": "h265-main"
          },
          {
            "label": "h265-main10",
            "value": "h265-main10"
          },
          {
            "label": "prores-422-proxy",
            "value": "prores-422-proxy"
          },
          {
            "label": "prores-422-lt",
            "value": "prores-422-lt"
          },
          {
            "label": "prores-422-std",
            "value": "prores-422-std"
          },
          {
            "label": "prores-422-hq",
            "value": "prores-422-hq"
          },
          {
            "label": "av1-8-bit",
            "value": "av1-8-bit"
          },
          {
            "label": "av1-10-bit",
            "value": "av1-10-bit"
          },
          {
            "label": "vp9-good",
            "value": "vp9-good"
          },
          {
            "label": "vp9-best",
            "value": "vp9-best"
          }
        ],
        "default": "h265-main"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-starlight-precise-25': {
    "id": "krea-enhance-topaz-starlight-precise-25",
    "displayName": "Topaz Starlight Precise 2.5 (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/starlight-precise-25",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "crop_to_fit",
        "label": "Crop to fit",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "frame_interpolation",
        "label": "Frame interpolation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "frame_interpolation_fps",
        "label": "Frame interpolation FPS",
        "required": false,
        "type": "integer",
        "min": 15,
        "max": 240,
        "step": 1,
        "default": 60
      },
      {
        "key": "frame_interpolation_model",
        "label": "Frame interpolation model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "apo-8",
            "value": "apo-8"
          },
          {
            "label": "apf-2",
            "value": "apf-2"
          },
          {
            "label": "chr-2",
            "value": "chr-2"
          },
          {
            "label": "chf-3",
            "value": "chf-3"
          }
        ],
        "default": "apo-8"
      },
      {
        "key": "frame_interpolation_slowmo",
        "label": "Frame interpolation slowmo",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 16,
        "step": 1,
        "default": 1
      },
      {
        "key": "frame_interpolation_fix_duplicate_frames",
        "label": "Frame interpolation fix duplicate frames",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_duplicate_sensitivity",
        "label": "Frame interpolation duplicate sensitivity",
        "required": false,
        "type": "float",
        "min": 0.001,
        "max": 0.1,
        "step": 0.01,
        "default": 0.01
      },
      {
        "key": "video_output_preset",
        "label": "Video output preset",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "h264-high",
            "value": "h264-high"
          },
          {
            "label": "h265-main",
            "value": "h265-main"
          },
          {
            "label": "h265-main10",
            "value": "h265-main10"
          },
          {
            "label": "prores-422-proxy",
            "value": "prores-422-proxy"
          },
          {
            "label": "prores-422-lt",
            "value": "prores-422-lt"
          },
          {
            "label": "prores-422-std",
            "value": "prores-422-std"
          },
          {
            "label": "prores-422-hq",
            "value": "prores-422-hq"
          },
          {
            "label": "av1-8-bit",
            "value": "av1-8-bit"
          },
          {
            "label": "av1-10-bit",
            "value": "av1-10-bit"
          },
          {
            "label": "vp9-good",
            "value": "vp9-good"
          },
          {
            "label": "vp9-best",
            "value": "vp9-best"
          }
        ],
        "default": "h265-main"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-astra': {
    "id": "krea-enhance-topaz-astra",
    "displayName": "Topaz Astra (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/astra",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "crop_to_fit",
        "label": "Crop to fit",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "low"
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "frame_interpolation",
        "label": "Frame interpolation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "frame_interpolation_fps",
        "label": "Frame interpolation FPS",
        "required": false,
        "type": "integer",
        "min": 15,
        "max": 240,
        "step": 1,
        "default": 60
      },
      {
        "key": "frame_interpolation_model",
        "label": "Frame interpolation model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "apo-8",
            "value": "apo-8"
          },
          {
            "label": "apf-2",
            "value": "apf-2"
          },
          {
            "label": "chr-2",
            "value": "chr-2"
          },
          {
            "label": "chf-3",
            "value": "chf-3"
          }
        ],
        "default": "apo-8"
      },
      {
        "key": "frame_interpolation_slowmo",
        "label": "Frame interpolation slowmo",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 16,
        "step": 1,
        "default": 1
      },
      {
        "key": "frame_interpolation_fix_duplicate_frames",
        "label": "Frame interpolation fix duplicate frames",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_duplicate_sensitivity",
        "label": "Frame interpolation duplicate sensitivity",
        "required": false,
        "type": "float",
        "min": 0.001,
        "max": 0.1,
        "step": 0.01,
        "default": 0.01
      },
      {
        "key": "video_output_preset",
        "label": "Video output preset",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "h264-high",
            "value": "h264-high"
          },
          {
            "label": "h265-main",
            "value": "h265-main"
          },
          {
            "label": "h265-main10",
            "value": "h265-main10"
          },
          {
            "label": "prores-422-proxy",
            "value": "prores-422-proxy"
          },
          {
            "label": "prores-422-lt",
            "value": "prores-422-lt"
          },
          {
            "label": "prores-422-std",
            "value": "prores-422-std"
          },
          {
            "label": "prores-422-hq",
            "value": "prores-422-hq"
          },
          {
            "label": "av1-8-bit",
            "value": "av1-8-bit"
          },
          {
            "label": "av1-10-bit",
            "value": "av1-10-bit"
          },
          {
            "label": "vp9-good",
            "value": "vp9-good"
          },
          {
            "label": "vp9-best",
            "value": "vp9-best"
          }
        ],
        "default": "h265-main"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-astra-2': {
    "id": "krea-enhance-topaz-astra-2",
    "displayName": "Topaz Astra 2 (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/astra-2",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      },
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "crop_to_fit",
        "label": "Crop to fit",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "creativity",
        "label": "Creativity",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Middle",
            "value": "middle"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "middle"
      },
      {
        "key": "sharp",
        "label": "Sharp",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.5
      },
      {
        "key": "realism",
        "label": "Realism",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "frame_interpolation",
        "label": "Frame interpolation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "frame_interpolation_fps",
        "label": "Frame interpolation FPS",
        "required": false,
        "type": "integer",
        "min": 15,
        "max": 240,
        "step": 1,
        "default": 60
      },
      {
        "key": "frame_interpolation_model",
        "label": "Frame interpolation model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "apo-8",
            "value": "apo-8"
          },
          {
            "label": "apf-2",
            "value": "apf-2"
          },
          {
            "label": "chr-2",
            "value": "chr-2"
          },
          {
            "label": "chf-3",
            "value": "chf-3"
          }
        ],
        "default": "apo-8"
      },
      {
        "key": "frame_interpolation_slowmo",
        "label": "Frame interpolation slowmo",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 16,
        "step": 1,
        "default": 1
      },
      {
        "key": "frame_interpolation_fix_duplicate_frames",
        "label": "Frame interpolation fix duplicate frames",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_duplicate_sensitivity",
        "label": "Frame interpolation duplicate sensitivity",
        "required": false,
        "type": "float",
        "min": 0.001,
        "max": 0.1,
        "step": 0.01,
        "default": 0.01
      },
      {
        "key": "video_output_preset",
        "label": "Video output preset",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "h264-high",
            "value": "h264-high"
          },
          {
            "label": "h265-main",
            "value": "h265-main"
          },
          {
            "label": "h265-main10",
            "value": "h265-main10"
          },
          {
            "label": "prores-422-proxy",
            "value": "prores-422-proxy"
          },
          {
            "label": "prores-422-lt",
            "value": "prores-422-lt"
          },
          {
            "label": "prores-422-std",
            "value": "prores-422-std"
          },
          {
            "label": "prores-422-hq",
            "value": "prores-422-hq"
          },
          {
            "label": "av1-8-bit",
            "value": "av1-8-bit"
          },
          {
            "label": "av1-10-bit",
            "value": "av1-10-bit"
          },
          {
            "label": "vp9-good",
            "value": "vp9-good"
          },
          {
            "label": "vp9-best",
            "value": "vp9-best"
          }
        ],
        "default": "h265-main"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-topaz-hyperion': {
    "id": "krea-enhance-topaz-hyperion",
    "displayName": "Topaz Hyperion 2.5 (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/topaz/hyperion",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 8000,
        "step": 0.01
      },
      {
        "key": "crop_to_fit",
        "label": "Crop to fit",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "frame_interpolation",
        "label": "Frame interpolation",
        "required": false,
        "type": "boolean",
        "default": false
      },
      {
        "key": "frame_interpolation_fps",
        "label": "Frame interpolation FPS",
        "required": false,
        "type": "integer",
        "min": 15,
        "max": 240,
        "step": 1,
        "default": 60
      },
      {
        "key": "frame_interpolation_model",
        "label": "Frame interpolation model",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "apo-8",
            "value": "apo-8"
          },
          {
            "label": "apf-2",
            "value": "apf-2"
          },
          {
            "label": "chr-2",
            "value": "chr-2"
          },
          {
            "label": "chf-3",
            "value": "chf-3"
          }
        ],
        "default": "apo-8"
      },
      {
        "key": "frame_interpolation_slowmo",
        "label": "Frame interpolation slowmo",
        "required": false,
        "type": "integer",
        "min": 1,
        "max": 16,
        "step": 1,
        "default": 1
      },
      {
        "key": "frame_interpolation_fix_duplicate_frames",
        "label": "Frame interpolation fix duplicate frames",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "frame_interpolation_duplicate_sensitivity",
        "label": "Frame interpolation duplicate sensitivity",
        "required": false,
        "type": "float",
        "min": 0.001,
        "max": 0.1,
        "step": 0.01,
        "default": 0.01
      },
      {
        "key": "video_output_preset",
        "label": "Video output preset",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "h264-high",
            "value": "h264-high"
          },
          {
            "label": "h265-main",
            "value": "h265-main"
          },
          {
            "label": "h265-main10",
            "value": "h265-main10"
          },
          {
            "label": "prores-422-proxy",
            "value": "prores-422-proxy"
          },
          {
            "label": "prores-422-lt",
            "value": "prores-422-lt"
          },
          {
            "label": "prores-422-std",
            "value": "prores-422-std"
          },
          {
            "label": "prores-422-hq",
            "value": "prores-422-hq"
          },
          {
            "label": "av1-8-bit",
            "value": "av1-8-bit"
          },
          {
            "label": "av1-10-bit",
            "value": "av1-10-bit"
          },
          {
            "label": "vp9-good",
            "value": "vp9-good"
          },
          {
            "label": "vp9-best",
            "value": "vp9-best"
          }
        ],
        "default": "h265-main10"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-bytedance-seedvr-2': {
    "id": "krea-enhance-bytedance-seedvr-2",
    "displayName": "SeedVR 2 (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/bytedance/seedvr-2",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "target_width",
        "label": "Target width",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 3840,
        "step": 0.01
      },
      {
        "key": "target_height",
        "label": "Target height",
        "required": false,
        "type": "float",
        "min": 1,
        "max": 3840,
        "step": 0.01
      },
      {
        "key": "noise_scale",
        "label": "Noise scale",
        "required": false,
        "type": "float",
        "min": 0,
        "max": 1,
        "step": 0.01,
        "default": 0.1
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-enhance-runway-ruby': {
    "id": "krea-enhance-runway-ruby",
    "displayName": "Runway Ruby (Krea)",
    "category": "transform",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/enhance/runway/ruby",
    "envKeyName": [
      "RUNWAY_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "video_url",
        "label": "Video URL",
        "dataType": "Video",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "video",
        "label": "Video",
        "dataType": "Video",
        "required": true
      },
      {
        "id": "videos",
        "label": "All videos",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "HDR10",
            "value": "hdr10"
          },
          {
            "label": "HLG",
            "value": "hlg"
          },
          {
            "label": "HDR ProRes",
            "value": "hdr_prores"
          }
        ],
        "default": "hdr10"
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "prores_profile",
        "label": "Prores profile",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "422",
            "value": "422"
          },
          {
            "label": "4444",
            "value": "4444"
          },
          {
            "label": "422 HQ",
            "value": "422 HQ"
          }
        ]
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "RUNWAY_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "output_format",
        "label": "Output format",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "HDR10",
            "value": "hdr10"
          },
          {
            "label": "HLG",
            "value": "hlg"
          },
          {
            "label": "HDR ProRes",
            "value": "hdr_prores"
          }
        ],
        "default": "hdr10"
      },
      {
        "key": "video_url",
        "label": "Video URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "prores_profile",
        "label": "Prores profile",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "422",
            "value": "422"
          },
          {
            "label": "4444",
            "value": "4444"
          },
          {
            "label": "422 HQ",
            "value": "422 HQ"
          }
        ]
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-runway-ruby",
      "model": "ruby"
    }
  },
  'krea-3d-tencent-hunyuan3d-3-1-pro': {
    "id": "krea-3d-tencent-hunyuan3d-3-1-pro",
    "displayName": "Hunyuan3D 3.1 Pro (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/tencent/hunyuan3d-3.1-pro",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "back_image_url",
        "label": "Back image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "left_image_url",
        "label": "Left image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "right_image_url",
        "label": "Right image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "top_image_url",
        "label": "Top image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "bottom_image_url",
        "label": "Bottom image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "left_front_image_url",
        "label": "Left front image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "right_front_image_url",
        "label": "Right front image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "enable_pbr",
        "label": "Enable pbr",
        "required": false,
        "type": "boolean"
      },
      {
        "key": "face_count",
        "label": "Face count",
        "required": false,
        "type": "float",
        "min": 40000,
        "max": 1500000,
        "step": 0.01
      },
      {
        "key": "back_image_url",
        "label": "Back image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "left_image_url",
        "label": "Left image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "right_image_url",
        "label": "Right image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "top_image_url",
        "label": "Top image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "bottom_image_url",
        "label": "Bottom image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "left_front_image_url",
        "label": "Left front image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "right_front_image_url",
        "label": "Right front image URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-microsoft-trellis-2': {
    "id": "krea-3d-microsoft-trellis-2",
    "displayName": "TRELLIS 2 (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/microsoft/trellis-2",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "resolution",
        "label": "Resolution",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "512",
            "value": "512"
          },
          {
            "label": "1024",
            "value": "1024"
          },
          {
            "label": "1536",
            "value": "1536"
          }
        ]
      },
      {
        "key": "texture_size",
        "label": "Texture size",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "1024",
            "value": "1024"
          },
          {
            "label": "2048",
            "value": "2048"
          },
          {
            "label": "4096",
            "value": "4096"
          }
        ]
      },
      {
        "key": "decimation_target",
        "label": "Decimation target",
        "required": false,
        "type": "float",
        "min": 100000,
        "max": 2000000,
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-tencent-hunyuan3d-2-1': {
    "id": "krea-3d-tencent-hunyuan3d-2-1",
    "displayName": "Hunyuan3D-2.1 (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/tencent/hunyuan3d-2.1",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-tripo-tripo': {
    "id": "krea-3d-tripo-tripo",
    "displayName": "Tripo (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/tripo/tripo",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-tripo-h3-1': {
    "id": "krea-3d-tripo-h3-1",
    "displayName": "Tripo H3.1 (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/tripo/h3.1",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "face_limit",
        "label": "Face limit",
        "required": false,
        "type": "float",
        "min": 1000,
        "max": 2000000,
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-hyper3d-rodin-2-5': {
    "id": "krea-3d-hyper3d-rodin-2-5",
    "displayName": "Rodin V2.5 (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/hyper3d/rodin-2.5",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 5
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-hyper3d-rodin-2-5-fast': {
    "id": "krea-3d-hyper3d-rodin-2-5-fast",
    "displayName": "Rodin V2.5 Fast (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/hyper3d/rodin-2.5-fast",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 5
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-tencent-hunyuan3d-3-1-rapid': {
    "id": "krea-3d-tencent-hunyuan3d-3-1-rapid",
    "displayName": "Hunyuan3D 3.1 Rapid (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/tencent/hunyuan3d-3.1-rapid",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-3d-meshy-meshy-7': {
    "id": "krea-3d-meshy-meshy-7",
    "displayName": "Meshy V7 (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/meshy/meshy-7",
    "envKeyName": [
      "MESHY_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "target_polycount",
        "label": "Target polycount",
        "required": false,
        "type": "float",
        "min": 100,
        "max": 300000,
        "step": 0.01
      },
      {
        "key": "enable_pbr",
        "label": "Enable pbr",
        "required": false,
        "type": "boolean"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "MESHY_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "target_polycount",
        "label": "Target polycount",
        "required": false,
        "type": "float",
        "min": 100,
        "max": 300000,
        "step": 0.01
      },
      {
        "key": "enable_pbr",
        "label": "Enable pbr",
        "required": false,
        "type": "boolean"
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-meshy",
      "model": "meshy-7"
    }
  },
  'krea-3d-microsoft-trellis': {
    "id": "krea-3d-microsoft-trellis",
    "displayName": "TRELLIS (Krea)",
    "category": "3d-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/3d/microsoft/trellis",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_urls",
        "label": "Image URLs",
        "dataType": "Image",
        "required": false,
        "multiple": true
      }
    ],
    "outputPorts": [
      {
        "id": "mesh",
        "label": "Mesh",
        "dataType": "Mesh",
        "required": true
      },
      {
        "id": "meshes",
        "label": "All meshes",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": false,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "input_mode",
        "label": "Input mode",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Image",
            "value": "image"
          },
          {
            "label": "Text",
            "value": "text"
          }
        ],
        "default": "image"
      },
      {
        "key": "generate_texture",
        "label": "Generate texture",
        "required": false,
        "type": "boolean",
        "default": true
      },
      {
        "key": "texture_size",
        "label": "Texture size",
        "required": false,
        "type": "float",
        "step": 0.01
      },
      {
        "key": "image_urls",
        "label": "Image URLs · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-image-ideogram-ideogram-4-5-precise': {
    "id": "krea-image-ideogram-ideogram-4-5-precise",
    "displayName": "Ideogram 4.5 Precise (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/ideogram/ideogram-4.5-precise",
    "envKeyName": [
      "IDEOGRAM_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      },
      {
        "id": "mask_url",
        "label": "Mask URL",
        "dataType": "Mask",
        "required": false
      },
      {
        "id": "reference_images",
        "label": "Reference images",
        "dataType": "Image",
        "required": false,
        "multiple": true,
        "maxConnections": 4
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Very low",
            "value": "very_low"
          },
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "mask_url",
        "label": "Mask URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "IDEOGRAM_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "integer",
        "min": 0,
        "max": 2147483647,
        "step": 1
      },
      {
        "key": "quality",
        "label": "Quality",
        "required": false,
        "type": "enum",
        "options": [
          {
            "label": "Very low",
            "value": "very_low"
          },
          {
            "label": "Low",
            "value": "low"
          },
          {
            "label": "Medium",
            "value": "medium"
          },
          {
            "label": "High",
            "value": "high"
          }
        ],
        "default": "high"
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      },
      {
        "key": "mask_url",
        "label": "Mask URL",
        "required": false,
        "type": "string"
      },
      {
        "key": "reference_images",
        "label": "Reference images · JSON",
        "required": false,
        "type": "textarea",
        "placeholder": "JSON array or object matching this model",
        "default": "[]"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-ideogram-precise-edit",
      "model": "ideogram-4-5"
    }
  },
  'krea-image-bytedance-seededit': {
    "id": "krea-image-bytedance-seededit",
    "displayName": "SeedEdit (Krea)",
    "category": "image-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/image/bytedance/seededit",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      },
      {
        "id": "image_url",
        "label": "Image URL",
        "dataType": "Image",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "image",
        "label": "Image",
        "dataType": "Image",
        "required": true
      },
      {
        "id": "images",
        "label": "All images",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "seed",
        "label": "Seed",
        "required": false,
        "type": "float",
        "step": 0.01,
        "default": 1337
      },
      {
        "key": "image_url",
        "label": "Image URL",
        "required": true,
        "type": "string"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-audio-bytedance-seed-audio-1-0': {
    "id": "krea-audio-bytedance-seed-audio-1-0",
    "displayName": "Seed Audio 1.0 (Krea)",
    "category": "audio-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/audio/bytedance/seed-audio-1.0",
    "envKeyName": "KREA_API_TOKEN",
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "audio",
        "label": "Audio",
        "dataType": "Audio",
        "required": true
      },
      {
        "id": "audios",
        "label": "All audios",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md"
  },
  'krea-audio-elevenlabs-tts': {
    "id": "krea-audio-elevenlabs-tts",
    "displayName": "ElevenLabs TTS (Krea)",
    "category": "audio-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/audio/elevenlabs/tts",
    "envKeyName": [
      "ELEVENLABS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "audio",
        "label": "Audio",
        "dataType": "Audio",
        "required": true
      },
      {
        "id": "audios",
        "label": "All audios",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "voice_id",
        "label": "Voice ID",
        "required": false,
        "type": "string",
        "default": "hpp4J3VqNfWAUOO0d1Us"
      },
      {
        "key": "model_id",
        "label": "Model ID",
        "required": false,
        "type": "string",
        "default": "eleven_multilingual_v2"
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "ELEVENLABS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "voice_id",
        "label": "Voice ID",
        "required": false,
        "type": "string",
        "default": "hpp4J3VqNfWAUOO0d1Us"
      },
      {
        "key": "model_id",
        "label": "Model ID",
        "required": false,
        "type": "string",
        "default": "eleven_multilingual_v2"
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-elevenlabs-tts",
      "model": "eleven_multilingual_v2"
    }
  },
  'krea-audio-elevenlabs-music': {
    "id": "krea-audio-elevenlabs-music",
    "displayName": "ElevenLabs Music (Krea)",
    "category": "audio-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/audio/elevenlabs/music",
    "envKeyName": [
      "ELEVENLABS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "audio",
        "label": "Audio",
        "dataType": "Audio",
        "required": true
      },
      {
        "id": "audios",
        "label": "All audios",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "music_length_ms",
        "label": "Music length ms",
        "required": false,
        "type": "integer",
        "min": 3000,
        "max": 600000,
        "step": 1
      },
      {
        "key": "force_instrumental",
        "label": "Force instrumental",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "ELEVENLABS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "music_length_ms",
        "label": "Music length ms",
        "required": false,
        "type": "integer",
        "min": 3000,
        "max": 600000,
        "step": 1
      },
      {
        "key": "force_instrumental",
        "label": "Force instrumental",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-elevenlabs-music",
      "model": "music_v1"
    }
  },
  'krea-audio-elevenlabs-music-v2': {
    "id": "krea-audio-elevenlabs-music-v2",
    "displayName": "ElevenLabs Music v2 (Krea)",
    "category": "audio-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/audio/elevenlabs/music-v2",
    "envKeyName": [
      "ELEVENLABS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "audio",
        "label": "Audio",
        "dataType": "Audio",
        "required": true
      },
      {
        "id": "audios",
        "label": "All audios",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "music_length_ms",
        "label": "Music length ms",
        "required": false,
        "type": "integer",
        "min": 3000,
        "max": 600000,
        "step": 1
      },
      {
        "key": "force_instrumental",
        "label": "Force instrumental",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "ELEVENLABS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "music_length_ms",
        "label": "Music length ms",
        "required": false,
        "type": "integer",
        "min": 3000,
        "max": 600000,
        "step": 1
      },
      {
        "key": "force_instrumental",
        "label": "Force instrumental",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-elevenlabs-music",
      "model": "music_v2"
    }
  },
  'krea-audio-elevenlabs-music-v2-5': {
    "id": "krea-audio-elevenlabs-music-v2-5",
    "displayName": "ElevenLabs Music v2.5 (Krea)",
    "category": "audio-gen",
    "apiProvider": "krea",
    "apiEndpoint": "/generate/audio/elevenlabs/music-v2.5",
    "envKeyName": [
      "ELEVENLABS_API_KEY",
      "KREA_API_TOKEN"
    ],
    "executionPattern": "async-poll",
    "inputPorts": [
      {
        "id": "prompt",
        "label": "Prompt",
        "dataType": "Text",
        "required": false
      }
    ],
    "outputPorts": [
      {
        "id": "audio",
        "label": "Audio",
        "dataType": "Audio",
        "required": true
      },
      {
        "id": "audios",
        "label": "All audios",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "artifacts",
        "label": "All artifacts",
        "dataType": "Array",
        "required": false
      },
      {
        "id": "job",
        "label": "Job",
        "dataType": "Any",
        "required": false
      }
    ],
    "params": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "music_length_ms",
        "label": "Music length ms",
        "required": false,
        "type": "integer",
        "min": 3000,
        "max": 600000,
        "step": 1
      },
      {
        "key": "force_instrumental",
        "label": "Force instrumental",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "docUrl": "docs/model-providers/krea/krea-gateway.md",
    "directKeyName": "ELEVENLABS_API_KEY",
    "sharedParams": [
      {
        "key": "_kreaAuth",
        "label": "Krea connection",
        "type": "enum",
        "required": false,
        "options": [
          {
            "value": "api-token",
            "label": "API key · API balance"
          },
          {
            "value": "mcp",
            "label": "Krea account · workspace compute"
          }
        ],
        "default": "api-token"
      },
      {
        "key": "prompt",
        "label": "Prompt",
        "required": true,
        "type": "textarea"
      },
      {
        "key": "music_length_ms",
        "label": "Music length ms",
        "required": false,
        "type": "integer",
        "min": 3000,
        "max": 600000,
        "step": 1
      },
      {
        "key": "force_instrumental",
        "label": "Force instrumental",
        "required": false,
        "type": "boolean",
        "default": false
      }
    ],
    "falParams": [],
    "directParams": [],
    "directRoute": {
      "translation": "krea-elevenlabs-music",
      "model": "music_v2_5"
    }
  },
  // END GENERATED KREA CATALOG
};

export function getNodeDefinition(definitionId: string): ModelNodeDefinition | undefined {
  return NODE_DEFINITIONS[definitionId];
}

// Display order for categories in the node library panel. Categories not listed
// here fall to the bottom in the order they're first encountered.
const CATEGORY_ORDER: readonly string[] = [
  'utility',
  'cinematic',
  'character',
  'text-gen',
  'image-gen',
  'video-gen',
  'audio-gen',
  'transform',
  'analyzer',
  'universal',
];

export function getNodesByCategory(): Record<string, ModelNodeDefinition[]> {
  const grouped: Record<string, ModelNodeDefinition[]> = {};
  for (const def of Object.values(NODE_DEFINITIONS)) {
    if (!grouped[def.category]) {
      grouped[def.category] = [];
    }
    grouped[def.category].push(def);
  }
  // Rebuild the object so Object.entries iterates in CATEGORY_ORDER.
  const ordered: Record<string, ModelNodeDefinition[]> = {};
  for (const cat of CATEGORY_ORDER) {
    if (grouped[cat]) ordered[cat] = grouped[cat];
  }
  for (const [cat, defs] of Object.entries(grouped)) {
    if (!(cat in ordered)) ordered[cat] = defs;
  }
  return ordered;
}
