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

/** No hidden retries. Redeem only a matching, explicit decision, or show the
 * backend's fresh facts if a measurement, route or price changed. Never
 * retry an unanswered request or a different kind of refusal. */
export async function reviewedStart(response: Response, reviewed?: CostReview): Promise<{ costReviewId: string; runId: string } | null> {
  if (response.status !== 409 || typeof window === 'undefined') return null;
  let detail;
  try {
    detail = (await response.clone().json())?.detail;
  } catch {
    return null;
  }
  if (detail?.code !== 'run_cost_review_required' || typeof detail.reviewId !== 'string'
    || typeof detail.runId !== 'string' || !detail.runId || !detail.reviewId
    || !Array.isArray(detail.items) || !(detail.subtotal === null || Number.isFinite(detail.subtotal))
    || detail.items.some((row: ReviewItem) => !row || typeof row.id !== 'string' || typeof row.reason !== 'string')) return null;
  const receipt = { costReviewId: detail.reviewId, runId: detail.runId };
  const same = reviewed && reviewed.items.length === detail.items.length
    && detail.items.every((row: ReviewItem) => reviewed.items.some((item) => item.id === row.id
      && item.provider === row.provider && item.reason === row.reason))
    && (detail.subtotal === null || (reviewed.subtotal !== null
      && detail.subtotal - reviewed.subtotal <= reviewed.subtotal * Number.EPSILON * 4));
  if (same) return receipt;
  if (typeof detail.message !== 'string' || !detail.message) return null;
  return window.confirm(`${detail.message}\n\nRun it?`) ? receipt : null;
}
