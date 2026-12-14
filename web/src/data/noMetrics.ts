/**
 * How a run without metrics (MEDS-DEV `status` `unsupported` or `failed`, see `noMetricsReason`) is shown: a word
 * in place of the number, whose tooltip says why and how it counts (chance level for AUROC, see `comparableValue`).
 */
import { CHANCE_AUROC, isAuroc, type NoMetricsReason } from "./leaderboard";
import { metricLabel } from "./metrics";

/** The word a run without metrics shows in place of a value. */
export const NO_METRICS_LABEL: Record<NoMetricsReason, string> = { unsupported: "n/a", failed: "failed" };

const WHY: Record<NoMetricsReason, string> = {
  unsupported: "Unsupported: the model does not support this task or dataset, so it was not run.",
  failed: "Failed: the run broke (a bug, a crash, or running out of time or memory).",
};

/** How such a run counts for `metric`, in one sentence. */
export function noMetricsCountText(metric: string): string {
  return isAuroc(metric)
    ? `Counted at chance level (${metricLabel(metric)} ${CHANCE_AUROC}) in rankings and means, so skipping a task never helps.`
    : `Left out of rankings and means: ${metricLabel(metric)} has no fixed chance level.`;
}

/** The tooltip of a run without metrics. */
export function noMetricsTitle(reason: NoMetricsReason, metric: string): string {
  return `${WHY[reason]} ${noMetricsCountText(metric)}`;
}

/** The footnote under a table that shows at least one run without metrics. */
export function noMetricsLegend(metric: string): string {
  return `${NO_METRICS_LABEL.unsupported}: unsupported by the model; ${NO_METRICS_LABEL.failed}: the run failed. ${noMetricsCountText(metric)}`;
}
