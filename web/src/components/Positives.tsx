import { createContext, useContext } from "react";
import { fmtCount, fmtPrevalence, type CohortCell } from "../data/cohortStats";

/** Looks up the hosted cohort counts of a (dataset, task) pair (see `cohortCountsFor`); none outside a provider. */
export const CohortCountsContext = createContext<(dataset: string, task: string) => CohortCell | undefined>(() => undefined);

/**
 * The number of positives in a task's cohort on a dataset, next to the task's name, when MEDS-DEV hosts its
 * cohort stats: `n+ 1,234`, or `n+ <min` when there are too few to publish. Nothing when no file is hosted.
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
      </span>
    );
  }
  if (counts.outcomeSuppressed)
    return (
      <span className="npos npos--few" title={`Too few positive labels on ${dataset} to publish: MEDS-DEV's cohort stats suppress them below their privacy floor`}>
        n+ &lt;min
      </span>
    );
  return null;
}
