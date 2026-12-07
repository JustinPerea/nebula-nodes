// Dev-only code never ships (design): the ?cursorStates=1 driver
// (src/components/canvas/agentCursorStatesDriver.ts) is imported behind
// import.meta.env.DEV, so a production build drops it. The tests' fixed
// retirement day (lib/directRoute.ts todayIso, set by tests/setup.ts) sits
// behind import.meta.env.MODE === 'test'. This fails the build if a marker,
// or the driver module's name, reaches any built asset.
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(scriptDir, '../dist');
const MARKERS = ['nebula-cursor-states-driver', 'agentCursorStatesDriver', 'startCursorStatesDriver', 'nebulaCursorStates', '__nebulaRetirementDay'];

const assetsDir = path.join(distDir, 'assets');
const names = (await readdir(assetsDir)).filter((name) => /\.(?:js|mjs|map|html)$/.test(name));
if (names.length === 0) throw new Error(`No built assets in ${assetsDir}`);
const found = [];
for (const name of [...names.map((n) => path.join(assetsDir, n)), path.join(distDir, 'index.html')]) {
  const text = await readFile(name, 'utf8');
  for (const marker of MARKERS) if (text.includes(marker)) found.push(`${path.relative(distDir, name)}: ${marker}`);
}
if (found.length) {
  throw new Error(`Dev-only code reached the production build:\n${found.join('\n')}`);
}
console.log(`Dev-only check passed: none of ${MARKERS.length} dev-only markers in ${names.length} built assets.`);
