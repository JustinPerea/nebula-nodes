# Nebula v0.2.1: models, prices and retirements

Vendor pages were read on December 31, 2026. The page behind each price is in
`backend/data/model_pricing.json`; the page behind each retirement is in
`backend/services/retired_nodes.py`.

## Rules used

- A saved choice moves to a new model only at the same maker and for the same job,
  at the same price or less where one exists. Where the maker has no such model,
  the node becomes a sticky note that says what happened and lists the files it had saved.
- Five moves can cost more. The message shown when the project opens says so:
  - GPT-4.1 nano ($0.10 / $0.40 per 1M tokens) to GPT-6 Luna ($0.10 / $0.50).
    OpenAI names GPT-5.6 Luna, at $0.20 / $1.20.
  - Gemini 2.5 Pro ($1.25 / $10) to Gemini 3.8 Flash, Google's named
    replacement ($1.50 / $7.50 from January 1, 2027).
  - GPT Image 1 Mini to GPT Image 2.5 Flare. OpenAI no longer publishes Mini's
    price.
  - Quiver Arrow 1.x to Arrow 2.5. Quiver moved from fixed credits to tokens.
  - LTX Video 2 to LTX 2.3 ($0.08 a second at 1080p).
- The GPT-4 models never reasoned, so a node moved to GPT-6 Luna has reasoning
  effort set to None.
- A changed default applies to new nodes. A saved node with no model keeps the
  model it ran on (`PINNED_DEFAULTS`, params version 2).
- A model or option with no published price stays unpriced, so the existing
  "no list price" confirmation applies.
- A row the vendor page didn't confirm was left alone.

## Retired nodes

22 nodes left the catalog (314 to 292).

- Moved to a current node: LTX Video 2 to LTX 2.3, and GPT Image 1.5 (generate
  and edit) to GPT Image 2.5.
- Became a sticky note: OpenAI TTS (it names ElevenLabs TTS and Gemini TTS),
  World Labs Environment and Export, Luma Ray 2 (three nodes), Pika 2.2,
  HunyuanVideo, and eleven Krea nodes.
- Seedance 1.5 Pro is off, and its node stays as "Seedance I2V". A saved 1.5 or
  unset node moves to Seedance 1.0 Pro, the only choice that costs no more. 1.0
  Pro makes no sound; the notice says so and names 2.0 Mini, which has sound and
  costs more. New nodes start on 2.0 Mini.

## Dated changes

| Date | What stops | What Nebula does |
|---|---|---|
| January 4, 2027 | WAN Animate on fal | Notice |
| January 6 | OpenAI TTS | Retired now |
| January 7 | Quiver Arrow 2 and Arrow 2 Telos | Moves to Arrow 2.5 and Arrow 2.5 Telos |
| January 8 | World Labs Marble | Retired now |
| January 14 | GPT-4o and GPT-4.1 chat | Date in the model list, then moves to GPT-6 Luna |
| January 16 | Topaz on fal | Notice |
| January 28 | Meshy 6 | Notice, then moves to `latest` |
| January 30 | Gemini TTS previews | Moves to Gemini 3.8 TTS |
| January 31 | ElevenLabs `music_v1` | Notice, then moves to Music v2.5 |
| January 31 | Krea's Meshy 7 | Notice |
| February 10 | GPT Image 2 | Notice, then moves to GPT Image 2.5 |
| February 26 | OpenAI speech-to-text and translate | Notice |
| March 1 | ElevenLabs sound effects v2 | Notice, then moves to v3 |
| March 15 | Gemini 2.5 Flash Image | Notice, then moves to 3.1 Flash Lite Image |

Meshy API v1 also stops on March 15, 2027. Every Meshy node depends on it and
says so. The move to v2 needs new request code, so it isn't in this release.

## Defaults

Moved: Claude Opus 5.6, GPT-6.2 Sol, Gemini 4 Carbon (chat and the moodboard
reader), Nano Banana 3, Recraft V4.1, Wan 2.7 image-to-video, Eleven v4, sound
effects v3, voice changer v2, Scribe v3, Jev 1.16.0, Arrow 2.5 and ElevenLabs
Music 2.5. On a maker's own key, Krea's Omni Flash 1.1 runs Gemini Omni 1.2
Flash, and Krea's Meshy 7 runs Meshy 7.1.

Kept, because the newer model costs more: Kling Motion 2.6 Pro, LTX 2.3 Fast,
PixVerse 4.5, Wan 2.6 reference-to-video, Seedream 4.5, Lyria 3 Clip, GPT Image
2.5 on the four OpenAI image nodes, Nano Banana on the Meshy image nodes, and
Seedance 2.0 text-to-video.

## Fixes found on the way

- fal's Kling V3 text-to-video endpoint ignores a start image. With an image
  connected, Nebula now calls the image-to-video endpoint.
- Veo 3.1 Lite on fal ran and billed as Fast. It now uses the Lite endpoint.
- Hailuo 2.3 Fast has no text-to-video mode and left that node.
- Quiver Arrow Telos takes no sampling settings, and both new Arrow models cap
  output at 65,536 tokens. Requests now follow both rules.
- New fal model choices go through `execution/fal_model_routes.py`, which plans
  the endpoint and body for each model. 887 bodies were checked against fal's
  published schemas. Three fields remain that fal doesn't list, and all three
  were sent before this release: `style_id` on Recraft V4, and `aspect_ratio`
  and `generate_audio` on Wan 2.6 image-to-video.
- The new choices put the frontend's startup set 628 bytes (gzip) over its
  budget. Runway Image's sizes are now built by a helper, which saved about 830
  bytes, so the limit didn't change.
- The app version comes from one constant (`backend/services/app_version.py`).

## Price file

`model_pricing.json` grew from about 1,530 rows to 1,900. The new rows price
nodes that had no price (12 nodes) and new model, size and quality choices, most
of them on Runway, Seedance and GPT Image. Rows for removed nodes are gone. On
Krea's gateway list only the eleven removed entries and two prices changed
(Nano Banana 2.1 and H3 Max Turbo).

Still unpriced: Wan reference-to-video, PixVerse V4.5 at 8 seconds, ElevenLabs
TTS, older Sync models, and Runway Seedream 5.5 at 4K. The Replicate FLUX Video
Upscale row is unchanged because Replicate's page gives two different prices.

## Left out

- Needs new request code: Kling 4, FLUX 3.1, Ideogram 4.6, Happy-Wan, Wan 3.0,
  Hunyuan3D 3.6, Grok chat, a gpt-transcribe node, World Labs Atlas, MiniMax H3
  on a MiniMax key, Meshy T2.5 and T3, Seedance 2.6 and Seedream 5.5 on a
  BytePlus key, Seedance 2.5 at 4K, LTX 2.5 on other LTX nodes, Seedance 2.6
  with images, and Recraft vector models.
- The full Krea catalog refresh. The sync script stops on a new pricing line and
  five unclassified inputs.
- Older defaults at Ideogram, FLUX 3, Runway TTS, Higgsfield, xAI, embeddings and
  prompt enhance.
- Replacements for WAN Animate, Topaz on fal, and OpenAI speech-to-text and
  translate. Those nodes carry a notice only.
- The World Labs handler and its recovery code stay, so a paid run already in
  progress can still be recovered.
