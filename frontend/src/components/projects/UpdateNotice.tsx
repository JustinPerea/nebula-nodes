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
 * Where the copies from before the change are, and how to open one, comes from
 * the backend with their paths (project_updates.py).
 *
 * The list scrolls inside the notice, so a project with many old nodes doesn't
 * cover the canvas.
 */
export function UpdateNotice() {
  const notice = useProjectStore((state) => (state.activeProject ? state.updateNotice : null)) ?? null;
  const leave = useLeave(notice);
  if (!leave.shown) return null;
  const { id, lines, copies, copyNote } = leave.shown;
  return (
    <div key={id} className="canvas-undo-notice update-notice" role="status" aria-live="polite" {...leave.props}>
      <div className="update-notice__body">
        <strong>Nebula changed this project</strong>
        <ul tabIndex={0} aria-label="What changed">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
        {copyNote && <p>{copyNote}{copies?.map((path) => <code key={path}>{path}</code>)}</p>}
      </div>
      <button type="button" className="canvas-undo-notice__close" aria-label="Dismiss" onClick={dismiss}>×</button>
    </div>
  );
}
