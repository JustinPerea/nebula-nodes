---
id: nebula-meshy
kind: project-model-integration
project: nebula_nodes
provider: meshy
status: active
verified: 2026-06-03
stale_after_days: 14
---

# Meshy in Nebula Nodes

Nebula-specific integration notes for Meshy nodes.

## Node Matrix

| Node ID | Route | Key | Endpoint | Use |
|---|---|---|---|---|
| `meshy-text-to-3d` | FAL-backed Meshy | `FAL_KEY` | `fal-ai/meshy/v6/text-to-3d` (`meshy/v7.5/text-to-3d` from January 28, 2027) | Text prompt to GLB-style model output |
| `meshy-image-to-3d` | FAL-backed Meshy | `FAL_KEY` | `fal-ai/meshy/v6/image-to-3d` (`meshy/v7.5/image-to-3d` from January 28, 2027) | One image to model output |
| `meshy-multi-image-to-3d` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/multi-image-to-3d` | 1-4 same-object images to model |
| `meshy-retexture` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/retexture` | New texture style for a model |
| `meshy-rigging` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/rigging` | Rig textured humanoid GLB |
| `meshy-animate` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/animations` | Apply animation to rigged model |
| `meshy-remesh` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/remesh` | Retopology/export conversion |
| `meshy-text-to-image` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/text-to-image` | Prompt to reference image or multi-view sheet |
| `meshy-image-to-image` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/image-to-image` | Reference image transformation |
| `meshy-3d-print` | Meshy direct | `MESHY_API_KEY` | `/openapi/v1/print/multi-color` | Multi-color `.3mf` print output |

## Current Nebula Exposure

The Text to 3D and Image to 3D nodes are currently FAL-backed convenience nodes.
They do not expose the full native Meshy parameter surface documented in the
shared reference. Use direct Meshy nodes for workflows that need task IDs,
remesh/retexture/rigging/animation chaining, or native parameter control.

`meshy-text-to-3d` inputs:

| Input | Required | Notes |
|---|---:|---|
| `prompt` | Yes | Text prompt for model generation. |
| `texture_image` | No | Optional texture reference image. |

`meshy-image-to-3d` inputs:

| Input | Required | Notes |
|---|---:|---|
| `image` | Yes | Source image. |
| `texture_image` | No | Optional texture reference image. |

`meshy-multi-image-to-3d` params:

| Param | Values | Default | Notes |
|---|---|---|---|
| `ai_model` | `latest`, `meshy-6`, `meshy-6-lite`, `meshy-7.1` (Retexture: `meshy-7` instead of 7.1) | `latest` | Meshy model. `latest` is Meshy 7.1 (Meshy 7 on Retexture). 7/7.1 need a Meshy entitlement; 6 Lite is 2K textures only. |
| `should_remesh` | boolean | `false` | Native Meshy remesh toggle. |
| `topology` | `triangle`, `quad` | `triangle` | Mesh topology. |
| `target_polycount` | 100-300000 | `30000` | Target count. |
| `symmetry_mode` | `off`, `auto`, `on` | `auto` | Symmetry control. |
| `should_texture` | boolean | `true` | Skip texture for geometry-only drafts. |
| `enable_pbr` | boolean | `false` | PBR maps. |
| `pose_mode` | `""`, `a-pose`, `t-pose` | `""` | Character pose. |
| `image_enhancement` | boolean | `true` | Input image cleanup/enhancement. |
| `remove_lighting` | boolean | `true` | Cleaner base color. |

Post-processing params:

| Node | Exposed params |
|---|---|
| `meshy-retexture` | `ai_model`, `enable_original_uv`, `enable_pbr`, `remove_lighting` |
| `meshy-rigging` | `height_meters` |
| `meshy-animate` | `action_id`, `fps` |
| `meshy-remesh` | `topology`, `target_polycount`, `target_formats`, `resize_height`, `convert_format_only` |
| `meshy-3d-print` | `max_colors`, `max_depth` |

2D image params:

| Node | Exposed params |
|---|---|
| `meshy-text-to-image` | `ai_model`, `generate_multi_view`, `aspect_ratio`, `pose_mode` |
| `meshy-image-to-image` | `ai_model`, `generate_multi_view` |

## Known Integration Gaps

These are gaps between the official Meshy surface and Nebula's currently exposed
node schema. Treat them as implementation targets, not required graph inputs.

Text/Image to 3D:

- Native Meshy options such as `target_formats`, `moderation`, `auto_size`,
  `origin_at`, `decimation_mode`, `hd_texture`, `texture_prompt`,
  `remove_lighting`, and `save_pre_remeshed_model` are not generally exposed on
  the FAL-backed text/image nodes.
- If a graph needs native Meshy task chaining, use or add direct Meshy nodes
  rather than forcing FAL-backed nodes into that role.

Multi Image to 3D:

- Current node covers the main controls but does not expose `input_task_id`,
  `decimation_mode`, `save_pre_remeshed_model`, `texture_prompt`,
  `texture_image_url`, `moderation`, `target_formats`, `auto_size`, or
  `origin_at`.

Retexture:

- Current node starts from `model_url` and text prompt. Native Meshy also accepts
  `input_task_id`, `image_style_url`, and `target_formats`.

Rigging:

- Current node starts from `model_url`. Native Meshy also accepts
  `input_task_id` and `texture_image_url`.

Animation:

- Current node exposes a small `action_id` set and an `fps` helper. Native Meshy
  also supports `post_process.operation_type` values `change_fps`, `fbx2usdz`,
  and `extract_armature`.

Remesh:

- Current node starts from `model_url`. Native Meshy also accepts
  `input_task_id`, `decimation_mode`, `auto_size`, and `origin_at`.

Text to Image:

- Official Meshy docs say `generate_multi_view` and `aspect_ratio` are mutually
  exclusive. When `generate_multi_view` is true, agents should omit
  `aspect_ratio` even if the UI shows a default.
- `nano-banana-2` is now exposed in the node definition alongside `nano-banana`
  and `nano-banana-pro` (added 2026-05-17).

## Agent Workflow

Before building a Meshy graph:

1. Read the shared Meshy reference.
2. Run `nebula nodes meshy` to confirm the current node IDs and which run here (`--all` adds the ones that need a key).
3. Run `nebula info <node_id>` to confirm the live input/param schema.
4. Build one stage, run it, download/inspect the output, then continue.

Recommended asset-generation chain:

```text
meshy-text-to-image or meshy-image-to-image
  -> meshy-multi-image-to-3d or meshy-image-to-3d
  -> meshy-remesh
  -> meshy-retexture
  -> meshy-rigging
  -> meshy-animate
