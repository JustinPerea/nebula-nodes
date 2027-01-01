---
name: openai
description: OpenAI (BYOK, direct) in Nebula — text-to-image (GPT Image 2 up to 4K, GPT Image 2.5 and 2.6 Flare/Sunburst with transparent backgrounds and xhigh/max quality), image edit + inpaint (single image or up to 16 refs, optional mask), Whisper/GPT-4o transcription (text/json/srt/vtt), audio translation to English, and OpenAI Chat (GPT-6.3 Astra/6.2 Sol/6.1 Terra/6 Luna, GPT-5.x + legacy GPT-4o/4.1) with vision and JSON-object output. Activate when the user configures any gpt-image-1-generate, gpt-image-1-edit, gpt-image-2-generate, gpt-image-2-edit, gpt-image-2-5-generate, gpt-image-2-5-edit, openai-stt, openai-translate, or gpt-4o-chat node, or asks about OpenAI in Nebula. Also covers the fal and Krea GPT Image copies (gpt-image-2-fal-generate, gpt-image-2-fal-edit, krea-image-openai-gpt-image-2, -2-5-flare, -2-5-sunburst), which run on OpenAI with the same key (2026-10-14). For gpt-image-2 prompting craft and the FAL-routed gpt-image-2 nodes, see .agents/skills/gpt-image-2/SKILL.md. Sourced from the official OpenAI API docs (platform.openai.com / developers.openai.com) and the Nebula audit guide docs/api-guides/openai.md, verified against the backend handlers on 2026-06-04 (updated 2026-06-10; GPT Image 2.5 added 2026-10-10; v0.2.1 models and retirements 2026-12-31).
---

# OpenAI Skill

These are the **nine OpenAI-direct nodes** (all BYOK, one key). For prompting *craft* on the GPT Image 2 nodes and for the **FAL-routed** `gpt-image-2-fal-*` nodes (different provider, `FAL_KEY`, `image_size`/`num_images` naming), defer to `.agents/skills/gpt-image-2/SKILL.md` — this skill does not duplicate that detail.

## When to use

- User drags or configures any of: `gpt-image-1-generate`, `gpt-image-1-edit`, `gpt-image-2-generate`, `gpt-image-2-edit`, `gpt-image-2-5-generate`, `gpt-image-2-5-edit`, `openai-stt`, `openai-translate`, `gpt-4o-chat`.
- User wants to turn text → image, edit/inpaint an image, transcribe or translate speech, or run OpenAI chat (GPT-6, GPT-5.x or legacy 4o/4.1, including describing piped-in images).
- User wants text read aloud: Nebula has no OpenAI speech node since v0.2.1 (OpenAI shuts its speech models down on January 6, 2027). Use `elevenlabs-tts` or `gemini-tts`, which need their own keys.
- User asks which OpenAI model/format to pick, what a param does, or why an OpenAI run failed (org verification, English-only translate, missing key).
- User asks to chain OpenAI nodes (e.g. image → caption, or audio → subtitles).

## Universal rules

1. **Auth + Settings.** Every node sends `Authorization: Bearer <OPENAI_API_KEY>`. One key (`OPENAI_API_KEY`) covers all nine. Enter it in Nebula **Settings → OpenAI** and save; it is persisted under `apiKeys.OPENAI_API_KEY` in project-root `settings.json` and takes effect without a restart. Missing key → handler raises `OPENAI_API_KEY is required` before any network call.
2. **Base URL.** `https://api.openai.com/v1`. Endpoints used: `/images/generations`, `/images/edits`, `/audio/transcriptions`, `/audio/translations`, `/chat/completions`. No base-URL override in the handlers.
3. **Execution pattern (confirmed per handler):**
   - **Sync (single POST, parse JSON):** `gpt-image-1-generate`, `gpt-image-1-edit`, `openai-stt`, `openai-translate`. Images come back base64 (`data[0].b64_json`) and are written to the run dir; STT/Translate return text.
   - **Stream (SSE):** `gpt-4o-chat` (token deltas via `choices.0.delta.content`) and **both gpt-image-2 nodes and both GPT Image 2.5 nodes** (partial-image frames + final; the 2.5 nodes also run 2.6). These set `stream: true` in the request body. There is **no async-poll** pattern anywhere in the OpenAI provider — unlike Meshy/Runway, nothing returns a task id to poll.
