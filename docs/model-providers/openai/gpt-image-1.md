---
id: nebula-openai-gpt-image-1
kind: project-model-integration
project: nebula_nodes
provider: openai
model: gpt-image-2.5 / gpt-image-2.6
status: active
verified: 2026-06-30
stale_after_days: 30
---

# GPT Image 1 nodes in Nebula Nodes

Audit note for the `gpt-image-1-generate` and `gpt-image-1-edit` nodes.

Verified against `node_definitions.json`, `backend/handlers/openai_image.py`,
`backend/handlers/openai_image_edit.py`, and `backend/tests/test_openai_handler.py`
on 2026-06-30.

> **DALL-E removed:** `dalle-3-generate` was removed 2026-06-10 after OpenAI shut down
> dall-e-2/3 on 2026-05-12. Use these GPT Image nodes or `gpt-image-2-*` instead.

## Node Matrix

| Node ID | Route | Key | Use |
|---|---|---|---|
| `gpt-image-1-generate` | OpenAI direct | `OPENAI_API_KEY` | Text to image |
| `gpt-image-1-edit` | OpenAI direct | `OPENAI_API_KEY` | Image editing / inpainting |

OpenAI has shut down GPT Image 1, 1 Mini and 1.5. The node ids stay so saved
graphs open, and the nodes now offer GPT Image 2.5 and 2.6. 2.6 costs more, so 2.5
stays the default and saved 1, 1 Mini and 1.5 choices move to 2.5.

## Generate Params

| Param | Values | Default | Notes |
|---|---|---|---|
| `model` | `gpt-image-2.6-flare`, `gpt-image-2.6-sunburst`, `gpt-image-2.5-flare`, `gpt-image-2.5-sunburst` | `gpt-image-2.5-flare` | A saved GPT Image 1, 1 Mini or 1.5 moves to 2.5 Flare. |
| `size` | `auto`, the three standard sizes, 2K, 2560×1440, and 4K landscape/portrait | `auto` | Omitted when `auto` |
| `quality` | `auto`, `low`, `medium`, `high`, `xhigh`, `max` | `auto` | Omitted when `auto` |
| `output_format` | `png`, `jpeg`, `webp` | `png` | Omitted when `png` (API default) |
| `background` | `auto`, `transparent`, `opaque` | `auto` | Omitted when `auto` |

`n` (batch count) is **not** exposed on generate — use `gpt-image-1-edit` Count or run
the node multiple times.

## Edit Params

| Param | Values | Default | Notes |
|---|---|---|---|
| `model` | same four as generate | `gpt-image-2.5-sunburst` | A saved GPT Image 1, 1 Mini or 1.5 moves to 2.5 Sunburst (OpenAI: Sunburst "for workflows where editing precision matters most"). |
| `n` | 1–10 | 1 | Omitted when 1. All returned images are kept: first on `image`, all on `images` (Array). |
| `size` | same as generate | `auto` | |
| `quality` | `auto`, `low`, `medium`, `high`, `xhigh`, `max` | `auto` | |
| `output_format` | `png`, `jpeg`, `webp` | `png` | |
| `background` | `auto`, `transparent`, `opaque` | `auto` | Omitted when `auto` |
| `mask` | optional PNG | — | Applied to first image |

## Not Supported

- DALL-E 2/3 — API retired 2026-05-12; node and handler branches removed
- `moderation`, `stream`, `partial_images` — gpt-image-2 only
- `output_compression` — not exposed on gpt-image-1 (consider if requested)

## Check Summary (2026-06-30)

| Check | Result |
|---|---|
| Generate params match registry | PASS |
| Edit params match registry (no dall-e-2) | PASS |
| `output_format` / `background` forwarded on generate | PASS |
| Edit `background` omits `auto` | PASS |
| Generate does not forward stray `n` | PASS |
| Missing API key error names `OPENAI_API_KEY` | PASS |
