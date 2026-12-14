/**
 * The asterisk that marks a metric value computed on a subset of the held-out split (`ResultRow.subset`), so
 * such a value is recognisable wherever a number is shown. Only the displayed text carries it: sort keys,
 * the raw JSON and anything used as a number keep the plain value.
 */
import { countsInComparisons } from "./leaderboard";
import type { EvaluationSubset, ResultRow } from "./types";

export const SUBSET_MARK = "*";
/** The footnote under a table that shows at least one marked value. */
export const SUBSET_LEGEND = `${SUBSET_MARK} evaluated on a held-out subset`;

/**
 * A metric value as displayed: `–` when absent, `NaN` when stored as null (MEDS-DEV writes NaN/Inf as null),
 * else fixed to `digits`. A value present on a subset result gets the mark: `0.694*`.
 */
export function formatValue(v: number | null | undefined, digits = 3, subset?: EvaluationSubset): string {
  if (v === undefined) return "–";
  return (v === null ? "NaN" : v.toFixed(digits)) + (subset ? SUBSET_MARK : "");
}

export const NOT_COUNTED = "Not comparable with whole-split results; left out of rankings and averages.";

/**
 * Hanley and McNeil's (1982) standard error of an AUROC of `auc` from `nPos` positives and `nNeg` negatives:
 * how much noisier a subset's AUROC is than the whole split's.
 */
export function aurocStandardError(auc: number, nPos: number, nNeg: number): number | undefined {
  if (nPos < 1 || nNeg < 1 || !(auc >= 0 && auc <= 1)) return undefined;
  const q1 = auc / (2 - auc);
  const q2 = (2 * auc * auc) / (1 + auc);
  return Math.sqrt((auc * (1 - auc) + (nPos - 1) * (q1 - auc * auc) + (nNeg - 1) * (q2 - auc * auc)) / (nPos * nNeg));
}

/**
 * Whether a subset value for `metric` counts, and why: the second half of the mark's tooltip. `value` (when given)
 * sizes the AUROC's extra noise.
 */
export function subsetCountText(s: EvaluationSubset, metric: string, value?: number | null): string {
  if (!countsInComparisons({ subset: s }, metric)) return NOT_COUNTED;
  const { nSamples: n, nPositive: pos } = s;
  const split = n !== undefined && pos !== undefined ? `a ${pos}+${n - pos} subset` : "a subset";
  const se = n !== undefined && pos !== undefined ? aurocStandardError(typeof value === "number" ? value : 0.75, pos, n - pos) : undefined;
  return `Counted in rankings: AUROC does not depend on prevalence, but ${split} is noisier${se === undefined ? "" : ` (standard error about ±${se.toFixed(2)})`}.`;
}

/** The mark's tooltip, for a value of `metric` (`value`, when known). */
export function subsetMarkTitle(s: EvaluationSubset, metric: string, value?: number | null): string {
  const { nSamples: n, nPositive: pos, ofNSamples: ofN } = s;
  const what =
    !s.valid || n === undefined || pos === undefined || ofN === undefined
      ? "Evaluated on a subset of the held-out split (its evaluation_subset block is malformed)."
      : `Evaluated on a subset of the held-out split: ${n} of ${ofN} prediction times (${pos} positive).`;
  return `${what} ${subsetCountText(s, metric, value)}`;
}

/** Whether any of `rows` shows a marked value for `weighting` and `metric` (then the table gets the legend). */
export function hasSubsetValue(rows: readonly ResultRow[], weighting: string, metric: string): boolean {
  return rows.some((r) => r.subset && r.metrics[weighting]?.[metric] !== undefined);
}
