import { Fragment, useMemo } from "react";
import { formatBytes, formatDuration } from "../data/cost";
import { DEFAULT_METRIC, DEFAULT_WEIGHTING, metricValue } from "../data/leaderboard";
import { metricLabel } from "../data/metrics";
import { taskCompute } from "../data/modelCompute";
import type { ResultRow } from "../data/types";
import { SourceBadge, StatusBadge, fmt } from "./Badges";
import { ModelPill } from "./ModelPill";

const dash = <span className="muted">–</span>;
const dur = (s?: number) => (s === undefined ? dash : formatDuration(s));
const mem = (b?: number) => (b === undefined ? dash : formatBytes(b));

/**
 * A task page's compute section: per dataset, each model's run on this task (wall time, peak RAM, CPU time)
 * and its pretraining job there, from the results' scheduler accounting (see `taskCompute`).
 */
export function TaskCompute({
  rows,
  task,
  colors,
  onSelect,
}: {
  rows: ResultRow[];
  task: string;
  colors: Map<string, string>;
  onSelect?: (row: ResultRow) => void;
}) {
  const data = useMemo(() => taskCompute(rows, task), [rows, task]);
  if (!data.length) return null;
  const COLS = 8;
  return (
    <section className="task-section mc">
      <h2>Compute</h2>
      <p className="muted small">
        What each model&rsquo;s run on this task took, as the job scheduler accounted it: the newest result with a compute block per model and
        dataset, failed runs included. <strong>Run</strong> is this task&rsquo;s own job (labels and the per-task model steps), fastest first.{" "}
        <strong>Pretraining</strong> is the model&rsquo;s shared job on the dataset, run once and reused by all its tasks there, so it is not a
        cost of this task alone. Hardware is the CPU and GPU counts the jobs report. Click a row for the result.
      </p>
      <div className="table-scroll">
        <table className="task-results mc-table">
          <thead>
            <tr>
              <th rowSpan={2}>Model</th>
              <th rowSpan={2} className="num">
                {metricLabel(DEFAULT_METRIC)}
              </th>
              <th colSpan={3} className="mc-group">
                Run (this task)
              </th>
              <th colSpan={2} className="mc-group" title="The model's dataset-level job, shared by all its tasks there">
                Pretraining (shared)
              </th>
              <th rowSpan={2}>Hardware</th>
            </tr>
            <tr>
              <th className="num">Time</th>
              <th className="num">Peak RAM</th>
              <th className="num" title="CPU time summed over cores">
                CPU time
              </th>
              <th className="num">Time</th>
              <th className="num">Peak RAM</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <Fragment key={d.dataset}>
                <tr className="mc-dataset">
                  <th colSpan={COLS} scope="colgroup">
                    {d.dataset} <span className="muted small">({d.entries.length} model{d.entries.length === 1 ? "" : "s"})</span>
                  </th>
                </tr>
                {d.entries.map((e) => {
                  const v = metricValue(e.row, DEFAULT_WEIGHTING, DEFAULT_METRIC);
                  return (
                    <tr key={e.key} className="mc-row" tabIndex={0} onClick={() => onSelect?.(e.row)} onKeyDown={(k) => k.key === "Enter" && onSelect?.(e.row)} title="Open this result">
                      <td>
                        <ModelPill name={e.model} color={colors.get(e.model)} />
                        {e.row.source !== "accepted" && (
                          <>
                            {" "}
                            <SourceBadge source={e.row.source} />
                          </>
                        )}
                        {e.failed && (
                          <>
                            {" "}
                            <StatusBadge row={e.row} />
                          </>
                        )}
                        {e.subset && (
                          <span className="muted small" title="Evaluated on a subset of the held-out split: its compute is for the subset">
                            {" "}
                            subset
                          </span>
                        )}
                      </td>
                      <td className="num">{typeof v === "number" ? fmt(v) : dash}</td>
                      <td className="num">{dur(e.run?.wallSeconds)}</td>
                      <td className="num">{mem(e.run?.peakMemoryBytes)}</td>
                      <td className="num">{dur(e.run?.cpuSeconds)}</td>
                      <td className="num">{dur(e.shared?.wallSeconds)}</td>
                      <td className="num">{mem(e.shared?.peakMemoryBytes)}</td>
                      <td className="small">{e.hardware ?? dash}</td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
