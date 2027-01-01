import { groupedCount } from './groupedCount';
import { becauseLine, isNamedLine } from './errorCopy';
import { lastNodeLabel } from './lastNodeLabels';

/**
 * The backend's words when it refuses because a node holds World Labs state
 * (backend/main.py _paid_state_person), the design's wording for PR #114,
 * verbatim, each under the screen's own "Couldn’t <action>." heading. Pinned
 * equal to the backend by backend/tests/test_error_copy_round3b.py. The canvas
 * reads the needs-check line and the recovery line's tail to know a delete
 * refusal is one written in the design's words for the canvas
 * (deleteRefusalText).
 */
/** A start still in flight. */
export const WORLD_LABS_STARTING = "A World Labs run is still starting. Try again in a moment.";
/** An unconfirmed start, or a run this tab couldn't confirm: the status
 * bar's "I’ve checked Marble". The Projects screen's own check says it too
 * (projectStore worldLabsHold). */
export const WORLD_LABS_NEEDS_CHECK = "A World Labs run needs your check first. Use the notice at the top of the screen.";
/** A saved recovery ID: "“<node>”" and then this (Run history's "Forget ID"). */
export const RECOVERY_ID_SAVED_TAIL = " has a saved World Labs recovery ID. Check the run in Marble, then forget the ID in Run history.";

/** The status bar's button and Run history's (design of PR #114; the
 * curly apostrophe, design on PR #199). Every line that names the button
 * (its accessible names, the held reopen's line) quotes this constant. */
export const UNLOCK_LABEL = 'I’ve checked Marble';
export const FORGET_LABEL = 'Forget ID';
/**
 * How a held node is named in the World Labs controls (design,
 * PR #114): its card title in quotes; for a record whose node left the
 * canvas, "“<last label>”, no longer on the canvas"; with no label known, "A
 * removed World Labs node" ("a ..." inside a sentence, `inSentence`).
 */
export const REMOVED_WORLD_LABS_NODE = 'A removed World Labs node';
export function recordNodeName(nodes: readonly { id: string; data?: { label?: unknown } }[], nodeId: string,
  inSentence = false): string {
  const label = nodes.find((node) => node.id === nodeId)?.data?.label;
  if (typeof label === 'string' && label.trim()) return `\u201c${label}\u201d`;
  const last = lastNodeLabel(nodeId);
  if (last) return `\u201c${last}\u201d, no longer on the canvas`;
  return inSentence ? 'a removed World Labs node' : REMOVED_WORLD_LABS_NODE;
}

/** A record whose node isn't this project's (or can't be known to be),
 * named in Run history, Forget ID and the unlock (design, PR #199):
 * never the open canvas's node with the same id. Its
 * type when the record knows it (design): otherWorldLabsNode. */
export const OTHER_PROJECT_WORLD_LABS_NODE = 'A World Labs node from another project';

/** A record's key in the person-only places (graphStore
 * providerRecoveryPlaces): its run and node. */
export function providerRecoveryPlaceKey(runId: string, nodeId: string): string {
  return `${runId}\u0000${nodeId}`;
}

/** The World Labs node types a record can name. Both nodes were retired in
 * v0.2.1, so the catalogue no longer names them; the backend's main.py
 * WORLD_LABS_NODE_TYPE_NAMES is the same (pinned equal by a test). */
export const WORLD_LABS_NODE_TYPE_NAMES: Readonly<Record<string, string>> = {
  'worldlabs-environment': 'World Labs environment',
  'worldlabs-world-export': 'World Labs export',
};
/**
 * A World Labs record's node type (design on PR #199; the backend's
 * main.py _record_node_type is the same rule): the node type Nebula stored
 * with the record's stamp (`nodeType`, a definition id) when it is a World
 * Labs one, else "World Labs environment" for a record holding an Existing
 * World ID (a field only that node has), else null. Never guessed from a
 * node id.
 */
