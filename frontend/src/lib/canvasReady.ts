import { useLayoutEffect } from 'react';
import { create } from 'zustand';

/** Search, History and proposals live outside the canvas boundary. A loaded
 * module can still fail to render. Wait for the workspace's committed tree,
 * including on a retry. Other studios don't need the canvas renderer. */
// A standalone store has no view lifecycle. Once App mounts, leaving
// Canvas closes it to Search and History, including during a failed load.
const useCanvasMount = create(() => ({ requested: null as boolean | null, mounted: false }));
const ready = ({ requested, mounted }: ReturnType<typeof useCanvasMount.getState>) =>
  requested === null || (requested && mounted);
export const isCanvasReady = () => ready(useCanvasMount.getState());
export const useCanvasReady = () => useCanvasMount(ready);
export const CANVAS_WAIT = 'Open the canvas and wait for it to load before running it.';
export type RunSurface = 'canvas' | 'studio';
export const canStartRun = (surface: RunSurface = 'canvas') => surface === 'studio' || isCanvasReady();

export function useCanvasRequested(requested: boolean) {
  useLayoutEffect(() => {
    useCanvasMount.setState({ requested });
  }, [requested]);
  useLayoutEffect(() => () => useCanvasMount.setState({ requested: null }), []);
}

export function useCanvasMounted() {
  useLayoutEffect(() => {
    useCanvasMount.setState({ mounted: true });
    return () => useCanvasMount.setState({ mounted: false });
  }, []);
}
