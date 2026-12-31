# ElevenLabs in Nebula Nodes

> ElevenLabs is your audio studio inside Nebula: turn text into lifelike speech, generate sound effects from a description, swap one voice for another, strip background noise out of a recording, and dub a clip into another language — all as drag-and-drop nodes on the canvas.

## What you can make

**Speech (voice)**
- Lifelike text-to-speech narration in 70+ languages, with control over a specific voice, stability, style, and speaking speed.
- Multi-speaker dialogue in one call: write a script with the names of up to 10 of your ElevenLabs voices (`Rachel: Hello.`) and get one audio file back (Eleven v4 by default).
- Voice changer: keep the words and delivery of an existing recording but render it in a different ElevenLabs voice.
- Translated dubbing: take a clip in one language and produce a spoken version in another (Spanish, French, Japanese, and more), with the original speaker's voice preserved by default.
- Transcription: turn a spoken clip into text (or SRT/VTT subtitles), with optional speaker labels.

**Sound design**
- Sound effects generated from a text prompt ("thunderclap with distant rain", "retro arcade coin pickup"), with optional seamless looping for ambience.

**Audio cleanup**
- Audio isolation: pull clean speech out of a noisy recording, removing hiss, room tone, and background clutter.

## Nodes available in Nebula (7)

All seven live in the **audio-gen** category. Names, IDs, and params below match `backend/data/node_definitions.json` exactly.

| Node (as shown in app) | Node ID | Type | Key inputs | Notable params | Use it for |
|---|---|---|---|---|---|
| ElevenLabs TTS | `elevenlabs-tts` | audio-gen | `text` (Text) → `audio` (Audio) | `voice_id` (default Rachel `21m00Tcm4TlvDq8ikWAM`), `model_id` (v4 default / v4 Turbo / v3 / Multilingual v2 / Turbo v2.5 / Flash v2.5 / Turbo v2 / Flash v2; ElevenLabs lists both Turbo v2 models as deprecated, and the menu says so), `stability`, `similarity_boost`, `style`, `use_speaker_boost`, `speed` (0.7–1.2), `output_format`, `seed` | Narration, character voices, voiceover from a script |
| ElevenLabs Text to Dialogue | `elevenlabs-dialogue` | audio-gen | `script` (Text) → `audio` (Audio) | `model_id` (Eleven v4 default / Eleven v3), `stability`, `similarity`, `language_code`, `output_format`, `seed`. Speakers are voice names written in the script | A conversation between up to 10 voices in one file |
| ElevenLabs Sound Effects | `elevenlabs-sfx` | audio-gen | `text` (Text) → `audio` (Audio) | `model_id` (Sound effects v3 default / v2, which shuts down March 1, 2027), `duration_seconds` (0.5–30, Auto if blank), `prompt_influence` (default 0.3), `loop` (seamless loop), `output_format` | Foley, ambiences, UI/game sounds, stingers from a text prompt |
| ElevenLabs Speech-to-Speech | `elevenlabs-sts` | audio-gen | `audio` (Audio) → `audio` (Audio) | `voice_id`, `model_id` (Voice Changer v2 default / English STS v2 / Multilingual STS v2), `stability`, `similarity_boost`, `remove_background_noise`, `seed`, `output_format` | Re-voice a recording in a different ElevenLabs voice while keeping the performance |
| ElevenLabs Audio Isolation | `elevenlabs-isolation` | audio-gen | `audio` (Audio) → `audio` (Isolated Audio) | *(none — output is always MP3)* | Clean up a noisy clip; extract clear speech from background noise |
| ElevenLabs Dubbing | `elevenlabs-dubbing` | audio-gen | `audio` (Audio) → `audio` (Dubbed Audio) | `target_lang` (required, e.g. `es`), `source_lang` (Auto-detect default), `num_speakers` (Auto if 0/blank), `drop_background_audio`, `disable_voice_cloning` | Translate a spoken clip into another language, keeping the speaker's voice |
| ElevenLabs STT | `elevenlabs-stt` | audio-gen | `audio` (Audio) → `text` (Text) | `model_id` (Scribe v3 default / v2), `language_code`, `diarize`, `num_speakers`, `tag_audio_events`, `transcript_format` (text/srt/vtt) | Transcribe speech to text or subtitles |

