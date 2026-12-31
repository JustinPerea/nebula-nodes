import type { Edge, Node, Viewport } from '@xyflow/react';
import type { GoesWith } from './projectPurgeCopy';
import type { NodeData } from '../types';
import type { RunRecord } from './runHistory';
import type { CreateDraft } from '../store/createDraftStore';
import { apiRequest } from './apiRequest';
import { RequestFailedError, type ProjectCounts, type StorageLimit } from './errorCopy';

/** The card's picture (backend services/project_cover.py): a pinned image,
 * the newest made image, or up to four input references for a mosaic. */
export interface ProjectCover {
  source: 'pinned' | 'output' | 'references';
  images: string[];
}
export interface ProjectSummary {
  id: string; name: string; createdAt: string; updatedAt: string;
  lastOpenedAt: string | null; nodeCount: number; edgeCount: number;
  thumbnail: string | null;
  /** Missing from a backend older than covers. */
  cover?: ProjectCover | null;
  /** Who pinned the cover ({kind, name}); none on a pin from before it was recorded (the person's). */
  coverBy?: { kind: string; name: string };
  /** A pin whose image left the project: it no longer counts, and the cover is automatic. */
  coverLostPin?: { url: string; by: { kind: string; name: string } | null };
  /** Set when an agent made the project. */
  createdBy?: { kind: 'agent'; name: string };
}
/** The pictures a card shows: one image, or up to four input references as
 * a mosaic when the project has made nothing yet. */
export function coverImages(project: Pick<ProjectSummary, 'cover' | 'thumbnail'>): { images: string[]; mosaic: boolean } {
  const cover = project.cover;
  if (cover && cover.images.length > 0) {
    const mosaic = cover.source === 'references' && cover.images.length > 1;
    return { images: mosaic ? cover.images.slice(0, 4) : cover.images.slice(0, 1), mosaic };
  }
  return { images: project.thumbnail ? [project.thumbnail] : [], mosaic: false };
}
export interface CoverChoice { url: string; kind: 'output' | 'reference' }
export interface CoverChoices {
  images: CoverChoice[]; pinned: string | null; cover: ProjectCover | null;
  /** Who pinned it: kind "person" is the person; missing from a backend before agents could set covers. */
  pinnedBy?: { kind: string; name: string } | null;
  /** The stored pin while its image is gone ({url, by}); it counts again if the image comes back. */
  lostPin?: { url: string; by: { kind: string; name: string } | null } | null;
}
export interface ProjectSnapshot {
  nodes: Node<NodeData>[]; edges: Edge[]; runHistory: RunRecord[];
  viewport: Viewport | null; createSessionId: string | null;
  createDraft?: CreateDraft | null;
}
/** What an update changed in a project, until the person closes it (backend
 * services/project_updates.py). `copy`: the path of the project from before. */
export interface UpdateNotice { id: string; lines: string[]; copies?: string[]; copyNote?: string }
export interface SavedProject extends ProjectSummary { snapshot: ProjectSnapshot; updateNotice?: UpdateNotice }
export interface TrashedProject extends ProjectSummary {
  deletedAt: string; purgeAt: string; deletedBy?: { kind: string; name: string };
  /** What deleting it for good also deletes: its moodboards', characters' and styles' names (lib/projectPurgeCopy.ts). */
  goesWith?: GoesWith;
}
/** Nebula found its project list (catalog.json) damaged and restored it
 * (backend project_store _restore). Listed until the person closes the
 * Projects home notice; the path fields are for the Agent log and agents. */
