# File and render limits, provider requests and Exa

## Dependencies

The QA workflow imports PyYAML directly. Pin it beside the HTTP and multipart
packages. Keep MCP on its maintained 1.x API because the CLI and servers use
the httpx 0.28 client.

## Public checkout

Remove the internal planning files, smoke images and acceptance captures from
the working tree. History stays intact. Keep the two demonstration movies
used by the utility check and the Paper guide. The demo has its own pinned
development dependency so editable sources still work without a checked-in
copy of GSAP. The public path check scans tracked text in CI and in the
local ratchets.

## Files, restores and provider responses

Document Input accepts uploaded files within the configured output root.
Use a 20 MiB read limit, 200 pages and two million extracted PDF characters.
Keep the existing authenticated workspace exception within the state root.
Secondary mesh files must stay within their own real, link-free namespace.
Validate graph IDs when reading graphs and use safe stems at file writes.

The output middleware also covers partial responses, thumbnails and errors.
Only a short list of passive media types opens inline. Other responses use
attachment disposition, including SVG. Restore checks decoded asset
extensions before extracting a bundle.

Reuse the Commons transport for public HTTPS downloads, including redirects.
Each hop connects to the checked address with its own host and TLS name.
Publish a file only after a bounded transfer. Images allow 100 MB, videos
2 GB, audio and meshes 500 MB each, and SVG 20 MB. Account headers stay on
the API requests. Queue recovery and cancellation follow the same FAL host
rule as polling. Replicate validates schema path segments before use.

## Video and SVG

A silent or fully muted source needs a video-only preview. Stage previews in
a run folder and replace only completed previews in the same tab. A failed
render leaves the last usable preview in place. Limit edits to 500 clips
and check speeds, volume and timing before processing them.

Stage Remotion layers in a disposable public directory. Only bundle-local
filenames reach the renderer. Remote inputs use the same pinned transport as
outputs. A composition allows 64 source files and 512 MiB total, with an
8 MiB limit for inline media or Lottie JSON. Lottie resources must be
embedded. Export jobs share two slots and the queue holds at most 50 jobs.
The Remotion worker has 30 minutes and a 2 KiB diagnostic tail.

Homebrew libraries are added to the macOS fallback search path only when
Cairo is present. Keep both catalogs and the backend at 1 to 8,192 pixels
per side. Setup loads the same library as the rasterizer.

## Exa

Search and Contents are single-provider operations. Each uses one Settings
key and one fixed endpoint. Search requests Auto with highlights for at most
ten results. Contents requests text for one public HTTPS page. The operation
limits keep both prices fixed, including for the agent spend gate. Sources
and amounts are in the pricing table and the Exa guide. Tests substitute
HTTP responses and exercise the real registry, graph and agent interfaces.

The environment example points to Settings because the credential contract
rejects inert key assignments. Provider health checks presence only. The
route and Krea generators both needed the backend import root to run as
documented. Krea’s offline generator sorts all pricing entries, including
ones added by hand for other providers.
Refreshing the portable knowledge inventory also picked up the existing
Speridlabs guides.

## README

The only root README test reads the Quickstart heading. The skill metadata
parser reads skill files. No in-repository build, workflow or script uses
the portfolio frontmatter. Move its lab link into the guide list. The Krea
check counts each pinned gateway entry once, including shared routes, and
checks the five category counts separately from workspace tools.

The license notice describes the terms for the pinned Remotion packages.
It grants no additional permissions and leaves the project license unchanged.

## Compatibility checks

