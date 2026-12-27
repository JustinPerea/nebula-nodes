import { useUIStore } from '../../store/uiStore';
import { useGraphStore } from '../../store/graphStore';
import { refuseCanvasEdit } from '../../lib/canvasLock';
import { snapToFrameGrid } from '../../lib/editor/frameAccurate';
import { type EditClip, clipSpeed, isClipEdited, MIN_OUTPUT_DURATION } from '../../lib/editor/virtualPlayback';

interface Props {
  clip: EditClip;
  index: number;
  track: 'video' | 'audio';
  sourceDuration: number;
  sourceFps: number;
  editNodeId: string;
}

export function TimelineClip({ clip, sourceDuration, sourceFps, track, editNodeId }: Props) {
  const setSelectedClip = useUIStore((s) => s.setSelectedClip);
  const selectedClipId = useUIStore((s) => s.selectedClipId);
  const updateClip = useGraphStore((s) => s.updateEditNodeClip);

  // Visual layout against sourceDuration (the timeline's reference frame).
  // Speed-up shrinks the bar; slow-down would make it overflow (Phase 1
  // accepts this — overflow-x: hidden on the track body clips it visually).
  const leftPct = sourceDuration > 0 ? (clip.start / sourceDuration) * 100 : 0;
  const widthPct = sourceDuration > 0 ? (clip.duration / sourceDuration) * 100 : 0;

  const speed = clipSpeed(clip);
  const isEdited = isClipEdited(clip, sourceDuration);
  const isSelected = selectedClipId === clip.id;

  function startDrag(edge: 'in' | 'out') {
    return (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // A trim edits the clip on the canvas; while following or offline it
      // never starts (the bar or banner pulses).
      if (refuseCanvasEdit()) return;
      const trackEl = (e.currentTarget as HTMLElement).closest('.editor-tl__track-body') as HTMLElement | null;
      if (!trackEl) return;
      const rect = trackEl.getBoundingClientRect();
      const dragSpeed = speed;
      const origSourceIn = clip.sourceIn;
      const origSourceOut = clip.sourceOut;

      function onMove(ev: PointerEvent) {
        const x = (ev.clientX - rect.left) / rect.width;
        const cursorTimelineTime = x * sourceDuration;
        const sourceTime = origSourceIn + (cursorTimelineTime - clip.start) * dragSpeed;
        // Compare fractions of the track. Allow for roundoff in the inverse
        // calculation without rounding a genuinely earlier pointer up a frame.
        const atPointer = (time: number) => {
          const timelineTime = clip.start + (time - origSourceIn) / dragSpeed;
          return Math.abs(x - timelineTime / sourceDuration) <= 4 * Number.EPSILON;
        };
        const frameTime = Math.round(sourceTime * sourceFps) / sourceFps;
        const requested = sourceFps > 0 && atPointer(frameTime) ? frameTime : sourceTime;
        // Minimum source range that still produces a floor-honoring output at
        // this speed. If the original source range is already below this, the
        // floor can't be achieved — collapse the handle to the opposing edge
        // so the user can't drag further inward (instead of silently violating
        // the floor as the prior `0.1 * dragSpeed` clamp did when it went
        // negative against tiny source ranges).
        const minSourceRange = MIN_OUTPUT_DURATION * dragSpeed;
        if (edge === 'in') {
          const minSrcIn = 0;
          const maxSrcIn = Math.max(minSrcIn, origSourceOut - minSourceRange);
          const snappedSourceIn = snapToFrameGrid(
            Math.max(minSrcIn, Math.min(requested, maxSrcIn)),
            sourceFps,
          );
          const newDuration = Math.max(MIN_OUTPUT_DURATION, (origSourceOut - snappedSourceIn) / dragSpeed);
          updateClip(editNodeId, clip.id, { sourceIn: snappedSourceIn, duration: newDuration });
        } else {
          const minSrcOut = Math.min(sourceDuration, origSourceIn + minSourceRange);
          const out = Math.max(minSrcOut, requested);
          const snappedSourceOut = out >= sourceDuration || atPointer(sourceDuration)
            ? sourceDuration
            : snapToFrameGrid(out, sourceFps);
          const newDuration = Math.max(MIN_OUTPUT_DURATION, (snappedSourceOut - origSourceIn) / dragSpeed);
          updateClip(editNodeId, clip.id, { sourceOut: snappedSourceOut, duration: newDuration });
        }
      }
      function onUp() {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      // Touch devices and OS interruptions (incoming call, system gesture)
      // fire pointercancel mid-drag. Without this listener the move handler
      // stays attached forever and the editor "freezes" — every subsequent
      // mouse movement re-applies the trim. Mirror the up cleanup here.
      window.addEventListener('pointercancel', onUp);
    };
  }

  return (
    <div
      className={`editor-tl__clip ${isEdited ? 'editor-tl__clip--edited' : ''} ${isSelected ? 'editor-tl__clip--selected' : ''} editor-tl__clip--${track}`}
      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
      onClick={(e) => { e.stopPropagation(); setSelectedClip(clip.id); }}
    >
      {track === 'video' && (
        <div className="editor-tl__clip-handle editor-tl__clip-handle--in" onPointerDown={startDrag('in')} />
      )}
      <span className="editor-tl__clip-label">
        clip {clip.id}
        {Math.abs(speed - 1) > 0.0001 && (
          <span className="editor-tl__clip-speed">{speed.toFixed(2)}×</span>
        )}
      </span>
      {track === 'audio' && clip.volume !== 1.0 && (
        <span className="editor-tl__clip-vol">vol {Math.round(clip.volume * 100)}%</span>
      )}
      {track === 'video' && (
        <div className="editor-tl__clip-handle editor-tl__clip-handle--out" onPointerDown={startDrag('out')} />
      )}
    </div>
  );
}
