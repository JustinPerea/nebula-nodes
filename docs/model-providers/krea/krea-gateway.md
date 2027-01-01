---
provider: krea
model: krea-image-*,krea-video-*,krea-audio-*,krea-enhance-*,krea-3d-*
verified: 2026-12-31
stale_after_days: 14
sources:
  - https://api.krea.ai/openapi.json
  - https://www.krea.ai/docs/api-reference/introduction
  - https://www.krea.ai/docs/developers/api-keys-and-billing
  - https://www.krea.ai/docs/developers/job-lifecycle
  - https://www.krea.ai/docs/api-reference/general/get-a-job-by-id
  - https://www.krea.ai/docs/api-reference/assets/upload-an-asset
---

# Krea image, video, audio, enhancement and 3D gateway

Gateway nodes persist `_kreaAuth`: `api-token` (also the behavior when absent)
or `mcp`. Account recipes use Krea's hosted MCP tools and share schema checking
and local output storage with API recipes. See [Krea MCP setup](../../KREA-MCP.md).
This control is Nebula recipe metadata, never a field sent inside Krea's model
inputs. Workspace reconnection changes the account cache identity; ordinary
credential refresh preserves it.

Nebula uses the direct Krea REST API at `https://api.krea.ai`. The catalog is generated from Krea's public [OpenAPI document](https://api.krea.ai/openapi.json). On December 31, 2026 it listed **51 image, 56 video, 10 audio, 16 enhancement and 14 3D routes**. Each route has a node or a provider choice on a shared node. The 11 routes that closed before v0.2.1 still open as notes with the saved settings and results.

The six legacy Krea 2/style/resource nodes retain their established contracts. The older [Krea 2 wrapper reference](krea-2.md) describes that wrapper's scope; use this document and the current OpenAPI for the new route-specific nodes. Enhancement keeps the type of the source media. 3D generation returns a mesh. See [Krea Workspace](krea-workspace.md) for node apps.

## Catalog and IDs

Include public OpenAPI operations whose paths start with `/generate/image/`, `/generate/video/` `/generate/audio/`, `/generate/enhance/` or `/generate/3d/`. Derive the Nebula ID by removing `/generate/`, replacing non-alphanumeric characters with hyphens, and prefixing `krea-`. Preserve the exact API path separately; a sanitized node ID must never be reconstructed into a request URL.

| API path | Nebula node ID |
|---|---|
| `/generate/image/krea/krea-2/medium` | `krea-image-krea-krea-2-medium` |
| `/generate/image/krea/krea-2/large` | `krea-image-krea-krea-2-large` |
| `/generate/image/krea/krea-2/medium-turbo` | `krea-image-krea-krea-2-medium-turbo` |
| `/generate/image/openai/gpt-image-2` | `krea-image-openai-gpt-image-2` |
| `/generate/image/google/nano-banana-2` | `krea-image-google-nano-banana-2` |
| `/generate/video/kling/kling-3.0` | `krea-video-kling-kling-3-0` |
| `/generate/video/google/veo-3.1` | `krea-video-google-veo-3-1` |
| `/generate/video/bytedance/seedance-2` | `krea-video-bytedance-seedance-2` |
| `/generate/audio/elevenlabs/music-v2.5` | `krea-audio-elevenlabs-music-v2-5` |

