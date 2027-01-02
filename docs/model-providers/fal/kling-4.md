---
provider: fal
model: kling-v4-image, kling-v4, kling-v4-flash, kling-v4-5-preview
verified: 2026-12-31
stale_after_days: 14
---

# Kling 4 on fal and Krea

Each node offers fal first and Krea second. Choose Krea to spend its API
balance or workspace compute. Neither provider replaces an older Kling
node. These controls are also available to the CLI and MCP through the
same node definitions. On fal, prompts can have up to 50,000 characters
for Image, 26,000 for video on 4 or Flash and 52,000 on 4.5 Preview.

## Image

`kling-v4-image` returns one image from a prompt and up to ten reference
images. fal charges $0.063 for 2K, $0.094 for 4K or $0.157 for 8K.
Each reference adds $0.003. A connected port can carry several images, so
the estimate with references covers one to ten.
[Krea's image endpoint](https://www.krea.ai/docs/api-reference/image/kling-image-40.md)
uses [Krea API rates](https://www.krea.ai/app/api/pricing) of $0.056,
$0.084 and $0.14 respectively. The calculator shows $0.0588 to $0.084
for 2K with references, $0.0868 to $0.112 for 4K and $0.1428 to $0.168 for 8K.

## Video

`kling-v4` makes 3 to 30 seconds. Use a prompt, start and end frames, or
image and video references. Up to ten images can be connected in total.
fal can also use up to eight middle frames between the first and last.
A clip using only frames on fal takes its proportions from those frames.
`kling-v4-flash` makes 3 to 20 seconds at 720p. It can edit a source video.
With video on fal, turn on **Keep video audio** to use the first clip's sound.
The numbered references in the prompt follow wire order within each type.
Limits count the files that reach the card, including files sent through
Array Builder and Reroute. Nebula checks those counts before uploading.
Kling 4 and Flash take up to five video references, including an edit
source when present. The fal schemas below were checked January 1, 2027.

`kling-v4-5-preview` is labeled Preview. fal marks the listing public.
Use a prompt with a start image and optional end image, or connect up to
nine references. A 480p run returns the video and a draft ID. To finish
within 14 days, connect only the ID to another 4.5 Preview node on the
same account at 1080p. This bills separately for the original duration.
Auto follows the provider of the 480p card through Router, Reroute,
Array Builder with Array Selector or Text Iterator, and Combine Text
when it passes the ID through unchanged. The finishing card shows who
will receive the ID. A provider conflict stops the run before either
card starts. If a selection could send drafts from different providers,
connect them to separate finishing cards. For a pasted ID, choose the
provider that made it. The finish stays unpriced until Nebula knows
the original draft length. The finishing card’s video settings apply
only to new generations.

When Array Selector chooses a draft, each connected input keeps its
place in Array Builder, even if it produced nothing. Unconnected ports
don’t count. A finished video has no draft ID. Selecting one stops the
run before the first paid step. If an input turns out to be empty only
after earlier cards run, the finishing card stops there. Earlier cards
can still cost money. Arrays outside a draft selection keep their usual
behavior.

Rechecked January 1, 2027 against the [fal draft conversion guide](https://fal.ai/models/kling/v4.5-preview/draft-to-video/llms.txt)
and [Krea's Preview reference](https://www.krea.ai/docs/api-reference/video/kling-45-preview.md).

USD per second of output with no video input. Krea lists the rates for
[4](https://www.krea.ai/docs/api-reference/video/kling-40.md),
[Flash](https://www.krea.ai/docs/api-reference/video/kling-40-flash.md) and
[4.5 Preview](https://www.krea.ai/docs/api-reference/video/kling-45-preview.md).

| Model | Output | fal | Krea API |
|---|---|---|---|
| 4 | 720p | $0.157 | $0.126 |
| 4 | 1080p | $0.235 | $0.188 |
| 4 | 1080p HDR | $0.282 | $0.226 |
| 4 | 4K | $0.549 | $0.439 |
| 4 | 4K HDR | $0.627 | $0.501 |
| 4 Flash | 720p | $0.094 | $0.075 |
| 4.5 Preview | 480p draft | $0.066 | $0.0528 |
| 4.5 Preview | 1080p | $0.246 | $0.1968 |

With video input, add the output duration to the longer of the input and
output durations. Each billable second costs $0.094/$0.141/$0.329 on fal
or $0.075/$0.113/$0.263 on Krea at 720p/1080p/4K. Add HDR per **output**
second at 1080p/4K, $0.047/$0.078 on fal and $0.038/$0.062 on Krea.
Flash costs $0.063 on fal or $0.050 on Krea per billable second.
The estimate stays unpriced with video input because the source lengths
aren't available from the wires.

The [Krea OpenAPI](https://api.krea.ai/openapi.json) supplies each Krea
schema. The per-model pages above explain video billing that the price
points alone don't cover. [Krea announced](https://www.krea.ai/docs/changelog.md)
Kling 4 video on October 26, 2026 and HDR and 4K on November 27.
Krea API publication dates and retirement dates
for these endpoints were not found. Local media on fal use
[fal storage](https://fal.ai/docs/documentation/model-apis/fal-cdn.md).
The client checks the schema limits of 30 MB per image and 300 MB per
video before uploading the first file. All links checked December 31, 2026.

On fal, use 3–30 seconds per reference for Kling 4, up to 30 seconds
combined. Flash takes 3–20 seconds per clip and 20 seconds total including
the source of an edit. The video schemas list 23.9–60.05 fps, 700–4553
pixels on each side and an aspect ratio of 0.4 to 2.5. Nebula checks local
and inline metadata when available. It shows the limits for linked files
without downloading them. See the reference and edit schemas below,
checked again January 1, 2027.

## fal sources

The first link in each row gives fal's model listing. Dates come from the
listing's `date` and `publishedAt` fields. The other links give the request
schema and pricing for that exact path. All were checked December 31, 2026.

| Model ID | Date | Published | Inputs and price |
|---|---|---|---|
| [`kling/v4.5-preview/draft-to-video`](https://fal.ai/models/kling/v4.5-preview/draft-to-video) | 2026-12-14 | 2026-12-14 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4.5-preview/draft-to-video) · [Price](https://fal.ai/models/kling/v4.5-preview/draft-to-video/llms.txt) |
| [`kling/v4.5-preview/image-to-video`](https://fal.ai/models/kling/v4.5-preview/image-to-video) | 2026-12-14 | 2026-12-14 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4.5-preview/image-to-video) · [Price](https://fal.ai/models/kling/v4.5-preview/image-to-video/llms.txt) |
| [`kling/v4.5-preview/reference-to-video`](https://fal.ai/models/kling/v4.5-preview/reference-to-video) | 2026-12-21 | 2026-12-23 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4.5-preview/reference-to-video) · [Price](https://fal.ai/models/kling/v4.5-preview/reference-to-video/llms.txt) |
| [`kling/v4.5-preview/text-to-video`](https://fal.ai/models/kling/v4.5-preview/text-to-video) | 2026-12-14 | 2026-12-14 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4.5-preview/text-to-video) · [Price](https://fal.ai/models/kling/v4.5-preview/text-to-video/llms.txt) |
| [`kling/v4/flash/image-to-video`](https://fal.ai/models/kling/v4/flash/image-to-video) | 2026-09-28 | 2026-11-04 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/flash/image-to-video) · [Price](https://fal.ai/models/kling/v4/flash/image-to-video/llms.txt) |
| [`kling/v4/flash/reference-to-video`](https://fal.ai/models/kling/v4/flash/reference-to-video) | 2026-09-28 | 2026-11-04 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/flash/reference-to-video) · [Price](https://fal.ai/models/kling/v4/flash/reference-to-video/llms.txt) |
| [`kling/v4/flash/text-to-video`](https://fal.ai/models/kling/v4/flash/text-to-video) | 2026-09-28 | 2026-11-04 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/flash/text-to-video) · [Price](https://fal.ai/models/kling/v4/flash/text-to-video/llms.txt) |
| [`kling/v4/flash/video-to-video`](https://fal.ai/models/kling/v4/flash/video-to-video) | 2026-11-04 | 2026-11-04 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/flash/video-to-video) · [Price](https://fal.ai/models/kling/v4/flash/video-to-video/llms.txt) |
| [`kling/v4/image-to-image`](https://fal.ai/models/kling/v4/image-to-image) | 2026-11-11 | 2026-11-17 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/image-to-image) · [Price](https://fal.ai/models/kling/v4/image-to-image/llms.txt) |
| [`kling/v4/image-to-video`](https://fal.ai/models/kling/v4/image-to-video) | 2026-10-16 | 2026-10-21 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/image-to-video) · [Price](https://fal.ai/models/kling/v4/image-to-video/llms.txt) |
| [`kling/v4/reference-to-video`](https://fal.ai/models/kling/v4/reference-to-video) | 2026-10-16 | 2026-10-21 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/reference-to-video) · [Price](https://fal.ai/models/kling/v4/reference-to-video/llms.txt) |
| [`kling/v4/text-to-image`](https://fal.ai/models/kling/v4/text-to-image) | 2026-11-11 | 2026-11-17 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/text-to-image) · [Price](https://fal.ai/models/kling/v4/text-to-image/llms.txt) |
| [`kling/v4/text-to-video`](https://fal.ai/models/kling/v4/text-to-video) | 2026-10-16 | 2026-10-21 | [Schema](https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=kling/v4/text-to-video) · [Price](https://fal.ai/models/kling/v4/text-to-video/llms.txt) |
