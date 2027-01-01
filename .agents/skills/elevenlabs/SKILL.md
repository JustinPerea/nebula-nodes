---
name: elevenlabs
description: ElevenLabs audio API in Nebula — text-to-speech, multi-speaker text-to-dialogue (Eleven v4), sound-effects-from-text, speech-to-speech voice changing, audio isolation (denoise), translated dubbing, and speech-to-text transcription, all as audio-gen nodes. Activate when the user configures any elevenlabs-tts, elevenlabs-dialogue, elevenlabs-sfx, elevenlabs-sts, elevenlabs-isolation, elevenlabs-dubbing, or elevenlabs-stt node, or asks about ElevenLabs in Nebula. Sourced from the official ElevenLabs API reference (elevenlabs.io/docs/api-reference) cross-checked against backend/handlers/elevenlabs.py + backend/data/node_definitions.json, and the Nebula audit guide docs/api-guides/elevenlabs.md, on 2026-06-05; Text to Dialogue added 2026-10-16 from the text-to-dialogue reference and the models page; Eleven v4 for TTS, Scribe v3, Voice Changer v2 and Sound Effects v3 added 2026-12-31 from the models page and changelog.
---

# ElevenLabs Skill

ElevenLabs is the audio studio inside Nebula: turn text into lifelike speech, voice a multi-speaker dialogue, generate sound effects from a description, swap one voice for another, strip background noise out of a recording, dub a clip into another language, and transcribe speech to text — seven drag-and-drop nodes, all in the **audio-gen** category.

## When to use

- User configures an `elevenlabs-tts`, `elevenlabs-dialogue`, `elevenlabs-sfx`, `elevenlabs-sts`, `elevenlabs-isolation`, `elevenlabs-dubbing`, or `elevenlabs-stt` node
- User wants text-to-speech / narration / voiceover, sound effects from a prompt, re-voicing a recording, denoising/isolating speech, translated dubbing, or transcription (speech → text or subtitles)
- User asks which ElevenLabs node to use, what params are valid, how to set a voice, or how to chain audio nodes
- User wants a conversation between several voices: that is `elevenlabs-dialogue`
- User asks for voice design or voice cloning — so you can tell them those are **not** Nebula nodes (see Capability boundaries)
- User configures `elevenlabs-music`, a Krea ElevenLabs copy (`krea-audio-elevenlabs-tts`, `-music`, `-music-v2`, `-music-v2-5`) or Runway's `runway-tts` / `runway-sts` / `runway-dubbing`: these run on ElevenLabs' own API when `ELEVENLABS_API_KEY` is saved (see "ElevenLabs copies on the person's key")

## Universal rules

