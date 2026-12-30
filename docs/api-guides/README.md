# Nebula Nodes - API Guides

Nebula integrates **22 external API families** (image, video, audio, 3D/world, text/LLM, SVG, web search, and typed decisions). This directory holds the **user-facing guide** for each provider plus a **coverage + agent-skill audit** measuring how much of each provider's API surface Nebula actually wires up, and whether an agent skill exists to drive those nodes.

Per-provider guides live alongside this file at `./<provider>.md` (e.g. [`./fal.md`](./fal.md)).

## Coverage matrix

Sorted by node count (desc). **API coverage** = share of the provider's published API surface reachable through Nebula nodes. **Agent skill** = whether a repo-local agent skill exists to drive the nodes (`complete` / `partial` / `none`). **Top unused capability** = the single most notable gap.

| Provider | Nodes | API coverage | Agent skill | Top unused capability |
|---|---:|---|---|---|
| [FAL (fal.ai)](./fal.md) | 46 | ~53% | complete | Stem separation now wired (Demucs); remaining FAL audio gaps: TTS, voice cloning |
| [Ideogram](./ideogram.md) | 14 | ~80% | complete | Raw structured `json_prompt` generation input and general dataset/model management |
| [OpenAI](./openai.md) | 8 | ~60% | complete | Image variations endpoint (dall-e-2) — no node; moot since OpenAI retired dall-e-2/3 on 2026-05-12 |
| [Meshy](./meshy.md) | 8 | ~35% | complete | Creative Lab product line (Keychain, Fridge Magnet, Figure, Lamp) — entirely unused |
| [Runway](./runway.md) | 8 | ~65% | complete | Sound-effect generation (POST /v1/sound_effect) — no node |
| [Google (Gemini / Imagen / Veo / Lyria)](./google.md) | 7 | ~50% | complete | Imagen 4 retired (node removed 2026-10-10; saved nodes migrate to Nano Banana 2.1); Veo 3.1 runs on Vertex AI, the Gemini API (previews end 2026-10-22) or fal; Veo reference images unavailable (live API: "use case not supported") |
| [ElevenLabs](./elevenlabs.md) | 6 (+8 direct routes) | ~33% | complete | Music stems; prompt-to-music itself runs on the ElevenLabs key since 2026-10-14 (`elevenlabs-music`, Krea Music copies) |
| [MiniMax (Hailuo)](./minimax.md) | 3 | ~12% | complete | Entire audio stack: TTS (40+ languages), voice cloning, voice design |
| [Krea](./krea.md) | [Model catalog and workspace](../../README.md#krea-models-and-workspace) | [Gateway](../model-providers/krea/krea-gateway.md) | complete | See the guide for provider routing and limits |
| [BytePlus ModelArk](./byteplus.md) | 18 (as direct routes) | Seedream images and Seedance video tasks | complete | Seedream 5.0 flash; eu-west-1 region; billing from the reported usage tokens |
| [QuiverAI (Arrow)](./quiver.md) | 2 | ~85% | complete | No user-facing model browser (GET /v1/models data only fills the dropdown) |
| [Speridlabs (Idol)](./speridlabs.md) | 1 | ~100% (the Space's one `/run` endpoint) | none | No agent skill yet; the Space has no other endpoint |
| [World Labs (Marble)](./worldlabs.md) | 2 | ~42% | complete | World/media lifecycle, listing, sharing, and depth-panorama conversion are not exposed as nodes |
| [Exa](./exa.md) | 2 | Auto search and single-page text | CLI and MCP | Reference discovery in Moodboard and Commons is planned |
| [xAI (Grok Imagine)](./xai.md) | 1 (+6 direct routes) | ~20% | complete | `grok-imagine-image-quality` and video extensions; Grok Imagine images run on the xAI key since 2026-10-14 (fal and Krea copies) |
| [Replicate](./replicate.md) | 1 (+3 FLUX 3 routes) | ~20% | complete | Real-time streaming of model output (SSE via urls.stream) — the big one for chat/LLM models |
| [OpenRouter](./openrouter.md) | 1 (+3 FLUX 3 routes) | ~30% | complete | Tool / function calling (tools, tool_choice) |
| [Nous Portal (Hermes)](./nous.md) | 1 | ~70% | complete | Legacy POST /completions endpoint (and `<think>` prefill via it) not exposed |
| [Higgsfield](./higgsfield.md) | 1 | ~25% | complete | DoP motion/camera presets (getMotions()) — Higgsfield's headline feature — not surfaced |
| [Anthropic (Claude)](./anthropic.md) | 1 | ~20% | complete | Tool use / function calling — both custom client tools and Anthropic server tools entirely unexposed |
| [TypeSafe (Jev)](./typesafe.md) | 3 | ~75% | complete | Several questions in one Decide request; Box edge-check questions and several targets per image |
| [Black Forest Labs (FLUX)](./bfl.md) | 6 FLUX 3 route-table nodes (BFL route on 5), 2026-10-15 | FLUX 3 Image, Klein, Video, FLUX Video Edit [fast], FLUX Video Upscale; key check | complete | FLUX.2 on BFL (next PR); FLUX 3 Video `draft_enhance` |

## Agent skill gaps

**2026-10-15 update:** Black Forest Labs has a complete skill at
`.agents/skills/bfl/SKILL.md` (mirrored in `.claude/skills/bfl/`): the six
FLUX 3 route-table nodes, what each provider route takes, Auto and the
switcher, prices, BFL's prompting rules (no negative prompts, bounding boxes in
the prompt) and errors. The `krea`, `fal`, `replicate` and `openrouter` skills
now describe their routes on the FLUX 3 and Krea 3 nodes.

**2026-09-03 update:** World Labs joined the catalog with a complete repo-local
skill at `.agents/skills/worldlabs/SKILL.md`. It covers the two public-Marble
nodes, all four generation input modes, structured `World` handoff, SPZ viewer,
PLY/HQ-GLB export, billing and cancellation truth, and the explicit boundary
that Atlas is early access rather than a public API option. With the existing
Ideogram guide restored to the matrix, all **17** provider families in this
matrix have a complete skill.

**2026-06-04 update:** A full skill-authoring pass landed — 14 provider skills were created or refreshed. **All 15 providers now have a `complete` agent skill** (0 partial, 0 missing). The "Missing entirely" and "Partial" backlogs below are cleared; every entry now resolves to a shipped skill with its path. Skills are kept self-sufficient (one `SKILL.md` per provider, with a few topic/reference files where the param surface warranted depth) and each includes a Capability boundaries section so an agent never over-promises beyond what the nodes wire.

**Completed this pass (created):**

- ✅ **ElevenLabs** (`.claude/skills/elevenlabs/SKILL.md`) — 5 audio nodes (tts/sfx/sts/isolation/dubbing), per-node param schemas, voice_id handling (free-text, default Rachel), JSON-vs-multipart encoding, dubbing submit→poll internals, and the hard boundary that STT/music/text-to-dialogue/voice-design/cloning are **not** nodes.
- ✅ **MiniMax** (`.claude/skills/minimax/SKILL.md`) — 3 video node IDs and their mode-selecting input ports (t2v/i2v/s2v), model/duration/resolution constraints (10s-only-at-768P, 1080P-only-at-6s), in-prompt camera syntax, async submit→poll→download lifecycle, and the **video-only** scope boundary (no TTS/music/image).
- ✅ **Krea** ([agent skill](../../.agents/skills/krea/SKILL.md)) covers catalog models, provider routes, styles, training, moodboards, and library management.
- ✅ **QuiverAI** (`.claude/skills/quiver/SKILL.md`) — node-wiring for quiver-arrow-generate / -vectorize (IDs, SVG output port, every param), model-selection + per-model reference caps (4 for arrow-1/1.1 vs 16 for max), SSE-streaming execution, generate-vs-vectorize guidance, and the unshipped-`svg_edit` boundary.
- ✅ **xAI** (`.claude/skills/xai/SKILL.md`) — node identity (grok-imagine-video), the param contract (duration/aspect_ratio/resolution), async submit-then-poll model (15-min cap), t2v/i2v recipes, and the known gaps (no reference-to-video, edit/extend, image gen/edit, or voice).
- ✅ **Replicate** (`.claude/skills/replicate/SKILL.md`) — auth/setup, the `replicate-universal` contract (one required `model_id`, no fixed ports — all other inputs passed by name), per-model input discovery, recommended default slugs per media type, output-type inference, and the gaps to route around (no Files API, fine-tuning, deployments, or in-app search).
- ✅ **OpenRouter** (`.claude/skills/openrouter/SKILL.md`) — node identity (openrouter-universal), the model-picker contract (modalities drive ports + image flag), param semantics (temperature/max_tokens text-only), recipes, the real `X-OpenRouter-Title` header (not the legacy `X-Title`), and the limits not to over-promise (no tools, structured output, audio/PDF/video, provider routing, image_config, web search).
- ✅ **Nous Portal** (`.claude/skills/nous/SKILL.md`) — the node contract (nous-portal-universal), the **no-.env-key** auth model (reads `~/.hermes/auth.json` via OAuth), model guidance for the 3 Hermes models, reasoning usage, and capability boundaries (text-only, no tools/JSON/Tool Gateway).
- ✅ **Higgsfield** (`.claude/skills/higgsfield/SKILL.md`) — node contract (id `higgsfield`, prompt+image→video), model selection (DoP vs Kling/Seedance I2V-only), the image-URL gotcha (non-URL inputs silently dropped), `Authorization: Key …` auth + `platform.higgsfield.ai` base, and the honest video-only boundary (no Soul/Speak/motion-presets).
- ✅ **Anthropic** (`.claude/skills/anthropic/SKILL.md`) — the claude-chat contract (messages + optional images → text, streaming), full param reference (incl. extended-thinking temperature=1 gotcha and filtered thinking, the silently-dropped top_p), accepted image formats, wiring patterns, and in-Nebula limits (single-turn, no tools, no JSON, hardcoded model list).

**Completed this pass (refreshed):**

- ✅ **FAL** (`.claude/skills/fal/SKILL.md`) — reconciled the node→endpoint map to the authoritative node roster (now **46 nodes** after ideogram-v4 landed 2026-06-10; dropped the stale 39/160 framing and non-current models, fixed the kling-v2-1 slug); added the Nebula input-port → FAL-key mapping; documented base64 inlining and that **only the two GPT Image 2 nodes stream** (all 44 others queue-poll); flagged the audio/LLM/training nodes Nebula cannot reach.
- ✅ **OpenAI** (`.claude/skills/openai/SKILL.md`) — **new broader skill** superseding the gpt-image-2-only coverage; documents all OpenAI-direct nodes (GPT Image 1 / Edit, GPT Image 2 generate/edit, TTS, STT, Translate, OpenAI Chat — **8 nodes** since the DALL·E 3 node's 2026-06-10 removal) with full params + handler gotchas, deferring only gpt-image-2 prompt craft to `.claude/skills/gpt-image-2/SKILL.md`.
- ✅ **Google / Gemini** (`.claude/skills/gemini/SKILL.md`) — added the 4 previously-missing nodes (TTS, Lyria, Embeddings, Style Reference); added the real Nebula node-ID/param mapping (was raw-model-ID only); locked the model IDs to the **literal enum strings** the nodes ship (now 26 after the 2026-06-10 refresh — preview ids keep `-preview`, stable ids like gemini-3.5-flash don't; the correct fix, not blind suffix-stripping); added a Capability boundaries subsection. The 4 prompting/topic files (nano-banana/veo/imagen/gemini-text) were preserved.
- ✅ **Runway** (`.claude/skills/runway/SKILL.md`) — rewrote to the required section structure; corrected drift (fixed the image-ratio count to the node's 11, corrected TTS/STS/dubbing voice-preset counts to the real node enums, dropped the stale `/v1/uploads` step in favor of the handler's base64 inlining); documented the async-poll-only execution and wire-format gotchas. The 4 topic files were preserved. (The once-bogus `seedance2` option became real in the 2026-06-10 model refresh, which also added `runway-upscale` — the skill now covers 8 nodes.)

**Already complete (unchanged this pass):**

- ✅ **Meshy** (`.claude/skills/meshy/SKILL.md`) — sourced 2026-04-17; still `complete`. Worth a refresh only if Creative Lab, Printability, or Convert/Resize nodes are ever added (the endpoint map + credit table would then need updating).

## Capability gaps worth closing

Across all 17 providers, the most valuable **unused** API capabilities, ranked. (Several are reachable through *another* Nebula provider today — noted where relevant — but remain gaps for that specific provider.)

1. **Speech-to-Text / transcription** — now wired on two direct providers: OpenAI (Whisper STT, pre-existing) and **ElevenLabs STT** (`elevenlabs-stt`, shipped 2026-06-05 — diarization, plain text or SRT/VTT subtitles, feeds Nebula's text-driven nodes directly). The remaining transcription gap is in **FAL's audio catalog**, whose STT models are still unwired.
2. **Real-time output streaming (SSE)** — **Replicate's `urls.stream` now wired** (2026-06-08, live-verified): text/LLM `replicate-universal` nodes auto-detect the stream and surface token-by-token deltas in the canvas (`streamingText`) — non-text models poll as before. FAL's broader `/stream` remains unused.
3. **Tool / function calling + structured JSON output** — **structured JSON output now wired** (2026-06-05) on three providers: OpenAI (`gpt-4o-chat`, `response_format: json_object`), Google Gemini (`gemini-chat`, `response_format` → `generationConfig.responseMimeType: application/json`), and OpenRouter (`openrouter-universal`, `response_format: json_object`, live-verified). **Anthropic** (`claude-chat`) remains the holdout — no native `response_format`/JSON-mode param (structured output there would need tool-use or prompt/prefill). **Tool / function calling** is still unexposed across all four providers — the remaining piece of this gap, which blocks agentic workflows.
4. **The FAL audio catalog** — text-to-music/SFX is now wired (Stable Audio 2.5, `stable-audio-25`, 2026-06-05), **ACE-Step** (`ace-step`, music with vocals/lyrics, shipped 2026-06-05 alongside Stable Audio 2.5) covers full songs with synthesized vocals, **MMAudio V2** (`mmaudio-v2`, video→audio Foley, shipped 2026-06-05) generates synchronized sound effects for a video, and **Demucs** (`demucs`, stem separation, shipped 2026-06-05) splits a mixed track into isolated vocals/drums/bass/other stems. The remaining FAL audio gaps are TTS and voice cloning.
5. **Video edit / extend / reference modes** — **Veo video extension now wired** (2026-06-08, live-verified): `veo-3` exposes a `source_uri` output + an `Extend Video` input — wire one Veo node's `source_uri` into another's `Extend Video` to continue a clip (Veo 3.0/3.1, 720p, source URI valid ~2 days; Veo only accepts its own generated URI, not re-uploaded video). **Veo reference images ("ingredients to video") are NOT exposed** — the live Gemini API rejects them as "use case not supported" on both 3.1 models with an AI-Studio key (docs claim support; API disagrees). Still open: xAI video edits+extensions, FAL/Runway video-to-video families.
6. **Krea gateway** covers image, video, audio, enhancement, and 3D models. The [catalog](../../README.md#krea-models-and-workspace) counts each model once, including the ones that share a node with another route.
7. **Image upscaling** — FAL now exposes two image upscalers: `seedvr2-upscale` (faithful) and `clarity-upscaler` (creative/added detail, shipped 2026-06-05). **Video upscaling** is now also wired: SeedVR2 Video Upscale (`seedvr-video-upscale`, shipped 2026-06-05) — temporally-consistent video upscale to up to 4K, the first video upscaler in Nebula. **Runway's `image_upscale` gap closed 2026-06-10**: `runway-upscale` (magnific_precision_upscaler_v2, 2×–16×, flavor/sharpen/grain/detail controls). The upscaling story is now covered on both providers.
8. **Inpainting / masked image editing** — **CLOSED** (2026-06-05): `flux-fill-inpaint` (FAL FLUX.1 [pro] Fill, `fal-ai/flux-pro/v1/fill`) wires mask-based editing — image + mask + prompt → edited image, where the white region of the mask is the area to edit (inpaint to replace objects, outpaint to extend borders) and unmasked regions stay untouched. The first Nebula node to use a `mask` input.
9. **Prompt caching** — **addressed** (2026-06-05): `claude-chat` and `openrouter-universal` now have an opt-in `prompt_caching` toggle (default off) that sets `cache_control: {type: ephemeral}` breakpoints on the system prefix + last content block, making re-runs within ~5 min a ~90%-cheaper cache read. Opt-in because of a small cache-write premium; Anthropic ignores prefixes under ~1024 tokens so it's safe on short prompts. OpenAI nodes (`gpt-4o-chat`) cache automatically with no param.
10. **Webhooks + cancellation** — **cancellation is now wired across the async providers** (2026-06-05): on node cancellation each handler fires the provider's cancel endpoint (best-effort, on a detached task) so the queued/in-flight job stops upstream instead of running to completion — FAL (`PUT cancel_url`), Runway (`DELETE /tasks/{id}`), Replicate (`POST /predictions/{id}/cancel`), Meshy (`DELETE` the task), Krea (`DELETE /jobs/{id}`), Higgsfield (`POST cancel_url`). MiniMax exposes no documented cancel endpoint (task cancels locally only). **Webhooks** remain unused — a local BYOK app has no public callback URL to receive them.

## Verification notes

All 17 provider guides in this matrix cite canonical documentation. World Labs
was structurally verified on 2026-09-03 with mocked provider tests; its paid live
generation/export smoke remains intentionally unrun.

Two narrower caveats a human may still want to confirm:

- **Nous Portal (Hermes)** — verified, but several wired behaviors are *not* in the public OpenAPI schema: the `GET /models` dropdown proxy and the `images` input port both hit surfaces the text-only Hermes inference API does not document (best-effort/undocumented, not unverified-source).
- **QuiverAI (Arrow)** — verified; note that `svg_edit` appears in the API's `supported_operations` enum but has **no shipped endpoint**, and `svg_animate` (referenced in a Nebula dev note) is **not** in canonical docs. Nothing functional to wire until QuiverAI ships them.
