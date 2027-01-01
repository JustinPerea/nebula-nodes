---
provider: bfl
model: flux-3-1-image, flux-3-1-video
verified: 2026-12-31
stale_after_days: 14
---

# FLUX 3.1 Image and Video

Checked on December 31, 2026 against the [BFL request schemas](https://api.bfl.ai/openapi.json),
[BFL release and price tables](https://docs.bfl.ai/release-notes.md)
and [Krea request schemas and prices](https://api.krea.ai/openapi.json).
BFL announced Image on December 3 and Video on December 9, 2026.
[Krea announced Image](https://www.krea.ai/docs/changelog.md) on
December 4, 2026. Krea API release dates and retirement dates for either
provider were not found.

Both nodes use BFL first in Auto. Choose Krea to use its API balance or
workspace compute. Quality and Fast use the same BFL path with different
values of `mode`. Krea appends `-fast` to its path for Fast. These are new
choices. A saved FLUX 3 node keeps its original model.

## Image

`flux-3-1-image` sends the prompt, aspect ratio, resolution, web search
preference and up to ten images. A mask counts as one of the ten. White
marks pixels that may change in the first image. Black protects pixels.
Matching the first image's aspect ratio also needs an image. BFL accepts
JPEG or PNG output and a safety tolerance from 0 to 4 without a special
policy. The BFL path is `/v1/flux-3.1-image`. Krea uses
`/generate/image/bfl/flux-3.1-image` with `image_urls` and `mask_url`.

[Image controls](https://docs.bfl.ai/flux_3_1/flux31_image_overview.md) ·
[Mask and editing guide](https://docs.bfl.ai/flux_3_1/flux31_image_edit.md)

USD per image on either API, including edits. The node starts at 1 MP.
The fixed sizes keep the cost known before a run.

| Mode | 1 MP | 2 MP | 4 MP | 8 MP | 12 MP | 16 MP |
|---|---|---|---|---|---|---|
| Quality | $0.030 | $0.042 | $0.060 | $0.130 | $0.203 | $0.280 |
| Fast | $0.015 | $0.024 | $0.040 | $0.066 | $0.089 | $0.110 |

## Video

`flux-3-1-video` sends the prompt, aspect ratio, resolution and 5 to 20
seconds. Animate a start image or mix up to eight references. Use
“image 1”, “video 1” and “audio 1” in the prompt. Each type follows the
order of its own wires. To edit a clip, use it as a video reference.

On BFL, each reference image or audio file can be up to 20 MB. Each video
can be up to 50 MB. Only the first 20 seconds of each video or audio clip
are used. Nebula checks local and inline sizes before encoding any local
file. It does not fetch remote links to check them. The reference guide
below was checked again on January 1, 2027.

BFL accepts `start_frame` or typed `references` at `/v1/flux-3.1-video`,
plus the same safety control as Image. Krea uses `start_image` or separate
arrays for each type at `/generate/video/black-forest-labs/flux-3.1-video`.

[Video controls](https://docs.bfl.ai/flux_3_1/flux31_video_overview.md) ·
[Reference inputs](https://docs.bfl.ai/flux_3_1/flux31_video_references.md) ·
[Editing and animation](https://docs.bfl.ai/flux_3_1/flux31_video_edit_and_animate.md)

BFL and the [Krea API calculator](https://www.krea.ai/app/api/pricing)
both list these prices in USD per output second. A start image uses
the text rate.

| Input | Mode | 720p | 1080p | 1440p | 2160p |
|---|---|---|---|---|---|
| Text or start image | Quality | $0.12 | $0.22 | $0.28 | $0.41 |
| Text or start image | Fast | $0.10 | $0.20 | $0.26 | $0.39 |
| References | Quality | $0.13 | $0.23 | $0.30 | $0.44 |
| References | Fast | $0.11 | $0.21 | $0.28 | $0.42 |

Estimates use the published list prices before launch discounts. BFL's
release notes list the last day of the 25% discounts as December 31, 2026
for Image and January 6, 2027 for Video. Workspace compute is separate.