Notes that match the handler (`backend/handlers/elevenlabs.py`):
- `style` is only sent to the API when it is greater than 0.
- `seed` (TTS and STS) is only sent when you set it; leave it blank for random.
- For TTS, `output_format` includes MP3 (44.1kHz / 22kHz) and raw PCM (16/24/44.1kHz). Raw PCM is saved as a `.pcm` file (it has no WAV header), so prefer an MP3 format unless you specifically need PCM.
- Audio Isolation and Dubbing always return MP3, regardless of any format setting.
- Text to Dialogue always sends `model_id` (the endpoint's own default is `eleven_v3`) and sends `settings` with only `stability` and `similarity`. The endpoint has no speed, style or speaker-boost field.

## How to use it in Nebula

**Where the nodes appear.** Open the node palette (the add-node menu on the canvas) and look under the **audio-gen** category. The seven ElevenLabs nodes are listed by their display names ("ElevenLabs TTS", "ElevenLabs Sound Effects", etc.). Drag one onto the canvas, wire an input into its input port, and set params in the node's panel.

**API-key setup.** Get a key from your ElevenLabs account dashboard (Profile → API Keys). Open Nebula **Settings** → **Providers**, choose **Add key** on the **ElevenLabs** row (`ELEVENLABS_API_KEY`), paste it and choose **Save key**. Saving checks the key without generating anything. Nebula stores it under `apiKeys.ELEVENLABS_API_KEY` in the project-root `settings.json`; no restart is required. Every ElevenLabs node uses this same key; if it is missing, the node fails with "ELEVENLABS_API_KEY is required."

**Picking a voice.** The `voice_id` param defaults to Rachel (`21m00Tcm4TlvDq8ikWAM`). To use a different voice, paste its voice ID into the `voice_id` field. You find voice IDs in the ElevenLabs Voice Library / your Voices page on the ElevenLabs site — Nebula does not browse or list voices for you, so keep the IDs you want handy. A voice ID is letters and digits only (ElevenLabs' IDs look like `JBFqnCBsd6RMkjVDRZzb`); anything else (a `/`, `?`, `.`, `%`, `-` or space) is refused before any call, because the ID is part of the request URL, and the accepted ID is still URL-escaped. `output_format` is checked the same way (`codec_sample_rate[_bitrate]`, e.g. `mp3_44100_128`). Speech-to-speech reads at most 250 MB of audio (Nebula's own bound; ElevenLabs gives a 5-minute limit, not a byte limit), and dubbing streams its file from disk up to ElevenLabs' 3 GB API limit. The same check covers the Krea and Runway copies on your ElevenLabs key.

### Example pipelines

**1. Script → narrated voiceover (single node).**
- Add a **Text** node (or any node that outputs Text) with your script.
- Wire it into `elevenlabs-tts` (`text` port).
- Set `voice_id`, pick `model_id` (use *Multilingual v2* for quality, *Flash v2.5* for speed), and adjust `stability` / `style` to taste.
- Run. The `audio` output is your narration MP3.

**2. Narration + matching ambience → layered audio.**
- Branch your Text/prompt into two nodes:
  - `elevenlabs-tts` for the spoken line.
  - `elevenlabs-sfx` with a prompt like "soft rainstorm with distant thunder", `loop` on, `duration_seconds` ~15 for a bed.
- Take both `audio` outputs downstream (e.g. into your mixing/compositing step) to lay the voice over the ambience.

**3. Re-voice and translate a clip → localized voiceover.**
- Start from any node that produces an `audio` clip (an upload node, or the output of `elevenlabs-tts`).
- Option A (same language, new voice): feed it into `elevenlabs-sts`, set the target `voice_id`, enable `remove_background_noise` if the source is noisy.
- Option B (new language, same speaker): feed it into `elevenlabs-dubbing`, set `target_lang` (e.g. `ja` for Japanese), leave `source_lang` on Auto-detect, and keep `disable_voice_cloning` off so the original speaker's voice is preserved.
- For a noisy source, chain `elevenlabs-isolation` first (audio → isolated audio) and feed the clean result into dubbing or STS.

## Text to Dialogue and Eleven v4 (2026-10-16)

Eleven v4 (`eleven_v4`) started on the Text to Dialogue API, which has its own node, **ElevenLabs Text to Dialogue** (`elevenlabs-dialogue`, `POST /v1/text-to-dialogue`); Eleven v3 is the other choice there. ElevenLabs' changelog has since added `eleven_v4` and `eleven_v4_turbo` to Text to Speech with a 100,000-character limit, so the TTS node offers both and new nodes start on v4 (read 2026-12-31).

**Writing the script.** Wire a Text node into the `script` port. Write one line per turn as `<speaker>: <text>`, where the speaker is the name of one of your ElevenLabs voices. The speaker is everything before the first colon, trimmed, so names with spaces or punctuation work (`Dr. Mae O'Neil: Hi`). Blank lines are skipped. Audio tags such as `[whispering]` or `[laughing]` go inside the line ([Eleven v4 page](https://elevenlabs.io/docs/overview/capabilities/text-to-speech/eleven-v4)).

```
Rachel: [cheerfully] Morning! Did you sleep at all?
Adam: Not really. The neighbours had a party.
Rachel: [laughing] Of course they did.
```

**How names become voices (2026-10-16).** At run time Nebula lists your voices once with `GET /v2/voices` ([reference](https://elevenlabs.io/docs/api-reference/voices/search)). That call is free. It pages with `page_size=100` and follows `next_page_token` while `has_more` is true, which is what the reference recommends "for reliable pagination". Then, for each speaker:

- **One voice with that name** (case and surrounding spaces ignored): its `voice_id` is used.
- **No voice with that name:** if the label is exactly the `voice_id` of one of your voices, that ID is used. Otherwise the run stops before generating. The error names the speaker, lists close matches with their IDs (ElevenLabs' own `search`, which looks in name, description, labels and category, then near spellings), and says you can write a voice ID in place of the name.
- **Several voices with that name:** the run stops and lists each one's name, category and ID. Write the ID of the one you want.

All speakers are checked before the paid dialogue call, and every problem is reported at once. If any speaker doesn't resolve, nothing is generated.

**API key permission.** A restricted ElevenLabs key needs Voices read access (`voices_read`, a `PermissionType` in ElevenLabs' [OpenAPI spec](https://api.elevenlabs.io/openapi.json)) to list voices. Without it the listing returns 403 (`authorization_error`, "The authenticated user doesn't have the required permissions for this action", [errors page](https://elevenlabs.io/docs/eleven-api/resources/errors)). Then a script written with voice IDs still runs, and a script with names stops with a message to give the key that access or to write voice IDs instead. The docs don't say which permission each endpoint needs; `voices_read` is the permission named for voices.

**Checked before any call** (no cost): a line with no speaker, an empty turn, an empty script, more than **10 different speakers** ("The maximum number of unique voice IDs is 10", endpoint reference), and a script over **2,000 characters** in total. The endpoint reference says "For reliable generation, keep the total character count across all `inputs[].text` values at or below 2,000 characters per request. Longer requests can terminate early in streaming responses or return a validation error." The models page gives Eleven v4 a 10,000-character limit, but for this endpoint the node holds to 2,000. Split a longer script across two nodes.

**Settings.** `stability` (default 0.5) and `similarity` (default 0.75; the endpoint's name, not `similarity_boost`) go in `settings`. "Style and Speed sliders are not available in Eleven v4" (Eleven v4 page), and the endpoint has no speaker-boost field, so the node has none of them. `language_code` is optional (ISO 639-1, e.g. `en`; ISO 639-3 for `ast`, `yue`, `ceb`, `fil`). `seed` is 0 to 4294967295. `output_format` has the same five choices as the TTS node; the endpoint documents 192 kbps MP3 as Creator tier and 44.1 kHz PCM/WAV as Pro tier.

**Not in the node.** `previous_text` / `next_text`, pronunciation dictionaries, request stitching, `audio_effects` and the Eleven v4 Turbo WebSocket. Text to Dialogue bills per character, and Nebula's price table can't price by text length, so the node has no price estimate (the same as `elevenlabs-tts`); agent runs of it must be proposed.

## ElevenLabs copies on your ElevenLabs key (2026-10-14)

Nebula also has fal, Krea and Runway copies of ElevenLabs models. With an ElevenLabs key saved, each one runs on ElevenLabs' own API, billed by ElevenLabs, instead of on the copy:

| Node | Copy (fallback) | On ElevenLabs |
|---|---|---|
| `elevenlabs-music` (ElevenLabs Music) | fal (`FAL_KEY`) | `POST /v1/music`; a direct-only `model_id` picks `music_v2_5` (default), `music_v2` or `music_v1` (ElevenLabs shuts it down January 31, 2027; saved nodes then move to `music_v2_5`) |
| `krea-audio-elevenlabs-music`, `-music-v2`, `-music-v2-5` | Krea (`KREA_API_TOKEN`) | `POST /v1/music` with `music_v1` / `music_v2` / `music_v2_5` |
| `krea-audio-elevenlabs-tts` | Krea | `POST /v1/text-to-speech/{voice_id}` with the node's `voice_id` (Krea's default Bella, `hpp4J3VqNfWAUOO0d1Us`) and `model_id`; no voice settings are sent, so the voice's stored settings apply |
| `runway-tts` | Runway (`RUNWAY_API_KEY`) | `POST /v1/text-to-speech/{voice_id}`, `eleven_multilingual_v2`, **only when the recipe sets an ElevenLabs `voice_id`** |
| `runway-sts` | Runway | `POST /v1/speech-to-speech/{voice_id}`, `eleven_multilingual_sts_v2`, **only with an ElevenLabs `voice_id`**; audio input only (a run with only the video input wired stays on Runway, `directRoute.rejectsWhen`) |
| `runway-dubbing` | Runway | `POST /v1/dubbing` (the API reference files it under Legacy) with the same four settings, renamed |

Which route runs: a Krea node set to the Krea plan stays on the plan; otherwise the ElevenLabs key wins; otherwise the copy's key. Runway's voices are Runway presets (Maya, Arjun, ...) and nothing maps them to ElevenLabs voice ids, so a Runway TTS or speech-to-speech recipe with only a preset (or a blank, whitespace-only voice ID) stays on Runway. Once the ElevenLabs key is saved the Inspector shows an "ElevenLabs voice ID" field; set it to move the recipe to ElevenLabs. Readiness says which route runs and why.

Prices (checked 2026-10-14 on https://elevenlabs.io/pricing/api): Music is "$0.15 Price per minute", priced from `music_length_ms` (30 s = $0.075); a Krea music recipe with no length lets the model choose, so its estimate is the 3-600 s range ($0.0075-$1.50). TTS ($0.08 per 1K characters on Multilingual v2 / v3 / v4), Voice Changer ($0.12 per minute of input) and Dubbing ($0.33 per minute with watermark, $0.50 without, on Dubbing v1) bill by text length or input duration, which the node's settings don't give, so those routes are unpriced and agent runs of them must be proposed.

## API coverage — what Nebula uses vs. what ElevenLabs offers

| Capability / Endpoint | In the API | In Nebula | Notes |
|---|---|---|---|
| Text-to-Speech — `POST /v1/text-to-speech/{voice_id}` | Yes | **full** | `elevenlabs-tts`. Core params wired (voice, model, voice_settings, speed, seed, output_format). |
| Sound Effects — `POST /v1/sound-generation` | Yes | **full** | `elevenlabs-sfx`. text, duration, prompt_influence, loop, output_format. (Docs also expose this as `/v1/text-to-sound-effects`.) |
| Speech-to-Speech (Voice Changer) — `POST /v1/speech-to-speech/{voice_id}` | Yes | **full** | `elevenlabs-sts`. voice_settings, remove_background_noise, seed forwarded. |
| Audio Isolation — `POST /v1/audio-isolation` | Yes | **full** | `elevenlabs-isolation`. Single-purpose; output always MP3. |
| Dubbing — `POST /v1/dubbing` (+ poll + download) | Yes | **partial** | `elevenlabs-dubbing` submits, polls, and downloads dubbed audio. Does not expose transcripts, per-segment editing, speaker rendering, or watch/CSV-script dubbing. |
| Speech-to-Text — `POST /v1/speech-to-text` | Yes | **full** | `elevenlabs-stt`. Transcription with optional diarization; plain text or SRT/VTT subtitles (subtitle formats auto-enable diarization + timestamps, per the API). |
| Music generation — `POST /v1/music` (+ stream, composition plans, video-to-music, stems) | Yes | **partial** | `elevenlabs-music` and the three Krea music copies run `POST /v1/music` (prompt, `music_length_ms`, `force_instrumental`, `model_id`) on your ElevenLabs key. Composition plans, streaming, inpainting, stems and video-to-music have no node. |
| Text-to-Dialogue — `POST /v1/text-to-dialogue` | Yes | **partial** | `elevenlabs-dialogue` (2026-10-16): up to 10 speakers named by voice name or ID, Eleven v4 / v3, stability, similarity, language_code, seed, output_format. No previous/next text, pronunciation dictionaries, request stitching, audio effects or the WebSocket variant. |
| Voice Design — `POST /v1/text-to-voice/design` `/create` `/remix` | Yes | **none** | Generate a brand-new voice from a text description. No node. |
| Voice Cloning — `POST /v1/voices/add` (IVC), `/add/professional` (PVC) | Yes | **none** | Clone a voice from samples. No node. |
| Voices management & library — `GET /v1/voices`, `/v1/voices/shared`, `/similar` | Yes | **none** | The TTS and voice-changer nodes take a `voice_id` string; there's no voice picker or library browser in-app. Exception: `elevenlabs-dialogue` looks speaker names up in the person's own voices via `GET /v2/voices` (free) at run time, and uses a label of exactly 20 letters and digits as a voice ID. |
| Models list — `GET /v1/models` | Yes | **none** | Model choices are hard-coded enums in the node, not fetched live. |
| Forced Alignment — `POST /v1/forced-alignment` | Yes | **none** | Word-level text↔audio timestamp alignment. No node. |
| Conversational AI / Agents — `/v1/convai/*` | Yes | **none** | Full agent platform (agents, conversations, tools, telephony). Out of scope for a node canvas. |
| Realtime voice — Eleven Realtime v1 Mini / Max (`eleven_realtime_v1_mini`, `eleven_realtime_v1_max`) | Yes | **none** | Checked 2026-10-20 on elevenlabs.io/realtime, the realtime-models and OpenAI-compatibility docs and elevenlabs.io/pricing/api. Low-latency voice conversation; time to first audio 620 ms (Mini) and 570 ms (Max), by ElevenLabs. Marketed as speech to speech, but the docs say "Realtime models use a cascaded architecture" (not fused). Two ways in: ElevenAgents (hosted agents, where a Realtime agent keeps its tools and knowledge base) or the Realtime API, which is OpenAI Realtime-compatible at `wss://api.elevenlabs.io/v1/convai/realtime`. That API is WebSocket only ("WebRTC? Not at launch"), carries PCM16 at 24 kHz, and lets the browser connect with a short-lived client secret the backend mints. The LLM inside is ElevenLabs-managed (no custom LLM). Rolling out gradually per workspace. $0.08 per minute of connected audio plus tokens (Mini $0.20 / $6 per 1M input / output, Max $1.80 / $9), $0.16 per minute above the concurrency limit. A candidate for voice support in Nebula (Justin, 2026-10-20). |
| Studio / Projects — `/v1/studio`, `/v1/projects` | Yes | **none** | Long-form project authoring (chapters, snapshots). No node. |
| Pronunciation Dictionaries — `/v1/pronunciation-dictionaries` | Yes | **none** | Custom pronunciation rules. Not surfaced (TTS node has no dictionary hookup). |
| Audio Native — embeddable web player | Yes | **none** | Website embed product; not a media-generation node. |
| History — `GET /v1/history` | Yes | **none** | Past-generation retrieval/download. Nebula manages its own run outputs instead. |
| Streaming / WebSocket variants (TTS stream, multi-context, realtime STT) | Yes | **none** | All Nebula nodes are request/response; no low-latency streaming. |

Coverage: 8 of the 20 major capability families in the table have a node (TTS, sound effects, speech-to-speech, isolation, dubbing, speech-to-text, music and text-to-dialogue), some of them partly.

Notable unused capabilities: music extras (composition plans, stems), **Voice Design** (create a new voice from a description), and **Voice cloning** (IVC/PVC).

## Agent skill coverage

**A complete skill exists** at `.claude/skills/elevenlabs/SKILL.md` (new 2026-06-04, updated 2026-06-05 for STT). It covers all **7** wired ElevenLabs audio nodes — including `elevenlabs-stt` and, since 2026-10-16, `elevenlabs-dialogue` — giving an agent the node IDs and ports, per-node param schemas, voice handling, wiring/chaining rules, auth/failure modes, and capability boundaries.

What it covers:
- **Node inventory & IDs** — the seven node IDs (`elevenlabs-tts`, `elevenlabs-dialogue`, `elevenlabs-sfx`, `elevenlabs-sts`, `elevenlabs-isolation`, `elevenlabs-dubbing`, `elevenlabs-stt`), their input/output ports (`text`/`audio` in, `audio` or `text` out), and that all are `audio-gen`.
- **Param schemas & valid values** — per-node param keys with types, ranges, and enums (TTS/STS model lineups, dubbing `target_lang`/`source_lang` codes, STT `transcript_format`, output_format options).
- **Voice handling** — that `voice_id` is a free-text ElevenLabs ID (default Rachel `21m00Tcm4TlvDq8ikWAM`), where to obtain IDs, and that Nebula can't enumerate voices.
- **Wiring rules & encoding** — which nodes take Text vs. Audio, valid chains (isolation → STS/dubbing; TTS → STS), JSON-vs-multipart encoding, and the dubbing submit→poll internals.
- **Auth & failure modes** — `ELEVENLABS_API_KEY` / the `xi-api-key` header, and common errors (missing key/input, the PCM-saved-as-`.pcm` gotcha, dubbing timeout).
- **Capability boundaries** — that voice design, cloning and the music extras are NOT nodes, so an agent doesn't promise them.

## Sources

- ElevenLabs API introduction: https://elevenlabs.io/docs/api-reference/introduction
- ElevenLabs docs index (machine-readable capability map): https://elevenlabs.io/docs/llms.txt
- ElevenLabs OpenAPI specification (authoritative endpoint list): https://api.elevenlabs.io/openapi.json
- Speech-to-Text reference: https://elevenlabs.io/docs/api-reference/speech-to-text/convert
- Text to Dialogue reference (read 2026-10-16): https://elevenlabs.io/docs/api-reference/text-to-dialogue/convert
- List voices, `GET /v2/voices` (read 2026-10-16): https://elevenlabs.io/docs/api-reference/voices/search
- Error types (read 2026-10-16): https://elevenlabs.io/docs/eleven-api/resources/errors
- Models page, Eleven v4 and deprecated models (read 2026-10-16): https://elevenlabs.io/docs/overview/models
- Eleven v4 page (read 2026-10-16): https://elevenlabs.io/docs/overview/capabilities/text-to-speech/eleven-v4
- Existing Nebula developer audit (verified against `openapi.json` + official Python SDK, 2026-05-16/17/19): `docs/model-providers/elevenlabs/elevenlabs.md`
