# OpenAI in Nebula Nodes

> Drop OpenAI nodes onto the canvas to turn text into images, edit and inpaint pictures, transcribe or translate audio, and run OpenAI chat — all from your own OpenAI key.

## What you can make

- **Images (text → image)** — Generate pictures with GPT Image 2.6 Flare or Sunburst, with the older 2.5 choices still available.
- **Image edits & inpainting (image → image)** — Edit an existing image from a prompt, optionally with a mask. GPT Image 2.6 and 2.5 take up to 16 reference images.
- **Speech (text → audio)** — OpenAI's speech endpoint shuts down January 6, 2027, so the OpenAI TTS node is retired. Use ElevenLabs TTS or Gemini TTS.
- **Transcription (audio → text)** — Turn speech into text with Whisper or the GPT-4o transcribe models. Output plain text, JSON, or SRT/VTT subtitle files.
- **Translation (audio → English text)** — Take spoken audio in any language and get English text back.
- **Text & vision chat (text + images → text)** — Run GPT-6.3 Astra, GPT-6.2 Astra or Sol, GPT-6.1 Terra, and the older chat choices.

## Nodes available in Nebula (9) (updated 2026-12-31)

| Node (as shown in app) | Node ID | Type | Key inputs | Notable params | Use it for |
|---|---|---|---|---|---|
| GPT Image 1 | `gpt-image-1-generate` | image-gen | `prompt` (Text) | `model` (GPT Image 2.6 Flare default / 2.6 Sunburst / 2.5 Flare / 2.5 Sunburst), `size`, `quality`, `output_format`, `background` | Text→image with transparent-background support |
| GPT Image 2 | `gpt-image-2-generate` | image-gen | `prompt` (Text) | `size` (up to `3840x2160` 4K), `quality`, `output_format`, `output_compression`, `moderation` | Highest-detail text→image with streaming previews |
| GPT Image 2.5 | `gpt-image-2-5-generate` | image-gen | `prompt` (Text) | `model` (2.6 Flare default / 2.6 Sunburst / 2.5 Flare / 2.5 Sunburst), `size` (to 4K), `quality`, `background`, `output_format`, `output_compression`, `moderation` | Generate with GPT Image 2.6 or 2.5 |
| GPT Image 1 Edit | `gpt-image-1-edit` | image-gen | `image` (Image), `prompt` (Text), `mask` (Mask) | `model` (2.6 Sunburst default / 2.6 Flare / 2.5), `n` (1–10), `size`, `quality`, `output_format`, `background` | Edit / inpaint a single image, optional mask |
| GPT Image 2 Edit | `gpt-image-2-edit` | image-gen | `images` (Image, multiple ≤16), `prompt` (Text), `mask` (Mask) | `size`, `quality`, `output_format`, `output_compression`, `moderation` | Edit / compose from up to 16 reference images |
| GPT Image 2.5 Edit | `gpt-image-2-5-edit` | image-gen | `images` (Image, multiple ≤16), `prompt` (Text), `mask` (Mask) | same choices as GPT Image 2.5; 2.6 Sunburst is the default | Edit / compose with GPT Image 2.6 or 2.5 |
| OpenAI Whisper STT | `openai-stt` | audio-gen | `audio` (Audio) | `model` (whisper-1 / gpt-4o-transcribe / gpt-4o-mini-transcribe), `language`, `response_format` (text/json/srt/vtt), `temperature`, `prompt` | Transcribe speech to text or subtitles |
| OpenAI Audio Translate | `openai-translate` | audio-gen | `audio` (Audio) | `response_format` (text/json/srt/vtt), `temperature`, `prompt` | Translate spoken audio into English text |
| OpenAI Chat | `gpt-4o-chat` | text-gen | `messages` (Text), `images` (Image, multiple) | `model` (GPT-6.3 Astra flagship / GPT-6.2 Astra / GPT-6.2 Sol default / GPT-6.1 Terra, plus older choices), `reasoning_effort`, `max_completion_tokens`, legacy sampling controls, `response_format` | Text reasoning + vision |

> DALL-E 3 node removed 2026-06-10 — OpenAI shut down dall-e-2/3 on 2026-05-12; use the GPT Image nodes.

**Your OpenAI key also runs the fal and Krea copies of GPT Image** (since 2026-10-14). With `OPENAI_API_KEY` saved, these nodes call OpenAI's Images API instead of fal or Krea, billed by OpenAI:

| Copy | Node ID | Runs on OpenAI as | Stays on fal / Krea when |
|---|---|---|---|
| GPT Image 2 / Edit (FAL) | `gpt-image-2-fal-generate`, `gpt-image-2-fal-edit` | `gpt-image-2` | Size is Square (512x512) or a 16:9 preset (576x1024, 1024x576): all under OpenAI's 655,360-pixel minimum |
| GPT Image 2 (Krea) | `krea-image-openai-gpt-image-2` | `gpt-image-2` | the recipe sets Krea's `width` or `height` |
| GPT Image 2.5 Flare / Sunburst (Krea) | `krea-image-openai-gpt-image-2-5-flare`, `-sunburst` | `gpt-image-2.5-flare` / `-sunburst` | never (only the Krea plan choice) |

A Krea node set to the Krea plan stays on Krea. Without an OpenAI key, every copy runs on fal or Krea as before.

## How to use it in Nebula

**Where the nodes appear.** Open the node palette and look under the media-type groups: the six image nodes are in **image-gen**, STT and Translate are in **audio-gen**, and OpenAI Chat is in **text-gen**.

**API-key setup.** All nine nodes use your own OpenAI key (BYOK). Open Nebula **Settings** → **Providers**, choose **Add key** on the **OpenAI** row (`OPENAI_API_KEY`), paste it and choose **Save key**.
- **Current GPT Image models require Organization Verification.** If a run fails with an "org isn't verified" error, verify at https://platform.openai.com/settings/organization/general.
- **Translate is English-only output** and always runs on `whisper-1` under the hood — the model isn't selectable on that node.

**Example pipelines.**