export function recordNodeType(nodeType: string | null | undefined, existingWorldId: string | null | undefined):
  string | null {
  const stored = nodeType ? WORLD_LABS_NODE_TYPE_NAMES[nodeType] : undefined;
  return stored ?? (existingWorldId ? WORLD_LABS_NODE_TYPE_NAMES['worldlabs-environment'] : null);
}
/** "A World Labs environment node from another project", "A World Labs
 * export node from another project", or "A World Labs node from another
 * project" (`kind` from recordNodeType; "a …" inside a sentence). */
export function otherWorldLabsNode(kind: string | null, inSentence = false): string {
  const name = kind ? `A ${kind} node from another project` : OTHER_PROJECT_WORLD_LABS_NODE;
  return inSentence ? `a${name.slice(1)}` : name;
}

/** What Nebula's open-hold verdict says of the record it names (lib/reopenHold
 * OpenHold, structurally, so this module needs no store). */
export interface HeldRecordVerdict {
  state: string;
  nodeId: string | null;
  nodeName: string | null;
  projectId: string | null;
}

/**
 * Which of `records` the open-hold verdict names, or -1. The verdict names
 * the backend journal's first record (main.py _graph_replacement_hold,
 * `records[0]`; the tab gets the journal's list in the same order), and
 * says its project only when that isn't the open one. So: the verdict's
 * `state` (recovery or ambiguity), another project (or none known), and
 * the first record the open canvas doesn't own (`owned`, parallel to
 * `records`), when its node id is the verdict's.
 */
export function verdictRecordIndex(verdict: HeldRecordVerdict | null, state: 'recovery' | 'ambiguity',
  openId: string | null, records: readonly { nodeId: string }[], owned: readonly boolean[]): number {
  if (!verdict || verdict.state !== state || !verdict.nodeId || verdict.projectId === openId) return -1;
  const first = records.findIndex((_, index) => !owned[index]);
  return first >= 0 && records[first].nodeId === verdict.nodeId ? first : -1;
}

/**
 * How a World Labs record is named (design A1 and its addendum on PR
 * #199): `owned` (this project's, or a canvas node holds its ID) → as
 * recordNodeName says; the record the open-hold verdict names (`named`, its
 * nodeName and projectName) → "“World” from “Alpha”", or "“World” from
 * another project" with no project name; otherwise its type, when the
 * record knows it (`kind`, recordNodeType; design): "A World Labs
 * environment node from another project", "A World Labs export node …" or
 * "A World Labs node …" ("a …" in a sentence).
 */
export function heldRecordName(nodes: readonly { id: string; data?: { label?: unknown } }[], nodeId: string,
  owned: boolean, named: { nodeName: string | null; projectName: string | null } | null = null,
  inSentence = false, kind: string | null = null): string {
  if (owned) return recordNodeName(nodes, nodeId, inSentence);
  if (named?.nodeName) {
    return named.projectName ? `“${named.nodeName}” from “${named.projectName}”`
      : `“${named.nodeName}” from another project`;
  }
  return otherWorldLabsNode(kind, inSentence);
}

/** The status bar button's accessible name for a held node; `name` from recordNodeName. */
export function unlockAriaLabel(name: string): string {
  return `${UNLOCK_LABEL}. Unlock ${name}.`;
}
/** The same button for a run Nebula couldn't confirm: there is no node to name (design). */
export const UNLOCK_RUN_ARIA = `${UNLOCK_LABEL}. Unlock this World Labs run.`;
/** "Forget ID"'s confirm, in the app's own dialog (design). */
export function forgetHeading(name: string): string {
  return `Forget the recovery ID for ${name}?`;
}
/** Run history's "Forget ID" button's accessible name (design); the row stays its description. */
export function forgetAriaLabel(name: string): string {
  return `Forget the recovery ID for ${name}`;
}
/** A Run history safeguard row: "“<node>” · Operation ID" or "· World ID", then the ID in mono (design). */
export function recoveryIdLabel(existingWorldId: string | null): string {
  return existingWorldId ? 'World ID' : 'Operation ID';
}
export const FORGET_BODY = 'Only do this after you’ve checked the run in Marble. Without the ID, Nebula can’t stop you from paying for the same run twice.';

