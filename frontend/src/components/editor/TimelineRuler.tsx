import { useEffect, useState } from 'react';
import { formatSmpte } from '../../lib/editor/timecode';
import { getThumbnail } from '../../lib/editor/thumbnailStrip';

interface Props {
  sourceUrl: string;
  /** Source media duration in seconds — the timeline's visual reference width. */
  sourceDuration: number;
  /** Output playback duration in seconds — used for tick labels (where the edit ends). */
  totalOutputDuration: number;
  /** Used for SMPTE display only. */
  sourceFps: number;
}

// Aim for one interval every two seconds, up to twelve.
function intervalCount(duration: number) {
  return Math.max(1, Math.min(12, Math.floor(duration / 2)));
}

export function TimelineRuler({ sourceUrl, sourceDuration, totalOutputDuration, sourceFps }: Props) {
  // The ruler spans source time. Space ticks over only the visible part of playback.
  const visibleDuration = Math.min(sourceDuration, totalOutputDuration);
  const tickIntervals = intervalCount(visibleDuration);
  const outputStepTimes = Array.from(
    { length: tickIntervals + 1 },
    (_, i) => (visibleDuration * i) / tickIntervals,
  );
  // Keep thumbnail density based on the full edit, sampling across the source.
  const stepCount = intervalCount(totalOutputDuration);
  const sourceStepTimes = Array.from(
    { length: stepCount + 1 },
    (_, i) => (sourceDuration * i) / stepCount,
  );
  const [thumbs, setThumbs] = useState<Record<number, string>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const t of sourceStepTimes) {
        try {
          const url = await getThumbnail({ sourceUrl, time: t, width: 80 });
          if (cancelled) return;
          setThumbs((prev) => ({ ...prev, [Number(t.toFixed(2))]: url }));
        } catch { /* placeholder will show */ }
      }
    })();
    return () => { cancelled = true; };
    // sourceStepTimes is a fresh array each render, derived from sourceDuration
    // and stepCount (which tracks totalOutputDuration). Key on those primitives
    // so the strip re-syncs when an edit changes the sample set; getThumbnail is
    // cached, so a re-sync only fetches genuinely-new times.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceUrl, sourceDuration, stepCount]);

  function leftPct(time: number): number {
    if (sourceDuration <= 0) return 0;
    return (time / sourceDuration) * 100;
  }

  return (
    <div className="editor-tl__ruler-wrap">
      <div className="editor-tl__ruler-thumbs">
        {sourceStepTimes.map((t, i) => (
          <div
            key={i}
            className="editor-tl__ruler-thumb"
            style={{ left: `${leftPct(t)}%` }}
          >
            {thumbs[Number(t.toFixed(2))] ? (
              <img src={thumbs[Number(t.toFixed(2))]} alt="" />
            ) : (
              <div className="editor-tl__ruler-thumb-placeholder" />
            )}
          </div>
        ))}
      </div>
      <div className="editor-tl__ruler">
        {outputStepTimes.map((t, i) => (
          <span
            key={i}
            className="editor-tl__ruler-tick"
            style={{ left: `${leftPct(t)}%` }}
          >
            {formatSmpte(t, sourceFps)}
          </span>
        ))}
      </div>
    </div>
  );
}
