import { useCanvasMounted } from '../lib/canvasReady';
import { Canvas } from './Canvas';
import { KeyboardShortcuts } from './KeyboardShortcuts';
import { NodeLibrary } from './panels/NodeLibrary';
import { Toolbar } from './panels/Toolbar';

/** Mount the canvas with its editing and Run controls. Projects can read
 * graph state without loading the renderer, and a slow or failed load
 * never leaves an active Run button over a blank workspace. */
export function CanvasWorkspace() {
  useCanvasMounted();
  return (
    <>
      <Canvas />
      <NodeLibrary />
      <Toolbar />
      <KeyboardShortcuts />
    </>
  );
}
