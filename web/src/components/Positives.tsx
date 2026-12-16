import { createContext, useContext } from "react";
import { fmtCount, fmtPrevalence, type CohortCell } from "../data/cohortStats";

/** Looks up the hosted cohort counts of a (dataset, task) pair (see `cohortCountsFor`); none outside a provider. */
export const CohortCountsContext = createContext<(dataset: string, task: string) => CohortCell | undefined>(() => undefined);

/**
 * The number of positives in a task's cohort on a dataset, next to the task's name, when MEDS-DEV hosts its
 * cohort stats, over the cohort's prediction times: `n+ 1,234 / 20,000`, or `n+ <min / 180` when there are too few
 * positives to publish. Nothing when no file is hosted.
 */
export function Positives({ dataset, task }: { dataset: string; task: string }) {
  const counts = useContext(CohortCountsContext)(dataset, task);
  if (!counts) return null;
  if (counts.nPositive !== undefined) {
    const of = counts.nSamples !== undefined ? ` of ${fmtCount(counts.nSamples)} prediction times` : "";
    const prev = counts.prevalence !== undefined ? ` (prevalence ${fmtPrevalence(counts.prevalence)})` : "";
    return (
      <span
        className="npos"
        title={`${fmtCount(counts.nPositive)} positive labels${of}${prev} on ${dataset}: the whole cohort (all splits), rounded, from MEDS-DEV's hosted cohort stats`}
      >
        n+ {fmtCount(counts.nPositive)}
        {counts.nSamples !== undefined && <> / {fmtCount(counts.nSamples)}</>}
      </span>
    );
  }
  if (counts.outcomeSuppressed)
    return (
      <span className="npos npos--few" title={`Too few positive labels on ${dataset} to publish: MEDS-DEV's cohort stats suppress them below their privacy floor${counts.nSamples !== undefined ? ` (${fmtCount(counts.nSamples)} prediction times in all)` : ""}`}>
        n+ &lt;min
        {counts.nSamples !== undefined && <> / {fmtCount(counts.nSamples)}</>}
      </span>
    );
  if (counts.nSamples !== undefined)
    return (
      <span className="npos" title={`${fmtCount(counts.nSamples)} prediction times on ${dataset} (whole cohort, all splits); no count of positives published`}>
        n {fmtCount(counts.nSamples)}
      </span>
    );
  return null;
}