The [FastAPI release notes](https://fastapi.tiangolo.com/release-notes/) describe
the switch to grouped routers. Use `iter_route_contexts` to enumerate included
routes with their prefixes and to read the write marker when a group matches.
Test an included router with two methods at the same path.

The first test run showed that blocking arbitrary state files also blocked
Nebula’s own graph persistence. Only the graph configured for that store
can save and read the exact state file. During a project switch it can save
a staged snapshot or roll back without changing the live graph. Staging
objects have no persistence of their own. Imported and exported files still
use the general policy, and symbolic and hard links remain excluded.

The npm copy of the animation library matches the archived version after
removing whitespace around the license header and at the end of the file.
The export worker stages its media outside the output server. Release the
first Lottie render handle after React mounts the player so that frame
capture always has an active handle until the animation is ready.

## Startup, delivery and rendering

Older configuration examples left optional path settings blank. Treat a
blank state setting as unset everywhere, expand home paths the same way,
and check a new output folder before saving. If an existing folder is no
longer usable, try the default under the same access rules and keep the
saved setting available to correct. The general file guard still excludes
state when the state folder is inside another protected location.

Apply the shared media limits to provider result files as they stream in.
For services that need a key to return a result, the first request to the
documented service can carry that key. Redirects start with a fresh
anonymous request. The [Replicate stream](https://replicate.com/docs/topics/predictions/streaming)
is optional. If the prediction has no usable stream address, poll that
same prediction. The converted model route uses the output download
policy for both cached and fresh files.

Preview requests claim their tab before probing the source. Check the
claim again after each wait so a late result cannot replace the current
file. Use the source frame grid and actual duration in preview, editor
export and graph execution. If a cut no longer fits, identify it and
leave the saved edit intact. Editor and graph exports acquire one of the
same two rendering slots.

Only stage media the renderer uses. For an SVG layer, embedded markup
takes precedence over the source link and counts by its UTF-8 size.
Validate the effective layers before queueing and stage each distinct
source once. Bound diagnostics in the worker and on receipt.

Read document uploads with the document limit. Run PDF processing in a
separate child with a 30-second timeout and stop it on cancellation.
Apply a CPU limit on macOS and Linux and a memory limit on Linux. Blank
pages add no text or separators to the extracted character count.

Search preserves result order. If the first result uses HTTP, choose an
HTTPS result to pass to Contents. A cache hit releases the agent budget
reservation. Once a handler starts, its reservation can count toward
the local limit even if it rejects an input before contacting Exa.

## Compatibility follow-up

The extraction page buffers the upload body. After replaying that body,
pass subsequent reads to the original connection. A file response can
check for a disconnect while it sends bytes, and reporting one early
ended a successful response before the browser received the page.

The old provider download errors had separate copy exceptions. The new
shared line explains that a link can expire, while the technical details
keep the HTTP status. A delivery failure alone cannot establish that an
account key was rejected. Remove the obsolete exceptions and tighten the
counts for errors without recovery copy. Keep both the Python and browser
key prompts covered by the same Exa row.

## Release security follow-up

The in-memory public media reader now uses the Commons fetcher, so the
validated address is also the address each redirect hop connects to. The
logical hostname remains the HTTP Host and TLS SNI name. This closes the
gap where a second resolver call in the HTTP client could see a rebound
private address.

Remotion export keeps GLTF support by accepting only self-contained binary
`.glb` files. A model must be an owned output or a public HTTPS `.glb`, is
limited to 256 MiB, and must have a complete GLB v2 header and aligned JSON
and optional BIN chunks whose lengths exactly fill the file. The JSON chunk
is limited to 16 MiB. Buffer URLs, external image and extension URLs, malformed
containers and Draco compression stop before Chromium starts; small passive
PNG, JPEG and WebP data images can remain embedded. It is staged into the
bundle and its `gltfUrl` becomes a `staticFile` URL. JSON `.gltf`, inline model
data, private destinations and other file types are rejected.

Drei receives `false` for its Draco path, so it does not configure the Google
decoder CDN. Remotion 4.0.479 exposes no supported browser request interception
or custom Chromium-argument option, so the render worker does not patch its
private launcher internals; the self-contained asset boundary is the supported
network defense.

Replicate live output has a 128 MiB cumulative encoded ceiling and a 1 KiB
classification-prefix ceiling. Inline output media applies its type's
existing download limit to both the encoded representation and decoded
bytes before decoding or writing. The image base64 write helpers use the
same image limit.

Meshy image results, World Labs assets and Idol PLY results now use the same
per-hop IP-pinned fetcher. Limits apply before writing, every redirect is
resolved and checked again, and Idol's Hugging Face header is sent only on
the first hop. A sweep of `backend/handlers` and `backend/services` found no
other unpinned provider-returned or user-supplied media download. The remaining
redirecting download in `antigravity_agent.py` is an internally pinned release
archive with a fixed URL, exact size and SHA-256, not provider-returned or
user-supplied media. Download wrappers retain the caught call facts, and the
World Labs unlined-error ratchet drops by three with the removed manual
download branches.

Replicate SSE parsing now consumes raw response bytes with an incremental UTF-8
decoder. A line or event can retain at most 1 MiB, total retained output stays
within 128 MiB, and all limits are checked before appending or joining. A
non-success response keeps at most a 16 KiB diagnostic excerpt and stops
reading once that boundary is reached. The line limit is checked from byte
indexes before slicing a chunk, and non-output events use only their separate
per-event limit so completion and error details do not consume output capacity.

The Exa Search and Exa Contents additions bring the catalog to 314 nodes.
Regenerate the not-ready-reasons fixture so its distinct Exa API-key reason is
represented by the first sorted matching node, Exa Contents.
