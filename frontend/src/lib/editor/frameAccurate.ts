/**
 * Frame-grid snapping + requestVideoFrameCallback feature detection.
 *
 * HTML5 currentTime is NOT frame-accurate by default across browsers.
 * Snap times down to the source frame grid.
 */

export function snapToFrameGrid(timestamp: number, fps: number): number {
  if (fps <= 0) return timestamp;
  const frame = Math.floor(timestamp * fps);
  // Multiplication can put a previous frame / fps just below its own index.
  return timestamp === (frame + 1) / fps ? timestamp : frame / fps;
}

export function hasRequestVideoFrameCallback(): boolean {
  if (typeof window === 'undefined') return false;
  return 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
}
