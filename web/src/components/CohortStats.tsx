import { useMemo, useState } from "react";
import {
  cohortCheckFor,
  cohortFileBlob,
  cohortFileUrl,
  compareCohortBlock,
  fmtCount,
  fmtPrevalence,
  hostedCohorts,
  parseCohortStats,
  type CohortCell,
  type CohortCheck,
  type CohortFinding,
  type CohortFreshness,
  type CohortStats,
  type CohortTable,
  type HostedCohort,
  type Quantiles,
  yearsShifted,
} from "../data/cohortStats";
import type { DataConfig } from "../data/config";
import type { Registry, ResultRow } from "../data/types";
import { ModelPill } from "./ModelPill";
import { useWebJson } from "./useWebJson";

const README = (repo: string) => `https://github.com/${repo}/blob/main/cohort_stats/README.md`;

type Loaded = { raw: unknown; stats: CohortStats };
const parseFile = (json: unknown): Loaded => ({ raw: json, stats: parseCohortStats(json) });

/** A hosted file, read from MEDS-DEV's `main` once per page load. */
function useCohortFile(cfg: DataConfig, hosted: HostedCohort | null) {
  return useWebJson(cfg, hosted ? cohortFileUrl(cfg.repo, hosted.path) : null, parseFile);
}

const FRESHNESS: Record<CohortFreshness, { cls: string; text: string; title: string }> = {
  fresh: { cls: "badge--success", text: "✓ current task definition", title: "Extracted with the task's YAML as it is on main now." },
  stale: {
    cls: "badge--warning",
    text: "⚠ task changed since",
    title: "The task's YAML has changed since this file was extracted; someone with access to the dataset must regenerate it. Results with the current definition will not match it.",
  },
  no_digest: { cls: "badge--secondary", text: "no task digest", title: "The file does not record which task definition it was extracted with." },
  unknown: { cls: "badge--secondary", text: "freshness unknown", title: "MEDS-DEV did not say whether the file is current." },
};

export function FreshnessBadge({ status }: { status: CohortFreshness }) {
  const f = FRESHNESS[status];
  return (
    <span className={`badge ${f.cls}`} title={f.title}>
      {f.text}
    </span>
  );
}

const withheld = <span className="muted">withheld</span>;

