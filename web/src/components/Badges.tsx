import { DEFAULT_METRIC, noMetricsReason } from "../data/leaderboard";
import { noMetricsTitle } from "../data/noMetrics";
import { describeSubset } from "../data/normalize";
import { SUBSET_LEGEND, SUBSET_MARK, formatValue, subsetMarkTitle } from "../data/subsetMark";
import type { EvaluationSubset, ResultRow, SourceKind } from "../data/types";

/** Text badges: identity is never carried by color alone. */
export function SourceBadge({ source }: { source: SourceKind }) {
  if (source === "accepted") return null;
  const title =
    source === "pending"
      ? "Open submission issue on MEDS-DEV, not yet accepted by its workflow"
      : "Local file (web/local-results/ or dropped on the page); not submitted";
  return (
    <span className={`badge ${source}`} title={title}>
      {source}
    </span>
  );
}

export function AskMedsBadge() {
  return (
    <span className="badge askmeds" title="Submitted from Ask-MEDS (version unearth-ai-* or model meds_tab/medsboost)">
      Ask-MEDS
    </span>
  );
}

export function UnregisteredBadge({ kinds }: { kinds: string[] }) {
  if (!kinds.length) return null;
  return (
    <span className="badge unregistered" title={`Not registered in MEDS-DEV's current entities: ${kinds.join(", ")}`}>
      unregistered {kinds.join("/")}
    </span>
  );
}

export function ProblemBadge({ problems }: { problems: string[] }) {
  if (!problems.length) return null;
  return (
    <span className="badge problem" title={problems.join("\n")}>
      ⚠ {problems.length} problem{problems.length > 1 ? "s" : ""}
    </span>
  );
}

/** A result evaluated on a subset of the held-out split (`evaluation_subset`): only its AUROC is ranked. */
export function SubsetBadge({ subset }: { subset?: EvaluationSubset }) {
  if (!subset) return null;
  const { label, text } = describeSubset(subset);
  return (
    <span className="badge subset" title={text}>
      {label}
    </span>
  );
}

/** How a run ended when it did not simply succeed (MEDS-DEV's `status` block): unsupported, failed, or not converged. */
export function StatusBadge({ row }: { row: Pick<ResultRow, "status"> }) {
  const reason = noMetricsReason(row);
  if (reason)
    return (
      <span className={`badge status-${reason}`} title={noMetricsTitle(reason, DEFAULT_METRIC)}>
        {reason}
      </span>
    );
  if (row.status?.converged === false)
    return (
      <span className="badge status-unconverged" title="Training did not converge: read these metrics with care.">
        not converged
      </span>
    );
  return null;
}

export function RowBadges({ row }: { row: ResultRow }) {
  return (
    <>
      <SourceBadge source={row.source} />
      <StatusBadge row={row} />
      <SubsetBadge subset={row.subset} />
      {row.askMeds && <AskMedsBadge />}
      <UnregisteredBadge kinds={row.unregistered} />
      <ProblemBadge problems={row.problems} />
    </>
  );
}

export const fmt = (v: number | null | undefined, digits = 3) => formatValue(v, digits);

/**
 * A result's value of `metric` as displayed. On a subset result (`subset` given) a present value gets an asterisk,
 * with the subset's counts and whether the value is ranked in its tooltip (`title` replaces it, e.g. for a mean),
 * and a spoken equivalent; the number itself stays plain text.
 */
export function MetricValue({
  value,
  digits = 3,
  subset,
  metric,
  title,
}: {
  value: number | null | undefined;
  digits?: number;
  subset?: EvaluationSubset;
  metric: string;
  title?: string;
}) {
  if (!subset || value === undefined) return <>{fmt(value, digits)}</>;
  return (
    <>
      {fmt(value, digits)}
      <span className="subset-mark" title={title ?? subsetMarkTitle(subset, metric, value)}>
        <span aria-hidden="true">{SUBSET_MARK}</span>
        <span className="visually-hidden"> (evaluated on a held-out subset)</span>
      </span>
    </>
  );
}

/** The footnote for the asterisk, under a table that shows at least one subset value (`show`). */
export function SubsetLegend({ show }: { show: boolean }) {
  if (!show) return null;
  return <p className="muted small subset-legend">{SUBSET_LEGEND}</p>;
}