1. **Auth header + env var.** Every node authenticates with the `xi-api-key: <key>` HTTP header (note: `xi-api-key`, *not* `Authorization: Bearer`). The backend reads the key from the **`ELEVENLABS_API_KEY`** environment variable. If it is missing, the node fails with `ELEVENLABS_API_KEY is required`. Get the key from the ElevenLabs dashboard (Profile → API Keys).
2. **Base URL:** `https://api.elevenlabs.io/v1`. Per-node endpoints: TTS `/text-to-speech/{voice_id}`, dialogue `/text-to-dialogue`, SFX `/sound-generation`, STS `/voice-changer/{voice_id}` on Voice Changer v2 and `/speech-to-speech/{voice_id}` on the two older models, isolation `/audio-isolation`, dubbing `/dubbing` (+ poll + download), STT `/speech-to-text`.
3. **Execution pattern = sync (request/response) for all seven nodes.** From the graph's perspective every node is `executionPattern: "sync"` — you wire it, run it, and it returns one output (an audio file, or text for STT). There is **no** streaming or WebSocket node. Caveat: `elevenlabs-dubbing` is sync *to the graph* but the handler internally does submit → poll the job every 5s (up to ~10 min) → download the result, so a dubbing node can legitimately take minutes before its `audio` output appears. The others return in seconds.
4. **Request encoding differs by node.** TTS, dialogue and SFX send a JSON body (`Content-Type: application/json`). STS, isolation, dubbing, and STT send **`multipart/form-data`** with the source audio file attached (STS/isolation under form field `audio`; dubbing and STT under form field `file`). You don't set this in Nebula — the handler picks the right encoding — but it explains why audio-input nodes need a real file on disk, not a URL string.
5. **Status / error codes.** A non-200 from ElevenLabs surfaces as `ElevenLabs API error <status>: <body>` (or the per-node variant, e.g. `ElevenLabs SFX error …`, `ElevenLabs Dubbing submit error …`). Common cases: `401` bad/missing key, `422` invalid params (bad `voice_id`, out-of-range value, unsupported `output_format`), `429` rate limit / quota, `400` malformed request. Dubbing-specific terminal states: the job can return `status: "failed"` (→ `ElevenLabs Dubbing failed: <error>`) or never finish (→ `ElevenLabs Dubbing timed out` after the poll cap).
6. **Input-URI / input-file rules.** TTS and SFX take **Text** input (a string — wire a Text node or any Text output into the `text` port). STS, isolation, dubbing, and STT take **Audio** input: the upstream `audio` value must be a **local file path that exists on disk** (the handler does `Path(value).read_bytes()` and raises `Audio file not found: <path>` otherwise). Feed them the `audio` output of another audio node (TTS, SFX, isolation) or an audio upload node — not a bare remote URL. STT is the one node that goes the other way: Audio **in** → **Text out** (its `text` output is a string you can wire into text-driven nodes), whereas the rest output Audio.
7. **Key gotchas.**
   - **PCM is saved as `.pcm`.** When you pick a `pcm_*` `output_format` (TTS/SFX/STS), ElevenLabs returns raw PCM samples with **no WAV header**, and the handler saves them with a `.pcm` extension to keep the extension honest. Many players/preview surfaces can't open a headerless `.pcm`. **Prefer an `mp3_*` format** unless the user specifically needs raw PCM for their own pipeline.
   - **Isolation and dubbing always output MP3**, regardless of any format setting — isolation has no params at all, and dubbing's download is hard-coded to MP3.
   - **`voice_id` is free text, not a dropdown.** Nebula cannot list or search voices. Default is Rachel (`21m00Tcm4TlvDq8ikWAM`). To use another voice, paste its ElevenLabs voice ID (from the Voice Library / your Voices page) into the field. An invalid ID fails at request time with a `422`/`404`.
   - **`style` is only sent when > 0** (TTS and STS). Leaving it at the default `0` omits it from `voice_settings`.
   - **`seed` is only sent when set** (TTS and STS). Blank = random each run; set an integer for reproducibility.
   - **New defaults since v0.2.1 (2026-12-31):** TTS `eleven_v4`, voice changing `eleven_voice_changer_v2`, transcription `scribe_v3`, sound effects `eleven_text_to_sound_v3`, music `music_v2_5`. A node saved without a model keeps the one it ran on before, except where ElevenLabs shut that model down (`scribe_v1` moves to `scribe_v3`).

## Pick the right node

One row per real Nebula node. IDs, ports, endpoints, and params all match `node_definitions.json` + `backend/handlers/elevenlabs.py`.

