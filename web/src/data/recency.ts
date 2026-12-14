/**
 * Which of several results for the same (dataset, task, model) is the newest: the one every view shows. One
 * rule for every view.
 *
 * A result on the whole held-out split always comes before one on a subset of it (`evaluation_subset`, see
 * `ResultRow.subset`), whatever their timestamps: a newer subset result never replaces a whole-split one, and
 * shows only where there is nothing else. Among results of the same kind, the timestamp decides. A resubmission of the same run (e.g. to add its `compute` block) keeps the original
 * timestamp, so ties go to the later submission: the higher issue number, then the higher entry of a batch
 * (`all_results.json` keys `"<issue>"` and `"<issue>/<k>"`). Iteration order cannot be used for this, since
 * JavaScript lists integer-like keys (`"600"`) before others (`"547/0"`). Rows that still tie (local files)
 * go to the one that comes later.
 */
import type { ResultRow } from "./types";

type Dated = Pick<ResultRow, "timestamp" | "issue" | "batchEntry" | "subset">;

const time = (r: Dated) => {
  const t = Date.parse(r.timestamp);
  return Number.isNaN(t) ? -Infinity : t;
};

/** > 0 when `a` is newer than `b`, < 0 when older, 0 when nothing tells them apart. */
export function compareRecency(a: Dated, b: Dated): number {
  const ta = time(a);
  const tb = time(b);
  if (ta !== tb) return ta > tb ? 1 : -1;
  const ia = a.issue ?? -1;
  const ib = b.issue ?? -1;
  if (ia !== ib) return ia - ib;
  return (a.batchEntry ?? 0) - (b.batchEntry ?? 0);
}

/** > 0 when `a` comes before `b` as the result to show: whole-split before subset, then the newer one. */
export function comparePrecedence(a: Dated, b: Dated): number {
  const whole = (r: Dated) => (r.subset ? 0 : 1);
  return whole(a) - whole(b) || compareRecency(a, b);
}

/** Whether `next`, met after `prev`, replaces it as the newest (ties go to `next`; see `comparePrecedence`). */
export function isNewer(next: Dated, prev: Dated): boolean {
  return comparePrecedence(next, prev) >= 0;
}

/** The newest of `rows`, or undefined for none. */
export function newest<T extends Dated>(rows: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const r of rows) if (!best || isNewer(r, best)) best = r;
  return best;
}

/** `rows`, newest first (a copy; whole-split results before subset ones, see `comparePrecedence`). */
export function newestFirst<T extends Dated>(rows: readonly T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((x, y) => comparePrecedence(y.r, x.r) || y.i - x.i)
    .map((x) => x.r);
}
