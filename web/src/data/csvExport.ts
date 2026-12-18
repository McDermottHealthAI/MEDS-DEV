/**
 * Results as CSV, for analysis outside the site: one row per result (long format), every metric under every
 * weighting as its own column (`<weighting>.<metric>`), and a bootstrap 95% interval where the result carries
 * draws for it.
 */
import { bootstrapDraws } from "./pairwise";
import type { ResultRow } from "./types";

const FORMULA = /^[=+\-@\t\r]/;

/**
 * One CSV field: quoted when it holds a comma, quote or line break (quotes doubled). Text that a spreadsheet
 * would run as a formula (starting `=`, `+`, `-`, `@`) gets a leading `'`: pending results come from public
 * issues. Numbers are written as they are.
 */
export function csvCell(v: string | number | boolean | undefined | null): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "true" : "false";
  const s = FORMULA.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The p-th percentile (0–100) of sorted values, linear between ranks. */
function percentile(sorted: number[], p: number): number {
  const i = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

export interface CsvOptions {
  /** Only these weightings (default: every weighting any row has). */
  weightings?: string[];
  /** This metric's columns come first after the fixed ones. */
  metricFirst?: string;
  /** Display name for a model key (default: the key). */
  modelLabel?: (key: string) => string;
}

const FIXED: [string, (r: ResultRow, label: (k: string) => string) => string | number | boolean | undefined][] = [
  ["dataset", (r) => r.dataset],
  ["task", (r) => r.task],
  ["model", (r) => r.model],
  ["model_name", (r, label) => label(r.model)],
  ["source", (r) => r.source],
  ["unsupported", (r) => r.status?.unsupported],
  ["failed", (r) => r.status?.failed],
  ["converged", (r) => r.status?.converged],
  ["subset_selection", (r) => r.subset?.selection],
  ["subset_n", (r) => r.subset?.nSamples],
  ["subset_n_positive", (r) => r.subset?.nPositive],
  ["demo", (r) => r.isDemo],
  ["ask_meds", (r) => r.askMeds],
  ["timestamp", (r) => r.timestamp],
  ["version", (r) => r.version],
  ["submitter", (r) => r.submitter],
  ["issue", (r) => r.issue],
  ["issue_url", (r) => r.issueUrl],
  ["batch_entry", (r) => r.batchEntry],
  ["result_path", (r) => r.resultPath],
  ["source_ref", (r) => r.sourceRef],
  ["wall_seconds", (r) => r.compute?.run?.wallSeconds],
  ["peak_memory_bytes", (r) => r.compute?.run?.peakMemoryBytes],
  ["problems", (r) => (r.problems.length ? r.problems.join("; ") : undefined)],
];

const PREFERRED = ["roc_auc_score", "average_precision_score"];

/** `rows` as CSV text (CRLF line ends, as RFC 4180 and spreadsheets expect), sorted by dataset, task, model. */
export function resultsCsv(rows: readonly ResultRow[], o: CsvOptions = {}): string {
  const label = o.modelLabel ?? ((k: string) => k);
  const wanted = o.weightings ? new Set(o.weightings) : undefined;
  const metricsBy = new Map<string, Set<string>>();
  for (const r of rows)
    for (const [w, ms] of Object.entries(r.metrics)) {
      if (wanted && !wanted.has(w)) continue;
      const set = metricsBy.get(w) ?? new Set<string>();
      for (const m of Object.keys(ms)) set.add(m);
      metricsBy.set(w, set);
    }
  const rank = (m: string) => (m === o.metricFirst ? -1 : PREFERRED.includes(m) ? PREFERRED.indexOf(m) : PREFERRED.length);
  const metricCols: { w: string; m: string; ci: boolean }[] = [];
  for (const w of [...metricsBy.keys()].sort())
    for (const m of [...metricsBy.get(w)!].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)))
      metricCols.push({ w, m, ci: rows.some((r) => bootstrapDraws(r, w, m)) });

  const header = [
    ...FIXED.map(([h]) => h),
    ...metricCols.flatMap(({ w, m, ci }) => (ci ? [`${w}.${m}`, `${w}.${m}.ci_low`, `${w}.${m}.ci_high`] : [`${w}.${m}`])),
  ];
  const sorted = [...rows].sort(
    (a, b) =>
      a.dataset.localeCompare(b.dataset) ||
      a.task.localeCompare(b.task) ||
      a.model.localeCompare(b.model) ||
      a.source.localeCompare(b.source) ||
      a.timestamp.localeCompare(b.timestamp),
  );
  const lines = [header.map(csvCell).join(",")];
  for (const r of sorted) {
    const cells = FIXED.map(([, get]) => csvCell(get(r, label)));
    for (const { w, m, ci } of metricCols) {
      cells.push(csvCell(r.metrics[w]?.[m]));
      if (!ci) continue;
      const d = bootstrapDraws(r, w, m);
      const s = d ? [...d].sort((x, y) => x - y) : undefined;
      cells.push(csvCell(s && percentile(s, 2.5)), csvCell(s && percentile(s, 97.5)));
    }
    lines.push(cells.join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

/** A file name from parts: lowercase words joined by `_`, e.g. `meds-dev_results_mimic-iv.csv`. */
export function csvFileName(...parts: (string | undefined)[]): string {
  const slug = parts
    .filter((p): p is string => !!p)
    .map((p) => p.toLowerCase().replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean)
    .join("_");
  return `${slug || "results"}.csv`;
}