1. **Illustrated quote card.** `Text (your quote)` → `gpt-image-2-generate` (size `1024x1536`, quality `high`) → preview. Iterate at quality `low` first to save cost, then bump to `high` for the final.
2. **Image description.** `Text (image brief)` → `gpt-image-1-generate` → feed the `image` output into `gpt-4o-chat` with a prompt such as "Write a two-sentence caption".
3. **Subtitle a voiceover.** `Audio` → `openai-stt` (model `gpt-4o-transcribe`, `response_format` `srt`) → save the SRT. Swap to `openai-translate` instead if the audio is in another language and you want English subtitles.
4. **Masked inpaint.** `Image` + `Mask` + `Text ("replace the sky with aurora")` → `gpt-image-2-edit`. The prompt must describe the **whole** desired image, not just the masked region; the mask marks where edits are allowed and applies to the first image. OpenAI edits only where the mask is fully transparent; Nebula's masks (Mask Painter, Jev Box) are white-on-black, so the edit nodes convert a mask with no transparency (white becomes transparent, black opaque), resize it to the first image, and send it as PNG. A mask that already has transparency keeps its alpha; it is only re-encoded as PNG or resized when it isn't already a PNG with alpha at the image's size (`backend/services/edit_masks.py`). OpenAI's [image generation guide](https://developers.openai.com/api/docs/guides/image-generation) says GPT Image treats the mask as guidance through the prompt, so the edit may spill a little past the mask's edge.

## API coverage — what Nebula uses vs. what OpenAI offers

| Capability / Endpoint | In the API | In Nebula | Notes |
|---|---|---|---|
| Image generation `/v1/images/generations` | yes | full | GPT Image 2, GPT Image 2.5 Flare/Sunburst and GPT Image 2.6 Flare/Sunburst |
| Image edit / inpaint `/v1/images/edits` | yes | full | Single image (v1) and up to 16 images (v2), with optional mask |
| Image variations `/v1/images/variations` (dall-e-2) | yes | none | No variations node; largely moot since OpenAI retired dall-e-2/3 on 2026-05-12 |
| Image `background: transparent` | yes (GPT image v1, 2.5) | partial | Exposed on GPT Image 1 / Edit and GPT Image 2.5 / Edit (png/webp only); **not** on gpt-image-2 (API doesn't support it there) |
| Image `n > 1` (multiple per call) | yes | partial | Exposed on GPT Image 1 Edit (Count 1–10); dropped on gpt-image-2 / 2.5 nodes (they stream, and OpenAI rejects `n>1` while streaming) |
| Image streaming previews (`partial_images`) | yes (0–3) | partial | gpt-image-2 / 2.5 nodes stream partials to the canvas internally, but the count isn't a user param (fixed at 0) |
| Image `input_fidelity` (edit) | yes | none | Current Nebula image handlers omit it |
| Text-to-speech `/v1/audio/speech` | shutting down | retired | Use ElevenLabs TTS or Gemini TTS |
| Transcription `/v1/audio/transcriptions` | yes | full | whisper-1, gpt-4o-transcribe, gpt-4o-mini-transcribe; text/json/verbose_json/srt/vtt |
| Transcription `timestamp_granularities` (word/segment) | yes | none | Not exposed; verbose_json is selectable but per-word timestamps aren't surfaced |
| Transcription streaming / diarization (`gpt-4o-transcribe-diarize`) | yes | none | No streaming STT; diarize model not in the enum |
| Translation `/v1/audio/translations` | yes | full | whisper-1 → English; text/json/srt/vtt |
| Chat completions `/v1/chat/completions` (text) | yes | full | GPT-6.3 Astra, GPT-6.2 Astra/Sol, GPT-6.1 Terra, earlier GPT-6/5 options, and the remaining legacy choices |
| Chat vision (image input) | yes | full | `images` port accepts URLs, data URIs, and local files (base64-encoded) |
| Chat tools / function calling | yes | none | No tool/function-calling support in the node |
| Chat structured outputs (JSON) | yes | partial | **JSON mode supported** via `gpt-4o-chat`'s `response_format` (Text / `json_object`) — handler sends `response_format: {"type":"json_object"}`. Only `json_object` mode; no strict `json_schema` enforcement |
| Chat audio in/out (`gpt-4o-audio-preview`) | yes | none | Audio-modality chat not wired up |
| Realtime API (gpt-realtime, speech-to-speech) | yes | none | Entire Realtime/voice-agent family unsupported |
| Responses API `/v1/responses` | yes | none | Nebula uses the older Chat Completions endpoint, not Responses |
| Embeddings / Moderations / Batch / Files / Assistants / Sora video | yes | none | Out of scope for Nebula's media nodes today (Sora's Videos API + sora-2/sora-2-pro shut down 2026-09-24 anyway, announced 2026-03-24) |

Coverage: ~60% of the OpenAI media-generation API surface (images + audio + chat) is exposed in Nebula. Counting OpenAI's *entire* platform (Realtime, Responses, Embeddings, Moderations, Batch, Files, Assistants, Sora video) the figure is closer to ~30%.

Notable unused capabilities: image **variations** (dall-e-2 only; moot since the 2026-05-12 dall-e shutdown), `input_fidelity` and a user-controllable `partial_images` count on edits, **streaming TTS**, **word/segment timestamps** and **streaming/diarized transcription**, chat **tool/function calling**, **strict JSON-schema** structured outputs, **audio-in/out chat** (gpt-4o-audio-preview), and the whole **Realtime** speech-to-speech and **Responses** API families.

## Agent skill coverage

**A complete skill exists** at **`.agents/skills/openai/SKILL.md`**. It covers
all nine OpenAI-direct nodes, the v0.2.1 lifecycle changes, current model
options, wiring and capability boundaries.

What it covers:
- **Images** — `gpt-image-1-generate`, `gpt-image-1-edit`, `gpt-image-2-generate`, `gpt-image-2-edit`, `gpt-image-2-5-generate`, `gpt-image-2-5-edit`: the full param matrices, the `background: transparent` param (v1 and 2.5) and `n` (Count) params, the org-verification gotcha, and the `input_fidelity` / `n>1` exclusions on the v2 nodes.
- **Audio** — `openai-stt` (model + `response_format`, incl. SRT/VTT) and `openai-translate` (English-only, fixed-`whisper-1`). OpenAI TTS is retired.
- **Chat** — `gpt-4o-chat` ("OpenAI Chat"): the GPT-6 + GPT-5.6 + GPT-5.x + legacy model enum, the `reasoning_effort` param (reasoning models only), the per-model `max_completion_tokens` default, the sampler-param drop on those models, the vision `images` port (URL / data URI / local path), and `response_format: json_object`.
- **Capability boundaries** — what's not wired (variations, streaming TTS, tools/function calling, strict JSON-schema, Realtime/Responses), so an agent doesn't over-promise.

## Sources

- Image generation guide — https://developers.openai.com/api/docs/guides/image-generation
- Images API reference — https://platform.openai.com/docs/api-reference/images
- Create image / Create image edit references — https://developers.openai.com/api/reference/resources/images/methods/generate , https://developers.openai.com/api/reference/resources/images/methods/edit
- Text-to-speech guide — https://platform.openai.com/docs/guides/text-to-speech
- Speech-to-text guide — https://developers.openai.com/api/docs/guides/speech-to-text
- Create transcription reference — https://platform.openai.com/docs/api-reference/audio/createTranscription
- Audio and speech guide — https://platform.openai.com/docs/guides/audio
- Chat Completions reference — https://platform.openai.com/docs/api-reference/chat
- Realtime and audio guide — https://developers.openai.com/api/docs/guides/realtime
- Introducing image generation in the API — https://openai.com/index/image-generation-api/
- GPT Image 2.5 model pages and changelog (2026-09-08) — https://developers.openai.com/api/docs/models/gpt-image-2.5-flare , https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst , https://developers.openai.com/api/docs/changelog