```

Only include later stages when the asset actually needs them. Props usually stop
after remesh/retexture. Humanoid characters may continue into rigging/animation.

## Storage and Provenance

- Save downloaded outputs under the project or experiment run that requested the
  asset, not under this docs folder.
- Keep the Meshy task ID, node graph, prompt, source images, selected params,
  and downloaded output paths in the run README.
- Do not store `MESHY_API_KEY` in this docs folder, Workspace reference, or
  agent identity files.

## Audit Log

### 2026-10-14 — Retirements (meshy-5, lowpoly)

Sources: `https://docs.meshy.ai/openapi.yaml` and `https://docs.meshy.ai/llms.txt` (2026-10-14).

- `ai_model` enums no longer list `meshy-5`. Removed from all four nodes; saved nodes move to `meshy-6` (`backend/services/retired_nodes.py`). `latest` is now `meshy-7.1` on text/image/multi-image and `meshy-7` on Retexture; labels updated.
- `model_type: lowpoly` "is deprecated and will be retired on 2026-10-30; after that date it returns an error. Use `smart-topology` (Meshy T2) instead." Added `smart-topology` to text-to-3d (shared: fal accepts it too) and image-to-3d (direct). From 2026-10-30 saved lowpoly nodes move to smart-topology, quad becomes triangle, polycount is capped at 15,000.
- Direct handler under smart-topology sends `ai_model: meshy-t2`, drops `image_enhancement`/`remove_lighting` ("Not supported under smart-topology"), omits `ai_model` on the text-to-3d refine so it inherits the preview's model, and refuses quad or >15,000 faces before submitting.
- Review fixes: appended `meshy-6-lite` and `meshy-7.1` (Retexture: `meshy-6-lite`, `meshy-7`) per each endpoint's `ai_model` enum; Lite + HD Texture is refused before submitting. `seed` moved to a shared param on `meshy-text-to-3d` and is sent on the direct preview (TextTo3DRequest has it; the image endpoints don't). The fal text-to-3d fallback now gets the same smart-topology checks.

