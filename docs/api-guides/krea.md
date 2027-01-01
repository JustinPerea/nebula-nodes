# Krea in Nebula Nodes

You can also [sign in to Krea through MCP](../KREA-MCP.md) in Settings.
Gateway models save a choice between **Krea account · workspace compute** and
**API key · API balance**. Old graphs and the legacy style tools keep their API
keys. Connecting or checking the account never generates media.

Estimates use the [API balance prices](https://www.krea.ai/app/api/pricing).
Workspace compute uses a separate balance. An unpriced run can still cost
money. You may see a range when one connection can supply several images.

Krea offers **51 image, 56 video, 10 audio, 16 enhancement and 14 3D routes** in Nebula. The [public catalog](https://api.krea.ai/openapi.json) was checked on December 31, 2026. Choose a model to see its inputs and settings. On nodes that offer several providers, choose Krea to use your Krea connection.

Saved [Seedance 2.0](https://www.krea.ai/docs/api-reference/video/seedance-20.md), Fast, Mini and [2.5](https://www.krea.ai/docs/api-reference/video/seedance-25.md) clips keep their duration. If it includes a fraction, choose a whole number of seconds before running the clip. Nebula leaves the original value in place until you change it.

For a transcript, connect an audio or video file to **Scribe v2** or **Scribe v3**. Use **Transcript** for the full text or **Words and timing** for the individual words and audio events. For separate PNG layers, open **Nano Banana 3 Layers** or **Ideogram 4.6 Layerize** and connect an image. Use **All images** on Nano Banana or **Layers** on Ideogram for the stack from back to front. Ideogram also returns the positions in **Layer details**.

Choose a specific Krea model in the model picker. Canvas supports the full catalog and its advanced inputs. Create exposes models that work with its prompt, image attachments, and simple controls; use Canvas for Runway's tagged references, H3 camera trajectories, and FLUX Video Edit [fast]'s source video. Krea is the provider used for that run, even when the underlying model comes from another company. Nebula does not switch to another provider or use another provider's key automatically, except on the copies that run on the model maker's own key when you've saved it (the maker routes in the `krea` agent skill).

**Krea 3 and FLUX 3 video (2026-10-15).** These models are one node each with a provider switcher on the card, and Krea is one of the providers you can pick ([provider routes](../PROVIDER-ROUTES.md)):

- **Krea 3** (`krea-3`): Krea first, then fal. Krea 3's API is open to every workspace with an API token (checked 2026-11-22), with `1K`, `2K` and `4K` resolution.
- **FLUX 3 Video**, **FLUX Video Edit [fast]**, **FLUX Video Upscale** (`flux-3-video`, `flux-video-edit`, `flux-video-upscale`): Black Forest Labs first, then fal, Replicate, OpenRouter and Krea. A saved graph with Krea's old FLUX nodes opens with these nodes set to Krea and the same API-token or plan choice, so nothing bills differently. The Krea plan is used on them only when you pick **Krea · plan** in the switcher.

## Set up an API token

1. Enable API access on your Krea workspace and create a token at [Krea API tokens](https://www.krea.ai/settings/api-tokens). Workspace owners and admins can create tokens.
2. In Nebula **Settings** → **Providers**, choose **Add key** on the **Krea · API key** row, paste the token and choose **Save key**. The documented key is `KREA_API_TOKEN`; the backend also accepts the older `KREA_API_KEY` name.
3. Check your workspace's [API balance](https://www.krea.ai/app/api). Direct API calls use a separate USD balance from the compute units used by the Krea web app. A configured token alone does not establish that generation is funded or permitted.

No restart is required after saving settings. API-token recipes call `https://api.krea.ai` with bearer-token authentication. A depleted API balance returns HTTP 402; Nebula surfaces the provider error. See [Krea's authentication and billing reference](https://www.krea.ai/docs/developers/api-keys-and-billing).

## Choose and connect a model

The new nodes have stable IDs derived from the API route. For example:

| Model | Node ID | Typical input |
|---|---|---|
| Nano Banana 2 | `krea-image-google-nano-banana-2` | `prompt`; optional `image_urls` |
| GPT Image 2 (Krea labels it ChatGPT 2) | `krea-image-openai-gpt-image-2` | `prompt`; optional `image_urls` |
| Krea 2 Turbo | `krea-image-krea-krea-2-medium-turbo` | `prompt`; optional image/style inputs |
| Kling 3.0 | `krea-video-kling-kling-3-0` | `prompt`; optional `start_image` and `end_image` |
| Veo 3.1 | `krea-video-google-veo-3-1` | `prompt`; optional image inputs |
| Seedance 2.0 | `krea-video-bytedance-seedance-2` | `prompt`; optional image/video/audio references |
| ElevenLabs Music v2.5 | `krea-audio-elevenlabs-music-v2-5` | `prompt` or `composition_plan` on Krea, optional `music_length_ms`, `force_instrumental` |
| ElevenLabs TTS | `krea-audio-elevenlabs-tts` | `prompt` (the text to speak); optional `voice_id`, `model_id` |

Connect a text source to `prompt` or enter the prompt in the node's control. Supply supported media through connections or media URL fields, set the model's normal controls, then explicitly run the node. Required request fields can be filled by either connections or controls and are checked before submission. Reference inputs, aspect ratios, resolution, duration, audio, and other options differ by model; a control on one Krea node is not a promise that another model supports it.

Create attachments feed the model's first image input. Use Canvas to assign separate start/end frames or different reference roles.

**Nano Banana on your Google key.** The four Google Nano Banana copies (`krea-image-google-nano-banana-2`, `-pro`, `-flash-lite` and `krea-image-google-nano-banana`) also run on Google's Gemini API when a Google API key (`GOOGLE_API_KEY`) is saved. Which one runs: a node set to your Krea plan stays on the plan; otherwise your Google key wins and Google bills the run; with no Google key, your Krea API key runs it. The readiness line says which ("Runs on Google's own API with your Google key" or "Runs on Krea with your Krea API key"), the run estimate uses that route's price, and the Inspector hides Krea's `width`/`height` on the Google route, where they don't apply. A recipe that sets `width` or `height` stays on Krea, since Google can't render an exact size; clear them to run on Google. `krea-image-google-nano-banana` (Gemini 2.5 Flash Image) runs on Krea again from 2027-03-15, Google's listed shutdown date. On Google the node fills `image`, `images` and `artifacts`, with no Krea `job`.

**Nano Banana 2.1, Veo 3.1 and Gemini Omni Flash 1.1 on your Google keys** (2026-10-14). Same rule as above. `krea-image-google-nano-banana-2-1` and `krea-video-google-gemini-omni-flash-1-1` use your Google API key. The Veo 3.1 copies (`krea-video-google-veo-3-1`, `-fast`, `-lite`) use a Google Vertex AI key (`GOOGLE_VERTEX_CREDENTIALS`) only, since Google's Gemini API Veo previews end on 2026-10-22. Veo 3.1 Fast set to 4K stays on Krea, since Vertex renders Fast at up to 1080p; the readiness line says so. Vertex refuses some reference-image combinations that Krea may accept: references need an 8-second duration, can't be used at 4K, and can't be combined with start/end frames. Nebula stops those runs before any request; use the Krea plan or remove the Vertex key to run them on Krea. On Omni, a start image together with references is refused for the same reason. Veo and Omni on Google fill `video`, `videos` and `artifacts`, with no Krea `job`. The older Veo 2, Veo 3 and Veo 3 Fast copies and Gemini Omni Flash 1.0 have no Google route (Google retired them or retires them on 2026-10-22).

**GPT Image on your OpenAI key.** The three OpenAI copies (`krea-image-openai-gpt-image-2`, `krea-image-openai-gpt-image-2-5-flare` and `-2-5-sunburst`) also run on OpenAI's Images API when an OpenAI API key (`OPENAI_API_KEY`) is saved, with the same precedence: Krea plan, else your OpenAI key, else your Krea API key. Krea's aspect ratio and resolution become an exact-ratio OpenAI size (16:9 at 1K is 1280x720; 4K is OpenAI's largest, which it calls experimental). A GPT Image 2 recipe that sets Krea's `width` or `height` stays on Krea, since OpenAI only takes sizes within its own rules. Reference images go to OpenAI's edits endpoint and must be public https URLs or Nebula outputs. The OpenAI route has no list price in Nebula yet (OpenAI publishes per-image prices for GPT Image 2 at three sizes only, and none for 2.5).

**Grok Imagine on your xAI key.** `krea-image-xai-grok-imagine-2`, `krea-image-xai-grok-imagine-2-edit`, `krea-video-xai-grok-video` and `krea-video-xai-grok-video-1-5` also run on xAI's own API when an xAI API key (`XAI_API_KEY`) is saved, with the same precedence (Krea plan, else your xAI key, else your Krea API key). Grok 2.0's `style_images` and both Grok video copies' `start_video` are Krea-only: a recipe that sets or wires them stays on Krea. So does a Grok video run with a fractional duration, or with inputs xAI doesn't take together (an edit video with a start image or references, a start image with references). Details and xAI prices: [xai.md](xai.md).

**Ideogram and Runway on your own keys.** Five more Krea copies run on their maker's API with the maker's key, by the same rule (Krea plan, then the maker key, then your Krea API key): `krea-image-ideogram-ideogram-4-5-precise` and `-ideogram-3` on `IDEOGRAM_API_KEY`, and `krea-image-runway-gen-4-image`, `krea-video-runway-gen-4-5` and `krea-enhance-runway-ruby` on `RUNWAY_API_KEY`. On the maker route, width/height round to the nearest size the maker takes (Ideogram 3: its 69 resolutions, sent as `resolution`; Ideogram 2a: its 15 aspect ratios; Runway Gen-4 Image: its 16 output sizes). The Inspector says so under the size when that changes it ("Ideogram makes 1312x736, the closest it can get to your 1000x560."), and the run's notes give the size the maker made. On the Krea copy the size is sent as given and nothing is said; Ideogram 3 runs set with Krea style images stay on Krea. Details and prices: [ideogram.md](ideogram.md), [runway.md](runway.md). Ideogram 4.5 (generate) and Runway Gen-4 (video) stay Krea-only.

**Hailuo, H3 and Meshy 7 on your own keys.** Krea's Hailuo 02, Hailuo 2.3, Hailuo 2.3 Fast and MiniMax H3 copies run on MiniMax's own API when a MiniMax key (`MINIMAX_API_KEY`) is saved, and Meshy V7 runs on Meshy's API with a Meshy key (`MESHY_API_KEY`). Same order as above: the Krea plan wins, then your maker key, then your Krea API key. A recipe MiniMax can't make stays on Krea and the readiness line says why: a duration other than 6 or 10 seconds or 1080p at 10 seconds on Hailuo, a saved end image on Hailuo 2.3 / 2.3 Fast, or `reference_video_seconds` on H3. Things that only show up when a wire is connected (an end image wired into 2.3, 2.3 Fast with no start image, H3 text-to-video with an adaptive ratio) stop with an explanation before anything is billed. On the MiniMax H3 route you also pick a `resolution` (2K by default, which is what Krea's H3 price matches, or 768P). The maker route fills `video`/`videos`/`artifacts` (or `mesh`/`meshes`/`artifacts`), with no Krea `job`. Krea's original Hailuo, H3 Max, H3 Max Turbo and H3 Max camera-controls nodes stay Krea-only.

**Seedream on your BytePlus key.** The three Seedream copies (`krea-image-bytedance-seedream-4`, `-seedream-5-lite`, `-seedream-5-pro`) also run on BytePlus ModelArk, ByteDance's own API, when a BytePlus key (`BYTEPLUS_API_KEY`) is saved. The order is the same: the Krea plan stays on the plan, then the BytePlus key, then your Krea API key. A recipe stays on Krea when it sets `style_images` (ModelArk has no per-image strength) or a width x height ModelArk can't render (see [byteplus.md](./byteplus.md) for each model's pixel limits); Krea's `seed` is dropped on BytePlus, which has none. BytePlus doesn't serve the United States, so first-time setup for these nodes still points at the Krea token. On BytePlus the node fills `image`, `images` and `artifacts`, with no Krea `job`.

**Seedance on your BytePlus key.** The six Seedance copies (`krea-video-bytedance-seedance-1-0-pro`, `-1-0-pro-fast`, `-2`, `-2-fast`, `-2-mini`, `-2-5`) take the same BytePlus route, in the same order. A recipe stays on Krea when it sets something ModelArk can't take: `seed` on the 2.x models, `effects`, a `start_video`, reference images on 1.0 Pro, `upscale`, `enhance_prompt` or `draft` switched on, a 9:21 ratio, or a duration that isn't whole seconds in the model's range. The readiness line names the setting. Seedance 2.5 with a start image keeps the start image's shape on BytePlus (it takes no other ratio there), so the aspect ratio isn't used; the Inspector says so under Aspect ratio and the run's notes say it again. On BytePlus the node fills `video`, `videos` and `artifacts`, with no Krea `job`. Mapping and prices: [byteplus.md](./byteplus.md).

Image nodes emit `image`, an `images` array, and the raw `job`. Video nodes emit `video`, a `videos` array, and `job`. Audio nodes emit `audio`, an `audios` array, and `job`. All also emit `artifacts` (Array), containing typed local records, including previews when present. Connect the singular media output to a downstream node when you need one result, or use the array when the model returns multiple results.

Local uploads and upstream Nebula media are uploaded to Krea before submission. Krea also accepts public media URLs. A file path on your Mac is not a public URL: connect it through a media input instead of pasting the path into an advanced JSON field.

Simple parameters use ordinary controls. Optional complex parameters use JSON fields for the exact Krea request shape, such as Kling's multi-shot prompts:

```json
[
  {"prompt": "A wide shot of a ceramic bird", "duration": 3},
  {"prompt": "A close-up of the glaze", "duration": 2}
]
```

This JSON belongs in the chosen Kling model's `multi_prompt` field. It does not select a model. Leave optional advanced fields empty when you do not need them. Consult the [gateway reference](../model-providers/krea/krea-gateway.md) for route and schema details, and the generated [model reference](../MODEL_REFERENCE.md) for the full Nebula catalog.

**ElevenLabs copies on your ElevenLabs key.** `krea-audio-elevenlabs-tts` and the three music copies (`krea-audio-elevenlabs-music`, `-music-v2`, `-music-v2-5`) run on ElevenLabs' own API when an ElevenLabs key (`ELEVENLABS_API_KEY`) is saved, with the same rule: the Krea plan stays on the plan, else the ElevenLabs key wins, else your Krea API key. Krea's fields are ElevenLabs' own, so nothing is dropped. On ElevenLabs the node fills `audio`, `audios` and `artifacts`, with no Krea `job`. Music is priced at ElevenLabs' $0.15 per minute; TTS on ElevenLabs is unpriced (billed per character). Details: [the ElevenLabs guide](elevenlabs.md).

## Keep using Krea 2 styles and moodboards

The six existing Krea nodes remain available:

| Node ID | Purpose |
|---|---|
| `krea-2-generate` | Krea 2 Medium/Large generation with Nebula's style and moodboard wiring |
| `krea-image-style-reference` | Wrap an image with its own reference strength |
| `krea-style` | Wrap an existing style/LoRA ID with strength |
| `krea-moodboard` | Reference an existing Krea moodboard ID |
| `krea-style-search` | Find styles available to the authenticated API identity |
| `krea-style-train` | Train a style from images and emit a reusable style ID/object |

For per-image style strength, connect an image to **Krea Image Style Reference**, then its `image_style_reference` output to `krea-2-generate.image_style_references`. For a trained style, connect `krea-style-train.style` to `krea-2-generate.styles`. Style Train also emits `style_id` and `job`; Style Search is synchronous.

A provider-neutral `nebula-moodboard` can also feed the legacy Krea 2 node: its images become style references, and its brief and Avoid list are added to the prompt. A Krea-owned moodboard requires an existing Krea ID; this integration does not create Krea moodboards. Styles created in the app and through the API have separate identities unless shared with the workspace.

Use these legacy wrapper nodes for their established graph wiring. The new Krea 2 model nodes expose the canonical API schema, including Turbo and image-to-image controls; do not assume legacy wrapper objects are interchangeable with raw API JSON.

## Runs, results, and errors

Image/video generation and style training are asynchronous. Nebula submits a job, polls it while queued or processing, and materializes completed media into the local run output. Stop requests cancel Nebula's pending work and request Krea cancellation after a job ID is known; Krea decides whether cancellation is still possible. Earlier results and run history remain available.

Each node bills either the API key connection's balance or, once you switch it, your signed-in Krea plan (`_kreaAuth`). Only you can switch it: agents have to propose the change, and their runs billed to the plan count against "Krea plan runs" in Settings > Agent spending (10 until you pick a number). Krea charges plan runs in compute units it doesn't publish per model, so Nebula counts them as runs, not dollars.

Common failures are missing/rejected credentials, HTTP 402 for API balance, invalid model-specific parameters, moderation, or provider job errors. A public catalog entry establishes the documented route and schema, not successful execution for every workspace. Catalog verification does not include a paid provider run.

This expansion covers Krea's image and video generation routes. Enhancement, 3D/audio generation, saved Krea node apps, asset management, and standalone style-management endpoints are outside this catalog expansion. Nebula uses asset upload and job polling/cancellation internally.

## References

- [Nebula Krea gateway contract](../model-providers/krea/krea-gateway.md)
- [Krea agent skill](../../.agents/skills/krea/SKILL.md)
- [Krea API reference](https://www.krea.ai/docs/api-reference/introduction)
- [Public OpenAPI document](https://api.krea.ai/openapi.json)
- [Job lifecycle](https://www.krea.ai/docs/developers/job-lifecycle)
- [Asset upload](https://www.krea.ai/docs/api-reference/assets/upload-an-asset)