/** The whole cohort's headline numbers, one per row, with a qualifier (IQR, subject prevalence) in a lighter column. */
function SummaryTable({ rows }: { rows: [string, React.ReactNode, string | undefined][] }) {
  return (
    <table className="cohort-summary">
      <thead>
        <tr>
          <th colSpan={3}>Whole cohort</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, value, sub]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td className="num">{value}</td>
            <td className="muted">{sub}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const fmtNum = (x: number | undefined, digits = 1) => (x === undefined ? undefined : x.toFixed(digits));
function fmtDays(d: number | undefined): string | undefined {
  if (d === undefined) return undefined;
  if (d < 2) return `${(d * 24).toFixed(0)} h`;
  if (d < 365) return `${d.toFixed(0)} d`;
  return `${(d / 365.25).toFixed(1)} y`;
}
const iqr = (q: Quantiles, f: (x: number | undefined) => string | undefined) =>
  q.p25 !== undefined && q.p75 !== undefined ? `IQR ${f(q.p25)}–${f(q.p75)}` : undefined;

/** What a cell says about its outcome: the prevalence, or that it is withheld. */
const outcomeText = (c: CohortCell) => (c.outcomeSuppressed || c.prevalence === undefined ? "outcome withheld" : `${fmtCount(c.nPositive)} positive, ${fmtPrevalence(c.prevalence)}`);

/**
 * Horizontal bars, one per cell: samples, with the positive samples inside in the darker step of the same hue (a
 * part of the whole). Each bar carries its count; hovering it gives subjects and the outcome. Withheld cells are
 * counted under the bars.
 */
function CohortBars({ title, table, unit, withOutcome }: { title: string; table: CohortTable | null; unit: { one: string; many: string }; withOutcome: boolean }) {
  if (!table) return null;
  const max = Math.max(1, ...table.cells.map((c) => c.cell.nSamples ?? 0));
  const anyOutcome = withOutcome && table.cells.some((c) => c.cell.nPositive !== undefined);
  return (
    <figure className="cohort-bars">
      <figcaption>{title}</figcaption>
      {table.cells.length === 0 ? (
        <p className="muted small">
          {table.suppressed > 0 ? `All ${table.suppressed} ${table.suppressed === 1 ? unit.one : unit.many}` : "Every " + unit.one} withheld (each
          has fewer subjects than the floor, or would give one away).
        </p>
      ) : (
        <div className="cohort-bars__rows" role="table" aria-label={title}>
          {table.cells.map(({ key, cell }) => {
            const tip = `${key}: ${fmtCount(cell.nSamples)} samples, ${fmtCount(cell.nSubjects)} subjects; ${outcomeText(cell)}`;
            return (
              <div key={key} className="cohort-bars__row" role="row" title={tip}>
                <span className="cohort-bars__key" role="rowheader">
                  {key}
                </span>
                <span className="cohort-bars__track" role="cell" aria-label={tip}>
                  <span className="cohort-bars__bar" style={{ width: `${((cell.nSamples ?? 0) / max) * 100}%` }}>
                    {withOutcome && cell.nPositive !== undefined && (
                      <span className="cohort-bars__pos" style={{ width: `${(cell.nPositive / Math.max(1, cell.nSamples ?? 1)) * 100}%` }} />
                    )}
                  </span>
                  <span className="cohort-bars__value">
                    {fmtCount(cell.nSamples)}
                    {withOutcome && <span className="muted"> · {cell.prevalence === undefined ? "–" : fmtPrevalence(cell.prevalence)}</span>}
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {table.suppressed > 0 && table.cells.length > 0 && (
        <p className="muted small cohort-bars__note">
          + {table.suppressed} {table.suppressed === 1 ? unit.one : unit.many} withheld
        </p>
      )}
      {anyOutcome && (
        <p className="cohort-legend small">
          <span className="cohort-swatch cohort-swatch--samples" /> samples <span className="cohort-swatch cohort-swatch--pos" /> positive{" "}
          <span className="muted">· count · prevalence</span>
        </p>
      )}
    </figure>
  );
}

function SplitTable({ table }: { table: CohortTable | null }) {
  if (!table) return null;
  return (
    <div className="table-scroll cohort-splits-wrap">
      <table className="cohort-splits">
        <thead>
          <tr>
            <th>Split</th>
            <th className="num">Samples</th>
            <th className="num">Subjects</th>
            <th className="num">Positives</th>
            <th className="num">Prevalence</th>
          </tr>
        </thead>
        <tbody>
          {table.cells.map(({ key, cell }) => (
            <tr key={key}>
              <td>
                <code>{key}</code>
              </td>
              <td className="num">{fmtCount(cell.nSamples)}</td>
              <td className="num">{fmtCount(cell.nSubjects)}</td>
              <td className="num">{cell.outcomeSuppressed ? withheld : fmtCount(cell.nPositive)}</td>
              <td className="num">{cell.outcomeSuppressed ? withheld : fmtPrevalence(cell.prevalence)}</td>
            </tr>
          ))}
          {table.suppressed > 0 && (
            <tr>
              <td colSpan={5} className="muted">
                {table.suppressed} split{table.suppressed === 1 ? "" : "s"} withheld (fewer subjects than the floor)
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** One hosted file: headline tiles, splits, and the age, sex and year distributions, as Ask-MEDS shows a cohort. */
export function CohortView({ hosted, cfg }: { hosted: HostedCohort; cfg: DataConfig }) {
  const file = useCohortFile(cfg, hosted);
  if (file.state === "loading") return <p className="muted">Loading the cohort stats from MEDS-DEV main…</p>;
  if (file.state === "error")
    return (
      <div className="alert alert--warning" role="alert">
        Could not read <code>{hosted.path}</code> ({file.error.message}).{" "}
        <a href={cohortFileBlob(cfg.repo, hosted.path)} target="_blank" rel="noreferrer">
          Open it on GitHub
        </a>
      </div>
    );
  const s = file.data.stats;
  const c = s.counts;
  const age = s.age?.quantiles ?? {};
  const hist = s.historyDays ?? {};
  const outcomeOff = c.outcomeSuppressed || c.prevalence === undefined;
  return (
    <div className="cohort-view">
      <div className="cohort-tables">
        <SummaryTable
          rows={[
            ["Prediction samples", fmtCount(c.nSamples), undefined],
            ["Subjects", fmtCount(c.nSubjects), undefined],
            ["Positive labels", outcomeOff ? withheld : fmtCount(c.nPositive), undefined],
            ["Prevalence", outcomeOff ? withheld : fmtPrevalence(c.prevalence), c.subjectPrevalence !== undefined ? `${fmtPrevalence(c.subjectPrevalence)} of subjects` : undefined],
            ["Median age", fmtNum(age.p50) ?? withheld, iqr(age, (x) => fmtNum(x))],
            ["Median history before prediction", fmtDays(hist.p50) ?? withheld, iqr(hist, fmtDays)],
          ]}
        />
        <SplitTable table={s.splits} />
      </div>
      <div className="cohort-charts">
        <CohortBars title={`Age at prediction${s.age?.topCodedAt ? ` (top-coded at ${s.age.topCodedAt})` : ""}`} table={s.age} unit={{ one: "age bin", many: "age bins" }} withOutcome />
        <CohortBars title="Sex" table={s.sex} unit={{ one: "category", many: "categories" }} withOutcome />
        {!yearsShifted(s.years) && (
          <CohortBars title="Prediction year (as recorded; may be date-shifted)" table={s.years} unit={{ one: "year", many: "years" }} withOutcome />
        )}
      </div>
      <p className="muted small">
        Aggregates only, from <code>meds_summary_stats</code> {s.toolVersion ?? ""}
        {s.extractedAt && <>, extracted {s.extractedAt.slice(0, 10)}</>}: counts are rounded to multiples of {s.roundCounts ?? 5}, and a cell with
        fewer than {s.minCellSize ?? 20} subjects is withheld, with the next-smallest so that totals cannot give it away; positives and prevalence
        need {s.minCellSize ?? 20} subjects on each side.{" "}
        <a href={cohortFileBlob(cfg.repo, hosted.path)} target="_blank" rel="noreferrer">
          The file
        </a>
        {" · "}
        <a href={README(cfg.repo)} target="_blank" rel="noreferrer">
          about cohort stats
        </a>
      </p>
    </div>
  );
}

const CHECK_BADGE = {
  pass: { cls: "badge--success", text: "✓ cohort matches" },
  warn: { cls: "badge--warning", text: "⚠ cohort matches, with warnings" },
  fail: { cls: "badge--danger", text: "✗ cohort differs" },
} as const;

/** The result of comparing a block with its file, once the file is read. */
function useCompared(cfg: DataConfig, check: CohortCheck) {
  const file = useCohortFile(cfg, check.kind === "hosted" ? check.hosted : null);
  return useMemo(() => {
    if (check.kind !== "hosted" || file.state !== "ok") return null;
    return compareCohortBlock(check.block, file.data.raw);
  }, [check, file]);
}

function FindingsTable({ findings }: { findings: CohortFinding[] }) {
  const show = (v: CohortFinding["expected"]) => (v === undefined ? "—" : typeof v === "number" ? v.toLocaleString("en-US") : String(v).slice(0, 12));
  return (
    <table className="cohort-findings small">
      <thead>
        <tr>
          <th>Field</th>
          <th className="num">Hosted</th>
          <th className="num">Result</th>
        </tr>
      </thead>
      <tbody>
        {findings.map((f) => (
          <tr key={f.path} className={f.severity === "error" ? "cohort-findings--error" : undefined}>
            <td>
              <code>{f.path}</code>
              <div className="cohort-findings__note">
                {f.severity === "error" ? "✗ " : "⚠ "}
                {f.note}
              </div>
            </td>
            <td className="num">{show(f.expected)}</td>
            <td className="num">{show(f.got)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What can be said about one result's cohort, in words, with the comparison when there is a file. */
export function CohortCheckPanel({ row, cfg, registry }: { row: ResultRow; cfg: DataConfig; registry: Registry }) {
  const hosted = useMemo(() => hostedCohorts(registry.raw?.tasks, row.task), [registry, row.task]);
  const check = useMemo(() => cohortCheckFor(row.raw, row.dataset, hosted), [row, hosted]);
  const compared = useCompared(cfg, check);
  const verdictNote =
    row.source === "accepted"
      ? "MEDS-DEV compared it when the result was submitted; this repeats the comparison with the file hosted now."
      : "MEDS-DEV compares it when the submission is processed and rejects a cohort that differs.";
  return (
    <div className="cohort-check">
      {check.kind === "no-block" && (
        <p className="muted">
          Not checked: the result carries no cohort block. <code>meds-dev-pack-result</code> adds one when given the labels and the dataset (
          <a href={README(cfg.repo)} target="_blank" rel="noreferrer">
            how
          </a>
          ).
        </p>
      )}
      {check.kind === "invalid" && <p className="text-danger">The result&rsquo;s cohort block is malformed: {check.problem}.</p>}
      {check.kind === "no-hosted" && (
        <p>
          <span className="badge badge--secondary">no hosted cohort</span> MEDS-DEV hosts no cohort stats for <code>{row.dataset}</code>{" "}
          <code>{check.block.datasetVersion}</code> on this task, so the block ({fmtCount(check.block.leaves["counts.n_samples"] as number)} samples,{" "}
          {fmtCount(check.block.leaves["counts.n_subjects"] as number)} subjects){" "}
          {row.source === "accepted" ? "was recorded unchecked" : "will be recorded unchecked and flagged for the maintainers"}.
        </p>
      )}
      {check.kind === "hosted" && (
        <>
          <p>
            {compared ? (
              <span className={`badge ${CHECK_BADGE[compared.status].cls}`}>{CHECK_BADGE[compared.status].text}</span>
            ) : (
              <span className="muted">Reading the hosted file…</span>
            )}{" "}
            against <code>{check.hosted.dataset}</code> <code>{check.hosted.datasetVersion}</code> <FreshnessBadge status={check.hosted.status} />
          </p>
          {compared && compared.findings.length > 0 && <FindingsTable findings={compared.findings} />}
          <p className="muted small">
            {verdictNote} Under its policy, sample and subject counts may move 1%, prevalence 1 point, other counts 5%, and the task definition must
            be the same.
          </p>
        </>
      )}
    </div>
  );
}

/** One row of the "results on this cohort" list. */
function ResultCheckRow({ row, cfg, hosted, onOpenResult }: { row: ResultRow; cfg: DataConfig; hosted: HostedCohort[]; onOpenResult?: (row: ResultRow) => void }) {
  const check = useMemo(() => cohortCheckFor(row.raw, row.dataset, hosted), [row, hosted]);
  const compared = useCompared(cfg, check);
  const label =
    check.kind === "hosted" ? (
      compared ? (
        <span className={`badge ${CHECK_BADGE[compared.status].cls}`}>{CHECK_BADGE[compared.status].text}</span>
      ) : (
        "…"
      )
    ) : check.kind === "no-hosted" ? (
      <span className="badge badge--secondary">no file for {check.block.datasetVersion}</span>
    ) : (
      <span className="badge badge--danger">malformed block</span>
    );
  return (
    <tr>
      <td>
        <ModelPill name={row.model} />
      </td>
      <td>{row.source}</td>
      <td>{label}</td>
      <td className="small">
        {compared?.findings.filter((f) => f.severity === "error").map((f) => (
          <div key={f.path}>
            <code>{f.path}</code> {String(f.expected ?? "—").slice(0, 12)} → {String(f.got ?? "—").slice(0, 12)} ({f.note})
          </div>
        ))}
      </td>
      <td>
        {onOpenResult && (
          <button className="button button--sm button--link" onClick={() => onOpenResult(row)}>
            Details
          </button>
        )}
      </td>
    </tr>
  );
}

/** The task page's cohort section: one tab per hosted file, and how this task's results compare with them. */
export function TaskCohorts({
  task,
  cfg,
  registry,
  rows,
  onOpenResult,
}: {
  task: string;
  cfg: DataConfig;
  registry: Registry;
  rows: ResultRow[];
  onOpenResult?: (row: ResultRow) => void;
}) {
  const hosted = useMemo(() => hostedCohorts(registry.raw?.tasks, task), [registry, task]);
  const [chosen, setChosen] = useState(0);
  const current = hosted[Math.min(chosen, hosted.length - 1)];
  const taskRows = useMemo(() => rows.filter((r) => r.task === task), [rows, task]);
  const withBlock = taskRows.filter((r) => cohortCheckFor(r.raw, r.dataset, hosted).kind !== "no-block");
  return (
    <section className="task-section">
      <h2>Cohort</h2>
      {hosted.length === 0 ? (
        <p className="muted">
          MEDS-DEV hosts no cohort stats for this task yet.{" "}
          <a href={README(cfg.repo)} target="_blank" rel="noreferrer">
            How a file is added
          </a>
          .
        </p>
      ) : (
        <>
          <p className="muted small">
            The cohort this task extracts, from the privacy-protected stats file MEDS-DEV hosts for each dataset version. Results that carry a cohort
            block are compared with it.
          </p>
          <div className="cohort-picker" role="tablist" aria-label="Dataset version">
            {hosted.map((h, i) => (
              <button
                key={h.path}
                role="tab"
                aria-selected={h === current}
                className={`chip chip--link${h === current ? " chip--active" : ""}`}
                onClick={() => setChosen(i)}
                title={h.path}
              >
                {h.dataset} <span className="muted">{h.datasetVersion}</span>
              </button>
            ))}
            {current && <FreshnessBadge status={current.status} />}
          </div>
          {current && <CohortView key={current.path} hosted={current} cfg={cfg} />}
        </>
      )}
      {taskRows.length > 0 && (
        <>
          <h3 className="cohort-subhead">Results checked against a hosted cohort</h3>
          {withBlock.length === 0 ? (
            <p className="muted small">
              None of this task&rsquo;s {taskRows.length} result{taskRows.length === 1 ? "" : "s"} carries a cohort block, so none was checked.
            </p>
          ) : (
            <>
              <div className="table-scroll">
                <table className="cohort-results">
                  <thead>
                    <tr>
                      <th>Model</th>
                      <th>Source</th>
                      <th>Cohort</th>
                      <th>Differences</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {withBlock.map((r) => (
                      <ResultCheckRow key={r.id} row={r} cfg={cfg} hosted={hosted} onOpenResult={onOpenResult} />
                    ))}
                  </tbody>
                </table>
              </div>
              {taskRows.length > withBlock.length && <p className="muted small">
                {taskRows.length - withBlock.length} other result{taskRows.length - withBlock.length === 1 ? "" : "s"} carr
                {taskRows.length - withBlock.length === 1 ? "ies" : "y"} no cohort block.
              </p>}
            </>
          )}
        </>
      )}
    </section>
  );
}

/** The dataset page's list of the task cohorts MEDS-DEV hosts for it, from the tasks manifest alone. */
export function DatasetCohorts({ dataset, registry, onOpenTask }: { dataset: string; registry: Registry; onOpenTask: (task: string) => void }) {
  const entries = useMemo(() => {
    const manifest = registry.raw?.tasks;
    if (!manifest || typeof manifest !== "object") return [];
    return Object.keys(manifest)
      .flatMap((task) => hostedCohorts(manifest, task).filter((h) => h.dataset === dataset).map((h) => ({ task, h })))
      .sort((a, b) => a.task.localeCompare(b.task) || a.h.datasetVersion.localeCompare(b.h.datasetVersion));
  }, [registry, dataset]);
  if (!entries.length) return null;
  return (
    <section className="task-section">
      <h2>Task cohorts</h2>
      <p className="muted small">The cohort each task extracts from this dataset, from the stats files MEDS-DEV hosts. Open a task for its distributions.</p>
      <div className="table-scroll">
        <table className="cohort-results">
          <thead>
            <tr>
              <th>Task</th>
              <th>Dataset version</th>
              <th className="num">Samples</th>
              <th className="num">Subjects</th>
              <th className="num">Prevalence</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map(({ task, h }) => (
              <tr key={h.path}>
                <td>
                  <button className="link-button" onClick={() => onOpenTask(task)}>
                    <code>{task}</code>
                  </button>
                </td>
                <td>
                  <code>{h.datasetVersion}</code>
                </td>
                <td className="num">{fmtCount(h.counts.nSamples)}</td>
                <td className="num">{fmtCount(h.counts.nSubjects)}</td>
                <td className="num">{h.counts.outcomeSuppressed ? withheld : fmtPrevalence(h.counts.prevalence)}</td>
                <td>
                  <FreshnessBadge status={h.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