| Nebula node (display name) | Node ID | Endpoint / model | In → Out ports | Key params |
|---|---|---|---|---|
| ElevenLabs TTS | `elevenlabs-tts` | `POST /v1/text-to-speech/{voice_id}` · model from `model_id` enum | `text` (Text) → `audio` (Audio) | `voice_id`, `model_id`, `stability`, `similarity_boost`, `style`, `use_speaker_boost`, `speed`, `output_format`, `seed` |
| ElevenLabs Text to Dialogue | `elevenlabs-dialogue` | `POST /v1/text-to-dialogue` · `eleven_v4` (default) or `eleven_v3` | `script` (Text) → `audio` (Audio) | `model_id`, `stability`, `similarity`, `language_code`, `output_format`, `seed` (speakers are voice names in the script) |
| ElevenLabs Sound Effects | `elevenlabs-sfx` | `POST /v1/sound-generation` · model from `model_id` enum | `text` (Text) → `audio` (Audio) | `model_id`, `duration_seconds`, `prompt_influence`, `loop`, `output_format` |
| ElevenLabs Speech-to-Speech | `elevenlabs-sts` | `POST /v1/voice-changer/{voice_id}` (v2) or `/v1/speech-to-speech/{voice_id}` (older models) · model from `model_id` enum | `audio` (Audio) → `audio` (Audio) | `voice_id`, `model_id`, `stability`, `similarity_boost`, `remove_background_noise`, `seed`, `output_format` |
| ElevenLabs Audio Isolation | `elevenlabs-isolation` | `POST /v1/audio-isolation` · denoise, MP3 out | `audio` (Audio) → `audio` (Isolated Audio) | *(none — no params; output always MP3)* |
| ElevenLabs Dubbing | `elevenlabs-dubbing` | `POST /v1/dubbing` (+ poll `GET /v1/dubbing/{id}` + download `…/audio/{target_lang}`) · MP3 out | `audio` (Audio) → `audio` (Dubbed Audio) | `target_lang` (required), `source_lang`, `num_speakers`, `drop_background_audio`, `disable_voice_cloning` |
| ElevenLabs STT | `elevenlabs-stt` | `POST /v1/speech-to-text` · model from `model_id` (scribe_v3/v2) | `audio` (Audio) → `text` (Text) | `model_id`, `language_code`, `diarize`, `num_speakers`, `tag_audio_events`, `transcript_format` |

## Param reference

Types, ranges, enums, and defaults below are exactly what the node exposes. "(handler)" notes describe behavior in `backend/handlers/elevenlabs.py` the user can't see in the panel.

### `elevenlabs-tts` (Text → Audio)
- **`voice_id`** — string. Default `21m00Tcm4TlvDq8ikWAM` (Rachel). Free-text ElevenLabs voice ID. Goes into the URL path.
- **`model_id`** — enum. Default `eleven_v4`. Options: `eleven_v4` (v4) · `eleven_v4_turbo` (v4 Turbo) · `eleven_v3` (v3) · `eleven_multilingual_v2` (Multilingual v2) · `eleven_turbo_v2_5` (Turbo v2.5, deprecated: use Flash v2.5) · `eleven_flash_v2_5` (Flash v2.5, Fastest) · `eleven_turbo_v2` (Turbo v2, deprecated: use Flash v2) · `eleven_flash_v2` (Flash v2). ElevenLabs lists both Turbo models as deprecated (models page, 2026-10-16); the values stay so saved graphs open, but recommend Flash. Text to Speech takes both v4 models, up to 100,000 characters per request (changelog, read 2026-12-31).
- **`stability`** — float 0–1, step 0.05, default 0.5. Higher = steadier, less expressive.
- **`similarity_boost`** — float 0–1, step 0.05, default 0.75. Adherence to the reference voice timbre.
- **`style`** — float 0–1, step 0.05, default 0. (handler) only added to `voice_settings` when > 0.
- **`use_speaker_boost`** — boolean, default true.
- **`speed`** — float 0.7–1.2, step 0.05, default 1.0. Speaking rate.
- **`output_format`** — enum. Default `mp3_44100_128`. Options: `mp3_44100_128` (MP3 44.1kHz) · `mp3_22050_32` (MP3 22kHz) · `pcm_16000` (PCM 16kHz) · `pcm_24000` (PCM 24kHz) · `pcm_44100` (PCM 44.1kHz). (handler) sent as a `?output_format=` query param; PCM saved as `.pcm`.
- **`seed`** — integer, optional (placeholder "Random"). (handler) only sent when non-empty.

