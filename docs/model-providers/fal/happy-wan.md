---
provider: fal
model: happy-wan, happy-wan-prime
verified: 2026-12-31
stale_after_days: 14
---

# Happy-Wan and Happy-Wan Prime

`happy-wan` and `happy-wan-prime` offer fal and Krea in that order. Use
the same ports in the editor, CLI and MCP. A fresh node sends five
seconds at 720p on both APIs, even when a recipe omits those settings.
Prime adds 4K and 4K HDR.

- **Generate** makes 2 to 45 seconds from text, from a start or end frame
  or both, or from reference media. Frames and references are separate
  choices. Up to 50 images, 10 video clips and 10 audio files can serve
  as references.
- **Edit** keeps the first video's length. Use the other videos, images
  and audio as references. Duration and aspect ratio don't apply.
- **Extend** continues the first video by 2 to 45 seconds. Connect only
  videos and a prompt. The result contains the new segment. The source
  video counts toward the bill.

On fal the first clip is Video 1. The others keep their order from Video 2
on. Video has a 45-second total limit including the source. Audio has
its own 45-second limit. Generate takes videos of 2 to 45 seconds at
24–60 fps, up to 100 MB each. A separate video minimum and frame rate
for Edit and Extend were not found. Generate and Edit take WAV or MP3
tracks of 2 to 45 seconds, up to 15 MB each. See the schemas below,
checked again January 1, 2027.

Nebula checks local and inline file sizes and available metadata before
uploading to [fal storage](https://fal.ai/docs/documentation/model-apis/fal-cdn.md).
It shows the limits for remote links without downloading the files.

On fal, prompts can have up to 25,000 characters.
Krea uses one endpoint per model. All videos stay in `reference_videos`.
[HappyWan](https://www.krea.ai/docs/api-reference/video/happywan.md)
and [HappyWan Prime](https://www.krea.ai/docs/api-reference/video/happywan-prime.md)
give separate input and output prices. Their schemas are in the
[Krea OpenAPI](https://api.krea.ai/openapi.json). Publication dates for
Krea and retirement dates for both hosts were not found. Checked December
31, 2026.

## Prices

List rates in USD per second on both APIs. Input video uses the selected
output resolution. Input images, audio and turning on generated audio add
no charge. The card stays unpriced for edits, extensions and video
references because the wire alone doesn't give the source duration.
Workspace compute is separate. fal lists a 50% discount ending January
14, 2027 at 00:00 UTC. Estimates use the list rates so the discount
expiring cannot make the displayed estimate too low.

| Output | Happy-Wan output | Happy-Wan input | Prime output | Prime input |
|---|---|---|---|---|
| 480p | $0.05 | $0.05 | $0.068 | $0.0408 |
| 720p | $0.10 | $0.10 | $0.14 | $0.084 |
| 1080p | $0.20 | $0.20 | $0.28 | $0.168 |
| 4K | — | — | $0.51 | $0.31 |
| 4K HDR | — | — | $0.59 | $0.31 |

## fal sources

The first link in each row gives fal's model listing. Dates come from the
listing's `date` and `publishedAt` fields. The other links give the request
schema and pricing for that exact path. All were checked December 31, 2026.

| Model ID | Date | Published | Inputs and price |
|---|---|---|---|
| [`alibaba/happy-wan/edit-video`](https://fal.ai/models/alibaba/happy-wan/edit-video) | 2026-12-06 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/edit-video) · [Price](https://fal.ai/models/alibaba/happy-wan/edit-video/llms.txt) |
| [`alibaba/happy-wan/extend-video`](https://fal.ai/models/alibaba/happy-wan/extend-video) | 2026-12-06 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/extend-video) · [Price](https://fal.ai/models/alibaba/happy-wan/extend-video/llms.txt) |
| [`alibaba/happy-wan/image-to-video`](https://fal.ai/models/alibaba/happy-wan/image-to-video) | 2026-12-06 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/image-to-video) · [Price](https://fal.ai/models/alibaba/happy-wan/image-to-video/llms.txt) |
| [`alibaba/happy-wan/prime/edit-video`](https://fal.ai/models/alibaba/happy-wan/prime/edit-video) | 2026-12-07 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/prime/edit-video) · [Price](https://fal.ai/models/alibaba/happy-wan/prime/edit-video/llms.txt) |
| [`alibaba/happy-wan/prime/extend-video`](https://fal.ai/models/alibaba/happy-wan/prime/extend-video) | 2026-12-07 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/prime/extend-video) · [Price](https://fal.ai/models/alibaba/happy-wan/prime/extend-video/llms.txt) |
| [`alibaba/happy-wan/prime/image-to-video`](https://fal.ai/models/alibaba/happy-wan/prime/image-to-video) | 2026-12-07 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/prime/image-to-video) · [Price](https://fal.ai/models/alibaba/happy-wan/prime/image-to-video/llms.txt) |
| [`alibaba/happy-wan/prime/reference-to-video`](https://fal.ai/models/alibaba/happy-wan/prime/reference-to-video) | 2026-12-07 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/prime/reference-to-video) · [Price](https://fal.ai/models/alibaba/happy-wan/prime/reference-to-video/llms.txt) |
| [`alibaba/happy-wan/prime/text-to-video`](https://fal.ai/models/alibaba/happy-wan/prime/text-to-video) | 2026-12-07 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/prime/text-to-video) · [Price](https://fal.ai/models/alibaba/happy-wan/prime/text-to-video/llms.txt) |
| [`alibaba/happy-wan/reference-to-video`](https://fal.ai/models/alibaba/happy-wan/reference-to-video) | 2026-12-06 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/reference-to-video) · [Price](https://fal.ai/models/alibaba/happy-wan/reference-to-video/llms.txt) |
| [`alibaba/happy-wan/text-to-video`](https://fal.ai/models/alibaba/happy-wan/text-to-video) | 2026-12-06 | 2026-12-07 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=alibaba/happy-wan/text-to-video) · [Price](https://fal.ai/models/alibaba/happy-wan/text-to-video/llms.txt) |
