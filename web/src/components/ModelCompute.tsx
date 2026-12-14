import { Fragment, useMemo, useState } from "react";
import { formatBytes, formatDuration } from "../data/cost";
import { modelCompute } from "../data/modelCompute";
import type { ResultRow } from "../data/types";
import { StatusBadge } from "./Badges";
import { taskLabel } from "./TaskGroups";

const dash = <span className="muted">–</span>;
const dur = (s?: number) => (s === undefined ? dash : formatDuration(s));
const mem = (b?: number) => (b === undefined ? dash : formatBytes(b));

/**
 * A model page's compute section: per dataset, its pretraining (shared) job and the spread of its per-task
 * runs, from the results' scheduler accounting (see data/modelCompute.ts); a dataset expands to its tasks.
 */
export function ModelCompute({
  rows,
  model,
  onOpenTask,
  onSelect,
}: {
  rows: ResultRow[];
  model: string;
  onOpenTask: (task: string) => void;
  onSelect: (row: ResultRow) => void;
}) {
  const data = useMemo(() => modelCompute(rows, model), [rows, model]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (!data.length) return null;
  const toggle = (d: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });
  const anyShared = data.some((d) => d.shared.length);

  return (
    <section className="task-section mc">
      <h2>Compute</h2>
      <p className="muted small">
        What the submitted runs took, as the job scheduler accounted it (wall time, peak resident memory). One result per task: the newest
        with a compute block, failed runs included (they still used the compute). <strong>Pretraining</strong> is the shared job run once per
        dataset and reused by every task there{anyShared ? "" : "; this model records none"}. <strong>Per task</strong> is each task&rsquo;s
        own job (labels and the per-task model steps): median and slowest or largest. Hardware is what the jobs report: CPU and GPU counts
        (and GPU type when the cluster names it), not the machine&rsquo;s model or RAM. Click a dataset for its tasks.
      </p>
      <div className="table-scroll">
        <table className="task-results mc-table">
          <thead>
            <tr>
              <th rowSpan={2}>Dataset</th>
              <th colSpan={2} className="mc-group">
                Pretraining
              </th>
              <th colSpan={5} className="mc-group">
                Per task
              </th>
              <th rowSpan={2} className="num" title="Pretraining plus every task's run">
                Total time
              </th>
              <th rowSpan={2}>Hardware</th>
            </tr>
            <tr>
              <th className="num">Time</th>
              <th className="num">Peak RAM</th>
              <th className="num">Tasks</th>
              <th className="num">Median time</th>
              <th className="num">Slowest</th>
              <th className="num">Median RAM</th>
              <th className="num">Max RAM</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => {
              const isOpen = open.has(d.dataset);
              const pre = d.shared[0];
              return (
                <Fragment key={d.dataset}>
                  <tr className="mc-row" tabIndex={0} onClick={() => toggle(d.dataset)} onKeyDown={(e) => e.key === "Enter" && toggle(d.dataset)} aria-expanded={isOpen}>
                    <td>
                      <span className="mc-caret" aria-hidden>
                        {isOpen ? "▾" : "▸"}
                      </span>{" "}
                      <strong>{d.dataset}</strong>
                    </td>
                    <td className="num">
                      {dur(pre?.wallSeconds)}
                      {d.shared.length > 1 && (
                        <span
                          className="muted small"
                          title={`${d.shared.length} distinct pretraining jobs across the results (newest shown): ${d.shared.map((s) => `${s.wallSeconds === undefined ? "?" : formatDuration(s.wallSeconds)} on ${s.results} result${s.results === 1 ? "" : "s"}`).join(", ")}`}
                        >
                          {" "}
                          ({d.shared.length} runs)
                        </span>
                      )}
                    </td>
                    <td className="num">{mem(pre?.peakMemoryBytes)}</td>
                    <td className="num">{d.tasks.length}</td>
                    <td className="num">{dur(d.wall?.median)}</td>
                    <td className="num">{dur(d.wall?.max)}</td>
                    <td className="num">{mem(d.memory?.median)}</td>
                    <td className="num">{mem(d.memory?.max)}</td>
                    <td className="num">{dur(d.totalWallSeconds)}</td>
                    <td className="small">{d.hardware.length ? d.hardware.join("; ") : dash}</td>
                  </tr>
                  {isOpen && (
                    <tr className="mc-detail">
                      <td colSpan={10}>
                        <table className="mc-tasks">
                          <thead>
                            <tr>
                              <th>Task</th>
                              <th className="num">Time</th>
                              <th className="num">Peak RAM</th>
                              <th className="num" title="CPU time summed over cores">
                                CPU time
                              </th>
                              <th>Hardware</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {d.tasks.map((t) => (
                              <tr key={t.task}>
                                <td>
                                  <button className="link-button" title={taskLabel(t.task)} onClick={() => onOpenTask(t.task)}>
                                    <code>{t.task}</code>
                                  </button>
                                  {t.failed && <> <StatusBadge row={t.row} /></>}
                                  {t.subset && (
                                    <span className="muted small" title="Evaluated on a subset of the held-out split: its compute is for the subset">
                                      {" "}
                                      subset
                                    </span>
                                  )}
                                </td>
                                <td className="num">{dur(t.wallSeconds)}</td>
                                <td className="num">{mem(t.peakMemoryBytes)}</td>
                                <td className="num">{dur(t.cpuSeconds)}</td>
                                <td className="small">{t.hardware ?? dash}</td>
                                <td>
                                  <button className="link-button small" onClick={() => onSelect(t.row)}>
                                    result
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