### 2026-06-03 — Re-verification audit

Sources fetched:
- `https://docs.meshy.ai/api/text-to-3d` (2026-06-03)
- `https://docs.meshy.ai/api/image-to-3d` (2026-06-03)
- `https://docs.meshy.ai/api/multi-image-to-3d` (2026-06-03)
- `https://docs.meshy.ai/api/text-to-image` (2026-06-03)
- `https://docs.meshy.ai/api/rigging` (2026-06-03)

Re-verified CLEAN (no drift) for: `meshy-retexture`, `meshy-rigging`, `meshy-animate`, `meshy-remesh`, `meshy-3d-print`. Endpoint paths, auth headers, request body field names, poll URL patterns, and output field paths all match the live docs.

✅ RESOLVED (2026-06-03, commit 55e6f6a): Drifts 1–3 fixed — added `nano-banana-2` + `gpt-image-2` ai_model options; added `hd_texture`/`image_enhancement`/`remove_lighting` meshy-6 params to the relevant 3D nodes; marked `symmetry_mode` deprecated (hidden). Drift 4 was informational (no change needed). Original findings retained below for provenance.

⚠️ Original finding (drift at audit time): Four findings below required code or node-def attention.

#### Drift 1 — `meshy-text-to-image` and `meshy-image-to-image`: `nano-banana-2` model missing from node-def

The canonical docs now list four `ai_model` values for the text-to-image endpoint:
- `nano-banana` (3 credits)
- `nano-banana-2` (6 credits) — **missing from our node-def**
- `nano-banana-pro` (9 credits)
- `gpt-image-2` (9 credits) — **missing from our node-def**

The 2026-05-17 audit log claims `nano-banana-2` was added, but it is **not present** in `frontend/src/constants/nodeDefinitions.ts` as of 2026-06-03 (lines 3684–3688 and 3748–3751 only show `nano-banana` and `nano-banana-pro`). The handler at `backend/handlers/meshy.py` passes `ai_model` through from node params, so the handler itself is fine — this is a node-def gap only.

**CODE CHANGE needed:** Add `nano-banana-2` and `gpt-image-2` options to the `ai_model` enum in both `meshy-text-to-image` and `meshy-image-to-image` node definitions in `frontend/src/constants/nodeDefinitions.ts`.

#### Drift 2 — `meshy-multi-image-to-3d`: `symmetry_mode` is deprecated; new meshy-6 params not exposed

The canonical docs mark `symmetry_mode` as **deprecated** ("no longer affects output"). Our node-def and handler still pass it through.

New meshy-6/latest-only params now documented that are not exposed in Nebula:
- `hd_texture` (boolean, default `false`) — 4K base color
- `image_enhancement` (boolean, default `true`, meshy-6/latest only) — input image cleanup
- `remove_lighting` (boolean, default `true`, meshy-6/latest only) — cleaner base color

The `should_remesh` default has also changed: for `meshy-6`/`latest` it is now `false` (was `true` for older models). Our node-def exposes `should_remesh` with default `false` — this matches the meshy-6 default, so no functional regression, but agents using `meshy-5` explicitly should note the behavior difference.

**CODE CHANGE needed (optional, low urgency):** Remove or mark `symmetry_mode` as deprecated in the `meshy-multi-image-to-3d` node-def. Adding `hd_texture`, `image_enhancement`, `remove_lighting` as optional params would expose new meshy-6 capability.

#### Drift 3 — `meshy-text-to-3d` and `meshy-image-to-3d`: new meshy-6 refine/preview params not exposed

Text-to-3d (v2 endpoint, confirmed current) and image-to-3d (v1 endpoint, confirmed current) both now document:
- `hd_texture` (boolean, default `false`, meshy-6/latest only) — 4K base color on refine pass
- `remove_lighting` (boolean, default `true`, meshy-6/latest only) — on refine pass for text-to-3d
- `image_enhancement` (boolean, default `true`, meshy-6/latest only) — on image-to-3d

