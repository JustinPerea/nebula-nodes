# Saved end images and new models in Nebula Nodes v0.2.2

The app, health check and agent connections report version 0.2.2. Saved
settings stay at parameter version 2 and runs stay at behavior version 1.

## Seedance connections

The choice between Seedance 1.0 Pro and Pro Fast still follows the v0.2.1
rule. A silent 1.5 Pro shot with an end image needs Pro. On December 31, 2026,
fal lists an optional end image on [Pro](https://fal.ai/models/fal-ai/bytedance/seedance/v1/pro/image-to-video/llms.txt)
and none on [Pro Fast](https://fal.ai/models/fal-ai/bytedance/seedance/v1/pro/fast/image-to-video/llms.txt).
The two pages give about $0.62 and $0.243 for five seconds at 1080p.
Retirement date for either model is not found on those pages.

- A project can hold a pasted or duplicated source and its wire in the
  browser snapshot alone. Startup now consults the same overlay saved in the
  before-update copy. An empty list of backend edge IDs means the browser
  owned every wire. A missing list means the backend owned them all.
- Only the owning project contributes wires. The lookup reads without restoring
  or upgrading the catalog. It supplies input names to the migration and never
  inserts a dangling edge or a browser ID into the live graph.
- Create and connect includes the new node’s incoming port. A source that
  becomes a note keeps the old connection in its history. That connection no
  longer picks a more expensive model or triggers advice to disconnect it.

The four cases in `test_seedance_connections.py` failed on v0.2.1 before the
fix, including a startup file from before the project ID was stored. The
checks use local files and an in-process test client. No generation ran.

## Startup with the larger catalog

The first build with 49 more Krea routes loaded 1,961,844 bytes at startup
(502,309 gzip). The limits stay at 1,870,000 and 491,400. Projects needs the
definitions, graph and incoming updates. It can wait to draw the canvas.
The renderer, library, Run toolbar and keyboard shortcuts now load together
on idle, or when the first project opens. A failed download leaves the way
back to Projects and a retry. The socket feeds for pins and proposals still
subscribe at startup.

With that split the same build loaded 1,783,493 bytes (445,396 gzip). The
startup test walks the renderer's imports too, so a new panel cannot slip
into that download. It failed before the split, as did the test that holds
the renderer open and checks that Run cannot appear in the meantime.

## Krea refresh

On December 31, 2026 the [Krea OpenAPI document](https://api.krea.ai/openapi.json)
listed 147 generation routes, up from the 98 shipped in v0.2.1. The 49 new
ones comprise 18 image, 20 video, 5 audio, 1 enhancement and 5 3D routes.
The pinned catalog records the operation IDs (paths), request schemas, date
checked and document hash. Individual release dates were not found in that
document. Two reads returned different example seeds for FLUX Dev and
different hashes. The interface keeps the existing seed, aspect ratios and
order in the picker. An absent audio setting on a saved Seedance 2.5 node
stays absent when the BytePlus adapter builds its request.

- All 11 Krea routes that closed were already retired in v0.2.1. The shared
  fixture now names all 11. The browser ignores their lost outgoing wires
  when choosing Seedance settings for an old run, and keeps the original
  record. A full sync stops if a missing route has no Python migration
  and shared replay case.
- [Krea's deprecations](https://www.krea.ai/docs/developers/deprecations.md),
  read the same day, name January 31, 2027 for Meshy 7. Until then the old
  route runs 7.5 with the old remeshing behavior. Switching it now would
  change the output. H3 Max accepts fewer references. Old connections stay
  visible so the person can choose which to disconnect before submission.
- The [Krea 2 pricing guide](https://www.krea.ai/docs/developers/krea-2/overview.md#pricing)
  now names Turbo. Its $0.015, $0.0175 and $0.020 rates for text, style
  references and moodboards match the medium-turbo endpoint. The sync
  checks all three tiers. The guide download and refresh also worked from
  the script in an isolated copy.
- At this step, 20 of the additions have USD rows from the operation's
  `x-krea-pricing`. Four use billing quantities the request doesn't state.
  For the other 25 the price was not found in that document. The API
  calculator fills some of these gaps below. A video reference on Muse 2,
  a HappyWan edit or extension, and finishing a Kling 4.5 draft cannot be
  quoted by the requested output duration alone.
- Scribe returns text and timed words instead of a file. Its media type
  can come from a wire. Layer jobs keep the stacking order. A composition
  plan and seed stay on Krea for Music v2 and v2.5, as do the new draft ID,
  MOV and 4K settings on Seedance 2.5. The sync classifies all five new
  complex inputs, including the replacement images on Video Swap.

The new generator, request, result, price, replay and required-field tests
failed before the corresponding changes. The tests use fixtures and local
mocks. No provider job was submitted.

The shipped pricing test caught two unpriced initial choices. Krea lists
quality rates for Tripo H3.5 geometry and P2 textures, but a default was
not found for either field. New nodes start at Standard. The gateway sends
that selection even when a recipe leaves the field out. Both sparse request
tests first failed on the absent fields.

## FLUX 3.1

[Inputs, prices and sources checked December 31](../model-providers/bfl/flux-3-1.md).
The old FLUX nodes keep their IDs and request shapes. Both new nodes
start on BFL with a maker key and share one speed control across BFL
and Krea. The catalog checks both Krea paths against their schemas.
The gateway checks the speed before dropping it from the body.

The new routes opt in to sending the displayed defaults. Otherwise BFL
could pick an automatic size or duration on a sparse CLI or MCP recipe.
The node offers the six priced image sizes and whole seconds for video.
Custom dimensions, auto duration and bounding boxes are outside these
controls. An audio reference alone changes BFL's video rate. A start
image leaves it at the text rate.

The schema and sparse recipe tests and the shared Python and TypeScript
price cases failed before adding the nodes. The requests went to local
mocks. Both providers' image prices match at every size and speed.

## Kling 4, 4 Flash and 4.5 Preview

[Provider listings, publication dates, request schemas and prices](../model-providers/fal/kling-4.md)
were checked on December 31. The fal listings mark the endpoints public.
The Preview label stays in the name. Image has its own node. The three
video nodes choose the fal endpoint from the connected inputs. Krea
keeps one endpoint per model. fal and Krea already have connections in
Nebula. This change adds no provider or credential type.

A connected draft ID is the only input allowed for a finish. The second
run bills at the full rate for the original length. No price is guessed.
Both Kling 4 and Flash change the seconds billed for video inputs. Krea's
model pages explain this extra charge even though the OpenAPI price
points list only the output duration. Video inputs stay unpriced.
Multi-shot, fal elements and custom voices are outside these controls.

The mocked requests for all 13 fal paths and four Krea paths, draft output,
file limits, route blocks and shared price cases failed before their changes.
The tests compare every Krea point with the displayed output-only rate.

## Happy-Wan and Prime

[Dates, schemas and rates](../model-providers/fal/happy-wan.md) were checked
December 31. The first video is the source in Edit or Extend. A reference
set stays together on Krea. fal takes the first video separately. The
other videos keep their order. Both nodes allow a last frame alone, which
fal specifically supports. The earlier nodes' frame checks stay in place.

The two providers' list rates agree at all 352 published Krea output
points. fal's temporary 50% discount isn't built into an estimate that
will outlast it. An input video adds a charge and keeps the estimate
unpriced. The 44 request, file limit, combination and pricing tests and
the shared price cases failed before adding these nodes.

## Ideogram 4.6

[Request fields, prices and release dates](../model-providers/ideogram/4-6.md)
were checked on December 31. The four new nodes use the v2 API. Older
Ideogram nodes still use their original endpoints. All but Remix have a
Krea route. Generate and Precise Edit start at Medium on both providers.
Remix starts at High. The description explains that Ideogram saves the
source image to the account. Layerize requests private output. No public
sharing option is offered.

The canvas uses black for the area to edit. Krea expects the opposite
polarity, so only its request inverts the mask. Layer details use local
image references and the same pixel boxes across providers. Fixed output
sizes use multiples of 32 and stay within their listed billing tier.
When a source determines the size, show the published range.
The main price table omitted Layerize. [Its own page](https://ideogram.ai/models/ideogram-4.6-layerize/)
on December 31 gives $0.04 plus $0.03 per foreground layer up to 30
at either size. The same price case failed in Python and TypeScript
before the direct route showed $0.04 to $0.94.

The 24 local tests first failed on the missing nodes, requests or layer
coordinates. The shared price cases failed in both languages before the
tables existed. The cross-provider test now covers multipart uploads
and the draft-only input as well as the new JSON schemas. The catalog
ends at 147 Krea routes, 130 standalone and 17 on shared nodes.

## Request examples

The contract inventory initially reported all six new fal nodes as
missing examples and fixtures. The six prompt-only cases failed before
the fixture runner recognized them. They now exercise defaults through
the real router and a mock queue. The inventory lists both an example
and a request fixture for each. Separate schema tests cover the media
inputs and alternative providers.

## Krea API prices beyond the OpenAPI document

[Krea's billing guide](https://www.krea.ai/docs/developers/api-keys-and-billing.md)
links to the [API calculator](https://www.krea.ai/app/api/pricing). Checked
both on December 31, 2026. Of the 49 new routes, 38 now have a USD price
or a range for at least one setting. An estimate uses only the selected
provider. The calculator confirms the FLUX 3.1 Video and Ideogram Generate
and Precise Edit rates, prices Layerize at $0.37 and covers Kling 4 Image
with zero, one, five and ten references.

The sync supplements missing prices for Meshy 7.1, two background
removers, Sound Effects v2, Seedance 2.5 Flash, 2.6 and 2.6 Flash, and
Gemini Omni Flash 1.2. It checks every combination before mapping the
Hunyuan3D 3.6, Qwen Image 3.5 and Seedream 5.5 ranges. The calculator
explains that Wan 3.0 and Prime add rounded-up video input seconds.
Their output prices apply only without video input. A blank duration
on Sound Effects v2 quotes the full 0.5 to 22 second range. The new
pricing cases failed before these changes and pass in both languages.

Video Swap's price was not found. Unknown token counts, input lengths or
character counts leave the other ten additions unpriced. Workspace compute
remains separate. [Krea's changelog](https://www.krea.ai/docs/changelog.md)
dates product changes separately from the API schemas. Neither a product
announcement nor a calculator row adds a route to the catalog.

## Check text lengths before uploading

The 22 fal endpoints that take a prompt now check its length before
uploading any media. The tests read each endpoint's own published limit
from the pinned schema. Each failed with one extra character before the
change. The Ideogram Layerize test also reached the mock host with 2,049
characters. It now stops at the documented 2,048. The focused handler,
route client, Kling and Happy-Wan files passed after the change.

With the new nodes, the startup set measured 1,797,406 bytes raw and
447,589 compressed. The entry measured 203,676 and 67,196 respectively.
The existing budget, dev-only and recovery checks passed.

## Imports with fractional seconds

Krea's December 31 schemas now require whole seconds on [Seedance 2.0](https://www.krea.ai/docs/api-reference/video/seedance-20.md),
[Fast](https://www.krea.ai/docs/api-reference/video/seedance-20-fast.md),
[Mini](https://www.krea.ai/docs/api-reference/video/seedance-20-mini.md)
and [2.5](https://www.krea.ai/docs/api-reference/video/seedance-25.md).
In v0.2.1 a project could store 5.5. With integer controls the graph
importer refused the entire project. All four imports failed with 400
before the fix. The generator keeps the prior number type with a
one-second step. Each import now exports 5.5 unchanged. A job stops
before upload with a request to pick whole seconds. The four request
tests also failed first. The gateway sends a whole value as an integer.

The [Krea schema](https://api.krea.ai/openapi.json) also supplies new prices
on two existing nodes. [SeedEdit](https://www.krea.ai/docs/api-reference/image/seededit.md)
costs $0.05 per request. [H3 Max Camera Controls](https://www.krea.ai/app/api/models/video/minimax/h3-max-camera-controls)
costs $0.1875, $0.30 or $0.60 for five seconds at 480p, 768p or 1080p.
[Wan 3.0](https://www.krea.ai/docs/api-reference/video/wan-30.md) keeps
the previous $0.75 for five seconds at 720p without video input.
Prices for ten seconds at 1080p were not found on [Hailuo 02](https://www.krea.ai/docs/api-reference/video/hailuo-02.md),
[2.3](https://www.krea.ai/docs/api-reference/video/hailuo-23.md) or
[2.3 Fast](https://www.krea.ai/docs/api-reference/video/hailuo-23-fast.md).
That combination stays unpriced. Checked December 31, 2026.

The Krea route test now supplies an example port when the schema
requires one of two inputs, like Kling 4.5 Preview's prompt or draft ID.
It still checks that the handler supplies any required control defaults.
The copy check also caught the capitalization in both providers' messages
for the 4K and very low quality combination. Both use sentence case now.

## Typed video durations

A CLI or MCP recipe can set a value outside the range of a canvas
control. Tests for all six new video nodes caught the router accepting a
duration below the minimum. The two providers on each node now apply
the same whole-second limits as the control. The tests cover the two
endpoints of each range, both sides outside the range and a fraction.
The route and request-schema tests passed in Python, as did the shared
route table and route selector checks in TypeScript.

## Catalog coverage

The node name and video quality tests each counted 292 definitions.
Both failed at 340 after this change. They now cover all 340, including
36 new standalone Krea nodes and 12 new model nodes. All 28 tests in
those files pass.

## Replay and lost outputs

The shared fixture now includes the eight other nodes that became notes
and the three older Krea nodes that moved to FLUX. The latter kept their
video output and lost the list, artifacts and job. Those wires can remain
in a run record even though they cannot supply an end image.

All 29 cases failed with the v0.2.1 Python migration. They pass with the
startup fix. Browser replay still failed 18 of them after the first Krea
change. It now checks each surviving input once, using the same rule.
A second wire that still supplies the end image keeps the shot on Pro.
The history retains the original wires. Both migration files passed,
along with the v0.2.1 model tests.

## Error messages

The first wording check caught five errors with no message for the
person and three messages that did not quote the field labels. Krea now
names the settings to change and says when the request stopped before
submission. If Ideogram returns an incomplete layer file, Nebula points
to the account result before the person pays for another run. The
wording tests and the affected handler tests pass.

## Cost in the Krea inspector

At 390 pixels the toolbar hides the selected run’s price. A card
with a provider picker still lists its prices there, but a Krea card
with one provider had no other price in view. The inspector now shows
the selected node’s share of the estimate. That covers 36 new cards
and 70 existing ones, including Krea 3D Export and Krea Usage.

The line comes from the same run summary and money formatter as the
toolbar. It includes batch repeats and leaves out upstream costs.
A missing amount reads “Unpriced”. A Krea plan selection remains
“Krea plan” even before the price table loads. This is a display
change only. Saved values, billing, provider choice and confirmation
rules stay the same.

Five new inspector cases failed before this change. They cover old and
new nodes, an unknown charge, different billing choices and a run where
the total includes another node. The focused inspector, layout and
run estimate tests pass.

## Provider counts and canvas layering

The provider catalog checks expected six Black Forest Labs nodes and now
count eight, including both new FLUX 3.1 nodes. The settings example still
names FLUX 3 Image. The cursor test checked that the toolbar mounted
directly in App. It now checks the workspace fragment there and confirms
the toolbar is a sibling of the canvas, outside React Flow’s stacking
context. All 24 checks in the two files pass.

## Video charges that depend on a connected clip

The provider picker showed a dash when a clip or draft changed the rate
and the table could no longer give a price. It now says “Unpriced” for
that case, including in Auto when the route is available. This uses the
same connected port rules as the estimate. The plan and unavailable
routes keep their dash. Five cases covering Kling 4, Flash, 4.5 Preview,
Happy-Wan and Prime failed before the change. All 53 picker logic tests pass.

The architecture guide still counted 292 nodes. A catalog test now compares
its total with the loaded registry. It failed at 292 and passes at 340.

## Video Swap model and resolution

The narrow screen check showed request IDs in Video Swap’s menu. The
generator now uses the model names and keeps their values.
[Krea’s November 20 announcement](https://www.krea.ai/docs/changelog.md)
requires a paid plan. The [Video Swap guide](https://www.krea.ai/docs/api-reference/video/video-swap.md)
lists the extra fee per second for all but Recast. The amount was not
found. Both pages were checked December 31, 2026.

The schema lists every resolution in one menu. The guide restricts each
model to a subset and says Recast would turn 720p into 768p. Nebula now
stops before upload so the person can choose the size. The name test and
eight resolution cases first failed on the generated labels and on
requests that would have used an unsupported or different size.

## Sound Effects v2

The Run chip and inspector round the top of this range to $0.04.
[Krea’s calculator](https://www.krea.ai/app/api/pricing) lists $0.002
per second and the [request guide](https://www.krea.ai/docs/api-reference/audio/elevenlabs-sound-effects-v2.md)
allows 0.5 to 22 seconds. Both were checked December 31, 2026. The
inspector also gives the exact rate and $0.044 maximum per clip. The
generator uses the same rate and duration limit as the price table.
A test against the estimate first failed on the missing note.

## Full-suite checks on January 1, 2027

The first CI run found four failures. Both router checks still expected
the previous list. The list now names all 12 new route-table nodes.
The generated examples of why a run cannot start were also stale. The
generator takes the first model in sorted order for each message, which
now includes FLUX 3.1 Image. The contributing guide now lists this step.
The router tests, generated file check and 141 browser cases passed locally.

Returning from the Commons-off view can be the first time a project
loads the canvas. The test read the page before the deferred renderer
arrived. Both Commons navigation tests now wait for the canvas they
assert on. They keep React Flow’s provider for the Updates panel and
start with the saved cost preference. All nine cases passed. These
changes affect tests and documentation only.

## January 1, 2027 review fixes

[Preview draft routing and billing](../model-providers/fal/kling-4.md)
follow a direct Draft ID connection or a chain of Reroutes. A provider
mismatch stops validation and the engine before the first paid step.
Auto uses a run-specific copy, so the saved provider and duration stay
unchanged. A restored draft output also carries the provider for the
router to check. Only a 480p source in this run supplies a known length.
The regression tests reproduced the wrong provider and missing length
before the change, with both providers simulated.

The router checks the number of files on every media port before any
client can upload. Its count includes files from Array Builder and Reroute.
The [Kling schema limits](../model-providers/fal/kling-4.md) reproduced
at 11 images, 10 Preview images and six videos. The tests also cover the
exact boundary and every multiple media port on the twelve curated nodes.
Route rules still check combinations such as a source plus references.

[Precise Edit](../model-providers/ideogram/4-6.md) passes the source
dimensions to the same mask check on both providers. The Krea test
reached the upload stub with the wrong dimensions before the fix. A
matching four-level mask still selects the same pixels on each provider.

A missing price table used to remove the cost question. Run node, Run
canvas, cluster runs, Cinema shots and both History actions now ask about
every billable item without a reliable maximum. History checks the saved
request, even when the open canvas has changed. The prompt distinguishes
the listed subtotal from the unknown total. A complete estimate still uses
the person’s threshold. A workspace plan keeps its own billing class.

The backend prices the requested scope again after validation. An open
amount returns a one-use decision tied to the workspace, inputs, connections,
chosen routes, repetitions and estimate. Decisions last five minutes and
stay in memory as digests. A matching question the person already accepted
covers the retry. A changed amount or different missing charge needs a new
decision. A lost response never triggers a retry. Agents still use proposals,
including when all dollar limits are off. An existing daily-total proposal
already in progress must not be submitted a second time.

Price maximums round up after multiplication. Chips retain the design’s
cent precision and round ranges outward. More precise figures stay in the
details. A three-clip run at $12.39 per clip now shows $37.17. Settings
and amounts already spent keep their own formatters. A provider charge
less than a millionth above a confirmed amount still needs a fresh OK.

In the agent catalog, rounding at four decimal places understated eight
default route estimates and could label a small positive price as free.
Catalog lookups now keep the same six places as run estimates. CLI prices
and proposals round maximums up at display time. An incomplete proposal
calls the listed amount a subtotal. No provider rate changed.

An input measurement resolves the quantity only. If the rate remains
unconfirmed, both the Run and proposal tooltips name the card and explain
why the total is open. A quick run of SeedVR2 at a known size now shows
the estimated subtotal and asks for a proposal even below the limit.
The threshold tests cover the same amount with a confirmed fixture rate.

Rechecked January 1, 2027 on the published rate pages.
[fal Kling 4](https://fal.ai/models/kling/v4/text-to-video/llms.txt)
lists $0.235 per second at 1080p.
[Krea Kling 4](https://www.krea.ai/docs/api-reference/video/kling-40.md)
lists $0.439 per second at 4K SDR and
[Happy-Wan Prime](https://www.krea.ai/docs/api-reference/video/happywan-prime.md)
lists $0.59 per second at 4K HDR.
[Krea’s price list](https://www.krea.ai/app/api/pricing) shows $0.002 per
second for Sound Effects v2 and Qwen Image 3.5 starting at $0.012 for 1K
and $0.024 for 2K. The [Krea schema](https://api.krea.ai/openapi.json)
sets the sound clip range at 0.5 to 22 seconds. A publication date for
each rate was not found.

Search, History, run proposals and graph actions now wait for the canvas
to mount. A loaded script can still fail while drawing the workspace, so
the check lasts until React has committed the canvas. A second check at
submission covers a run paused for input or a price decision. Other studios
continue to work without the canvas renderer. In production Chrome, a held
then rejected import blocked all four Search and History attempts. After
Try again, the keyboard shortcut completed one local Text Input run.

The card, inspector and Create controls explain what happens to uploaded
and generated files for the active route. The same notice appears after
reopening a project. It follows Auto, a connected draft or a switch between
Krea API balance and workspace compute. It does not alter the request or
save a new preference. [Provider file access](../PROVIDER-FILES.md) links
the pages checked on January 1, 2027 and separates what each provider says
about result links, account storage and feed publication.

The reference checks use the files that reached the model after arrays
and reroutes. [FLUX 3.1](../model-providers/bfl/flux-3-1.md) checks the
whole list before encoding any file. [Kling](../model-providers/fal/kling-4.md)
and [Happy-Wan](../model-providers/fal/happy-wan.md) use local or inline
metadata before the first fal upload. A repeated clip counts each time,
even when uploaded once. Remote links are never fetched for this check,
and missing metadata stays unknown. The inspector lists the limits on
the active route. Header values are never used to approve a price.

At phone width the cost label wraps between words. With a cost on Run,
the Canvas actions menu keeps its icon and accessible name. The inspector
uses an opaque surface so that text behind its fields cannot show through
in a build that drops a blur declaration. Long default names wrap within
the existing card. Over an image preview the header grows upward. A
custom label still has the model name in its rename hint. No labels,
node widths or positions are rewritten in saved projects.

The [Krea schema](https://api.krea.ai/openapi.json), checked January 1,
2027, sets a 0.001 minimum and 0.01 default for duplicate sensitivity on
five Topaz cards. The generator uses a step that includes the minimum,
maximum and default. It carries Krea’s visibility conditions into the
existing inspector and Create logic. It leaves saved values alone.

The generator now supplies a valid example for every JSON field, including
the 42 array fields on 26 new cards. File lists suggest a connection first.
The inspector offers the example even when a saved value fills the box.
Schema checks cover every example. The audio comparison again exercises
Wan 3.0 and now also Prime at every one of their 87 no-clip prices.
Both use resolution and billable seconds. A reference video stays unpriced.

[Layerize](../model-providers/ideogram/4-6.md) now uses the same stacking
order for the local images and the optional boxes in Krea’s general job
format. Only the source canvas or the base image supplies dimensions.
Synthetic responses cover both published formats and missing metadata.
No live job was needed.

The check for requests limited to the person could no longer follow the
three run paths through a closure. Both submissions now pass the path
directly to the same function. The existing checks can follow the first
request and its cost decision without an exception list. The mixed-cost
test now pairs an unpriced Grok image with a priced five-second clip.
Two unpriced images could never verify the subtotal.

A paid Moodboard read uses the same agent spending check. An absent or
unconfirmed price therefore stops the read even when limits are off.
The CLI and MCP instructions point to the free estimate check before
retrying. Raising a budget cannot supply a missing price. Cards now spell
out seconds and the ends of clip ranges in preflight errors.

The full suites exercised missing-price decisions during Cinema runs,
possible account charges on Idol and upscales with an unconfirmed rate.
Those fixtures now answer only the expected question before checking the
original run, delete, undo and cache behavior. The provider schema check
uses a real two-pixel source matching the mask on both Precise Edit routes.
The Jev lookup cases keep sub-cent rates and the placeholder row agrees
with the confirmed maximum.

In production Chrome, the provider notice and clip limits ran together
when both wrapped at 390 pixels. Each now has its own block. A finishing
card with a saved duration of five seconds still showed that value even
when the draft ran for 13. The inspector now states the original length
beside the price when known. Removing the wire leaves the saved controls
unchanged.

The 48-card canvas also put a port label behind the amount on Run when
the built toolbar lost its blur. The price uses the same opaque fill as
the inspector. The rest of the toolbar keeps its existing surface.

## January 1, 2027 second review

### Spending limits

Ten independent $0.10 lines added up just short of $1 in the browser and
in the agent check on both v0.2.1 and the first revision after review.
Sum prices in decimal units and compare before rounding for display.
Reaching a per-run limit asks for approval. Spending exactly the remaining
session or daily allowance still fits. CLI and MCP examples now keep every
target so the proposed run matches the requested run.

### Canvas actions from a studio

Search, History and proposal runs need the canvas to be open, even in
Creator Studio and Moodboard. v0.2.1 allowed Run canvas there but loaded
the renderer eagerly. The failed deferred load is specific to this PR.
The store and the last check before sending a run use the caller’s action.
Cinema and Creator Studio can still generate while the canvas is closed.

### Files in retired notes

When a retired node becomes a note, its file names remain in the text.
A ZIP includes only structured file references. On a successful export,
one sentence explains that files listed only in those notes stay on this
computer. The archive and migration are unchanged.
[Issue #335](https://github.com/JustinPerea/nebula-nodes/issues/335) covers
carrying the original media with the ZIP.

### January 1 · Preview IDs passed through other cards

The card, estimate and server follow the same source paths. Array positions
refer to the connected items in port order. A random choice or iterator
with more than one possible provider stops before the first paid card.
Only unchanged draft IDs carry provider information at execution, including
items inside nested arrays. An ID without a known source needs an explicit
provider. A conflict now shows how to fix the connection before a cost
question appears. A shared fixture exercises eight paths and five provider
choices in the browser logic and execution engine.

### January 1 · One receipt for paid starts

Every paid start carries the person’s decision, including work below the
preference. A successful preparation can be used once. It binds the exact
request to its workspace, provider and billing choices, per-card decimal
ceilings, seed, shot, counts and click time. Both phases check the saved
inputs of the running cards, including pasted wires. The browser also
checks unsaved edits before the second request. A refusal ends the attempt.
Time spent getting to the server counts toward the five minutes.

History alone replays a saved snapshot on purpose. A finished or canceled
run writes back only changes made by its handlers, and only where the user
has left the submitted value alone. A verified client without a browser
decision gets an explicit offer. Agent spending limits and proposals still
use their own checks. Confirming an agent’s placeholder uses the measured
amount only when it covers the whole charge.

### January 1 · Declining the cost after Accept

Accept and Run are separate decisions. Releasing a pending approval
records one cancellation, keeps the accepted edits and tells the proposer.
The CLI and MCP distinguish pending, started and canceled runs. A pending
reply already on its way to the agent can’t hide the later cancellation.
Releasing an approval already used for a start has no effect.

An older tab could reuse an answer with no click time. It now needs to
refresh before paid work. If the tab loses its person connection, preparing
a run stops there. An agent’s spending allowance can’t start that request.

The click also covers time spent waiting for provider settings to load.
If a prompt changes during that wait, Run stops before its first request.
History makes the same comparison against the saved inputs it will replay.
The existing reconnect handling clears this refusal on cards, shots and
the run notice. Its coverage check now includes the receipt check.

The full checks caught 16 old expectations. The placeholder, Cinema and
shared spending tests now inspect and accept a review offer before they
exercise a paid start. The replay tests check that both people and agents
keep the saved prompt through completion or cancellation. Ordinary runs
still record new handler metadata, and History still leaves it alone.

A measured price can have more than six decimal places. In a synthetic
test, three variations at $0.0030004 each missed a limit of $0.0090012
in v0.2.1 and the reviewed revision. The browser now multiplies each
card’s amount in decimal units and keeps the exact product on its receipt.
The browser, CLI and MCP tests cover both the limit and a price below it.

The production Chrome check also exercised MCP and the CLI. After a person
declined the cost, the CLI’s default proposal view still printed the original
plan. It now uses the same outcome as `--wait`. The agent’s summary says
the run didn’t start and keeps the original targets in the request history.

## January 1, 2027 · Third review

I traced the browser controls, proposal and agent paths to five HTTP
routes before changing the checks. Each route asks the same question
after scoping and validation. The tests walk the callers of the graph
engine and send a paid request with no decision to every route. A browser
without a current person connection can still run local utilities. It
can’t borrow the agent’s spending allowance. An older browser has to
refresh even if it sends only an Origin or Sec-Fetch-Site header.

The first graph sync carries an opaque sample of the server’s monotonic
clock. A connected tab asks for another every two seconds. The server
shares a sample for up to one second and retains at most 301. The sample
in hand when Run is pressed stays with the decision through admission,
including a settings read, confirmation and both requests. The five
minutes can thus end a few seconds early. A slow or suspended tab may
need to refresh. A sample confers no permission. The server still checks
the person, the actual graph and each charge, then consumes the receipt.
Neither computer’s wall clock changes that deadline.

A disconnected tab used to count as an agent. The daily total test
reproduced a $2 start without a decision. It now checks the refresh
instruction and zero spend. The billing tests keep the original refusals
for scripts and agents, including an agent carrying a person header.

### Missing values in a draft selection

The engine now uses the same connected ports in the same order as the
draft trace. A missing value on a connected input keeps its place only
in the builders the trace followed to a draft. Ordinary arrays still omit
empty values, and unwired gaps still don’t count. Selecting a full video
as a draft stops before any upstream work. A random choice among drafts
of different lengths still has no dependable price.

With a board with no images and two drafts of three and four seconds, the
old engine finished the four-second draft after pricing three. A recording
handler now receives the three-second ID. Five uncached prompts with the
output cache enabled count $4.80 against the $5 daily total. The sixth
needs approval. The same check covers a missing ID ahead of a 45-second
draft and a change of provider in that later slot.

An explicit provider can also accompany a pasted ID. An empty selected
item then has no known origin, so checking for a known provider before
preserving the slots let the next draft move into place. Scope the rule
by tracing back from the wired draft input itself. If the selected value
is empty at execution, stop before the finish, even if a prompt is also
connected. Any earlier paid steps still count.

### Proposal outcomes and requests with more than six targets

A run that expires or loses its approval now records the same cancellation
as a declined cost question, once. A refusal at registration after taking
the approval also settles the run. Polling a proposal checks the deadline
even when the canvas never releases it. The edits remain accepted.

The CLI and MCP split only the suggested commands at the existing
six-target limit. Each group still needs a separate decision. The
refusal warns that shared inputs may be billed again. The tests submit
every suggested group for 7, 11 and 13 targets through the CLI and MCP
clients to a local test server and check the original order. No proposal
starts a run.

### History keeps the terms shown on each run

New records keep the provider, route, billing method, count and maximum
for each card alongside the snapshot. They never store a start permission
or clock. Rerun and Run failed nodes compare the saved offer with the
current one, even below the preference. Earlier records without those
details ask before replaying a billable card. A lower price on the same
terms uses the normal threshold. Tests reload the saved record and change
the live card independently to check that the decision follows History.

### Keep the decision through Accept, Generate and a queued run

Every paid button captures the scoped inputs, ordered wires, provider,
billing method, exact ceiling and most recent server clock sample before
waiting. Generate captures the actual seeds, prompt and images in the
cluster it is about to save. Both authoring paths substitute only the ids
assigned to new nodes. A held run keeps the offer from Accept. A missing
decision stops the run. Editing another card outside the scope is fine.
An incomplete Accept response with targets but no approval also stops.
It can’t fall through to the path for a new click on Run.

A proposal retains a private copy of its scoped price inputs. It uses the
same quote calculation as the start check when settings change, when a
tab reloads and on Accept. If the bar shows an older offer, the edits
wait for another click. The server ties the accepted graph, including
input order on each port, to that offer and checks it again on both
requests. Cached provider cards can run again and count toward the upper
limit. A cached local helper still participates in the price calculation.

The recording tests exercise all five backend routes and all eight store
actions. They also hold the replies to Accept and Generate, change the
provider or edit the prompt through a second copy of the graph, and
check a deferred run, a mixed selection and two consecutive starts. The
202-card control advances the monotonic test clock by 65 seconds between
requests. It makes no external calls.

### Compare a saved file with an output the run can replace

A proposal to upscale a fixed 1000 × 1000 image keeps the existing
SeedVR2 estimate. When the generator itself can run again, its previous
image cannot cap the next upscale. The earlier proposal test used that
previous size. The checks now cover both sources, including the open
price in the decision and the instructions for choosing a fixed file.

The admission tests supply the original press for an accepted proposal
and review the Cinema offer before checking the lock on an active shot.
History checks use a saved price for a replay that should ask nothing.
A record with no comparison still asks who receives the file, including
when Krea uses the person’s plan.

## January 1, 2027 · Fourth review

### Creator Studio shows who receives each variation

The picker, composer and cluster prepare the same defaults, input connections
and seed before choosing the route. Generate keeps its random seed in memory
until the click. A saved or typed seed still selects the service, including
zero. If adding a seed or incrementing it would switch services, the node
keeps the original choice and uses its unique creation ID for the cache.
The temporary port markers used for the preview stay out of the saved recipe.

The recording tests cover Seedream, Seedance and a saved Krea draft, including
two variations, one or two services connected and a seed whose next value
would send the second variation elsewhere. A Runway test checks the change
in recipient when a reference makes the selected size available.

The picker keeps the catalog names. When a Krea model runs with a maker
key, the connection control shows that key in place of Krea’s API balance.
The Krea account is still selectable. A draft without a saved connection
shows the default that Generate will use without writing it into the draft.

### Each proposed run names its recipient

The bar, CLI and MCP use the proposal’s current plan line. Runs on the same
account share a single label. Mixed offers group nodes by billing method
and include hosted inputs that run for free. A proposal that uses both
Krea accounts names the service once and says which cards use each. This changes
the summary only. The same receipt and the same price still go to Accept.

A two-node test checks the browser event, reconnect, CLI and MCP at the
same price before and after a connection change. It repeats with one or
both seeds set by the proposal. A separate case uses both Krea accounts.
In a 390 px window, the marker for an agent outside the visible canvas
could sit on the taller proposal. It now moves clear of the offer so the
person can read the recipients and expiry before accepting.

### Saving History in more than one window

On a project save, `runHistoryChanges` lists the IDs added, updated and
removed in that tab. The tab compares its own immutable records for
additions and updates. A response can include other runs that this tab
has never seen. Clear applies only to the list the person saw. A refused
start can still put a record back after trimming the list.

Both autosave and the last save after a project switch merge by ID inside
the catalog transaction. A completed record keeps its charge details and
cannot become a running record again. Older saves can contribute runs
without deleting others. The project remembers removed IDs outside its
snapshot while that workspace revision or its handoff can still save.
This covers older tabs and a repeat write after a lost reply. No recipe
or output is kept in the removal list.

The shared limit keeps active records and the newest finished runs. The
server checks the combined size before committing. Tests cover two runs,
a proposal, the v0.2.1 stamps without charges, a stale edit, a retry after
Clear and a switch while a save is in flight.
Two World Labs recovery tests had simulated a removal by omitting a run.
They now exercise an explicit deletion and 100 newer completions. Both
verify which project still holds the run before checking the same guard.

**January 2, 2027.** A save can reach disk even if the reply never arrives.
The tab now records removals when the list changes, before a save or a
project switch. Clear still needs a save if the list started empty and
is empty again. Each successful reply retires only the IDs that request
removed. Trimming the list leaves finished runs out of that set. The tests
reopen the catalog after a stale save from another window and check that
the other window’s unseen run survives.

### Five minutes include sleep

The decision, both requests, a server offer and the queue read the same
elapsed clock. A queued approval keeps the original absolute deadline.
The ordinary 30-minute lock on local tools is unchanged. The regression
tests advance just the counter that would keep running through sleep.
They also check a wall-clock correction. The test machine stayed awake.

Platform sources checked January 1, 2027

- [Python’s monotonic clock](https://docs.python.org/3.12/library/time.html#time.monotonic)
  reads `mach_absolute_time` on macOS. [Apple’s clock implementation](https://github.com/apple-oss-distributions/Libc/blob/main/gen/clock_gettime.c#L107-L115)
  uses [continuous time](https://github.com/apple-oss-distributions/xnu/blob/main/osfmk/mach/mach_time.h#L57-L63)
  for `CLOCK_MONOTONIC_RAW`. This counter includes sleep on macOS.
- [Linux timekeeping](https://docs.kernel.org/core-api/timekeeping.html)
  specifies `CLOCK_BOOTTIME` for intervals that include suspension.
- [Windows interrupt time](https://learn.microsoft.com/en-us/windows/win32/sysinfo/interrupt-time)
  counts sleep and hibernation and is [independent of wall-clock adjustments](https://learn.microsoft.com/en-us/windows/win32/api/realtimeapiset/nf-realtimeapiset-queryinterrupttime).
  [QueryInterruptTimePrecise](https://learn.microsoft.com/en-us/windows/win32/api/realtimeapiset/nf-realtimeapiset-queryinterrupttimeprecise)
  reports 100-nanosecond units. The Windows test uses a stand-in for that call.