export interface CatalogRestore {
  id: string; at: string;
  /** 'restored': from the last good copy; 'rebuilt': no good copy, from what the damaged files held. */
  kind: 'restored' | 'rebuilt';
  source: string | null; damagedFile: string | null;
  /** When the copy's catalog was saved (the notice says its age when it decided something). */
  copyAt?: string | null;
  setAside?: string[];
  addedBack: { id: string; name: string; trashed?: boolean }[]; addedBackCount: number;
  /** Found in the damaged file but not put back; `name` when it could be read. */
  notAddedBack?: { id: string; reason: string; name?: string; trashed?: boolean }[];
  notAddedBackCount: number;
  /** Of those, the readable ones left out because the list was at its
   * project limit (reason "limit"), and that limit (design on PR #199). */
  notAddedBackLimitCount?: number;
  projectLimit?: number;
  /** What the copy decided: (a) back to the copy's
   * version (`liveCanvas`: the open project, whose graph came from the live
   * canvas), (b) deleted after the copy and back, (c) restored after the copy
   * and in Recently deleted again. */
  reverted?: { id: string; name: string; trashed?: boolean; liveCanvas?: boolean }[]; revertedCount?: number;
  cameBack?: { id: string; name: string; how?: string }[]; cameBackCount?: number;
  backInTrash?: { id: string; name: string }[]; backInTrashCount?: number;
  /** The live canvas filed as its own project (it wasn't one in the restored
   * list): "Recovered <project>", numbered, or "Recovered canvas". */
  recoveredCanvas?: SavedCanvas | null;
  /** Other canvases filed as their own projects while the notice showed
   * (design: the notice names them, no toast does). */
  alsoFiled?: SavedCanvas[];
  /** Agents' copies of the person's canvas filed while the notice showed:
   * each its own line (design on PR #199). */
  agentCopies?: SavedCanvas[];
  /** It couldn't be filed: the list is at a limit. */
  canvasNotFiled?: { reason: 'projects' | 'storage'; current?: boolean } | null;
  /** The open project that didn't come back, and its name when a file had it. */
  openProjectMissing?: string | null; openProjectName?: string | null;
  /** The damaged catalog.json was read to its end (it parsed; only its
   * shape was wrong). False when it was cut or zeroed: what it held past the
   * damage is unknown, so the notice never says nothing was missing. */
  damagedReadWhole?: boolean;
  /** Design on PR #199: the damaged file had records Nebula couldn't
   * read (a cut record, or a cut before its groups closed). False for a file
   * cut only past its last record; missing from older records (unknown). */
  damagedRecordsUnread?: boolean;
  projectCount?: number; note?: string;
}
/** A canvas saved as its own project (backend main._saved_row): when it
 * was saved (`filedAt`, the design's order), and `agentCopy` when it is an
 * agent's copy of the person's canvas (design). */
export interface SavedCanvas {
  id: string; name: string; overSaveLimit?: boolean; filedAt?: string;
  agentCopy?: { agent?: string | null };
}
export interface ProjectList {
  projects: ProjectSummary[]; trash?: TrashedProject[]; activeProjectId: string | null;
  /** Nebula's verdict on replacing the open canvas now (lib/reopenHold). */
  openHold?: unknown;
  workspaceRevision: string; migratedProjectId?: string | null;
  /** The backend's params version (lib/savedParamsUpgrades.ts). */
  paramsVersion?: number;
  catalogRestore?: CatalogRestore;
  /** A canvas the person had open isn't a project and the list had no room
   * to save it as one: the live canvas (`live`), and `held` more held aside
   * (opening a project holds it first; making one is refused, 413). */
  canvasNotFiled?: { reason: 'projects' | 'storage'; from?: string | null; since?: string | null;
    /** The project limit (the backend's MAX_PROJECTS), for the design's line. */
    projectLimit?: number;
    /** The agents' line (the design's waiting line is the person's). */
    note?: string; live?: boolean; held?: number;
    /** Each canvas that waits, in the order they are saved (the person's,
     * then agents' copies: Design), with the name of the project it was
     * when known and, at the project limit, how
     * many projects to delete before it is saved (`deletes`). */
    canvases?: { name?: string | null; agentCopy?: { agent?: string | null } | null; deletes?: number }[];
    /** How many projects to delete before every waiting canvas is saved (design). */
    deletes?: number;
    /** Held canvases that couldn't be read. */
    heldUnreadable?: { count: number | null; kept?: string[]; at?: string } };
  /** A waiting canvas was saved as its own project, recently: the design's toast.
   * `filed` names every canvas saved with it. */
  canvasSaved?: { id: string; name: string; at?: string; overSaveLimit?: boolean;
    /** Filed after a restore notice named a canvas: "Another canvas…" (design). */
    another?: boolean;
    filedAt?: string; agentCopy?: { agent?: string | null };
    filed?: SavedCanvas[] };
  /** canvas-held.json didn't read whole and a held canvas may be lost, for a
   * week: the person's line. `count` null: unknown. */
  canvasHeldUnreadable?: { count: number | null; kept?: string[]; at?: string };
  /** How many projects the list may hold (the backend's MAX_PROJECTS). */
  projectLimit?: number;
}
export interface ProjectActivation {
  project: SavedProject; workspaceRevision: string;
  /** The canvas's revision once it's loaded: sent back with graph writes. */
  canvasRevision?: string;
  /** Create and open only: the backend's params version (none = 0, a backend from before the gate). */
  paramsVersion?: number;
  /** Open only: what opening changed that the person should know (a folded
   * Krea node's dropped connections, services/retired_nodes.py MERGED). */
  warnings?: string[];
}
export interface ProjectDeletion {
  deletedProjectId: string; trashedProject: TrashedProject;
  activeProjectId: string | null; workspaceRevision: string;
}