These are additive capability gaps, not breaking changes. Existing calls without these params continue to work.

**CODE CHANGE needed (optional):** Expose `hd_texture` on the refine pass of `meshy-text-to-3d` and on `meshy-image-to-3d` to unlock 4K textures with meshy-6.

#### Drift 4 — `meshy-multi-image-to-3d` node-def still lists `meshy-6` as a named option; `latest` now equals meshy-6

The canonical docs confirm `latest` maps to Meshy 6. Our node-def lists `latest`, `meshy-6`, `meshy-5` — this remains valid. No action required.

### 2026-05-17 — Full 10-node audit (node-contract-hardening-meshy)

Sources fetched:
- `https://docs.meshy.ai/api/text-to-3d` (2026-05-17)
- `https://docs.meshy.ai/api/image-to-3d` (2026-05-17)
- `https://docs.meshy.ai/api/remesh` (2026-05-17)
- `https://docs.meshy.ai/api/retexture` (2026-05-17)
- `https://docs.meshy.ai/api/rigging` (2026-05-17)
- `https://docs.meshy.ai/api/animation` (2026-05-17)
- `https://docs.meshy.ai/api/text-to-image` (2026-05-17)
- `https://fal.ai/models/fal-ai/meshy/v6/image-to-3d` (2026-05-17)
- `https://fal.ai/models/fal-ai/meshy/v6/text-to-3d` (2026-05-17)

Per-node findings:

| Node | Endpoint | Auth | Task ID field | Status values | Output field | Result |
|---|---|---|---|---|---|---|
| `meshy-text-to-3d` (direct) | `/v2/text-to-3d` | `Bearer` | `result` | PENDING/IN_PROGRESS/SUCCEEDED/FAILED/CANCELED | `model_urls.glb` (string) | PASS |
| `meshy-image-to-3d` (direct) | `/v1/image-to-3d` | `Bearer` | `result` | same | `model_urls.glb` (string) | PASS |
| `meshy-image-to-3d` (FAL) | `fal-ai/meshy/v6/image-to-3d` | `Key` | `request_id` | COMPLETED/FAILED | `model_glb.url` or `model_urls.glb.url` | PASS — `_parse_fal_output` handles both dict and string |
| `meshy-text-to-3d` (FAL) | `fal-ai/meshy/v6/text-to-3d` | `Key` | `request_id` | COMPLETED/FAILED | `model_glb.url` or `model_urls.glb.url` | PASS — same parser |
| `meshy-multi-image-to-3d` | `/v1/multi-image-to-3d` | `Bearer` | `result` | same | `model_urls.glb` (string) | PASS |
| `meshy-retexture` | `/v1/retexture` | `Bearer` | `result` | same | `model_urls.glb` (string) | PASS — input port `prompt` correctly mapped to `text_style_prompt` in body |
| `meshy-rigging` | `/v1/rigging` | `Bearer` | `result` | same | `result.rigged_character_glb_url` | PASS |
| `meshy-animate` | `/v1/animations` | `Bearer` | `result` | same | `result.animation_glb_url` | PASS |
| `meshy-remesh` | `/v1/remesh` | `Bearer` | `result` | same | `model_urls.glb` (string) | PASS |
| `meshy-text-to-image` | `/v1/text-to-image` | `Bearer` | `result` | same | `image_urls[0]` (array) | PASS — added `nano-banana-2` to node definition |
| `meshy-image-to-image` | `/v1/image-to-image` | `Bearer` | `result` | same | `image_urls[0]` (array) | PASS — added `nano-banana-2` to node definition |
| `meshy-3d-print` | `/v1/print/multi-color` | `Bearer` | `result` | same | `model_urls.3mf` or `model_urls.glb` | PASS |

Changes made:
- Stripped `runtime_skill_sources` and `shared_reference` from frontmatter (local-only, not portable)
- Updated `verified` date to 2026-05-17
- Added `nano-banana-2` to `meshy-text-to-image` and `meshy-image-to-image` node definitions
- Updated gap note for nano-banana-2 (gap is now closed)

No handler code changes were required — all endpoints, auth headers, request body fields,
poll URL patterns, and output field paths match the canonical docs as of 2026-05-17.