/** A node's card title, as the canvas shows it (its label), for the design's lines;
 * its id when it isn't on the canvas. */
export function cardTitle(nodes: readonly { id: string; data?: { label?: unknown } }[], nodeId: string): string {
  const label = nodes.find((node) => node.id === nodeId)?.data?.label;
  return typeof label === 'string' && label.trim() ? label : nodeId;
}

/** The recovery line as the canvas's held-delete notice says it (design,
 * PR #114: "Name the button if the line points to one (e.g. 'Forget ID')").
 * The backend's own line (RECOVERY_ID_SAVED_TAIL) is unchanged. */
export const RECOVERY_ID_FORGET_CLAUSE = 'it has a saved World Labs recovery ID. Check the run in Marble, then use \u201cForget ID\u201d in run history.';

/**
 * What the canvas notice says when it keeps nodes because one holds World
 * Labs state.
 *
 * One node (design, PR #114, restoring what an earlier trim
 * dropped): "Couldn’t delete “<node>”. <reason line>", the reason being the
 * shared World Labs line:
 * - unlock: "Couldn’t delete “<node>”. A World Labs run needs your check
 *   first. Use the notice at the top of the screen."
 * - forget (design: "It" when the node holding the ID is the one
 *   being deleted, its name when it's another; curly quotes on the button):
 *   "Couldn’t delete “<node>”. It has a saved World Labs recovery ID. Check
 *   the run in Marble, then use “Forget ID” in Run history."
 * With no name known it reads "Couldn’t delete the node." and "It has a
 * saved …".
 *
 * Several nodes (unchanged), every line headed "Couldn’t delete
 * them.":
 * - every one held: "They're waiting on World Labs. Check Marble, then unlock
 *   them."
 * - some held, {held} ≥ 2: "{held} are waiting on World Labs. Check Marble,
 *   then unlock them."
 * - one of them held: "One is waiting on World Labs. Check Marble, then
 *   unlock it."
 * - the forget forms with some held end "Check Marble, then use Run
 *   History."
 * - every one held, forget (design, 2026-10-24): "Couldn’t delete them. They're
 *   waiting on World Labs. Check Marble and Run history."
 *
 * `unlock`: a held node has an unconfirmed start (the status bar's "I've
 * checked Marble"); else a recovery record (Run history's "Forget ID"). `held`
 * is how many of the `count` nodes hold World Labs state; `name` the one
 * node's card title in quotes (recordNodeName).
 */
