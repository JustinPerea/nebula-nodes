---
title: Kling 4, Flash and 4.5 Preview on fal
kind: contract-exemplar
contract_version: 1
handler_family: fal
handler_pattern: async-poll
nodes:
  - kling-v4-image
  - kling-v4
  - kling-v4-flash
  - kling-v4-5-preview
verified: 2026-12-31
pricing_verified: 2026-12-31
stale_after_days: 14
sources:
  - https://fal.ai/models/kling/v4/text-to-image/llms.txt
  - https://fal.ai/models/kling/v4/text-to-video/llms.txt
  - https://fal.ai/models/kling/v4/flash/text-to-video/llms.txt
  - https://fal.ai/models/kling/v4.5-preview/text-to-video/llms.txt
oracle:
  handler: backend/execution/route_clients.py
  tests:
    - backend/tests/test_fal_contract_fixtures.py
    - backend/tests/test_kling4_nodes.py
    - backend/tests/test_route_schema_coverage.py
  registry: backend/data/node_definitions.json
---

# Kling 4, Flash and 4.5 Preview on fal

## 1. Scope

Use the fal route of the new nodes. The [provider guide](../../model-providers/fal/kling-4.md)
lists the official schema, dates, rates and billing exceptions for each
path. Krea takes its own request fields and bills separately.

## 2. Inputs and settings

| Node | Prompt plus optional inputs | Starting output |
|---|---|---|
| `kling-v4-image` | Up to ten `images` | 2K, Auto |
| `kling-v4` | Start, middle and end frames, image and video references | 5 seconds at 1080p, SDR, 16:9 |
| `kling-v4-flash` | Start image or a video to edit, image and video references | 5 seconds at 720p, 16:9 |
| `kling-v4-5-preview` | Start and optional end, or up to nine reference images | 10 seconds at 1080p, 16:9 |

The minimum video duration is three seconds. The maxima are 30, 20
and 45 seconds respectively. A draft ID replaces all other inputs.

## 3. Execution

Resolve the full endpoint from the route table. Check the file limits
before uploading local media to fal storage. Submit one job to the
[fal queue](../03-handler-families/fal.md), poll it and fetch the result.

## 4. HTTP mapping

- Under `kling/v4/`, use `text-to-image` or `image-to-image` with
  `image_urls`. Send the resolution in uppercase.
- For video, use `kling/v4/`, `kling/v4/flash/` or `kling/v4.5-preview/`.
  Choose `text-to-video`, `image-to-video` or `reference-to-video`.
  Map frames to `start_image_url`, `middle_image_urls` and `end_image_url`
  where offered. Only Kling 4 takes middle frames on fal. References
  use `image_urls` and `video_urls`. Frame-only jobs omit `aspect_ratio`.
- Flash edits use `video-to-video` with `video_url`. Finishing a Preview
  draft uses `draft-to-video` with `draft_id` alone.

## 5. Output

Return `image` or `video`. A 480p Preview draft also returns its
`draft_id` as the Text output `draft_job_id`.

## 6. Edge cases

Use a fal connection for the explicit route. Stop on an end frame
without a start, middle frames without both ends or HDR at 720p.
A video input or a draft finish has an unknown duration at quote time.
Keep it unpriced. Finishing bills a separate 1080p job.

## 7. Parity checks

Each fixture joins one Text Input to the prompt with no saved model
settings except the provider. Compare the resulting JSON with
`test_fal_request_body_matches_fixture`. The [route tests](../../../backend/tests/test_kling4_nodes.py)
also check file limits and other input combinations against fal's
published schemas. All hosts in those tests are local fakes.

- [`kling-v4-image`](../../../contracts/fixtures/handlers/fal/kling-v4-image-request.json)
- [`kling-v4`](../../../contracts/fixtures/handlers/fal/kling-v4-request.json)
- [`kling-v4-flash`](../../../contracts/fixtures/handlers/fal/kling-v4-flash-request.json)
- [`kling-v4-5-preview`](../../../contracts/fixtures/handlers/fal/kling-v4-5-preview-request.json)

## 8. Minimal graph

```json
{
  "nodes": [
    {"id": "p", "definitionId": "text-input", "params": {"value": "Early light on a glass sculpture"}, "outputs": {}},
    {"id": "m", "definitionId": "kling-v4", "params": {"_provider": "fal"}, "outputs": {}}
  ],
  "edges": [
    {"source": "p", "sourceHandle": "text", "target": "m", "targetHandle": "prompt"}
  ]
}
```
