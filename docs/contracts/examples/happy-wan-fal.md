---
title: Happy-Wan and Happy-Wan Prime on fal
kind: contract-exemplar
contract_version: 1
handler_family: fal
handler_pattern: async-poll
nodes:
  - happy-wan
  - happy-wan-prime
verified: 2026-12-31
pricing_verified: 2026-12-31
stale_after_days: 14
sources:
  - https://fal.ai/models/alibaba/happy-wan/text-to-video/llms.txt
  - https://fal.ai/models/alibaba/happy-wan/prime/text-to-video/llms.txt
oracle:
  handler: backend/execution/route_clients.py
  tests:
    - backend/tests/test_fal_contract_fixtures.py
    - backend/tests/test_happywan_nodes.py
    - backend/tests/test_route_schema_coverage.py
  registry: backend/data/node_definitions.json
---

# Happy-Wan and Happy-Wan Prime on fal

## 1. Scope

Use the fal route of the new nodes. The [provider guide](../../model-providers/fal/happy-wan.md)
lists the official schema, dates, rates and billing exceptions for each
path. Krea takes its own request fields and bills separately.

## 2. Inputs and settings

Both nodes start at 720p, five seconds, adaptive proportions and
generated audio on. Duration runs from 2 to 45 seconds for Generate
and Extend. The nodes accept up to 50 image, 10 video and 10 audio
references. Prime adds 4K and offers HDR at 4K.

## 3. Execution

Validate the input set and the individual file sizes before uploading
local media to fal storage. Submit one job to the
[fal queue](../03-handler-families/fal.md), poll it and fetch the result.

## 4. HTTP mapping

Use `alibaba/happy-wan/` or `alibaba/happy-wan/prime/`. The `task`
setting selects a path. Send `generate_audio` as `audio` and Prime's
dynamic range as a boolean `hdr`.

| Input | Path suffix | Fields |
|---|---|---|
| Prompt | `text-to-video` | Duration, resolution, aspect ratio and audio |
| Frames | `image-to-video` | `start_image_url`, `end_image_url` or both |
| References | `reference-to-video` | `reference_image_urls`, `reference_video_urls`, `reference_audio_urls` |
| Edit | `edit-video` | First video as `video_url`, then references, no duration or aspect ratio |
| Extend | `extend-video` | First video as `video_url`, remaining videos as `reference_video_urls`, duration, no aspect ratio |

## 5. Output

Return the clip on `video`. Extend returns the new segment.

## 6. Edge cases

Use a fal connection for the explicit route. Allow an end frame alone.
Keep frames and references separate. Edit and Extend require a source
video. An input video adds billable time and stays unpriced when its
length is unknown.

## 7. Parity checks

Each fixture joins one Text Input to the prompt with no saved model
settings except the provider. Compare the resulting JSON with
`test_fal_request_body_matches_fixture`. The [route tests](../../../backend/tests/test_happywan_nodes.py)
also check file limits and other input combinations against fal's
published schemas. All hosts in those tests are local fakes.

- [`happy-wan`](../../../contracts/fixtures/handlers/fal/happy-wan-request.json)
- [`happy-wan-prime`](../../../contracts/fixtures/handlers/fal/happy-wan-prime-request.json)

## 8. Minimal graph

```json
{
  "nodes": [
    {"id": "p", "definitionId": "text-input", "params": {"value": "Early light on a glass sculpture"}, "outputs": {}},
    {"id": "m", "definitionId": "happy-wan", "params": {"_provider": "fal"}, "outputs": {}}
  ],
  "edges": [
    {"source": "p", "sourceHandle": "text", "target": "m", "targetHandle": "prompt"}
  ]
}
```
