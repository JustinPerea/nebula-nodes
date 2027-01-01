# Saved end images and new models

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