The public REST spec does not expose a model-list endpoint. Krea separately documents MCP `list_models` and `get_model_schema`; Nebula's direct REST catalog does not require an MCP connection. Do not infer API availability from Krea's web-app model list or marketing examples. See [MCP discovery](https://www.krea.ai/docs/developers/mcp) and the generated [Nebula model reference](../../MODEL_REFERENCE.md).

Catalog refresh is a source/code update, not a generation request. Saved graphs retain their specific node/model identity. On future catalog updates, inspect deprecated operations and verify node-ID uniqueness. [Krea deprecations](https://www.krea.ai/docs/developers/deprecations) also document deprecation response headers and terminal HTTP 410 after sunset.

The pinned catalog lives in [`backend/data/krea_gateway_models.json`](../../../backend/data/krea_gateway_models.json). It records `sourceUrl`, `fetchedAt`, `openapiSha256`, and the per-node endpoint, request schema, media type, input ports, and JSON parameter names. [`scripts/sync-krea-catalog.py`](../../../scripts/sync-krea-catalog.py) generates the backend registry and frontend definitions from this catalog:

```bash
python3 scripts/sync-krea-catalog.py --check  # Offline consistency check
python3 scripts/sync-krea-catalog.py          # Offline regeneration
python3 scripts/sync-krea-catalog.py --refresh # Fetch the public OpenAPI and regenerate
```

**Folded endpoints (2026-12-31).** These catalog entries share a node with other providers. Each uses the `krea` route of a route-table node (one node per model with a provider switcher, `docs/PROVIDER-ROUTES.md`), listed in `FOLDED` in `sync-krea-catalog.py`, so a refresh can't bring a separate node back. Their catalog entries stay, marked `foldedInto`, and `--check` verifies the route's Krea params against that entry's request schema.

| API path | Folded into | Old node id (saved graphs migrate, `_provider: "krea"`, `_kreaAuth` kept; not in backticks so the model reference doesn't count this note as their audit) |
|---|---|---|
| `/generate/image/bfl/flux-3.1-image` and `-fast` | `flux-3-1-image` | None |
| `/generate/video/black-forest-labs/flux-3.1-video` and `-fast` | `flux-3-1-video` | None |
| `/generate/video/black-forest-labs/flux-3-video` | `flux-3-video` | krea-video-black-forest-labs-flux-3-video |
| `/generate/video/black-forest-labs/flux-video-edit` | `flux-video-edit` | krea-video-black-forest-labs-flux-video-edit |
| `/generate/enhance/black-forest-labs/flux-video-upscale` | `flux-video-upscale` | krea-enhance-black-forest-labs-flux-video-upscale |
| `/generate/image/kling/kling-4-image` | `kling-v4-image` | None |
| `/generate/video/kling/kling-4` | `kling-v4` | None |
| `/generate/video/kling/kling-4-flash` | `kling-v4-flash` | None |
| `/generate/video/kling/kling-4-5-preview` | `kling-v4-5-preview` | None |
| `/generate/video/alibaba/happywan` | `happy-wan` | None |
| `/generate/video/alibaba/happywan-prime` | `happy-wan-prime` | None |
| `/generate/image/ideogram/ideogram-4.6` | `ideogram-4-6` | None |
| `/generate/image/ideogram/ideogram-4.6-precise` | `ideogram-4-6-precise` | None |
| `/generate/image/ideogram/ideogram-4.6-layerize` | `ideogram-4-6-layerize` | None |
| `/generate/image/krea/krea-3` | `krea-3` | none (new; see `krea-3.md`) |

`--openapi /path/to/openapi.json` refreshes from a supplied local document. None of these commands submits a provider job or uses a token. Regenerate `docs/MODEL_REFERENCE.md` through its existing script after changing the node registry.

## Model-specific inputs

Use each operation's exact JSON request schema for its parameter names, enums, defaults, bounds, required fields, and media ports. Do not send arbitrary generic parameters: these schemas reject additional properties. The same purpose can have different field names, such as `image_url`, `image_urls`, `start_image`, or `reference_images`.

- Prompt and media fields can be supplied through graph ports or their controls. Gateway ports do not require connections when the same request field has been filled in a control; the canonical request schema and parameter metadata still enforce required fields before submission.
- The inspector follows the schema’s visibility conditions. For example, turn on Frame interpolation on a Topaz node to see its five settings. Duplicate sensitivity also requires Fix duplicate frames. Turning an option off keeps its saved values.
- For lists of media, connect the files or paste their links in a JSON array. Each JSON field lists the limit when known. Open **JSON example** to see the format, then use your own links and IDs. The example never fills in a setting. Empty optional fields are omitted. Invalid JSON fails before submission.
- Complex object/array inputs also expose `Any` ports for structured graph bindings. Media URL arrays expose their Image, Video, or Audio type with the schema's connection limit.
- Preserve schema-defined units and spelling. For example, resolution enums can distinguish `4k` from `4K`.
- Local files in connected media inputs must be uploaded before submission. Advanced JSON values should use valid provider/public URLs for their media fields; do not paste unresolved local paths.

New Krea 2 route nodes include `image_url` and denoising `strength`, a `3:4` aspect ratio, and `intensity`, `complexity`, and `movement` sliders from `-100` to `100`. Creativity defaults to `low` in the canonical route schema. These controls do not change the preserved `krea-2-generate` wrapper's defaults or ports. [Krea 2 Turbo reference](https://www.krea.ai/docs/api-reference/krea/krea-2-turbo)

For Krea 2 raw JSON, `styles` contains `{ "id": "...", "strength": 0.8 }` objects; `image_style_references` contains `{ "url": "https://...", "strength": 0.5 }` objects. Legacy Nebula wrapper objects carry additional `kind` fields and have a separate adaptation path through `krea-2-generate`.

Image nodes emit `image` (Image), `images` (Array), and `job` (Any). Video nodes emit `video` (Video), `videos` (Array), and `job` (Any). The primary media port is for a single downstream value; the array preserves all returned primary media. Both also emit `artifacts` (Array) with typed local artifact records, including previews when present.

Scribe v2 and v3 take a video or audio file on `media_url`. Set `media_type` for a pasted URL. A connected Audio or Video port supplies the type. Open `text`, `language` or `words` for the transcript, language code or timed words and audio events. The complete response stays in `job`. Nano Banana 3 Layers and Ideogram 4.6 Layerize return PNG layers from back to front.

### Wan 3.0 and Prime

With no input video, Krea lists the same price with sound on or off at
all 87 combinations of resolution and duration on each model. A video
reference adds billable input seconds, so that run stays unpriced.
The [Krea schema](https://api.krea.ai/openapi.json) was checked again on
January 1, 2027 for these prices, field limits and control dependencies.

### Video Swap

[Krea's November 20 announcement](https://www.krea.ai/docs/changelog.md) says
Video Swap needs a paid plan. The [Video Swap API guide](https://www.krea.ai/docs/api-reference/video/video-swap.md)
lists an extra fee per second except on Recast. The amount was not found.
Nebula shows **Unpriced**. Both pages were checked December 31, 2026.

Connect the source video and one to four replacement images. Happy-Wan,
Happy-Wan Prime and Standard (Seedance 2.5) take 4 to 29 seconds. Lite
(Wan 3.0) takes 4 to 15 seconds. All four accept 480p, 720p or 1080p.
Standard also accepts 4K.

Recast swaps people only. Put the reference images in order from left to
right. Use 5 to 30 seconds with no shot over 15 seconds. Choose 768p or
1080p. Krea treats a 720p request as 768p, so Nebula asks you to choose
the output size explicitly before uploading the source.

## Authentication and media

API-token recipes use `KREA_API_TOKEN`; `KREA_API_KEY` remains a backward-compatible alias. Account/MCP recipes use the connected workspace's compute units. Send bearer credentials only to Krea's API. Never select a different connection or provider based on other configured keys.

Workspace API access must be enabled. Token-authenticated API requests use a separate USD balance from web-app compute units, and HTTP 402 can occur despite valid authentication. There is no public API-balance endpoint. Failed/cancelled jobs are not billed according to Krea's current documentation. [Keys and billing](https://www.krea.ai/docs/developers/api-keys-and-billing)

Media input fields accept public HTTPS URLs, base64 data URIs, or uploaded asset URLs. The current schema also declares a 1,024-character maximum for `AssetURL` strings, so uploading local media avoids relying on large data URIs. [Media input forms](https://www.krea.ai/docs/api-reference/introduction)

`POST /assets` accepts multipart `file` and optional `description`, with a 75 MB limit. Documented formats include JPEG, PNG, WebP, HEIC, MP4, MOV, WebM, GLB, WAV, and MP3. Its response uses `image_url` as the asset URL field even for non-image media, plus ID, MIME type, byte size, and dimensions where applicable. [Upload schema](https://www.krea.ai/docs/api-reference/assets/upload-an-asset)

## Submit, poll, cancel, materialize

1. Resolve/upload connected inputs and validate the chosen model's payload.
2. `POST` JSON to its exact `/generate/{image|video|audio|enhance|3d}/...` path with bearer authentication. Retain the returned `job_id`.
3. Poll `GET /jobs/{id}` while status is `backlogged`, `queued`, `scheduled`, `processing`, `sampling`, or `intermediate-complete`. Krea recommends a 2–5 second polling interval with backoff for long jobs.
4. Stop at `completed`, `failed`, or `cancelled`. Preserve the raw job alongside normalized media outputs.
5. Materialize completed image/video/audio/mesh bytes into the bound local run directory before exposing successful outputs, so later graph steps and history do not depend solely on provider URLs.

The canonical job schema puts failure details in top-level `error: { code, message? }`; narrative lifecycle documentation has older `result.error` wording. Normalize both where needed. `result.urls` can be a string array, an array of `{ type: "model" | "preview", url }`, or a dictionary of URLs. Preserve media identity while selecting the relevant output. [Job response schema](https://www.krea.ai/docs/api-reference/general/get-a-job-by-id)

`DELETE /jobs/{id}` requests deletion/cancellation. Krea's lifecycle documentation limits cancellation to queued or processing jobs, so cancellation may race completion and is not a guarantee that remote work stopped. Cancellation should unwind local polling and retain completed earlier runs. [Job lifecycle](https://www.krea.ai/docs/developers/job-lifecycle)

Krea also supports a generation `X-Webhook-URL` header. Nebula uses polling; no public callback server is required for these nodes. Backlog is a normal pending state. Handle HTTP 429 without treating backlog or polling as a failed completed run. [Webhooks](https://www.krea.ai/docs/developers/webhooks), [rate limits](https://www.krea.ai/docs/developers/rate-limits)

## 3D export

`POST /export/3d` with `{job_id, file_format: obj|fbx|stl|ply, node_app_key?}` converts a completed 3D job and returns `{url}` to a ZIP. It is API-token only (no MCP tool). The **Krea 3D Export** node (`krea-3d-export`) takes a 3D node's `job` output or a typed job ID, downloads the ZIP without credentials, and unpacks it into the run directory, refusing absolute/parent paths, backslashes, symlinks, more than 500 entries or more than 1.5 GB unpacked. OBJ/FBX/STL come out on the `mesh` port; PLY is saved (`file`, `files`) but not previewed. A job made on the Krea account can only be exported if the API token belongs to the same Krea user.

## Minimal REST examples

These request bodies show canonical schemas. They are documentation examples, not receipts of paid runs. Use the bearer header and poll the returned job ID for results.

`POST /generate/image/openai/gpt-image-2`:

```json
{"prompt":"A ceramic bird on a studio table","quality":"high","resolution":"1K"}
```

For editing, that route accepts `image_urls` with up to ten media URLs. Krea labels this API model **ChatGPT 2**. [Image reference](https://www.krea.ai/docs/api-reference/image/chatgpt-2)

`POST /generate/video/kling/kling-3.0`:

```json
{"prompt":"Slow camera orbit around a ceramic bird","duration":5,"mode":"std","aspect_ratio":"16:9"}
```

Kling 3.0 optionally accepts `start_image`, `end_image`, `generate_audio`, and multi-shot `multi_prompt`. [Kling reference](https://www.krea.ai/docs/api-reference/video/kling-30)

`POST /generate/video/bytedance/seedance-2`:

```json
{"prompt":"Slow camera orbit around a ceramic bird","duration":5,"resolution":"720p","aspect_ratio":"16:9"}
```

Seedance reference limits and resolution choices come from its own schema, not Kling's. [Seedance reference](https://www.krea.ai/docs/api-reference/video/seedance-20%2A)

An old Seedance 2.0, Fast, Mini or 2.5 recipe can contain fractional
seconds. The project can still open and save that value. The API now
requires a whole number, so the gateway checks the duration before
upload and asks the person to choose it. The refresh notes link each
of the four current schemas.

## API prices

Nebula uses the OpenAPI price points and the [API calculator](https://www.krea.ai/app/api/pricing),
checked December 31, 2026. The calculator supplies extra rates and explains
when a video reference adds billable seconds. The sync checks complete
price tables before deriving ranges. For example, Qwen Image 3.5 and
Seedream 5.5 show the range for the possible output tiers and reference
counts. On Sound Effects v2 a blank duration lets the model choose 0.5
to 22 seconds. A specific duration costs $0.002 per second.

For a node that runs only on Krea, **This node** in the inspector gives
its share of the toolbar estimate. That includes repeats in a batch.
The toolbar adds any paid nodes feeding it. If the card has a provider
picker, compare the prices beside the provider names.

Workspace compute appears as **Krea plan**. Jobs with unknown billable
seconds or token counts and routes with no published price stay
**Unpriced**. The provider may still charge for them.
See the [refresh notes](../../notes/2026-12-31-JustinPerea-nebula-part-two.md)
for the checked routes and dates.

## Verification boundary

The catalog and schema statements above were checked against public official Krea sources on **2026-12-31**. They do not establish workspace permissions, remaining balance, every model's runtime availability, or a successful paid generation. Deterministic handler/media tests and any separately recorded live receipts are distinct evidence. Do not publish credentials, user outputs, or unverified price/availability estimates in this reference.