4. **Status / error codes.** Handlers treat any non-`200` as a failure and surface `OpenAI ... error <status>: <body>`. Common: `400` bad params (e.g. an unsupported `size` for the chosen model), `401` bad/missing key, `429` rate limit / no quota, `403`/`organization_must_be_verified` → **org-verification** (gpt-image-2, 2.5 and 2.6, see below), `500` server. The gpt-image-2 / 2.5 handlers detect the org-verification body and rewrite it to a clear message pointing at the settings page.
5. **Input-URI rules.**
   - **Images into edit/chat are resolved from local run-dir file paths.** The edit nodes (`gpt-image-1-edit`, `gpt-image-2-edit`, `gpt-image-2-5-edit`) read the upstream image **file bytes** and POST multipart — they do **not** accept a remote URL on the image port; the file must exist on disk. `gpt-4o-chat`'s `images` port is more flexible: a value starting with `http://`/`https://`/`data:` is passed through as an `image_url`; anything else is treated as a local path, read, and base64-encoded into a data URI (png/jpg/jpeg/webp MIME inferred from extension).
   - **Masks** (`gpt-image-1-edit`, `gpt-image-2-edit`, `gpt-image-2-5-edit`) are PNG with an alpha channel; the mask applies to the **first** image and marks where edits are allowed. The prompt must describe the **whole** desired image, not just the masked region.
