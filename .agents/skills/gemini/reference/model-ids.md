# Gemini Model IDs

Sourced from https://ai.google.dev/gemini-api/docs/models (fetched 2026-04-16; image, video and Omni rows updated 2026-10-10). This list moves. When in doubt, fetch the live page.

## Text + multimodal reasoning

| ID | Family | Role |
|---|---|---|
| `gemini-4-carbon` | Gemini 4 | Current flagship and `gemini-chat` default; replaces `gemini-4-argon` (added 2026-12-31) |
| `gemini-4-neon` | Gemini 4 | Current faster tier |
| `gemini-4-hydrogen` | Gemini 4 | Current option |
| `gemini-helium` | Gemini | Current option with minimal through xhigh thinking |
| `gemini-3.8-flash` | Gemini 3 | Gemini 3.8 Flash; no `minimal` thinking (added 2026-10-16) |
| `gemini-3.6-flash` | Gemini 3 | Gemini 3.6 Flash (added 2026-10-16) |
| `gemini-3.5-flash-lite` | Gemini 3 | Gemini 3.5 Flash-Lite; lowest cost, replaces `gemini-3.1-flash-lite` (added 2026-10-16) |
| `gemini-3.1-pro-preview` | Gemini 3 | Advanced reasoning, agentic, hardest problems |
| `gemini-3-flash-preview` | Gemini 3 | Frontier cost/perf for everyday use |
| `gemini-3.1-flash-lite` | Gemini 3 | High throughput, low cost; shutdown 2027-05-07 |
| `gemini-2.5-flash-lite` | Gemini 2.5 | Previous-gen budget |

## Image generation / editing

| ID | Friendly name | Role |
|---|---|---|
| `gemini-nano-banana-3` | Nano Banana 3 | Current default; Interactions API; 1K/2K/4K/8K |
| `gemini-nano-banana-2.1` | Nano Banana 2.1 | Interactions API; 1K/2K/4K; replaces Imagen 4 |
| `gemini-3.1-flash-image` | Nano Banana 2 | High-volume, 512/1K/2K/4K, image-search grounding, thinking_level |
| `gemini-3-pro-image` | Nano Banana Pro | Studio-quality, text rendering, 1K/2K/4K, reasoning |
| `gemini-2.5-flash-image` | Nano Banana | Lowest latency, simple generation |

## Video generation

| ID | Audio | 4K | Refs | Extension | First/Last Frame |
|---|---|---|---|---|---|
| `veo-3.1-generate-preview` | ✅ | ✅ | up to 3 | ✅ | ✅ |
| `veo-3.1-fast-generate-preview` | ✅ | | up to 3 | ✅ | ✅ |
| `veo-3.1-lite-generate-preview` | ✅ | | | | ✅ |

The Gemini API preview ids above shut down on 2026-10-22, and Nebula's `veo-3` node now stores the Vertex ids below (saved preview ids migrate). On **Vertex AI** the GA ids are `veo-3.1-generate-001` and `veo-3.1-fast-generate-001` (retire "Nov 17 2026 or later"); `veo-3.1-lite-generate-001` is a preview there.

| ID | Family | Role |
|---|---|---|
| `gemini-omni-1.2-flash` | Gemini Omni | Video generation and conversational video edits (Interactions API) |

## Live / realtime

| ID | Role |
|---|---|
| `gemini-3.1-flash-live-preview` | Real-time audio-to-audio, low-latency dialogue |
| `gemini-2.5-flash-native-audio-preview-12-2025` | Sub-second native audio streaming |

## Text-to-speech

| ID | Role |
|---|---|
| `gemini-3.8-flash-tts` | Flagship-fidelity TTS (Nebula default). Text is a verbatim transcript; put delivery in `speech_metadata.style`. Unary output is WAV |
| `gemini-3.8-flash-lite-tts` | Cheaper, lower-latency 3.8 TTS; Google's recommended replacement for 3.1 Flash TTS |
| `gemini-3.1-flash-tts-preview` | Shuts down January 30, 2027 (replacement: 3.8 Flash-Lite TTS) |
| `gemini-2.5-flash-preview-tts` | Shuts down January 30, 2027 (replacement: 3.8 Flash TTS) |
| `gemini-2.5-pro-preview-tts` | Shuts down January 30, 2027 (replacement: 3.8 Flash TTS) |

## Embeddings

| ID | Role |
|---|---|
| `gemini-embedding-2` | Multimodal embeddings — text, images, video, audio, PDFs |
| `gemini-embedding-001` | Text-only embeddings, semantic search, RAG |

## Music

| ID | Role |
|---|---|
| `lyria-4` | Newest music model; no image references |
| `lyria-3.5` | Supports image references |
| `lyria-3-pro-preview` | Full-length song generation |
| `lyria-3-clip-preview` | Short clips up to 30 seconds. The `lyria-3` node's default, because the newer models cost more |

## Specialist

| ID | Role |
|---|---|
| `gemini-2.5-computer-use-preview-10-2025` | UI automation — clicking, typing, navigation |
| `deep-research-pro-preview-12-2025` | Multi-step research across hundreds of sources |
| `gemini-robotics-er-1.6-preview` | Spatial reasoning for robotics |

## Deprecated

- `gemini-2.0-flash` — deprecated
- `gemini-2.0-flash-lite` — deprecated
- `gemini-3-pro-preview` — shut down 2026-03-09 (note: different from the `-image-preview` variant which is active)
- `imagen-4.0-*` (Imagen 4, all variants) — shut down 2026-08-17; replacement is Nano Banana 2.1
- `veo-3.0-generate-001`, `veo-3.0-fast-generate-001`, `veo-2.0-generate-001` — shut down 2026-06-30
- `gemini-omni-flash-preview` — shuts down 2026-10-22

## Version semantics

| Suffix | Meaning |
|---|---|
| `-preview` | Production-capable, 2-week deprecation notice on changes |
| `-latest` | Auto-updates to newest version, 2-week change notice |
| `-NNN` (e.g. `-001`) | Stable pinned version |
| `-experimental` | Not for production; may break |

Prefer pinned versions in production code. The nebula node definitions should use preview/pinned IDs — avoid `-latest` to prevent silent behavioral shifts.