### `elevenlabs-dialogue` (Script → Audio)
- **`script`** port (Text, required): one line per turn, `<voice name>: <text>`, with names from the user's ElevenLabs voice library. The speaker is everything before the first colon, trimmed, so `Dr. Mae O'Neil: Hi` works. Blank lines are skipped. Audio tags like `[whispering]` go inside a line. Example: `Rachel: [cheerfully] Morning!` then `Adam: Is it, though?`
- **Speakers resolve at run time** (handler `resolve_dialogue_voices`): Nebula lists the user's voices once with `GET /v2/voices` (free; paged by `next_page_token` / `has_more`). A name matches a voice with the same name, ignoring case and surrounding spaces. A voice ID also works in place of a name. If a name matches no voice, the run stops before generating and lists close matches with their IDs; if it matches several, it lists each one's name, category and ID. Pass those IDs back to the user, or write the ID in the script. Up to 10 different speakers (the endpoint's limit on unique voices). There are no per-speaker voice fields on the card.
- A restricted key needs Voices read access (`voices_read`) to list voices. Without it, a script of voice IDs still runs, and a script of names stops with that advice.
- **`model_id`** — enum. Default `eleven_v4` (Eleven v4) · `eleven_v3` (Eleven v3). (handler) always sent, because the endpoint's own default is `eleven_v3`.
- **`stability`** — float 0–1, default 0.5. **`similarity`** — float 0–1, default 0.75 (the endpoint's name; not `similarity_boost`). Both go in `settings`.
- **`language_code`** — string, optional. ISO 639-1 (`en`, `es`); ISO 639-3 for `ast`, `yue`, `ceb`, `fil`.
- **`output_format`** — same five options as TTS. **`seed`** — integer 0–4294967295, optional.
- (handler) refused before any call, at no cost: a line with no speaker, an empty turn, more than 10 different speakers, or more than **2,000 characters** in total (the endpoint's limit "for reliable generation"; the models page says 10,000 for v4, but the node holds to 2,000). Tell the user to split a longer script across two nodes.
- No `speed`, `style` or `use_speaker_boost`: the endpoint has none, and Eleven v4 has no Style or Speed controls.

### `elevenlabs-sfx` (Text → Audio)
- **`duration_seconds`** — float 0.5–30, step 0.5, optional (placeholder "Auto"). (handler) omitted when blank → ElevenLabs auto-picks length.
- **`prompt_influence`** — float 0–1, step 0.05, default 0.3. Higher = follow the prompt more literally vs. more creative.
- **`loop`** — boolean, default false. Seamless loop for ambiences/beds. (handler) only sent when true.
- **`output_format`** — enum. Default `mp3_44100_128`. Options: `mp3_44100_128` · `mp3_22050_32` · `pcm_44100` · `pcm_24000`.
- **`model_id`** — enum. Default `eleven_text_to_sound_v3`. Also `eleven_text_to_sound_v2`, which ElevenLabs shuts down March 1, 2027; a saved v2 choice moves to v3 that day.
- *(No `voice_id`.)*

### `elevenlabs-sts` (Audio → Audio)
- **`voice_id`** — string. Default `21m00Tcm4TlvDq8ikWAM` (Rachel). Target voice to re-render the performance in.
- **`model_id`** — enum. Default `eleven_voice_changer_v2`. Options: `eleven_voice_changer_v2` (Voice changer v2; same price as the older two, and it keeps singing) · `eleven_english_sts_v2` (English STS v2) · `eleven_multilingual_sts_v2` (Multilingual STS v2).
- **`stability`** — float 0–1, step 0.05, default 0.5.
- **`similarity_boost`** — float 0–1, step 0.05, default 0.75.
- **`remove_background_noise`** — boolean, default false. (handler) only sent when true.
- **`seed`** — integer, optional (placeholder "Random"). (handler) only sent when non-empty.
- **`output_format`** — enum. Default `mp3_44100_128`. Options: `mp3_44100_128` · `mp3_22050_32` · `pcm_44100` · `pcm_24000`.
- *(handler) `style` and `use_speaker_boost` may be forwarded inside `voice_settings` if present on the node, but the STS node panel does not expose `style`/`use_speaker_boost` controls — treat them as TTS-only knobs.*

### `elevenlabs-isolation` (Audio → Isolated Audio)
- **No params.** Submit audio, get back denoised MP3. Output port labeled "Isolated Audio".

### `elevenlabs-dubbing` (Audio → Dubbed Audio)
- **`target_lang`** — enum, **required**, default `es`. Options: `en` `es` `fr` `de` `it` `pt` `ja` `ko` `zh` `ar` `ru` `hi` `nl` `tr` `pl` `sv`. The download endpoint uses this code, so it must be one the dubbing job produced.
- **`source_lang`** — enum, default `auto` (Auto-detect). Options: `auto` `en` `es` `fr` `de` `ja` `zh`. (handler) only sent when not `auto`.
- **`num_speakers`** — integer 0–10, optional (placeholder "Auto-detect"). (handler) only sent when > 0; 0/blank = auto.
- **`drop_background_audio`** — boolean, default false. (handler) only sent when true. Drops music/ambience, keeps speech.
- **`disable_voice_cloning`** — boolean, default false. Default (off) **preserves the original speaker's voice** in the dub; turn on to use a generic voice instead. (handler) only sent when true.

### `elevenlabs-stt` (Audio → Text)
- **`model_id`** — enum. Default `scribe_v3`. Options: `scribe_v3` (Scribe v3) · `scribe_v2` (Scribe v2). ElevenLabs shut `scribe_v1` down; a saved one moves to `scribe_v3`.
- **`language_code`** — string, optional. Blank = auto-detect the spoken language. Set an ISO language code to force a specific language.
- **`diarize`** — boolean, default false. Labels which speaker said what.
- **`num_speakers`** — integer 1–32, optional. Hint for how many distinct speakers to expect; leave blank to let the model decide.
- **`tag_audio_events`** — boolean, default true. Tags non-speech sounds inline, e.g. `(laughter)`, `(applause)`.
- **`transcript_format`** — enum. Default `text`. Options: `text` (plain transcript) · `srt` · `vtt` (subtitle files). (handler) plain `text` returns the transcript string in the `text` output port; `srt`/`vtt` return the subtitle content instead.
- **(handler gotcha)** requesting `srt` or `vtt` **forces `diarize=true` + `timestamps_granularity=word`** automatically, because the ElevenLabs API returns HTTP 400 ("Requesting additional formats must have diarization and timestamps enabled") otherwise. You don't set this — the handler does — but it means a subtitle export is always diarized + word-timestamped regardless of how you left `diarize`. (Caught via live smoke 2026-06-05.)

## Recipes

**1. Script → narrated voiceover (single node).**
- Add a **Text** node (or any Text output) with the script.
- Wire it into `elevenlabs-tts` `text` port.
- Set `voice_id`; pick `model_id` (`eleven_v4` for quality, `eleven_flash_v2_5` for speed); tune `stability` / `style` / `speed`.
- Run → the `audio` output is the narration MP3.

**2. Narration + matching ambience (branch into two nodes).**
- Branch a Text/prompt into:
  - `elevenlabs-tts` for the spoken line, and
  - `elevenlabs-sfx` with a prompt like "soft rainstorm with distant thunder", `loop` on, `duration_seconds` ~15 for a bed.
- Take both `audio` outputs downstream into a mix/composite step to lay voice over ambience.

**3. Clean up, then re-voice or translate a clip.**
- Start from an audio upload node or an `elevenlabs-tts` `audio` output.
- If the source is noisy, feed it through `elevenlabs-isolation` first (`audio` → "Isolated Audio").
- Then either:
  - **same language, new voice:** into `elevenlabs-sts` — set the target `voice_id`; optionally enable `remove_background_noise` (redundant if you already isolated).
  - **new language, same speaker:** into `elevenlabs-dubbing` — set `target_lang` (e.g. `ja`), leave `source_lang` on `auto`, keep `disable_voice_cloning` **off** so the original voice is preserved.
- Valid chains in one line: `isolation → sts`, `isolation → dubbing`, `tts → sts`, `tts → isolation`, `sfx → (any audio-input node)`, `(any audio node) → stt`.

**4. Transcribe a clip → feed the text downstream.**
- Start from an audio upload node, or the `audio` output of any audio node (TTS, SFX, isolation, dubbing).
- Wire it into `elevenlabs-stt`; leave `transcript_format` on `text` for a plain transcript.
- Wire the node's `text` output into any text-driven node — e.g. a chat/LLM node (`claude-chat`, `gpt-4o-chat`) to summarize/translate, or Combine Text to assemble a script.
- For subtitles instead: set `transcript_format=srt` (or `vtt`) — the `text` output then carries the subtitle content (the handler auto-enables diarization + word timestamps for these formats; see the param note).

## In the nebula_nodes context

- **Node IDs:** `elevenlabs-tts`, `elevenlabs-dialogue`, `elevenlabs-sfx`, `elevenlabs-sts`, `elevenlabs-isolation`, `elevenlabs-dubbing`, `elevenlabs-stt`. All `category: "audio-gen"`, all `apiProvider: "elevenlabs"`, all `envKeyName: "ELEVENLABS_API_KEY"`.
- **Handler file:** `backend/handlers/elevenlabs.py` — one handler per node (`handle_elevenlabs_tts`, `_dialogue`, `_sfx`, `_sts`, `_isolation`, `_dubbing`, `handle_elevenlabs_stt`). Shared `_save_audio` / `_audio_extension` helpers map `output_format` → file extension (mp3→`.mp3`, pcm→`.pcm`, wav→`.wav`, default `.mp3`) for the audio-output nodes; `handle_elevenlabs_stt` does **not** call `_save_audio` — it returns a text string, not a file.
- **Ports:**
  - `elevenlabs-tts`: in `text` (Text, required) → out `audio` (Audio).
  - `elevenlabs-dialogue`: in `script` (Text, required) → out `audio` (Audio).
  - `elevenlabs-sfx`: in `text` (Text, required) → out `audio` (Audio).
  - `elevenlabs-sts`: in `audio` (Audio, required) → out `audio` (Audio).
  - `elevenlabs-isolation`: in `audio` (Audio, required) → out `audio` (Isolated Audio).
  - `elevenlabs-dubbing`: in `audio` (Audio, required) → out `audio` (Dubbed Audio).
  - `elevenlabs-stt`: in `audio` (Audio, required) → out `text` (Text).
- **Chaining rules:** Text-input nodes (tts, sfx) accept any Text output. Audio-input nodes (sts, isolation, dubbing) accept any Audio output, but the upstream value must resolve to a **local file path that exists** — chain them off another ElevenLabs audio node or an audio upload, not a raw URL. Output of one audio node → input of the next is the normal way to build `isolation → sts/dubbing` and `tts → sts` chains.
- **How outputs render:** each node writes its bytes to the run directory (`get_run_dir()`) as `<12-hex>.<ext>` and returns `{"audio": {"type": "Audio", "value": "<path>"}}`. The frontend serves/plays that file as an audio result. `.mp3` plays everywhere; a `.pcm` (raw, headerless) generally won't — another reason to prefer MP3.
- **Dubbing internals (why it's slow):** submit returns a `dubbing_id`; the handler polls `GET /v1/dubbing/{id}` every 5s up to 120 times (~10 min), tolerating up to 5 *consecutive* poll failures, then downloads `GET /v1/dubbing/{id}/audio/{target_lang}` and saves MP3. So a single dubbing node may run for minutes — that's expected, not a hang.

### ElevenLabs copies on the person's key

Router: `backend/execution/maker_routes_elevenlabs.py` (on `maker_routes.dual_route`). Route rule (`services/node_route.py`): `_kreaAuth == "mcp"` keeps a Krea node on the Krea plan; else `ELEVENLABS_API_KEY` runs it on ElevenLabs; else the copy's key (`FAL_KEY`, `KREA_API_TOKEN`, `RUNWAY_API_KEY`).

- `elevenlabs-music` (fal copy): `POST /v1/music`; `sharedParams` `music_length_ms`, `force_instrumental`; direct-only `model_id` (`music_v2_5` default, `music_v2`, and `music_v1`, which shuts down January 31, 2027 and moves to `music_v2_5`). fal never receives `model_id`.
- Krea `-music`, `-music-v2`, `-music-v2-5` -> `music_v1`, `music_v2`, `music_v2_5`. An unset `music_length_ms` is left out (the model picks the length), as on Krea.
- `krea-audio-elevenlabs-tts`: Krea's `voice_id` and `model_id` are ElevenLabs' (Krea's schema says so); prompt -> `text`. No `voice_settings` are sent (`handle_elevenlabs_tts(voice_settings=False)`), so the voice's stored settings apply. A `voice_id` that isn't letters, digits, `_` or `-` is refused before any call (it is a URL path segment; `handlers/elevenlabs.py _voice_id`).
- `runway-tts` / `runway-sts`: Runway's `voiceId` presets are Runway-only (`falParams`). The ElevenLabs route needs the direct-only `voice_id` (`node_route.DIRECT_REQUIRES`); without it the run stays on Runway, and with only the ElevenLabs key it fails naming `RUNWAY_API_KEY` and `voice_id`. Models fixed to Runway's: `eleven_multilingual_v2` / `eleven_multilingual_sts_v2`. STS takes the `audio` port only.
- `runway-dubbing`: `targetLang`/`numSpeakers`/`dropBackgroundAudio`/`disableVoiceCloning` -> `target_lang`/`num_speakers`/`drop_background_audio`/`disable_voice_cloning` on `POST /v1/dubbing` (`handle_elevenlabs_dubbing`).
- Prices: only Music is priced on the ElevenLabs route ($0.15/min from `music_length_ms`, `data/model_pricing.json` `routes.elevenlabs`). TTS/dialogue/STS/dubbing bill per character or input minute and stay unpriced (agent runs must be proposed).

### Capability boundaries — what ElevenLabs offers but Nebula does NOT expose

Never promise these via a node; there is **no node** for any of them (per the audit gap table in `docs/api-guides/elevenlabs.md`):

- **Music extras** — composition plans, streaming, inpainting, stems and video-to-music. Plain prompt-to-music is covered by `elevenlabs-music` (and the Krea music copies) on `POST /v1/music`.
- **Text-to-Dialogue extras** — `elevenlabs-dialogue` covers up to 10 speakers; it has no previous/next text, pronunciation dictionaries, request stitching, audio effects, or the Eleven v4 Turbo WebSocket.
- **Voice Design** (`/v1/text-to-voice/design|create|remix`) — invent a brand-new voice from a description. No node.
- **Voice Cloning** (`/v1/voices/add` IVC, `/add/professional` PVC) — clone a voice from samples. No node.
- **Voice management / library** (`GET /v1/voices`, `/shared`, `/similar`) — the TTS and voice-changer nodes take a `voice_id` string, and Nebula has **no voice picker or library browser in-app**; the user supplies the ID. The one exception: `elevenlabs-dialogue` looks speaker names up in the person's own voices via `GET /v2/voices` (free) at run time, and a label of exactly 20 letters and digits is used as a voice ID.
- **Models list** (`GET /v1/models`) — model choices are hard-coded enums, not fetched live.
- **Dubbing extras** — the node submits/polls/downloads only. It does **not** expose transcripts, per-segment editing, speaker-by-speaker rendering, or watch/CSV-script dubbing.
- **Forced Alignment, Pronunciation Dictionaries, History, Conversational AI/Agents, Studio/Projects, Audio Native, and all streaming/WebSocket variants** — none are nodes.
- **TTS output is MP3 or raw PCM only** — no WAV/OGG/Opus container choice from the node; raw PCM lands as `.pcm`.

Seven ElevenLabs nodes are wired into Nebula, plus the music copies. If the user wants anything in the list above, the honest answer is "not a Nebula node — you'd call the ElevenLabs API directly."

## Sources

- ElevenLabs API introduction: https://elevenlabs.io/docs/api-reference/introduction
- ElevenLabs docs index (capability map): https://elevenlabs.io/docs/llms.txt
- ElevenLabs OpenAPI spec (authoritative endpoint list): https://api.elevenlabs.io/openapi.json
- Speech-to-Text reference (now wired as the `elevenlabs-stt` node): https://elevenlabs.io/docs/api-reference/speech-to-text/convert
- Text to Dialogue reference (`elevenlabs-dialogue`, read 2026-10-16): https://elevenlabs.io/docs/api-reference/text-to-dialogue/convert
- List voices, `GET /v2/voices` (speaker-name lookup, read 2026-10-16): https://elevenlabs.io/docs/api-reference/voices/search
- Models page (Eleven v4, deprecated models, read 2026-10-16): https://elevenlabs.io/docs/overview/models
- Nebula audit guide (node table, params, gap table, cited sources): `docs/api-guides/elevenlabs.md`
- Ground truth in-repo: `backend/data/node_definitions.json` (node defs) · `backend/handlers/elevenlabs.py` (request building, sync/poll, param mapping, gotchas)