6. **Key gotchas (full list in "Capability boundaries"):**
   - **GPT Image 2 and later need Organization Verification.** Verify at https://platform.openai.com/settings/organization/general.
   - **Translate is English-only and model-locked.** `openai-translate` always runs `whisper-1` under the hood (no model param); output is English text regardless of input language.
   - **STT `temperature` only affects `whisper-1`.** The GPT-4o transcribe models ignore it; the handler only forwards non-zero values.
   - **gpt-image-2 drops `n>1`, `background`, `input_fidelity`, and a user `partial_images` count** — OpenAI rejects `n>1` while streaming, and these params aren't valid/forwarded. Run the node multiple times for multiple images.
   - **GPT Image 2.6 is the newest pair, and 2.5 stays the default.** Each has Flare (fast) and Sunburst (most precise). 2.6 costs more than 2.5, so new nodes start on 2.5 and saved GPT Image 1, 1 Mini and 1.5 choices moved to 2.5. Unlike gpt-image-2, both accept `background: transparent` (needs `png` or `webp`; the handler refuses `jpeg` before any request) and two extra quality levels, `xhigh` and `max`. It still streams, so `n>1` and `input_fidelity` stay dropped. Sizes above 2560x1440 are experimental per OpenAI. Higher quality levels emit more output tokens.
   - **GPT-6 and gpt-5.x are reasoning models: sampler params are dropped.** On `gpt-4o-chat`, the handler omits `temperature`/`top_p`/`frequency_penalty`/`presence_penalty` for the GPT-6 models (`gpt-6.3-astra`, `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-astra`, `gpt-6.1-sol`, `gpt-6-sol`, `gpt-6-luna`), the GPT-5.6 models (`gpt-5.6-sol`, `gpt-5.6-terra`, `gpt-5.6-luna`) and any other `gpt-5.*` model (the API rejects them) and instead sends `reasoning_effort` (none/low/medium/high/xhigh, plus `max` on GPT-6 and GPT-5.6). Reasoning tokens count toward `max_completion_tokens`, so the GPT-6 and GPT-5.6 models default it to 25,000 (OpenAI's reasoning guide: reserve at least 25,000). The sampler params are only forwarded — and only shown in the UI — for the legacy gpt-4o/4.1 models.
   - **No `none` effort on GPT-6.3, 6.2 and 6 Astra, or on GPT-6.2 and 6.1 Sol.** OpenAI returns HTTP 400 for it. The card hides it for those models; a node that still holds `none` from a GPT-5.x model is refused before the request with the allowed levels. (2026-10-16)

## Pick the right node

| Node (display) | Node ID | Endpoint / model | Key inputs | Key params |
|---|---|---|---|---|
| GPT Image 1 | `gpt-image-1-generate` | `/v1/images/generations` · `gpt-image-2.5-flare` (default) \| `gpt-image-2.5-sunburst` \| `gpt-image-2.6-flare` \| `gpt-image-2.6-sunburst` | `prompt` (Text) | `model`, `size`, `quality`, `output_format`, `background` (transparent OK) |
| GPT Image 2 | `gpt-image-2-generate` | `/v1/images/generations` · `gpt-image-2` (streams) | `prompt` (Text) | `size` (→4K), `quality`, `output_format`, `output_compression`, `moderation` |
| GPT Image 2.5 | `gpt-image-2-5-generate` | `/v1/images/generations` · `gpt-image-2.5-flare` (default) \| `gpt-image-2.5-sunburst` \| `gpt-image-2.6-flare` \| `gpt-image-2.6-sunburst` (streams) | `prompt` (Text) | `model`, `size` (→4K, >2560x1440 experimental), `quality` (adds `xhigh`/`max`), `background` (transparent OK), `output_format`, `output_compression`, `moderation` |
| GPT Image 1 Edit | `gpt-image-1-edit` | `/v1/images/edits` · `gpt-image-2.5-sunburst` (default), 2.5 Flare, 2.6 Flare, 2.6 Sunburst | `image` (Image), `prompt` (Text), `mask` (Mask) | `model`, `n` (1–10), `size`, `quality`, `output_format`, `background` |
| GPT Image 2 Edit | `gpt-image-2-edit` | `/v1/images/edits` · `gpt-image-2` (streams) | `images` (Image, ≤16), `prompt` (Text), `mask` (Mask) | `size`, `quality`, `output_format`, `output_compression`, `moderation` |
| GPT Image 2.5 Edit | `gpt-image-2-5-edit` | `/v1/images/edits` · `gpt-image-2.5-flare` (default) \| `gpt-image-2.5-sunburst` \| `gpt-image-2.6-flare` \| `gpt-image-2.6-sunburst` (streams) | `images` (Image, ≤16), `prompt` (Text), `mask` (Mask) | same as GPT Image 2.5 |
| OpenAI Whisper STT | `openai-stt` | `/v1/audio/transcriptions` · `whisper-1` \| `gpt-4o-transcribe` \| `gpt-4o-mini-transcribe` | `audio` (Audio) | `model`, `language`, `response_format` (text/json/verbose_json/srt/vtt), `temperature`, `prompt` |
| OpenAI Audio Translate | `openai-translate` | `/v1/audio/translations` · **`whisper-1` (fixed)** → English | `audio` (Audio) | `response_format`, `temperature`, `prompt` (must be English) |
| OpenAI Chat | `gpt-4o-chat` | `/v1/chat/completions` · `gpt-6.3-astra` \| `gpt-6.2-astra` \| `gpt-6.2-sol` (default) \| `gpt-6.1-terra` \| `gpt-6-astra` \| `gpt-6.1-sol` \| `gpt-6-sol` \| `gpt-6-luna` \| `gpt-5.6-sol` \| `gpt-5.6-terra` \| `gpt-5.6-luna` \| `gpt-5.5` \| `gpt-5.4` \| `gpt-5.4-mini` \| `gpt-5.4-nano` \| legacy `gpt-4o` \| `gpt-4o-mini` \| `gpt-4.1` \| `gpt-4.1-mini` (streams) | `messages` (Text), `images` (Image, multiple) | `model`, `reasoning_effort` (GPT-6, GPT-5.6 and gpt-5.x only), `max_completion_tokens` (25000 on GPT-6 and GPT-5.6; 4096 on GPT-5.5, GPT-5.4 and the GPT-4o/4.1 models), `temperature`, `top_p`, `frequency_penalty`, `presence_penalty` (legacy only), `response_format` (text/json_object) |

## Param reference

Types/ranges/enums/defaults are from `node_definitions.json`; behavior notes are from the handlers.

### `gpt-image-1-generate` (sync)
- `model` *(enum, req, default `gpt-image-2.5-flare`)*: `gpt-image-2.5-flare` · `gpt-image-2.5-sunburst` · `gpt-image-2.6-flare` · `gpt-image-2.6-sunburst`. OpenAI has shut down `gpt-image-1`, `gpt-image-1-mini` and `gpt-image-1.5`; a node saved with one of them, or with no `model`, runs `gpt-image-2.5-flare`.
- `quality` also offers `xhigh` and `max`. A transparent background needs `png` or `webp` (checked before the request).
- `size` *(enum, default `auto`)*: `auto` · `1024x1024` · `1536x1024` · `1024x1536` · `2048x2048` · `2048x1152` · `2560x1440` · `3840x2160` · `2160x3840`. `auto` is omitted from the request (lets OpenAI pick).
- `quality` *(enum, default `auto`)*: `auto` · `low` · `medium` · `high` · `xhigh` · `max`. `auto` omitted.
- `output_format` *(enum, default `png`)*: `png` · `jpeg` · `webp`. Drives the saved file extension (so downstream MIME is correct). Only sent when ≠ `png`.
- `background` *(enum, default `auto`)*: `auto` · `transparent` · `opaque`. Transparent works here (not on gpt-image-2). Only sent when ≠ `auto`.

### `gpt-image-2-generate` (stream)
OpenAI shuts GPT Image 2 down on February 10, 2027. The card says so; the GPT Image 2.5 nodes take its place.
- `size` *(enum, default `auto`)*: `auto` · `1024x1024` · `1536x1024` · `1024x1536` · `2048x2048` · `2048x1152` · `3840x2160` (4K landscape) · `2160x3840` (4K portrait).
- `quality` *(enum, default `auto`)*: `auto` · `low` · `medium` · `high`.
- `output_format` *(enum, default `png`)*: `png` · `jpeg` · `webp`.
- `output_compression` *(int 0–100, default 90)*: only applied when `output_format` ≠ `png`.
- `moderation` *(enum, default `auto`)*: `auto` · `low` (less restrictive).
- Handler **always** sets `stream: true`, `partial_images: 0`, and strips `background`/`input_fidelity`/`n`. For prompting craft + cost table, see the gpt-image-2 skill.

### `gpt-image-1-edit` (sync, multipart)
- `model` *(enum, req, default `gpt-image-2.5-sunburst`)*: same options as `gpt-image-1-generate`. Sunburst is OpenAI's pick "for workflows where editing precision matters most". A node saved with a GPT Image 1 model, or with no `model`, runs `gpt-image-2.5-sunburst`.
- `n` *(int 1–10, default 1)*: number of variations; only sent when >1. Every image comes back: the first on `image`, all of them on the `images` (Array) output.
- `size` / `quality` / `output_format` / `background`: same enums/defaults as `gpt-image-1-generate`.
- Inputs: `image` (req), `prompt` (req), `mask` (optional PNG). Image + mask are read from disk and uploaded multipart.

### `gpt-image-2-edit` (stream, multipart)
- Same param set as `gpt-image-2-generate` (`size`, `quality`, `output_format`, `output_compression`, `moderation`). No `model` param (fixed `gpt-image-2`), no `n`, no `background`.
- Inputs: `images` (req, **multiple, ≤16** — handler rejects >16 (OpenAI: "up to 16 images")), `prompt` (req), `mask` (optional, applies to first image).

### `gpt-image-2-5-generate` / `gpt-image-2-5-edit` (stream; edit is multipart)
- `model` *(enum, req, default `gpt-image-2.5-flare`)*: `gpt-image-2.5-flare` (fast) · `gpt-image-2.5-sunburst` (most precise) · `gpt-image-2.6-flare` · `gpt-image-2.6-sunburst`.
- `size` *(enum, default `auto`)*: the gpt-image-2 list plus `2560x1440`. `3840x2160` / `2160x3840` are labelled experimental (OpenAI calls anything above 2560x1440 experimental).
- `quality` *(enum, default `auto`)*: `auto` · `low` · `medium` · `high` · `xhigh` · `max`.
- `background` *(enum, default `auto`)*: `auto` (omitted) · `opaque` · `transparent`. `transparent` needs `output_format` `png` or `webp`; the handler raises before the request otherwise.
- `output_format`, `output_compression`, `moderation`: same as `gpt-image-2-generate`.
- Handler (`build_25_body` in `openai_image_v2.py`) reuses the gpt-image-2 body and streaming path, keeps `background`, and still strips `input_fidelity`/`n`. The edit node takes the same inputs as `gpt-image-2-edit` (`images` ≤16, `prompt`, `mask`).

### `openai-stt` (sync, multipart)
OpenAI shuts down all three models, and the translation endpoint, on February 26, 2027. Its replacement takes a different request, which Nebula doesn't send yet, so both cards carry the date and nothing moves.
- `model` *(enum, default `whisper-1`)*: `whisper-1` · `gpt-4o-transcribe` · `gpt-4o-mini-transcribe`.
- `language` *(enum, default `auto`)*: `auto` (omitted) · `en` `es` `fr` `de` `it` `pt` `ja` `ko` `zh` `ar` `ru` `hi`.
- `response_format` *(enum, default `text`)*: `text` · `json` · `verbose_json` · `srt` · `vtt`. For `json`/`verbose_json` the handler extracts `.text`; for `srt`/`vtt`/`text` it returns the raw body. **Output port is always `Text`** — even SRT/VTT come back as a text string (save it as `.srt`/`.vtt` downstream).
- `temperature` *(float 0–1, step 0.1, default 0)*: only forwarded when non-zero; **affects `whisper-1` only**.
- `prompt` *(string, optional)*: biasing hint (spellings, names, style).

### `openai-translate` (sync, multipart)
- **No model param** — fixed `whisper-1`, output is **English text** regardless of source language.
- `response_format` *(enum, default `text`)*: `text` · `json` · `verbose_json` · `srt` · `vtt` (same extraction logic as STT).
- `temperature` *(float 0–1, default 0)*: forwarded only when non-zero.
- `prompt` *(string, optional)*: must be in **English**.

### `gpt-4o-chat` (stream) — display name "OpenAI Chat" (updated 2026-12-31)
- `model` *(enum, req, default `gpt-6.2-sol`)*: `gpt-6.3-astra` (GPT-6.3 Astra, flagship) · `gpt-6.2-astra` (GPT-6.2 Astra) · `gpt-6.2-sol` (GPT-6.2 Sol) · `gpt-6.1-terra` (GPT-6.1 Terra) · `gpt-6-astra` (GPT-6 Astra) · `gpt-6.1-sol` (GPT-6.1 Sol) · `gpt-6-sol` (GPT-6 Sol) · `gpt-6-luna` (GPT-6 Luna) · `gpt-5.6-sol` (GPT-5.6 Sol) · `gpt-5.6-terra` (GPT-5.6 Terra) · `gpt-5.6-luna` (GPT-5.6 Luna; saved `gpt-4.1-nano` nodes run on it) · `gpt-5.5` · `gpt-5.4` · `gpt-5.4-mini` · `gpt-5.4-nano` (GPT-5.4 nano, retiring 2027-04-01) · legacy `gpt-4o` · `gpt-4o-mini` · `gpt-4.1` · `gpt-4.1-mini` (all four shut down January 14, 2027, and move to `gpt-6-luna` that day). They stay on the menu until then. The default only affects new nodes (saved graphs keep their model); a node with no stored `model` also runs `gpt-6.2-sol`.
- `reasoning_effort` *(enum, default `medium`)*: `none` · `low` · `medium` · `high` · `xhigh` · `max`. **GPT-6, GPT-5.6 and gpt-5.x models only** — shown only when one of them is selected and sent only for those models. `max` is GPT-6 and GPT-5.6 only; `none` is hidden (and refused) for `gpt-6.3-astra`, `gpt-6.2-astra`, `gpt-6-astra`, `gpt-6.2-sol` and `gpt-6.1-sol`.
- `max_completion_tokens` *(int 1–128000, default 25000 on the GPT-6 and GPT-5.6 models, incl. the default `gpt-6.2-sol`; 4096 on the older ones)*. Switching the model moves an untouched value to the new model's default and says so under the field; an edited value stays.
- `temperature` *(float 0–2, step 0.1, default 1)* — **legacy gpt-4o/4.1 models only**; the handler omits it for GPT-6 and gpt-5.x (reasoning models reject it).
- `top_p` *(float 0–1, step 0.05, default unset/blank)* — only sent when set; legacy models only.
- `frequency_penalty` / `presence_penalty` *(float −2–2, step 0.1, default 0)* — legacy models only.
- `response_format` *(enum, default `text`)*: `text` · `json_object`. `json_object` sends `{"type":"json_object"}` and enables **JSON mode** — **JSON-mode only, no strict `json_schema`** (see boundaries). **Gotcha:** OpenAI requires the literal word **"json"** to appear somewhere in the prompt (`messages`/`system`) when `json_object` is set, or the request errors. Instruct the model to "respond in JSON."
- Inputs: `messages` (req, Text — becomes the user message text) and `images` (optional, **multiple** — each appended as an `image_url` content part for vision). A single user message is constructed; there is no multi-turn history or system-role port.

## Your OpenAI key on the fal and Krea copies (since 2026-10-14)

Five non-OpenAI nodes also run on OpenAI's Images API when `OPENAI_API_KEY` is saved (dual-route: `envKeyName` lists `OPENAI_API_KEY` first, `directKeyName` names it). Translation and handlers: `backend/execution/maker_routes_openai.py`; route rule: `backend/services/node_route.py` (Krea plan, else the OpenAI key, else `FAL_KEY` / `KREA_API_TOKEN`).

| Node | OpenAI model | Stays on the copy when |
|---|---|---|
| `gpt-image-2-fal-generate`, `gpt-image-2-fal-edit` (fal) | `gpt-image-2` | `image_size` is `square`, `portrait_16_9` or `landscape_16_9` (under OpenAI's 655,360-pixel minimum; `directRoute.rejects`) |
| `krea-image-openai-gpt-image-2` (Krea) | `gpt-image-2` | Krea's `width` or `height` is set (`directRoute.blockedBy`) |
| `krea-image-openai-gpt-image-2-5-flare` / `-sunburst` (Krea) | `gpt-image-2.5-flare` / `-sunburst` | only `_kreaAuth: "mcp"` |

- **No param changes on the fal nodes.** Every fal param maps to an OpenAI field: `image_size` -> `size` (presets: `square_hd` 1024x1024, `portrait_4_3` 768x1024, `landscape_4_3` 1024x768), `quality`, `output_format` and `partial_images`. `num_images` becomes that many streamed calls; the node's `image` port shows the first, as on fal.
- **Krea sizes.** `aspect_ratio` x `resolution` -> `KREA_OPENAI_SIZES` (exact ratio, multiples of 16; 1K uses OpenAI's standard sizes where the ratio has one, 4K is OpenAI's largest and "experimental"). Neither set -> OpenAI's `auto`; one set -> the other defaults to 1:1 / 1K.
- **References.** Wired images or `image_urls` send the run to `/v1/images/edits` (`image[]`, up to 16). Public https URLs are downloaded first (SSRF-checked, 50 MB cap); local and `/api/outputs/` refs are read from disk.
- **Pricing.** GPT Image 2 / 2.5 copies: OpenAI route unpriced (defaults aren't in OpenAI's three-size table; no 2.5 per-image figure).
- **Gone since v0.2.1:** `gpt-image-1-5` and `gpt-image-1-5-edit` open as `gpt-image-2-5-generate` / `-edit` on 2.5, and `krea-image-openai-gpt-image` (removed by Krea) opens as a note.

## Recipes

All node ids below are real and in `node_definitions.json`.

1. **Illustrated quote card (text → image).** `Text` (your quote) → `gpt-image-2-generate` (`size 1024x1536`, `quality high`) → canvas. Iterate at `quality low` to save cost, then bump to `high`. For a cut-out sticker use `gpt-image-2-5-generate` (`background transparent`, `output_format png`).
2. **Narrated image caption (two OpenAI nodes and a speech node).** `Text` (image brief) → `gpt-image-1-generate` → feed its `image` output into `gpt-4o-chat`'s `images` port with a `messages` prompt like "Write a 2-sentence caption" → take the `text` output into `elevenlabs-tts` or `gemini-tts` → an `Audio` clip of the spoken caption. (Chains text-gen → vision → audio-gen.)
3. **Subtitle a voiceover.** `Audio` → `openai-stt` (`model gpt-4o-transcribe`, `response_format srt`) → the `Text` output is SRT content; save as `.srt`. If the audio is in another language and you want **English** subtitles, swap `openai-stt` for `openai-translate` (same `response_format srt`).
4. **Masked inpaint.** `Image` + `Mask` + `Text` ("replace the sky with aurora") → `gpt-image-2-edit` (or `gpt-image-1-edit` for a single image + the `n` Count param). The prompt must describe the **whole** desired image; the mask marks where edits are allowed and applies to the first image. `gpt-image-2-edit` accepts up to 16 reference images for compositing.

## In the nebula_nodes context

- **Node ids (9):** `gpt-image-1-generate`, `gpt-image-2-generate`, `gpt-image-2-5-generate`, `gpt-image-1-edit`, `gpt-image-2-edit`, `gpt-image-2-5-edit`, `openai-stt`, `openai-translate`, `gpt-4o-chat`. Palette groups: the six image nodes under **image-gen**, the two audio nodes under **audio-gen**, chat under **text-gen**. (`dalle-3-generate` was removed 2026-06-10 — OpenAI shut down dall-e-2/3 on 2026-05-12.)
- **Handler files & routing** (`backend/execution/sync_runner.py` maps ids → handlers):
  - `backend/handlers/openai_image.py` → `handle_openai_image_generate` serves `gpt-image-1-generate`.
  - `backend/handlers/openai_image_edit.py` → `handle_openai_image_edit` serves `gpt-image-1-edit`.
  - `backend/handlers/openai_image_v2.py` → `handle_gpt_image_2_generate` / `handle_gpt_image_2_edit` (SSE streaming, `gpt-image-2-*`) and `handle_gpt_image_25_generate` / `handle_gpt_image_25_edit` (`gpt-image-2-5-*`, same streaming path with `build_25_body`).
  - `backend/handlers/openai_audio.py` → `handle_openai_stt` / `handle_openai_translate`.
  - `backend/handlers/openai_chat.py` → `handle_openai_chat` (`gpt-4o-chat`, SSE token streaming).
- **Ports.** Image gen: in `prompt` (Text) → out `image` (Image). Image edit: in `image`/`images`+`prompt`+`mask` → out `image`.  STT/Translate: in `audio` (Audio) → out `text` (Text). Chat: in `messages` (Text) + `images` (Image, multiple) → out `text` (Text).
- **Chaining rules.**
  - An `Image` output port wires straight into any image-input port (`gpt-image-*-edit` images, or `gpt-4o-chat` `images`).
  - The edit nodes need the upstream image as a **local file** (they read bytes for multipart); a same-graph upstream image node satisfies this. `gpt-4o-chat` additionally accepts http(s)/data-URI strings on `images`.
  - `Text` outputs (chat, STT, translate) chain into any Text-input port — e.g. STT `text` → `gpt-4o-chat` `messages`, or chat `text` → `elevenlabs-tts` `text`.
  - There is no task-id port anywhere in this provider (no async-poll), so no "poll handle" chaining like Meshy/Runway.
- **How outputs render.** Generated images write base64 to the run dir and display in the node's preview surface (`DynamicNode`/`ModelNode`); gpt-image-2 streams partial frames that swap in live as it renders. Chat text streams token-by-token into the node's text surface. STT/Translate text (including SRT/VTT) renders as text.

### Capability boundaries (what the OpenAI API supports but Nebula does NOT expose)

Do not promise these — they aren't wired. (From the audit guide's gap table, `docs/api-guides/openai.md`.)

- **Image variations** (`/v1/images/variations`, dall-e-2) — no node; largely moot since OpenAI retired dall-e-2/3 on 2026-05-12.
- **`background: transparent` on gpt-image-2** — the API doesn't support it on v2. Use GPT Image 2.5 or 2.6 for a native transparent result, or chain a downstream `remove-background` node.
- **`n>1` on the gpt-image-2 / 2.5 nodes** — dropped (OpenAI rejects `n>1` while streaming); only `gpt-image-1-edit` exposes Count (1–10). Run the node again for more images.
- **User-controllable streaming `partial_images` count** — gpt-image-2 streams internally but the count is fixed at 0 (not a param).
- **`input_fidelity` on edits** — not forwarded; gpt-image-2 always processes inputs at high fidelity.
- **Text to speech** (`/v1/audio/speech`) — retired in v0.2.1 ahead of OpenAI's January 6, 2027 shutdown.
- **Transcription `timestamp_granularities` (word/segment)** — `verbose_json` is selectable but per-word/segment timestamps aren't surfaced.
- **Streaming / diarized transcription** (`gpt-4o-transcribe-diarize`) — no streaming STT; the diarize model isn't in the enum.
- **Chat tool / function calling** — no tools port.
- **Strict structured outputs** (`json_schema`) — only `json_object` mode; no schema enforcement.
- **Audio-in/out chat** (`gpt-4o-audio-preview`) — not wired.
- **Realtime API** (gpt-realtime, speech-to-speech) — entire family unsupported.
- **Responses API** (`/v1/responses`) — Nebula uses the older Chat Completions endpoint.
- **Embeddings / Moderations / Batch / Files / Assistants / Sora video** — out of scope (Sora's Videos API + sora-2/sora-2-pro shut down 2026-09-24; Nebula's fal `sora-2` / `sora-2-i2v` nodes were retired and load as `veo-3`).

Coverage: roughly 60% of OpenAI's media-generation surface (images + audio + chat) is exposed; ~30% of the entire OpenAI platform.

## Sources

- Image generation guide — https://developers.openai.com/api/docs/guides/image-generation
- Images API reference (create / edit) — https://platform.openai.com/docs/api-reference/images
- Deprecations — https://developers.openai.com/api/docs/deprecations
- Speech-to-text guide — https://developers.openai.com/api/docs/guides/speech-to-text
- Create transcription reference — https://platform.openai.com/docs/api-reference/audio/createTranscription
- Audio and speech guide — https://platform.openai.com/docs/guides/audio
- Chat Completions reference — https://platform.openai.com/docs/api-reference/chat
- Realtime and audio guide — https://developers.openai.com/api/docs/guides/realtime
- **Nebula audit guide** — `docs/api-guides/openai.md` (node table, param surface, full gap table, sources)
- **GPT Image 2 prompting + FAL-routed nodes** — `.agents/skills/gpt-image-2/SKILL.md`