export function heldDeleteText(count: number, unlock: boolean, held = 1, name?: string): string {
  if (count === 1) {
    const lead = `Nebula couldn’t delete ${name ?? 'the node'}`;
    // Design: the reason says "it": a single node's delete is only ever
    // refused for that node's own World Labs state (a later change removed the
    // never-passed parameter for naming another node).
    return `${lead} because ${unlock ? lowerFirst(WORLD_LABS_NEEDS_CHECK) : RECOVERY_ID_FORGET_CLAUSE}`;
  }
  // Design: the line names the nodes, never a bare "them".
  const lead = `Nebula couldn’t delete these ${groupedCount(count)} nodes`;
  if (!unlock && held >= count) return `${lead} because they’re waiting on World Labs. Check Marble and run history.`;
  const waiting = held <= 1 ? 'one is' : held >= count ? 'they’re' : `${groupedCount(held)} are`;
  const then = unlock ? `unlock ${held <= 1 ? 'it' : 'them'}.` : 'use run history.';
  return `${lead} because ${waiting} waiting on World Labs. Check Marble, then ${then}`;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

const isUnlockReason = (reason: string) => reason === WORLD_LABS_NEEDS_CHECK;
const isForgetReason = (reason: string) => reason.startsWith('\u201c') && reason.endsWith(RECOVERY_ID_SAVED_TAIL);
const isHeldReason = (reason: string) => isUnlockReason(reason) || isForgetReason(reason);

/**
 * The canvas notice for deletes the backend refused, from the reasons it gave
 * (one per refused node) under `heading` ("Couldn’t delete the node." /
 * "Couldn’t delete {n} nodes."). The backend's two World Labs lines are the
 * ones the design trimmed: when any reason is one, the person reads the design's line
 * (heldDeleteText), the same words the canvas's own refusal uses, and any
 * other reasons follow it, each once, word for word. So a held node among
 * other reasons also reads "Couldn’t delete them. One is waiting …" (design:
 * the lines for several nodes all drop the count; one heading for the held
 * sentence wherever it shows). With no held node, `heading` and the
 * backend's reasons as given. An unconfirmed start wins over a recovery
 * record, as on the canvas. The held nodes are counted before duplicates go
 * (two held nodes give the same line twice), so two of them read "They're
 * waiting".
 */
export function deleteRefusalText(heading: string, count: number, reasons: readonly string[], name?: string, status?: number): string {
  const heldCount = reasons.filter(isHeldReason).length;
  const unique = [...new Set(reasons)];
  const held = unique.filter(isHeldReason);
  if (held.length === 0) {
    // A reason that is a line of its own shows alone (design, PR #198).
    const named = unique.filter(isNamedLine);
    const plain = unique.filter((reason) => !isNamedLine(reason));
    return [...named.map((line) => becauseLine({ heading: '', reason: line })),
      ...(plain.length > 0 || named.length === 0 ? [becauseLine({ heading, reason: plain.join(' '), status })] : [])].join(' ');
  }
  const unlock = held.some(isUnlockReason);
  const others = unique.filter((reason) => !isHeldReason(reason));
  // One node: its name, from the caller or from the backend's recovery line.
  const forget = held.find(isForgetReason);
  // A node's delete is refused for that node's own state, so its line says
  // "It" (design), whatever name the backend's line used (a renamed
  // card, or the definition's name).
  const named = name ?? (forget ? forget.slice(0, -RECOVERY_ID_SAVED_TAIL.length) : undefined);
  return [heldDeleteText(count, unlock, heldCount, named), ...others].join(' ');
}

/**
 * The status bar's lines for World Labs work Nebula holds (error copy, design:
 * "People never see the word "start"; they ran a World Labs job. Status bar:
 * "Paid start needs review." → "A World Labs run needs your check." In its
 * warnings ..., write "World Labs run" wherever they now say "paid start". Keep
 * the rest of each line.").
 */
export const WORLD_LABS_RUN_NEEDS_CHECK = 'A World Labs run needs your check.';
export const WORLD_LABS_RUN_STATUS_UNKNOWN = 'Nebula can’t tell if this World Labs run started.';
/** "N more node(s) also need your check.", after the first hold's line. */
export function moreNodesNeedCheck(more: number): string {
  return more === 1 ? '1 more node also needs your check.' : `${more} more nodes also need your check.`;
}
/** The warning under WORLD_LABS_RUN_STATUS_UNKNOWN: Nebula lost track of a
 * World Labs run it started, so Run stays locked until someone checks Marble. */
export const WORLD_LABS_STATUS_UNCERTAIN_WARNING =
  "Nebula couldn’t confirm whether World Labs accepted this run, so the node stays locked to avoid paying twice. Check the job in Marble before you unlock it or run it again.";

/** Design of PR #114: the status bar unlock's tooltip, and Forget ID's.
 * The unlock's words are the design's (PR #199): they name what the person
 * does first, and say nothing built from the button's own label. */
export const UNLOCK_TITLE = "Press this only after you’ve checked the run in Marble.";
export const FORGET_TITLE = 'Check the run in Marble first. Once the ID is gone, Nebula won’t block a new paid run.';