/** A refused project call: its heading names the call (design), its reason is
 * the backend's or the design's line for the status, and `status` stays for the
 * store's retry and conflict rules. */
export class ProjectRequestError extends RequestFailedError {
  constructor(reason: string, status: number,
    options: { heading?: string; detail?: unknown; storageFull?: boolean; storageLimit?: StorageLimit | null;
      code?: string | null; overSaveLimit?: boolean; sizeBytes?: number | null; hold?: unknown; sentAt?: number | null; sentBeforePromote?: boolean;
      projectCounts?: ProjectCounts | null } = {}) {
    super(options.heading ?? '', status, { reason, detail: options.detail, storageFull: options.storageFull,
      storageLimit: options.storageLimit, code: options.code, overSaveLimit: options.overSaveLimit,
      sizeBytes: options.sizeBytes, hold: options.hold, sentAt: options.sentAt, sentBeforePromote: options.sentBeforePromote,
      ...(options.projectCounts ? { projectCounts: options.projectCounts } : {}) });
    this.name = 'ProjectRequestError';
  }
}
const asProjectError = (error: RequestFailedError) => new ProjectRequestError(error.reason, error.status,
  { heading: error.heading, detail: error.detail, storageFull: error.storageFull, storageLimit: error.storageLimit,
    code: error.code, overSaveLimit: error.overSaveLimit, sizeBytes: error.sizeBytes, hold: error.hold, sentAt: error.sentAt,
    projectCounts: error.projectCounts });
async function request<T>(heading: string, path: string, init?: RequestInit): Promise<T> {
  const response = await apiRequest(heading, path, init, { as: asProjectError });
  return response.json() as Promise<T>;
}
const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
export const listProjects = () => request<ProjectList>("Couldn’t load your projects.", '/api/projects');
/** Whether Nebula would refuse to replace the open canvas now, and why
 * (the tab's reopen lock reads Nebula's own verdict). */
export const getOpenHold = () => request<{ hold?: unknown }>("Nebula couldn’t load your projects.", '/api/projects/open-hold');
export const getProject = (id: string) => request<SavedProject>("Couldn’t load the project.", `/api/projects/${encodeURIComponent(id)}`);
export const createProject = (name: string | undefined, workspaceRevision: string) =>
  request<ProjectActivation>("Couldn’t create the project.", '/api/projects', json('POST', { name, workspaceRevision }));
export const openProject = (id: string, workspaceRevision: string) =>
  request<ProjectActivation>("Couldn’t open the project.", `/api/projects/${encodeURIComponent(id)}/open`, json('POST', { workspaceRevision }));
