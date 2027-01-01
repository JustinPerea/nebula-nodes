import { useLayoutEffect } from 'react';
import { create } from 'zustand';

/** Search, History and proposals live outside the canvas boundary. A loaded
 * module can still fail to render. Wait for the workspace's committed tree,
 * including on a retry. Other studios don't need the canvas renderer. */
const useCanvasMount = create(() => ({ requested: false, mounted: false }));
const ready = ({ requested, mounted }: ReturnType<typeof useCanvasMount.getState>) => !requested || mounted;
export const isCanvasReady = () => ready(useCanvasMount.getState());
export const useCanvasReady = () => useCanvasMount(ready);
export const CANVAS_WAIT = 'You can run this when the canvas is ready.';

export function useCanvasRequested(requested: boolean) {
  useLayoutEffect(() => {
    if (!requested) return;
    useCanvasMount.setState({ requested: true });
    return () => useCanvasMount.setState({ requested: false });
  }, [requested]);
}

export function useCanvasMounted() {
  useLayoutEffect(() => {
    useCanvasMount.setState({ mounted: true });
    return () => useCanvasMount.setState({ mounted: false });
  }, []);
}
