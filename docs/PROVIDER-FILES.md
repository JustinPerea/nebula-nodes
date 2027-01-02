# Who can open your files

Nebula keeps local copies of your results. A provider that runs a node
receives its inputs and may retain its own copies. Check the notice on the
card and in its settings before you run it. On Auto, the notice follows the
chosen provider, including on a reopened canvas. Changing a provider changes
the notice. Nebula leaves the provider’s privacy and retention settings alone.

These details were checked on January 1, 2027. A publication date for each
default was not found. Account settings can affect access and retention.

## fal

On the fal routes for Kling 4 and Happy-Wan, Nebula uploads local files to
fal before generation. By default, anyone with a [fal file link](https://fal.ai/docs/documentation/model-apis/file-access-controls.md)
can open the file. This applies to uploaded files and generated media on
fal’s CDN. A public link does not imply publication in a feed.

fal’s [request history](https://fal.ai/docs/documentation/model-apis/media-expiration.md)
keeps request inputs and results for 90 days by default. File expiration is
separate. The account can have a different retention period or file lifetime.
Deleting a local copy does not change the provider’s settings.

## Krea

With an API balance, Nebula can send local media to [Krea’s asset upload](https://www.krea.ai/docs/api-reference/assets/upload-an-asset.md).
Krea’s [job guide](https://www.krea.ai/docs/developers/job-lifecycle.md)
describes public result links as the default. Anyone with a public link
can open it. A [private input](https://www.krea.ai/docs/api-reference/introduction.md)
does not make the output private. Private results on supported jobs require
both workspace support and an explicit request. Nebula does not request that
option. The lifetime and access rules for every source asset were not found.

On a Krea plan, Krea saves file uploads to the [workspace connected to Nebula](https://www.krea.ai/docs/developers/mcp.md).
A universal access policy for workspace results was not found. The API
balance notice does not describe workspace result access.

## Ideogram

Direct [Ideogram 4.6 Remix](https://developer.ideogram.ai/v2/api-reference/images/remix/ideogram-4-6.md)
saves the uploaded source image to your account. The source’s retention
period and who else can access it were not found. Account storage alone
does not establish publication in a public feed.

For [Ideogram 4.6 Layerize](https://developer.ideogram.ai/v2/api-reference/images/layerize/ideogram-4-6.md)
on Ideogram, Nebula already requests a result private to your account.
Ideogram offers a separate option to publish to its feed. Nebula leaves that
option off. For Layerize on Krea, the Krea notice applies.

## Black Forest Labs

The download link for [FLUX 3.1 Image](https://docs.bfl.ai/flux_3_1/flux31_image_overview.md)
and [FLUX 3.1 Video](https://docs.bfl.ai/flux_3_1/flux31_video_overview.md)
on BFL expires after one hour. The storage period behind that link and the
access policy for source files were not found in those guides.
