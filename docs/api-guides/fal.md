# FAL (fal.ai) in Nebula Nodes

> FAL is Nebula's all-purpose generation gateway: one API key unlocks dozens of top image, video, and 3D models — FLUX, Kling, Seedance, Wan, Recraft, Ideogram, Hunyuan3D, Meshy, GPT Image, and more — that you wire together on the canvas.

> **Sora 2:** Retired 2026-10-14: OpenAI shut down the Sora 2 API on 2026-09-24 (no one-to-one replacement), and fal's endpoints ran on it. Saved `sora-2` / `sora-2-i2v` nodes load as `veo-3` on Veo 3.1 Fast (Sora 2 Pro → Veo 3.1), titled "Veo 3.1 Fast (was Sora 2)"; `grok-imagine-video` and `runway-video` are the other choices.

## What you can make

FAL is a *universal gateway* — a single provider that proxies many different downstream models. In Nebula, that surfaces as ready-to-use nodes spanning five media types:

- **Images** (text-to-image): photoreal and stylized stills with Kling 4 Image, FLUX 1.1 Ultra, FLUX.2, FLUX Schnell (fast), Fast SDXL, Seedream (4.5, 5.0 Lite, 5.5, 5 Flash), Recraft (V4, V4.1), GPT Image 2, and Ideogram 4 (Ideogram 4.0, released 2026-06-03 — open weights + hosted, frontier text rendering/typography).
- **Vector art (SVG):** true scalable vector graphics from a text prompt with Recraft V4 SVG — logos, icons, flat illustrations.
- **Image editing / reference images:** edit or remix existing images with FLUX Kontext and GPT Image 2 Edit (feed one or more reference images + an instruction).
- **Image editing — inpaint / outpaint (mask-based):** edit only the masked region of an image with FLUX Fill (Inpaint) — feed an image, a mask (white = the region to edit; resized to the image's size if it differs), and a prompt; inpaint to replace objects in a frame or outpaint to extend its borders, while unmasked regions stay untouched.
- **Video — from text:** Happy-Wan and Prime, Kling 4, Kling 4 Flash, Kling 4.5 Preview, Kling V3, Wan 2.6 T2V, PixVerse (V4.5, V7), Seedance (2.0, 2.0 Fast, 2.6, 2.6 Flash), LTX (2.3 Fast, 2.5 Fast, 2.5 Pro).
- **Video — from a still image:** animate a photo with Happy-Wan and Prime, Kling 4, Kling 4 Flash, Kling 4.5 Preview, Kling v2.1, Kling V3, Kling Omni 3, Wan I2V (2.7, 2.6), PixVerse V7, LTX 2.3, Seedance I2V (2.0 Mini, 1.0 Pro, 1.0 Pro Fast), Seedance 2.0 I2V (+ Fast). Many support a start frame *and* an end frame.
- **Video — from reference clips/images:** drive a new video off reference footage with Wan R2V 2.6 or 2.7 (up to 3 reference videos) and Seedance 2.0 R2V (reference image set).
> **Retired in v0.2.1 (2026-12-31):** Luma Ray 2 (all three nodes), LTX Video 2, Pika 2.2, HunyuanVideo and GPT Image 1.5. fal turned these endpoints off or sends them to another model. A saved node either opens as the nearest working node or becomes a note that keeps its prompt and says what to use; the project says which when it opens.
- **3D models (.glb mesh):** generate game-/web-ready 3D from text or images with Meshy (text & image to 3D), Hunyuan3D V3 (text to 3D, and multi-view image to 3D using front/back/left/right photos).
- **Audio (text-to-music + sound effects):** high-fidelity instrumental music and sound effects from a text prompt with Stable Audio 2.5 — up to 3 minutes at 44.1kHz, instrumental only (no lyrics/vocals). For music *with* vocals, ACE-Step turns genre/style tags plus lyrics into full songs with synthesized vocals (up to 60s).
- **Audio (video → audio Foley):** generate synchronized sound effects / ambient audio for a (typically silent) video with MMAudio V2 — feed a video clip plus an audio prompt and get the same clip back muxed with newly generated, synchronized audio.
- **Audio (stem separation):** split a mixed track into isolated stems with Demucs — feed one audio clip and get four separate audio outputs (vocals, drums, bass, other).
- **Utilities / transforms:** Remove Background (cutouts), SeedVR2 Upscale (faithful image upscaling up to 4×), Clarity Upscaler (diffusion-based upscale + enhance that reconstructs realistic detail/texture, with creative control over added detail vs. fidelity), and SeedVR2 Video Upscale (ByteDance SeedVR2 one-step, temporally-consistent *video* upscaling/restoration to up to 4K — the first video upscaler in Nebula).

> FAL's audio catalog is now *partly* wired: Stable Audio 2.5 covers instrumental text-to-music and sound effects, ACE-Step adds music with vocals/lyrics (full songs, up to 60s), MMAudio V2 covers video-to-audio Foley (synchronized SFX/ambient audio for a video), and Demucs covers stem separation (splits a mixed track into vocals/drums/bass/other). The rest of the catalog — TTS, speech-to-text, voice cloning, dubbing, lipsync — is still not exposed through Nebula's FAL nodes. See the coverage section below.

## Nodes available in Nebula (updated 2026-12-31)

Since 2026-10-15 fal is also a provider you can pick, through the provider switcher on the card, on the FLUX 3 nodes (`flux-3-image`, `flux-3-video`, `flux-video-edit`, `flux-video-upscale`), on Krea 3 (`krea-3`), and as the only provider of `flux-3-image-klein-base`. fal also hosts the talking-head nodes (`omnihuman-1-5`, `omnihuman-2`, `kling-ai-avatar-v2`: a still image plus an audio track becomes a video, priced per second of the audio). Those nodes aren't in the table below; see [Black Forest Labs](./bfl.md), the `fal` agent skill's "fal as a route" section and [provider routes](../PROVIDER-ROUTES.md).

Names, node IDs, and parameter keys below are taken directly from `backend/data/node_definitions.json`. "Key inputs" are the node's input ports; "Notable params" are the exposed settings (every node also implicitly takes a `prompt` and/or `image` where listed).

| Node (as shown in app) | Node ID | Type | Key inputs | Notable params | Use it for |
|---|---|---|---|---|---|
| FLUX 1.1 Ultra | `flux-1-1-ultra` | image-gen | prompt, image | *(defaults only)* | High-end photoreal stills |
| FAL | `fal-universal` | universal | prompt, image | `endpoint_id` | Power-user escape hatch: paste any `fal-ai/...` slug to reach a model Nebula has no dedicated node for |
| Kling 4 Image | `kling-v4-image` | image-gen | prompt, images | `resolution`, `aspect_ratio` | Make one 2K, 4K or 8K image |
| Kling 4 | `kling-v4` | video-gen | prompt, start and end images, keyframes, references | `duration`, `resolution`, `dynamic_range` | Make 3 to 30 seconds, with optional HDR |
| Kling 4 Flash | `kling-v4-flash` | video-gen | prompt, start image, references, video to edit | `duration`, `keep_audio` | Make or edit a 720p clip |
| Kling 4.5 Preview | `kling-v4-5-preview` | video-gen | prompt, frames or references, or draft ID alone | `duration`, `resolution` | Make a [draft or 1080p clip](../model-providers/fal/kling-4.md) up to 45 seconds |
| Kling v2.1 | `kling-v2-1` | video-gen | image, prompt, tail_image | `duration`, `negative_prompt`, `cfg_scale` | Animate a photo (with optional end frame) |
| FLUX Schnell | `flux-schnell` | image-gen | prompt | `image_size`, `num_inference_steps`, `guidance_scale`, `num_images`, `output_format`, `acceleration`, `enable_safety_checker`, `seed` | Fast, cheap image drafts |
| Fast SDXL | `fast-sdxl` | image-gen | prompt | `image_size`, `num_images`, `num_inference_steps`, `guidance_scale`, `negative_prompt`, `expand_prompt`, `loras`, `embeddings`, `format`, `enable_safety_checker`, `safety_checker_version`, `seed` | SDXL with LoRA/embedding support |
| Happy-Wan | `happy-wan` | video-gen | prompt, frames or references | `task`, `duration`, `resolution`, `generate_audio` | [Generate, edit or extend](../model-providers/fal/happy-wan.md) a video |
| Happy-Wan Prime | `happy-wan-prime` | video-gen | prompt, frames or references | `task`, `dynamic_range`, `resolution` | Same tasks with 4K and optional HDR |
| Wan 2.6 T2V | `wan-2-6-t2v` | video-gen | prompt | `duration`, `resolution`, `aspect_ratio`, `negative_prompt`, `seed`, `generate_audio`, `enable_prompt_expansion`, `multi_shots`, `enable_safety_checker` | Text-to-video with optional audio |
| Meshy 6 Text-to-3D | `meshy-text-to-3d` | 3d-gen | prompt | *(defaults only)* | 3D mesh from a text prompt |
| Meshy 6 Image-to-3D | `meshy-image-to-3d` | 3d-gen | image | *(defaults only)* | 3D mesh from one image |
| Hunyuan3D V3 Text-to-3D | `hunyuan3d-text-to-3d` | 3d-gen | prompt | `generate_type`, `face_count`, `enable_pbr`, `polygon_type` | 3D mesh from text, PBR option |
| Hunyuan3D V3 Image-to-3D | `hunyuan3d-image-to-3d` | 3d-gen | front_image, back_image, left_image, right_image | `generate_type`, `face_count`, `enable_pbr`, `polygon_type` | 3D mesh from multi-view photos |
| Remove Background | `remove-background` | transform | image | `crop_to_bbox` | Cut out the subject (transparent PNG) |
| Recraft V4 | `recraft-v4-raster` | image-gen | prompt | `model` (V4.1 default / V4.1 Pro / V4.1 Flash V2 / V4), `image_size`, `style_id`, `colors`, `background_color`, `enable_safety_checker` | Stylized raster art, brand styles |
| Recraft V4 SVG | `recraft-v4-svg` | image-gen | prompt | `image_size`, `style_id`, `colors`, `background_color`, `enable_safety_checker` | True vector (SVG) logos/icons |
| Kling V3 | `kling-v3` | video-gen | prompt, image, end_image | `duration`, `aspect_ratio`, `negative_prompt`, `shot_type`, `multi_prompt`, `generate_audio`, `cfg_scale` | Text- or image-to-video, multi-shot |
| Wan I2V | `wan-2-6-i2v` | video-gen | image, prompt | `model` (2.7 default / 2.6), `duration`, `resolution`, `aspect_ratio`, `negative_prompt`, `seed`, `generate_audio`, `enable_prompt_expansion`, `multi_shots`, `enable_safety_checker` | Image-to-video with optional audio |
| Wan R2V | `wan-2-6-r2v` | video-gen | prompt, video1, video2, video3 | `model` (2.6 default / 2.7), `duration`, `resolution`, `aspect_ratio`, `negative_prompt`, `seed`, `enable_prompt_expansion`, `multi_shots`, `enable_safety_checker` | Reference-to-video from up to 3 clips |
| PixVerse | `pixverse-v4-5` | video-gen | prompt, image | `model` (V4.5 default / V7), `duration`, `aspect_ratio`, `resolution`, `style`, `negative_prompt`, `seed` | Stylized text/image-to-video |
| Seedance I2V | `seedance-v1-5` | video-gen | prompt, image, end_image | `model` (2.0 Mini default / 1.0 Pro / 1.0 Pro Fast; sound on Mini only, 1080p on the 1.0 models only, no end image on 1.0 Pro Fast), `duration`, `aspect_ratio`, `resolution`, `generate_audio`, `camera_fixed`, `seed` | High-quality image-to-video. Runs on BytePlus ModelArk when `BYTEPLUS_API_KEY` is saved ([byteplus.md](./byteplus.md)) |
| Kling Omni 3 | `kling-o3` | video-gen | image, prompt, end_image | `duration`, `aspect_ratio`, `generate_audio`, `negative_prompt`, `cfg_scale`, `shot_type` | Image-to-video with Kling Omni 3 |
| LTX 2.3 | `ltx-2-3` | video-gen | image, prompt, end_image, audio | `duration`, `resolution`, `aspect_ratio`, `fps`, `generate_audio` | Image-to-video; can take an audio track |
| Seedance Text-to-Video | `seedance-2-t2v` | video-gen | prompt | `model` (2.0 default / 2.6 / 2.6 Flash), `aspect_ratio`, `duration`, `resolution`, `generate_audio`, `seed` | Text-to-video, ByteDance Seedance 2. All five Seedance 2.0 nodes run on BytePlus ModelArk when `BYTEPLUS_API_KEY` is saved; a set `seed` keeps them on fal ([byteplus.md](./byteplus.md)) |
| Seedance 2.0 I2V | `seedance-2-i2v` | video-gen | image, prompt, end_image | `aspect_ratio`, `duration`, `resolution`, `generate_audio`, `seed` | Image-to-video (start + end frame) |
| Seedance 2.0 R2V | `seedance-2-r2v` | video-gen | prompt, images | `aspect_ratio`, `duration`, `resolution`, `generate_audio`, `seed` | Reference-to-video from an image set |
| Seedance 2.0 Fast T2V | `seedance-2-fast-t2v` | video-gen | prompt | `aspect_ratio`, `duration`, `resolution`, `generate_audio`, `seed` | Faster/cheaper text-to-video |
| Seedance 2.0 Fast I2V | `seedance-2-fast-i2v` | video-gen | image, prompt, end_image | `aspect_ratio`, `duration`, `resolution`, `generate_audio`, `seed` | Faster/cheaper image-to-video |
| FLUX Kontext | `flux-kontext` | image-gen | prompt, image | `aspect_ratio`, `num_images`, `guidance_scale`, `enhance_prompt`, `output_format`, `safety_tolerance`, `seed` | Edit/remix an image by instruction |
| FLUX Fill (Inpaint) | `flux-fill-inpaint` | image-gen | prompt, image, mask | `num_images`, `output_format`, `enhance_prompt`, `seed` | Inpaint/outpaint — edit only the masked region of an image |
| FLUX.2 | `flux-2-pro` | image-gen | prompt | `model`, `image_size`, `output_format`, `safety_tolerance`, `enable_safety_checker`, `seed`, Flex steps and guidance | FLUX.2 [pro], [max], [flex], [klein] 9B and [klein] 4B (BFL's names), and FLUX 2 Flash (fal's own); Black Forest Labs is the first route (`docs/model-providers/bfl/flux-2.md`) |
| GPT Image 2 (FAL) | `gpt-image-2-fal-generate` | image-gen | prompt | `image_size`, `quality`, `num_images`, `output_format`, `partial_images` | GPT Image 2 text-to-image (streamed) |
| GPT Image 2 Edit (FAL) | `gpt-image-2-fal-edit` | image-gen | images, prompt | `image_size`, `quality`, `num_images`, `output_format`, `partial_images` | GPT Image 2 edit with reference(s) |
| SeedVR2 Upscale | `seedvr2-upscale` | transform | image | `upscale_mode`, `upscale_factor`, `target_resolution`, `noise_scale`, `output_format`, `seed` | Upscale an image (up to 4× / 4K) |
| Clarity Upscaler | `clarity-upscaler` | transform | image | `prompt`, `upscale_factor`, `creativity`, `resemblance`, `num_inference_steps`, `seed` | Upscale + enhance an image with added realistic detail |
| SeedVR2 Video Upscale | `seedvr-video-upscale` | transform | video | `upscale_mode`, `upscale_factor`, `target_resolution`, `noise_scale`, `output_quality`, `seed` | Upscale a video to up to 4K (temporally consistent) |
| Seedream | `seedream-4-5` | image-gen | prompt | `model` (4.5 default / 5.0 Lite / 5.5 / 5 Flash), `image_size`, `num_images`, `max_images`, `enable_safety_checker`, `seed` | ByteDance Seedream high-quality stills. Runs on BytePlus ModelArk instead when `BYTEPLUS_API_KEY` is saved and the recipe fits ([byteplus.md](./byteplus.md)); a set `seed` keeps it on fal |
| Ideogram 4 | `ideogram-v4` | image-gen | prompt | `rendering_speed` (TURBO/BALANCED/QUALITY), `image_size`, `expansion_model` (magic-prompt expansion), `num_images`, `output_format`, `seed`, `enable_safety_checker` | Frontier text rendering / typography — Ideogram 4.0 (released 2026-06-03, open weights + hosted) |
| Ideogram Edit (Inpaint) | `ideogram-edit` | image-gen | prompt, image, mask (**black = edit** — inverse of FLUX Fill), images (style refs) | `rendering_speed`, `expand_prompt`, `num_images`, `seed` | Change a specific masked region of an image (v3 endpoint — FAL hosts no v4 edit surface yet; added 2026-06-10). All seven Ideogram nodes are dual-route: direct api.ideogram.ai when IDEOGRAM_API_KEY is set — see [ideogram.md](ideogram.md) |
| Ideogram Remix | `ideogram-remix` | image-gen | prompt, image, images (style refs) | `strength` (0–1, default 0.8), `image_size`, `style` (AUTO/GENERAL/REALISTIC/DESIGN), `negative_prompt`, `rendering_speed`, `expand_prompt`, `num_images`, `seed` | Re-generate an image under a new prompt while keeping its structure (added 2026-06-10) |
| Ideogram Reframe (Outpaint) | `ideogram-reframe` | transform | image, images (style refs) — no prompt | `image_size` (required), `style`, `rendering_speed`, `num_images`, `seed` | Expand an image onto a larger/new-aspect canvas (added 2026-06-10) |
| Ideogram Replace Background | `ideogram-replace-background` | image-gen | prompt (new background), image (subject), images (style refs) | `style`, `rendering_speed`, `expand_prompt`, `num_images`, `seed` | Keep the subject, regenerate everything behind it (added 2026-06-10) |
| Ideogram Character | `ideogram-character` | image-gen | prompt, reference_images (required, multi), images (style refs) | `style` (AUTO/REALISTIC/FICTION), `image_size`, `negative_prompt`, `rendering_speed`, `expand_prompt`, `num_images`, `seed` | Consistent character from 1+ reference photos (added 2026-06-10) |
| Ideogram Upscale | `ideogram-upscale` | transform | image, prompt (optional guidance) | `resemblance` (1–100), `detail` (1–100), `expand_prompt` (default off), `seed` | Ideogram's own 2x-style enhancing upscaler (added 2026-06-10) |
| Stable Audio 2.5 | `stable-audio-25` | audio-gen | prompt | `seconds_total`, `num_inference_steps`, `guidance_scale`, `seed` | Text → instrumental music + sound effects |
| ACE-Step (Music + Vocals) | `ace-step` | audio-gen | *(none — param-only)* | `tags`, `lyrics`, `duration`, `number_of_steps`, `guidance_scale`, `seed` | Text → full songs with vocals & lyrics |
| MMAudio V2 (Video Foley) | `mmaudio-v2` | audio-gen | video, prompt ("Audio Prompt", Text) → video (with audio) | `negative_prompt`, `duration`, `num_steps`, `cfg_strength`, `mask_away_clip`, `seed` | Generate synchronized Foley/SFX audio for a video |
| Demucs (Stem Separation) | `demucs` | audio-gen | audio → vocals, drums, bass, other (4 Audio ports) | `model`, `shifts`, `overlap`, `output_format` | Split a track into vocals/drums/bass/other stems |

## How to use it in Nebula

**Where the nodes appear.** Open the node palette on the canvas and browse by category. FAL nodes are spread across **Image**, **Video**, **3D**, and **Transform** groups — they look like any other model node (e.g. "Kling V3", "FLUX 1.1 Ultra", "Remove Background"). There is no separate "FAL" section; the gateway is invisible unless you reach for the catch-all **FAL** node (`fal-universal`), which lives under the **Universal** group and lets you type a raw `fal-ai/...` endpoint slug.

**API-key setup (one time).** All FAL nodes authenticate with a single key:

1. Create an API key at <https://fal.ai/dashboard/keys>.
2. Open Nebula **Settings** → **Providers**, choose **Add key** on the **fal.ai** row (`FAL_KEY`), paste it and choose **Save key**. Saving checks the key without generating anything.
3. Nebula stores it under `apiKeys.FAL_KEY` in the project-root `settings.json`; no restart is required. Every FAL node now works — no per-node configuration. (If the key is missing you'll get a `FAL_KEY is required` error when you run the graph.)

You can paste a local file path or a public URL into any image/video/audio input — Nebula auto-converts local files to data URIs before sending them to FAL, so you don't have to upload anything yourself.

**Example pipelines (using real node IDs):**

1. **Concept → cinematic shot.** `flux-1-1-ultra` (generate a hero still from a prompt) → wire its `image` output into `kling-v3`'s `image` input, add a motion `prompt` → get a moving shot. Swap in `seedance-2-i2v` if you want a start *and* end frame.

2. **Product cutout → spinnable 3D.** `remove-background` (clean a product photo) → feed the cutout `image` into `meshy-image-to-3d` → download the `.glb` mesh for the web. For a sharper result, shoot four angles and use `hunyuan3d-image-to-3d` (front/back/left/right ports).

3. **Logo factory.** `recraft-v4-svg` with a brand prompt and a `colors` palette → get an editable SVG logo. Then `recraft-v4-raster` for matching raster assets, and `seedvr2-upscale` to push any raster to 4K.

4. **Photo → looping clip with sound.** `flux-2-pro` (still) → `wan-2-6-i2v` with `generate_audio` on and `loop`-friendly settings → a short, audio-bearing loop, no separate audio node required.

5. **Reach an un-wrapped model.** Drop the **FAL** node (`fal-universal`), set `endpoint_id` to any catalog slug (e.g. `fal-ai/recraft/v4/text-to-image`), wire a `prompt`, and run. Output type (image/video/audio/mesh) is detected automatically from FAL's response.

## API coverage — what Nebula uses vs. what FAL (fal.ai) offers

FAL is a gateway, so "the API surface" here means *capabilities* — auth, the call lifecycle, transport modes, input/output modalities, and which model families are reachable — not the 1,000+ individual downstream models.

| Capability / Endpoint | In the API | In Nebula | Notes |
|---|---|---|---|
| Auth via `Authorization: Key $FAL_KEY` | Yes | **full** | Handler sends exactly this header; single `FAL_KEY`. |
| Queue submit `POST queue.fal.run/{id}` | Yes | **full** | Primary path for every non-streaming node. |
| Status poll `GET .../requests/{id}/status` | Yes | **full** | Polled every 2s, up to 300×; uses canonical `status_url` from the submit response. |
| Result fetch `GET .../requests/{id}` | Yes | **full** | Uses canonical `response_url`. |
| Direct (non-queue) result on submit | Yes | **full** | Handler returns the body directly when no `request_id` is present. |
| SSE streaming `.../stream` | Yes | **partial** | Wired only for `openai/gpt-image-2` and `.../edit` (progressive image preview). All other models use poll, even where FAL supports `/stream`. |
| SSE status stream `.../status/stream` | Yes | **none** | Nebula polls status instead of subscribing to the status stream. |
| Cancel `PUT .../requests/{id}/cancel` | Yes | **none** | No cancel call; an in-flight job runs to completion or times out. |
| Webhooks (`?fal_webhook=`) | Yes | **none** | Nebula blocks-and-polls; never registers a webhook. |
| Real-time WebSocket (`realtime`) | Yes | **none** | Not used (would suit `fast-sdxl`-style live preview). |
| Sync base URL `fal.run/{id}` | Yes | **none** | Handler always uses `queue.fal.run`, even for fast models. |
| Queue priority / timeout / no-retry / runner-hint headers (`X-Fal-*`) | Yes | **none** | None of the `X-Fal-Queue-Priority`, `X-Fal-Request-Timeout`, `X-Fal-No-Retry`, `X-Fal-Runner-Hint` controls are surfaced. |
| File storage upload API (`upload_file`) | Yes | **partial** | Nebula doesn't call the upload API; it inlines local files as base64 **data URIs** (works, but large files bloat the request) and passes public URLs through. |
| Logs on status (`?logs=1`) | Yes | **none** | Progress is shown as a synthetic poll-count bar, not FAL's real logs. |
| **Image — text-to-image** | Yes | **full** | FLUX (Schnell/1.1 Ultra/2 Pro), Fast SDXL, Seedream, Recraft V4 / V4.1, GPT Image 2, Ideogram 4 (added 2026-06-10). |
| **Image — editing / reference** | Yes | **full** | FLUX Kontext, GPT Image 2 Edit. |
| **Image — vector (SVG)** | Yes | **full** | Recraft V4 SVG (`text-to-vector`); SVG output type detected by handler. |
| **Image — inpainting / masked edit** | Yes | **full** | `flux-fill-inpaint` (`fal-ai/flux-pro/v1/fill`, FLUX.1 [pro] Fill) — image + mask + prompt → edited image; inpaint (replace objects) or outpaint (extend borders), unmasked regions untouched. |
| **Image — background removal** | Yes | **full** | `remove-background` (`imageutils/rembg`). |
| **Image — upscaling** | Yes | **partial** | Two image upscalers exposed: `seedvr2-upscale` (faithful) and `clarity-upscaler` (creative/added detail); FAL has more (ESRGAN, etc.). |
| **Video — upscaling / restoration** | Yes | **partial** | `seedvr-video-upscale` (`fal-ai/seedvr/upscale/video`, ByteDance SeedVR2 — one-step, temporally-consistent upscale to up to 4K); FAL hosts other video upscalers/restorers that remain unwired. |
| **Video — text-to-video** | Yes | **full** | Kling 4, 4 Flash, 4.5 Preview, V3, Happy-Wan and Prime, Wan 2.6, PixVerse, Seedance 2.0 (+ Fast) and 2.6, LTX 2.3 / 2.5. |
| **Video — image-to-video** | Yes | **full** | Happy-Wan and Prime, Kling 4, 4 Flash, 4.5 Preview, v2.1 / V3 / Omni 3, Wan 2.6 / 2.7, PixVerse V7, LTX 2.3, Seedance 1.0 Pro / 2.0. |
| **Video — reference-to-video** | Yes | **full** | Wan 2.6 / 2.7 R2V, Seedance 2.0 R2V. |
| **Video — video-to-video / modify** | Yes | **partial** | Kling Motion Control and Wan Animate; FAL has many v2v / video-edit models. |
| **3D — text-to-3D & image-to-3D** | Yes | **full** | Meshy, Hunyuan3D V3 (incl. multi-view image-to-3D). |
| **Audio — text-to-music / SFX** | Yes | **partial** | `stable-audio-25` (`fal-ai/stable-audio-25/text-to-audio`) wires instrumental text-to-music + sound effects (up to 3 min, 44.1kHz), and `ace-step` (`fal-ai/ace-step`) adds music *with* vocals/lyrics (full songs, up to 60s). FAL hosts other music/SFX models that remain unwired. |
| **Audio — video-to-audio / Foley** | Yes | **full** | `mmaudio-v2` (`fal-ai/mmaudio-v2`) generates synchronized SFX/ambient audio for a video and returns the clip muxed with that audio. |
| **Audio — stem separation** | Yes | **full** | `demucs` (`fal-ai/demucs`) splits a mixed track into four isolated stems (vocals, drums, bass, other). |
| **Audio — TTS / STT / voice clone / dubbing / isolation / lipsync** | Yes | **none** | Rest of the large FAL audio catalog (ElevenLabs, MiniMax, Whisper, sync-lipsync, etc.); no Nebula FAL node targets these endpoints. |
| **LLM / vision (text + multimodal)** | Yes | **none** | FAL hosts LLM and vision endpoints; no Nebula FAL node exposes them (handler has a text fallback but nothing routes to it). |
| **LoRA / model training** | Yes | **none** | FAL training endpoints (e.g. FLUX LoRA trainers) are not exposed; `fast-sdxl` can *consume* a LoRA but Nebula can't *train* one. |

**Coverage: ~53% of the FAL (fal.ai) API surface is exposed in Nebula.** Image, video, and 3D *generation* are well covered (the heart of what most users want), mask-based image editing (inpaint/outpaint) is now wired via FLUX Fill, music is now wired both ways — instrumental/SFX via Stable Audio 2.5 and vocals/lyrics via ACE-Step — video-to-audio Foley is wired via MMAudio V2, and stem separation via Demucs; but most of the rest of the audio catalog (TTS/STT, voice cloning, dubbing, lipsync), LLM/vision, training, and most of the advanced transport/control surface (streaming for non-GPT models, webhooks, cancel, sync URL, priority headers, real upload API) remain unused.

**Notable unused capabilities:** most of the **audio catalog** (TTS, speech-to-text, voice cloning, dubbing, audio isolation, lipsync — music is now wired both ways: instrumental/SFX via `stable-audio-25` and vocals/lyrics via `ace-step`, video-to-audio/Foley is wired via `mmaudio-v2`, and stem separation via `demucs`); **LLM / vision** endpoints; **LoRA/model training**; the remaining **upscaler** models (three are now wired — two for images: `seedvr2-upscale` faithful + `clarity-upscaler` creative/detail; and one for video: `seedvr-video-upscale` temporally-consistent to 4K) and the broader **video-to-video** families; **webhooks** and **request cancellation** (so long jobs can't be aborted); **real-time WebSocket** and broader **SSE streaming** (only GPT Image 2 streams today); the **synchronous `fal.run`** path for fast models; the **file-storage upload API** (Nebula inlines base64 instead); and the **`X-Fal-*` queue controls** (priority, server-side timeout, no-retry, runner affinity) plus **real log streaming**.

## Agent skill coverage

**A complete skill exists** at `.claude/skills/fal/SKILL.md` (updated 2026-12-31). It covers the FAL-backed Nebula nodes, plus the catch-all `fal-universal` slug node for reaching un-wrapped FAL catalog models. It gives an agent the node IDs and ports, per-node params and ranges, wiring/chaining rules, and the provider's capability boundaries — so an agent can drive any FAL pipeline without reading the handlers.

What it covers:

- **Universal FAL conventions** — the auth header, the two base URLs, the full queue lifecycle (submit → poll → result, with status states and HTTP codes), and per-modality output shapes.
- **The Nebula node → FAL endpoint map**, taken from `node_definitions.json` and `sync_runner.py` (the stale 39/160 framing and non-current models were dropped and the `kling-v2-1` slug fixed; `ideogram-v4` plus the six-node Ideogram editing suite — edit/remix/reframe/replace-background/character/upscale — added 2026-06-10).
- **Nebula-specific wiring** — the input-port → FAL-key mapping (`image`→`image_url`, `images`→`image_urls`, `mask`→`mask_url`, `reference_images`→`reference_image_urls`, `front_image`→`input_image_url`, etc.), base64 data-URI inlining of local files, and that **only the two GPT Image 2 nodes stream** (the others queue-poll).
- **Capability boundaries** — which FAL capabilities Nebula **cannot** reach (most audio plus LLM/training nodes are not wired; music is now wired both ways — instrumental/SFX via `stable-audio-25`, vocals/lyrics via `ace-step` — video-to-audio/Foley via `mmaudio-v2`, and stem separation via `demucs`), so an agent doesn't over-promise a modality no node delivers.

## Sources

- FAL docs home / capability overview — <https://fal.ai/docs> (redirected from <https://docs.fal.ai/>)
- Queue API (submit / status / status-stream / result / cancel, webhooks, `X-Fal-*` headers) — <https://fal.ai/docs/model-endpoints/queue>
- Model-endpoint calling patterns (sync `fal.run` vs `queue.fal.run`, `subscribe`/`submit`/`stream`/`realtime`) — <https://fal.ai/docs/model-endpoints>
- File storage / upload API and file-input options — <https://fal.ai/docs/documentation/development/file-storage>, <https://docs.fal.ai/platform-apis/v1/serverless/files/file/url/%7Bfile%7D>
- Model catalog & task categories — <https://fal.ai/models>
