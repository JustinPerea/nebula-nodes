import type { CostClass } from './costClass';
import { decimalUsd } from './decimalUsd';
import type { RunScope, RunScopeSummary } from './runScope';

export const INPUTS_CHANGED = 'Nothing ran. The canvas changed. Check the current inputs and run again.';
export const REVIEW_REQUIRED = 'Nothing ran. Refresh the page and check the cost before running again.';

/** A partial estimate is a subtotal. The server binds the second POST to
 * the exact inputs, selected routes, workspace and freshly measured costs. */
export interface ReviewItem {
  id: string;
  name: string;
  provider: string | null;
  reason: string;
}

export interface CostReview {
  items: ReviewItem[];
  subtotal: number | null;
}

export function reviewLine(item: ReviewItem): string {
  return `“${item.name}” — ${item.reason}.`;
}

export function missingRate(definition: string, ports: ReadonlyMap<string, number>, sized = false): string {
  if (definition === 'kling-v4-5-preview' && ports.has('draft_job_id')) return 'the original draft’s length is unknown';
  if (ports.has('reference_videos') || ports.has('edit_video')) return 'the input video’s billable length is unknown';
  return sized ? 'the input’s billable size or length is unknown' : 'there’s no list price for these settings';
}

export interface Recipient {
  id: string;
  provider: string | null;
  mode: string;
  routeId: string | null;
  billing: CostClass;
  runs: number;
}

export interface RunLine extends Recipient {
  /** Exact USD, or 'unknown' for a charge without a ceiling. */
  maximum: string;
  subtotal?: string;
}

export interface RunDecision {
  clock: string | null;
  scope: RunScope['kind'] | 'history' | 'studio';
  passes: number;
  lines: RunLine[];
  /** Stays in this tab, never part of the wire format. */
  current: () => boolean;
}

// Keep the most recent sample from the current connection. Only the
// server can date a sample. A click copies it before doing any work.
let clock: string | null = null;
export function noteRunClock(sample: string | null): void {
  clock = sample;
}
export function runClock(): string | null {
  return clock;
}

/** Keep the charge for each card separate, even when a cheaper card
 * cancels a price increase in the total. Mirror run_cost_review.check. */
export function receiptLines(summary: RunScopeSummary, passes: number): RunLine[] {
  const amounts = new Map(summary.cost?.lines.map((line) => [line.nodeId, line.exactHigh ?? decimalUsd([line.high])]));
  const open = new Set(summary.review?.items.map((item) => item.id));
  const free = new Set(summary.cost?.ids?.free);
  return (summary.recipients ?? []).map((recipient) => {
    const high = amounts.get(recipient.id);
    const billing = free.has(recipient.id) ? 'free' : recipient.billing;
    const unknown = open.has(recipient.id) || (billing === 'paid' && high === undefined);
    const amount = high ?? '0';
    return { ...recipient, billing, runs: recipient.runs * passes, maximum: unknown ? 'unknown' : amount,
      ...(unknown && high !== undefined ? { subtotal: amount } : {}) };
  });
}

/** Compare each recipient separately. A lower total can hide an increase
 * on one card. Old history without a reliable quote must disclose the new
 * recipient before replay. Mirror run_cost_review.changed_terms. */
export function changedCharges(previous: RunLine[] | undefined, current: RunLine[]): RunLine[] {
  const byId = new Map(Array.isArray(previous) ? previous.map((line) => [line?.id, line]) : []);
  return current.filter((line) => {
    const old = byId.get(line.id);
    if (!old) return line.billing !== 'free';
    if (line.provider !== old.provider || line.billing !== old.billing || line.mode !== old.mode
      || line.routeId !== old.routeId || line.runs !== old.runs) return true;
    if (line.maximum === 'unknown' || old.maximum === 'unknown') {
      return line.maximum !== old.maximum || line.subtotal !== old.subtotal;
    }
    if (typeof old.maximum !== 'string' || !/^\d+(\.\d+)?$/.test(old.maximum) || old.maximum.length > 400) return true;
    return decimalUsd([old.maximum, `-${line.maximum}`]).startsWith('-');
  });
}