/** `pending`: the handoff after an agent's switch names the
 * settings and renames Nebula may not have; Nebula merges exactly those onto
 * its copy of the project left (backend `_save_handoff`). */
export const saveProject = (id: string, snapshot: ProjectSnapshot, workspaceRevision: string,
  pending?: { params: Record<string, Record<string, unknown>>; labels: Record<string, string>; deleted?: string[] }) =>
  request<ProjectActivation>("Couldn’t save the project.", `/api/projects/${encodeURIComponent(id)}`, json('PUT', {
    snapshot, workspaceRevision,
    ...(pending && Object.keys(pending.params).length > 0 ? { pendingParams: pending.params } : {}),
    ...(pending && Object.keys(pending.labels).length > 0 ? { pendingLabels: pending.labels } : {}),
    // The tab-local nodes this tab deleted; nothing else is a delete.
    ...(pending?.deleted?.length ? { deletedNodeIds: pending.deleted } : {}),
  })).then((result: ProjectActivation & { deletesKept?: unknown; deletesHeld?: unknown }) => {
    // A handoff's listed deletes Nebula kept (another window saved the node
    // last): the tab says so.
    const kept = Array.isArray(result.deletesKept) ? result.deletesKept.filter((id): id is string => typeof id === 'string') : [];
    // The ones a guard refused (World Labs state, a rendering scene; PR #199),
    // each with the person's line for it.
    const held = Array.isArray(result.deletesHeld)
      ? result.deletesHeld.map((entry) => (entry as { line?: unknown } | null)?.line)
        .filter((line): line is string => typeof line === 'string' && line.length > 0)
      : [];
    if (kept.length === 0 && held.length === 0) return result.project as SavedProject & { deletesKept?: string[]; deletesHeld?: string[] };
    return { ...result.project, ...(kept.length > 0 ? { deletesKept: kept } : {}), ...(held.length > 0 ? { deletesHeld: held } : {}) };
  });
export const renameProject = (id: string, name: string) =>
  request<ProjectActivation>("Couldn’t rename the project.", `/api/projects/${encodeURIComponent(id)}`, json('PUT', { name })).then((result) => result.project);
export const deleteProject = (id: string, workspaceRevision: string) =>
  request<ProjectDeletion>("Couldn’t delete the project.", `/api/projects/${encodeURIComponent(id)}`, json('DELETE', { workspaceRevision }));
export const restoreProject = (id: string) =>
  request<{ project: ProjectSummary; workspaceRevision: string }>("Couldn’t restore the project.", `/api/projects/${encodeURIComponent(id)}/restore`, { method: 'POST' }).then((result) => result.project);
export const purgeTrashedProject = (id: string) =>
  request<{ trash: TrashedProject[] }>("Couldn’t delete the project for good.", `/api/projects/trash/${encodeURIComponent(id)}`, { method: 'DELETE' }).then((result) => result.trash);
/** Deletes for good only `ids` (what the list showed), so a project an agent
 * deleted after it loaded stays restorable. */
export const emptyProjectTrash = (ids: string[]) =>
  request<{ trash: TrashedProject[] }>("Couldn’t empty Recently deleted.", '/api/projects/trash/empty', json('POST', { ids })).then((result) => result.trash);
/** The person closed the restore notice (×): the backend doesn't list it again. */
/** The person closed the notice that held canvases couldn't be read (design). */
export const dismissCanvasHeldUnreadable = (at: string) =>
  request<{ dismissed: boolean }>("Nebula couldn’t close the notice.", '/api/projects/canvas-held-unreadable/dismiss', json('POST', { at }));
export const dismissCatalogRestore = (id: string) =>
  request<{ dismissed: boolean }>("Nebula couldn’t close the notice.", '/api/projects/catalog-restore/dismiss', json('POST', { id }));
/** The person closed the notice about what an update changed in this project. */
export const dismissUpdateNotice = (projectId: string, id: string) =>
  request<{ dismissed: boolean }>("Nebula couldn’t close the notice.",
    `/api/projects/${encodeURIComponent(projectId)}/update-notice/dismiss`, json('POST', { id }));
