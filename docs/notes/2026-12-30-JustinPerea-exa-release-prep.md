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
