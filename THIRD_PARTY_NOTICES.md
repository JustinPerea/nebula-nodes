# Third-party notices

The [GNU Affero General Public License v3.0](LICENSE) covers Nebula Nodes code.
Third-party software and assets retain their own licenses. Review those terms
before using or distributing a build.

## Remotion

The video editor and export worker use Remotion and `@remotion/*` packages
pinned to 4.0.479 in [frontend/package.json](frontend/package.json).
Copyright © 2026 Remotion.

The [Remotion 4.0.479 license](https://github.com/remotion-dev/remotion/blob/v4.0.479/LICENSE.md)
provides free use for individuals, nonprofits, for-profit organizations with
up to three employees, and noncommercial evaluation. Other users need a
Company License. The license also restricts selling or relicensing a derivative
of Remotion. Review the terms for your use case before using these features.

## GSAP

The editable [Paper Source demo](docs/demo/paper-linked-source/) uses GSAP
3.14.2 from npm under Webflow’s [GSAP Standard License](https://gsap.com/standard-license/).
The demo installs its own copy locally. The application does not depend on
this demo package. The license restricts certain uses in visual animation
builders that compete with Webflow.

## Fonts

The [local fonts](frontend/src/assets/fonts/README.md) ship under the SIL
Open Font License 1.1. The original notices and terms accompany each family.

- [Inter](frontend/src/assets/fonts/inter/OFL.txt) © 2020 The Inter Project Authors
- [JetBrains Mono](frontend/src/assets/fonts/jetbrains-mono/OFL.txt) © 2020 The JetBrains Mono Project Authors

## Other dependencies

See the [frontend lockfile](frontend/package-lock.json), the
[backend requirements](backend/requirements.txt), and the licenses distributed
with those packages. FFmpeg and Cairo are installed separately and retain
their own licenses.
