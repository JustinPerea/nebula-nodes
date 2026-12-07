import { GRAPH_PARAMS_VERSION } from '../src/lib/savedParamsUpgrades.ts'

/** Written next to index.html in dist/. */
export const BUILD_STAMP_FILE = 'nebula-build.json'

/** The stamp's contents for a bundle built at `paramsVersion`. */
export function buildStampSource(paramsVersion: number = GRAPH_PARAMS_VERSION): string {
  return `${JSON.stringify({ paramsVersion }, null, 2)}\n`
}

/**
 * Stamp each build with the params version its bundle was compiled with.
 *
 * A shell that serves a bundle someone built earlier (the old desktop app on
 * the archive/desktop-v1 branch did) can compare this number with
 * /api/health's paramsVersion and refuse a bundle that no longer matches the
 * backend. The number comes from the same import the bundle uses, so it
 * can't drift. The web build doesn't need it: the in-tab gate covers it.
 */
export function nebulaBuildStamp(paramsVersion: number = GRAPH_PARAMS_VERSION) {
  return {
    name: 'nebula-build-stamp',
    apply: 'build' as const,
    generateBundle(this: { emitFile: (file: { type: 'asset', fileName: string, source: string }) => unknown }) {
      this.emitFile({ type: 'asset', fileName: BUILD_STAMP_FILE, source: buildStampSource(paramsVersion) })
    },
  }
}
