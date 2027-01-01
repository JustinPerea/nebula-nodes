---
title: Nebula Contracts — FAL Handler Family (Volume 3)
status: draft
contract_version: 1
handler_family: fal
---

# FAL handler family (Volume 3)

Rules for nodes with `apiProvider: "fal"` and `envKeyName: "FAL_KEY"`.

**Primary handler:** `backend/handlers/fal_universal.py` (+ dedicated handlers for Demucs, etc.)

---

## 1. Routing modes

| Mode | When | URL pattern |
|------|------|-------------|
| **Stream SSE** | `endpoint_id ∈ STREAMING_FAL_ENDPOINTS` and `emit` set | `POST https://queue.fal.run/{endpoint_id}/stream` |
| **Async-poll** | default for most FAL nodes | `POST …/{endpoint_id}` → poll → GET result |

```python
STREAMING_FAL_ENDPOINTS = {"openai/gpt-image-2", "openai/gpt-image-2/edit"}
```

---

## 2. Auth

```http
Authorization: Key <FAL_KEY>
Content-Type: application/json
```

Missing key → `ValueError("FAL_KEY is required")`.

---

## 3. OpenAI passthrough on FAL (gpt-image-2)

Same underlying model as OpenAI direct, **different param names and URLs**.

| Node | `endpoint_id` | Exemplar |
|------|---------------|----------|
| `gpt-image-2-fal-generate` | `openai/gpt-image-2` | [../examples/gpt-image-2-fal.md](../examples/gpt-image-2-fal.md) |
| `gpt-image-2-fal-edit` | `openai/gpt-image-2/edit` | same |
| `nano-banana-fal` | `fal-ai/nano-banana-2` (model enum) | [../examples/nano-banana-fal.md](../examples/nano-banana-fal.md) |
| `nano-banana-fal-edit` | `fal-ai/nano-banana-2/edit` (model enum) | same |
| `hunyuan3d-text-to-3d` | `fal-ai/hunyuan3d-v3/text-to-3d` | [../examples/hunyuan3d.md](../examples/hunyuan3d.md) |
| `hunyuan3d-image-to-3d` | `fal-ai/hunyuan3d-v3/image-to-3d` | same |
| `ideogram-v4` | `ideogram/v4` | [../examples/ideogram-fal.md](../examples/ideogram-fal.md) |
| `ideogram-edit` | `fal-ai/ideogram/v3/edit` | same |
| `ideogram-remix` | `fal-ai/ideogram/v3/remix` | same |
| `ideogram-reframe` | `fal-ai/ideogram/v3/reframe` | same |
| `ideogram-replace-background` | `fal-ai/ideogram/v3/replace-background` | same |
| `ideogram-character` | `fal-ai/ideogram/character` | same |
| `ideogram-upscale` | `fal-ai/ideogram/upscale` | same |
| `kling-v4-image` | `kling/v4/text-to-image` (prompt only) | [Input variants](../examples/kling-4-fal.md) |
| `kling-v4` | `kling/v4/text-to-video` (prompt only) | [Input variants](../examples/kling-4-fal.md) |
| `kling-v4-flash` | `kling/v4/flash/text-to-video` (prompt only) | [Input variants](../examples/kling-4-fal.md) |
| `kling-v4-5-preview` | `kling/v4.5-preview/text-to-video` (prompt only) | [Input variants](../examples/kling-4-fal.md) |
| `happy-wan` | `alibaba/happy-wan/text-to-video` (prompt only) | [Input variants](../examples/happy-wan-fal.md) |
| `happy-wan-prime` | `alibaba/happy-wan/prime/text-to-video` (prompt only) | [Input variants](../examples/happy-wan-fal.md) |

Also on FAL (async-poll, **no exemplar yet**): `seedream-4-5`.

---

## 4. Request body conventions

| Port / input | FAL JSON field |
|--------------|----------------|
| `prompt` | `prompt` |
| `image` (single) | `image_url` |
| `images` (multi) | `image_urls` |
| `mask` | `mask_url` |
| `video` | `video_url` |
| `audio` | `audio_url` |
| `front_image` (Hunyuan3D) | `input_image_url` |
| `back_image` / `left_image` / `right_image` | matching `*_image_url` |
| `reference_images` (Ideogram Character) | `reference_image_urls` |

The universal node converts local paths to data URIs. The Kling 4 and Happy-Wan route clients upload local files to fal storage after checking all the file sizes.

The universal node copies non-empty `params` except `endpoint_id`. Fixed
dual-route wrappers must instead allowlist their route's fields on a per-run
copy so defaults from the other provider cannot leak upstream.

---

## 5. Output parsing (`_parse_fal_output`)

Priority order: mesh URLs → `images[0].url` → single `image` → `audio_url` → `video` → `text`.

Image stream path saves locally and returns file path (same as OpenAI stream runner).

---

## 6. FAL vs OpenAI direct (gpt-image-2)

| | OpenAI direct | FAL passthrough |
|--|---------------|-----------------|
| Key | `OPENAI_API_KEY` | `FAL_KEY` |
| Size | `size` | `image_size` (presets) |
| Count | `n` (dropped on stream) | `num_images` |
| Default partials | `0` (pinned) | `2` (UI) |

Never copy param names across routes.

---

## 7. References

| Resource | URL |
|----------|-----|
| FAL gpt-image-2 | https://fal.ai/models/openai/gpt-image-2 |
| FAL gpt-image-2 edit | https://fal.ai/models/openai/gpt-image-2/edit |
| OpenAPI (generate) | https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=openai/gpt-image-2 |
| FAL pricing | https://fal.ai/pricing |
| Nebula audit | `docs/model-providers/fal/openai-passthroughs.md` |

---

## Changelog

| Date | Change |
|------|--------|
| 2026-07-01 | Initial family doc; gpt-image-2-fal exemplar complete |
| 2026-07-22 | Added Hunyuan3D fixed-wrapper mapping and gold exemplar |
| 2026-07-23 | Added the seven-node Ideogram FAL contract, route filtering, and fixtures |