export const listCoverChoices = (id: string) =>
  request<CoverChoices>("Couldn’t load the cover choices.", `/api/projects/${encodeURIComponent(id)}/covers`);
/** Pin one of the project's images as its cover, or `null` for automatic. */
export const pinProjectCover = (id: string, url: string | null) =>
  request<{ project: ProjectSummary }>("Couldn’t set the cover.", `/api/projects/${encodeURIComponent(id)}/cover`, json('PUT', { url })).then((result) => result.project);
/** `paramsVersion`: the one-time param upgrades the tab's canvas had when it
 * loaded (lib/savedParamsUpgrades.ts). The backend upgrades the copy from it. */
/** `sourceName`: the project's name as this tab knew it, for a copy whose
 * project is no longer listed (a restore took it away: design on PR #199),
 * so the copy is "Recovered <name>", not "Deleted project". */
/** A connection the recover route's rules left out of the copy (PR #199:
 * a kept tab's connections are checked there by the server's own
 * rules), by the copy's ids. Design: the server says why in
 * fields (`kind` from the shared table, lib/portRules.json), and the tab
 * writes the person's line from them; an end whose node isn't in the copy is
 * null, with the tab's id in `sourceWas`/`targetWas`. */
export interface DroppedWire {
  source: string | null; sourceHandle?: string | null; target: string | null; targetHandle?: string | null;
  sourceWas?: string | null; targetWas?: string | null;
  sourceName?: string | null; targetName?: string | null; sourcePort?: string | null; targetPort?: string | null;
  sourceType?: string | null; targetType?: string | null; limit?: number | null;
  kind?: string; detail?: string;
}
/** The copy, with what the route changed on the way in (PR #199):
 * `renumbered` maps each tab-local node id to the backend id the copy gave
 * it, and `droppedWires` the wires its rules refused. */
export type RecoveredProject = SavedProject & { renumbered?: Record<string, string>; droppedWires?: DroppedWire[];
  /** The project the copy was made from, as Nebula stored it with the copy
   * (design on PR #199): the reload line names it, never a name read
   * back out of the copy's own. */
  sourceName?: string };
/** `kept`: the person's save of a kept tab's edits, which may take the list
 * past the project limit (Justin, 2026-10-31, on PR #199), as a restore and
 * an Undo of a delete may. A stale tab's recovery sends none. */
export const recoverProject = (sourceProjectId: string, snapshot: ProjectSnapshot, recoveryId: string, paramsVersion: number,
  sourceName?: string, kept = false) =>
  request<ProjectActivation & { renumbered?: unknown; droppedWires?: unknown; sourceName?: unknown }>("Couldn’t recover the project.", '/api/projects/recover',
    json('POST', { sourceProjectId, snapshot, recoveryId, paramsVersion, ...(sourceName ? { sourceName } : {}), ...(kept ? { kept: true } : {}) }))
    .then((result): RecoveredProject => {
      const renumbered = result.renumbered && typeof result.renumbered === 'object' && !Array.isArray(result.renumbered)
        ? Object.fromEntries(Object.entries(result.renumbered as Record<string, unknown>)
          .filter((entry): entry is [string, string] => typeof entry[1] === 'string')) : undefined;
      const droppedWires = Array.isArray(result.droppedWires)
        ? (result.droppedWires as unknown[]).filter((wire): wire is DroppedWire => Boolean(wire) && typeof wire === 'object'
          && ['string', 'object'].includes(typeof (wire as DroppedWire).source)
          && ['string', 'object'].includes(typeof (wire as DroppedWire).target)) : undefined;
      const recoveredFrom = typeof result.sourceName === 'string' && result.sourceName ? result.sourceName : undefined;
      return { ...result.project, ...(renumbered ? { renumbered } : {}), ...(droppedWires?.length ? { droppedWires } : {}),
        ...(recoveredFrom ? { sourceName: recoveredFrom } : {}) };
    });
