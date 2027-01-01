# Nebula v0.2.1: models, prices and retirements

Vendor pages were read on December 31, 2026. The page behind each price is in
`backend/data/model_pricing.json`; the page behind each retirement is in
`backend/services/retired_nodes.py`.

## Rules used

- A saved choice moves to a new model only at the same maker and for the same job,
  at the same price or less where one exists. Where the maker has no such model,
  the node becomes a sticky note that says what happened and lists the files it had saved.
- A move that can cost more says so in the message shown when the project opens.
  `backend/data/move_prices.json` holds the old and new prices, and
  `services/move_costs.py` compares them for the node's own settings.
  `tests/test_move_costs.py` runs every move the code can make and fails on one
  with no prices, or on a dearer one whose message doesn't say so. See
  [Moves that can cost more](#moves-that-can-cost-more).
- The GPT-4 models never reasoned, so a node moved to GPT-6 Luna has reasoning
  effort set to None.
- A changed default applies to new nodes. A saved node with no model keeps the
  model it ran on (`PINNED_DEFAULTS`, params version 2). If that model is gone too,
  the node moves and the message says so. A test compares every default with
  v0.2.0's, so a changed default with no pin fails.
- A model or option with no published price stays unpriced. An agent has to ask
  before running it. When a person clicks Run, the button shows "+ unpriced" and
  the run starts, as in v0.2.0.
- A row the vendor page didn't confirm was left alone.
- A saved Gemini chat node with thinking off or unset gets the lowest level its
  new model allows, even if another model's level is still stored on the node.
  Gemini 3.8 Flash and 3.5 Flash-Lite can't turn thinking off,
  and the message says so.

## Moves that can cost more

Prices are from December 31, 2026. A price the vendor no longer publishes comes
from an archived copy or a dated listing, named in `move_prices.json`.

| From | To | Change |
|---|---|---|
| Seedance 1.5 Pro, sound off, with an end image | Seedance 1.0 Pro | about double |
| Seedance 1.5 Pro, sound on | Seedance 1.0 Pro | up to about 8% more, depending on size and provider |
| Hailuo 2.3 Fast, text to video | Hailuo 2.3 | $0.28 a clip instead of $0.19 |
| LTX Video 2 | LTX 2.3 | $0.08 a second at 1080p instead of $0.06 |
| Runway Gen-4 Aleph | Aleph 2.0 | $0.28 a second instead of $0.15 |
| Runway Veo 3 | Veo 3.1 | same rate; a 5-second clip becomes 6 seconds |
| Veo 2 | Veo 3.1 | $0.40 a second instead of $0.35 to $0.50 |
| Veo 3 at 4K | Veo 3.1 at 4K | $0.60 a second; no old price published |
| Sora 2 | Veo 3.1 Fast or Veo 3.1 | depends on size and provider |
| Imagen 4 | Nano Banana 2.1 | more for Imagen 4 Fast, and at 2K |
| GPT Image 1 Mini | GPT Image 2.5 | more at most sizes |
| GPT Image 1 and 1.5 | GPT Image 2.5 | may cost more when quality is Auto or above High |
| GPT Image 2 on fal, from February 10, 2027 | GPT Image 2.5 | may cost more at small sizes |
| GPT-4.1 nano | GPT-6 Luna | output $0.50 per 1M tokens instead of $0.40 |
| Gemini 2.5 Pro | Gemini 3.8 Flash | input $1.50 per 1M tokens instead of $1.25; output is cheaper |
| Gemini 4 Argon | Gemini 4 Carbon | can use more thinking tokens |
| Gemini 2.5 Flash TTS, from January 30, 2027 | Gemini 3.8 Flash TTS | $1.00 in and $18 audio per 1M tokens instead of $0.50 and $10 |
| Quiver Arrow 1, 1.1 and 1.1 Max | Arrow 2.5 | billed by tokens instead of fixed credits |
| Meshy 6 on a fal key, from January 28, 2027 | Meshy 7.5 | $1.20 textured instead of $0.80 |

## Retired nodes

22 nodes left the catalog (314 to 292).

- Moved to a current node: LTX Video 2 to LTX 2.3, and GPT Image 1.5 (generate
  and edit) to GPT Image 2.5.
- Became a sticky note: OpenAI TTS (it names ElevenLabs TTS and Gemini TTS),
  World Labs Environment and Export, Luma Ray 2 (three nodes), Pika 2.2,
  HunyuanVideo, and eleven Krea nodes.
- Seedance 1.5 Pro is off, and its node stays as "Seedance I2V". Where a saved
  1.5 or unset node goes depends on its sound (Justin, December 31, 2026):
  - Sound switched off: Seedance 1.0 Pro Fast, a new choice on the node. A
    5-second 720p clip costs about $0.11 instead of $0.13. Pro Fast takes every
    length, size, shape, seed and fixed camera the node offers, on fal and on
    BytePlus, but no end image. A node with an end image connected goes to 1.0
    Pro, which costs about double, and the message says why.
  - Sound on, or never set: Seedance 1.0 Pro, at about the same price. v0.2.0 made
    sound unless it was switched off. 1.0 Pro makes none; the message says so and
    names 2.0 Mini, which has sound.

  fal marks both 1.0 models as deprecated, with no date; BytePlus lists neither as
  retiring. New nodes start on 2.0 Mini.
- Meshy 5 moves to Meshy 6 Lite, as Meshy advises. Both take the same settings and
  cost the same credits. 6 Lite makes 2K textures only, so HD Texture is turned off.

## Update message, notes and copies

- The message about changed nodes stays with the project until the person closes
  it, across restarts and whichever way the project loads: open at startup,
  picked from the list, opened by an agent, or loaded from a graph file
  (`services/project_updates.py`, `updateNotice` on the project responses). It
  used to be a timed toast, and nothing showed it at startup. The page sends the
  person's token only on writes, so the server gives the notice on any read that
  isn't marked as an agent's; closing it still needs the token.
- A note lists what its node held: settings, typed links, text and file results,
  and each connection with the port and the other node's name. It lists up to 200
  results and says how many it left out.
- Agents read such a note without its text and file results, and its links without
  their query, as they read any other node. A setting named like a key or
  password isn't written to the note.
- Before Nebula changes a project, it saves an untouched copy in
  `projects/before-update/` in its state folder: `<id>.nebula`, then
  `<id>.2.nebula` and so on for later changes, such as a model that shuts down in
  January. A project that hasn't changed since its last copy isn't copied again.
- The message gives each copy's path. Load canvas replaces the open canvas, so the
  message says to make a new project first and load the copy there. This version
  makes the same changes to the copy it loads, so the full original is only
  readable in the file or in v0.2.0.
- Nebula keeps up to five copies per project: the first one and the newest. It
  never removes one that an open message names, so there can be more for a while.
  They are all deleted when the project is deleted for good. If a file can't be
  deleted then, Nebula tries again later.
- If a copy can't be saved, for example on a full disk or because Nebula can't
  read the folder, the project still opens and the message says there is no copy. A temporary file left by a crash is
  deleted at the next start.
- From January 28, 2027, a node saved with Meshy 6 gets a message with fal's new
  price for a textured model. A Meshy node saved with another choice, such as
  Latest, gets no message; its own text gives the price.
- An old World Labs run that Nebula was still protecting (an unfinished run, or an
  existing World ID on the node) keeps blocking a switch to another project, as in
  v0.2.0, until the person chooses Forget ID in Run history. The note keeps the ID.
- Run history from v0.2.0 that used a retired node says which node it was and
  what to use, instead of failing with a code error.

## Dated changes

| Date | What stops | What Nebula does |
|---|---|---|
| January 4, 2027 | WAN Animate on fal | Notice |
| January 6 | OpenAI TTS | Retired now |
| January 7 | Quiver Arrow 2 and Arrow 2 Telos | Moves to Arrow 2.5 and Arrow 2.5 Telos |
| January 8 | World Labs Marble | Retired now |
| January 14 | GPT-4o and GPT-4.1 chat | Date in the model list, then moves to GPT-6 Luna |
| January 16 | Topaz on fal | Notice |
| January 28 | Meshy 6 | Notice, then moves to `latest`. On a fal key, both Meshy nodes switch to `meshy/v7.5` that day |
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
- Hailuo 2.3 Fast has no text-to-video mode and left that node. A saved node moves
  to Hailuo 2.3.
- A Runway node saved with only a model uses that model's nearest size, since the
  new models don't all have the node's default size. Muse Video 2 with an image
  connected says that it takes text only.
- Gemini Embedding 2 is no longer sent `taskType`, which Google says not to use
  with it.
- Quiver Arrow Telos takes no sampling settings, and both new Arrow models cap
  output at 65,536 tokens. Requests now follow both rules.
- New fal model choices go through `execution/fal_model_routes.py`, which plans
  the endpoint and body for each model. They were checked against fal's published
  schemas with a one-off script that isn't in the repository. Three fields remain that fal doesn't list, and all three
  were sent before this release: `style_id` on Recraft V4, and `aspect_ratio`
  and `generate_audio` on Wan 2.6 image-to-video.
- The new choices put the frontend's startup set 628 bytes (gzip) over its
  budget. Runway Image's sizes are now built by a helper, which saved about 830
  bytes, so the limit didn't change.
- The Seedance split and the update message later put it 83 bytes over again. The
  project requests (`lib/projects.ts`) now load with the project store's flows
  instead of at startup; the one function Projects home draws with moved to
  `lib/projectCover.ts`. The limit is still the same.
- The app version comes from one constant (`backend/services/app_version.py`),
  including the version sent to agents.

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
- World Labs runs in progress. Neither node is registered to run, so a run that was
  under way when Nebula was updated can't be picked up again. The handler file
  stays, unused.
