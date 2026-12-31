import { useProjectStore } from '../../store/projectStore';
import { dismissUpdateNotice } from '../../lib/projects';
import { useLeave } from '../../lib/noticeLeave';

/** The person read it: the backend stops sending it (POST …/update-notice/dismiss).
 * If that fails, the notice comes back with the next load. */
function dismiss(): void {
  const { activeProject, updateNotice } = useProjectStore.getState();
  if (!updateNotice) return;
  useProjectStore.setState({ updateNotice: null });
  if (activeProject) void dismissUpdateNotice(activeProject.id, updateNotice.id).catch(() => undefined);
}

/**
 * What an update changed in the open project: each node that uses another
 * model now, with its cost when that can be higher, and each node that became a
 * note. It has no timer. A line can be about money, and the change may have
 * been made while nobody was looking (at startup, or when an agent opened the
 * project), so it stays until the person closes it.
 *
 * The list scrolls inside the notice, so a project with many old nodes doesn't
 * cover the canvas.
 */
export function UpdateNotice() {
  const notice = useProjectStore((state) => (state.activeProject ? state.updateNotice : null)) ?? null;
  const leave = useLeave(notice);
  if (!leave.shown) return null;
  const { id, lines, copy } = leave.shown;
  return (
    <div key={id} className="canvas-undo-notice update-notice" role="status" aria-live="polite" {...leave.props}>
      <div className="update-notice__body">
        <strong>Nebula changed this project</strong>
        <ul tabIndex={0} aria-label="What changed">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
        {copy && (
          <p>
            A copy from before the change is at <code>{copy}</code>. To see it, use Load graph. Opening it in this
            version of Nebula makes the same changes to the opened copy.
          </p>
        )}
      </div>
      <button type="button" className="canvas-undo-notice__close" aria-label="Dismiss" onClick={dismiss}>×</button>
    </div>
  );
}
