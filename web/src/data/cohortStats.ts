/**
 * Task cohort stats: the privacy-protected aggregates MEDS-DEV hosts for each dataset, dataset version and task
 * (`cohort_stats/<dataset>/<dataset_version>/<task>.json` on its `main` branch, written by
 * `meds_summary_stats.cohort`), and the check of a result's cohort block against them.
 *
 * - **Which files exist** comes from `tasks.json` (`data.cohort_stats`, written by `meds-dev-collate-entities`):
 *   dataset, dataset version, path, headline counts and freshness. {@link hostedCohorts}
 * - **A file** is read from MEDS-DEV's `main` when it is shown. {@link parseCohortStats}, {@link cohortFileUrl}
 * - **A result's block** (`cohort_stats` in the result JSON, made by `meds-dev-pack-result`) is compared with the
 *   file of its dataset version. MEDS-DEV already does this when a submission is processed and rejects a mismatch,
 *   so an accepted result with a block matched the file hosted then. The site repeats the comparison, so that it
 *   can explain a pending submission and see a file regenerated since. {@link compareCohortBlock}
 *
 * Every number here is already rounded and suppressed by `meds_summary_stats`; nothing is computed from data.
 */

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** Freshness of a hosted file, as `check_MEDS_cohort_stats` reports it. */
export type CohortFreshness = "fresh" | "stale" | "no_digest" | "unknown";

/** One hosted file, from `tasks.json`. */
export interface HostedCohort {
  dataset: string;
  /** As the file records it (`2.2:0.4.0`); the folder name has `:` replaced by `_`. */
  datasetVersion: string;
  /** Repo-relative path on MEDS-DEV's `main`. */
  path: string;
  counts: CohortCell;
  status: CohortFreshness;
}

/** A cell of a stats file. A count below the floor is absent; `outcomeSuppressed` hides positives and prevalence. */
export interface CohortCell {
  nSamples?: number;
  nSubjects?: number;
  nPositive?: number;
  prevalence?: number;
  outcomeSuppressed?: boolean;
}

/** A table of cells (splits, age bins, years, sex). `suppressed` counts the cells withheld under `<suppressed>`. */
export interface CohortTable {
  cells: { key: string; cell: CohortCell }[];
  suppressed: number;
}

export interface Quantiles {
  n?: number;
  mean?: number;
  p5?: number;
  p25?: number;
  p50?: number;
  p75?: number;
  p95?: number;
}

/** The parts of a stats file (`stats_schema_version` 2) the site shows. */
export interface CohortStats {
  dataset: string;
  datasetVersion: string;
  task: string;
  configSha256?: string;
  extractedAt?: string;
  toolVersion?: string;
  counts: CohortCell & { nSubjectsWithPositive?: number; subjectPrevalence?: number };
  splits: CohortTable | null;
  age: (CohortTable & { quantiles: Quantiles; topCodedAt?: number }) | null;
  sex: CohortTable | null;
  years: CohortTable | null;
  historyDays: Quantiles | null;
  /** Smallest cell and outcome counts the file reports (its `config`). */
  minCellSize?: number;
  roundCounts?: number;
}

/** The characters MEDS-DEV replaces in a dataset version to name its folder (`hosted_stats_fp`). */
export const safeVersion = (version: string): string => version.replace(/[^A-Za-z0-9._-]/g, "_");

/** Where a hosted file is read from: MEDS-DEV's `main`, where the files live. */
export const cohortFileUrl = (repo: string, path: string): string => `https://raw.githubusercontent.com/${repo}/main/${path}`;
export const cohortFileBlob = (repo: string, path: string): string => `https://github.com/${repo}/blob/main/${path}`;

function toCell(v: unknown): CohortCell {
  const o = isRecord(v) ? v : {};
  const cell: CohortCell = {};
  if (num(o.n_samples) !== undefined) cell.nSamples = num(o.n_samples);
  if (num(o.n_subjects) !== undefined) cell.nSubjects = num(o.n_subjects);
  if (num(o.n_positive) !== undefined) cell.nPositive = num(o.n_positive);
  if (num(o.prevalence) !== undefined) cell.prevalence = num(o.prevalence);
  if (o.outcome_suppressed === true) cell.outcomeSuppressed = true;
  return cell;
}

/** Numeric order of keys like `18-29`, `90+`, `2014`; others after, by name. */
function keyOrder(a: string, b: string): number {
  const na = parseFloat(a);
  const nb = parseFloat(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  if (Number.isFinite(na) !== Number.isFinite(nb)) return Number.isFinite(na) ? -1 : 1;
  return a.localeCompare(b);
}

/** A `by_*` map as ordered cells, with the `<suppressed>` pseudo-cell turned into a count. */
export function toTable(byKey: unknown, order: (a: string, b: string) => number = keyOrder): CohortTable | null {
  if (!isRecord(byKey)) return null;
  let suppressed = 0;
  const cells: CohortTable["cells"] = [];
  for (const [key, v] of Object.entries(byKey)) {
    if (key === "<suppressed>") suppressed = num(isRecord(v) ? v.n_keys : undefined) ?? 0;
    else cells.push({ key, cell: toCell(v) });
  }
  cells.sort((a, b) => order(a.key, b.key));
  return { cells, suppressed };
}

const SPLIT_ORDER = ["train", "tuning", "held_out"];
const splitOrder = (a: string, b: string) => {
  const ia = SPLIT_ORDER.indexOf(a);
  const ib = SPLIT_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
};

function toQuantiles(v: unknown): Quantiles | null {
  if (!isRecord(v)) return null;
  const q = isRecord(v.quantiles) ? v.quantiles : {};
  return { n: num(v.n), mean: num(v.mean), p5: num(q.p5), p25: num(q.p25), p50: num(q.p50), p75: num(q.p75), p95: num(q.p95) };
}

/** Reads a hosted stats file. Throws if it is not a cohort document. */
export function parseCohortStats(json: unknown): CohortStats {
  if (!isRecord(json) || json.kind !== "cohort") throw new Error("not a cohort stats file (kind is not \"cohort\")");
  const dataset = isRecord(json.dataset) ? json.dataset : {};
  const task = isRecord(json.task) ? json.task : {};
  const counts = isRecord(json.counts) ? json.counts : {};
  const config = isRecord(json.config) ? json.config : {};
  const age = isRecord(json.age_at_prediction) ? json.age_at_prediction : null;
  const sex = isRecord(json.demographics) && isRecord(json.demographics.sex) ? json.demographics.sex : null;
  const history = isRecord(json.history) ? json.history : null;
  const ageTable = age && toTable(age.by_bin);
  return {
    dataset: String(dataset.dataset_name ?? ""),
    datasetVersion: String(dataset.dataset_version ?? ""),
    task: String(task.name ?? ""),
    configSha256: typeof task.config_sha256 === "string" ? task.config_sha256 : undefined,
    extractedAt: typeof json.extracted_at === "string" ? json.extracted_at : undefined,
    toolVersion: typeof json.meds_summary_stats_version === "string" ? json.meds_summary_stats_version : undefined,
    counts: {
      ...toCell(counts),
      nSubjectsWithPositive: num(counts.n_subjects_with_positive),
      subjectPrevalence: num(counts.subject_prevalence),
    },
    splits: isRecord(json.splits) ? toTable(json.splits.by_split, splitOrder) : null,
    age: age && ageTable ? { ...ageTable, quantiles: toQuantiles(age) ?? {}, topCodedAt: num(age.top_coded_at) } : null,
    sex: sex ? toTable(sex.by_category) : null,
    years: isRecord(json.time) ? toTable(json.time.by_year) : null,
    historyDays: history ? toQuantiles(history.days) : null,
    minCellSize: num(config.min_cell_size),
    roundCounts: num(config.round_counts),
  };
}

/** The hosted files of `task`, from the tasks manifest (`data.cohort_stats`); none if MEDS-DEV lists none. */
export function hostedCohorts(tasksManifest: unknown, task: string): HostedCohort[] {
  const node = isRecord(tasksManifest) ? tasksManifest[task] : undefined;
  const list = isRecord(node) && isRecord(node.data) ? node.data.cohort_stats : undefined;
  if (!Array.isArray(list)) return [];
  const out: HostedCohort[] = [];
  for (const e of list) {
    if (!isRecord(e) || typeof e.dataset !== "string" || typeof e.path !== "string") continue;
    const status = e.status === "fresh" || e.status === "stale" || e.status === "no_digest" ? e.status : "unknown";
    out.push({
      dataset: e.dataset,
      datasetVersion: typeof e.dataset_version === "string" ? e.dataset_version : "",
      path: e.path,
      counts: toCell(e.counts),
      status,
    });
  }
  return out;
}

/** Every task's hosted files, keyed by task (dataset pages list them). */
export function allHostedCohorts(tasksManifest: unknown): Map<string, HostedCohort[]> {
  const out = new Map<string, HostedCohort[]>();
  if (!isRecord(tasksManifest)) return out;
  for (const task of Object.keys(tasksManifest)) {
    const hosted = hostedCohorts(tasksManifest, task);
    if (hosted.length) out.set(task, hosted);
  }
  return out;
}

/**
 * A result's cohort block (MEDS-DEV's `compact_block`): the dataset version, the task digest, the headline
 * counts and the held-out cell, at the paths they have in a stats file. Kept as the raw leaves, by path, so the
 * comparison can name them as MEDS-DEV does (`counts.n_subjects`).
 */
export interface CohortBlock {
  datasetVersion: string;
  configSha256: string;
  /** `counts.*` and `splits.by_split.held_out.*` leaves. */
  leaves: Record<string, number | boolean>;
}

/** Reads a result's `cohort_stats` block; `undefined` if there is none, a problem if it is malformed. */
export function parseCohortBlock(v: unknown): { block?: CohortBlock; problem?: string } {
  if (v === undefined || v === null) return {};
  if (!isRecord(v)) return { problem: "`cohort_stats` must be an object" };
  const version = isRecord(v.dataset) ? v.dataset.dataset_version : undefined;
  const sha = isRecord(v.task) ? v.task.config_sha256 : undefined;
  if (typeof version !== "string" || !version) return { problem: "`cohort_stats.dataset.dataset_version` is missing" };
  if (typeof sha !== "string" || !/^[0-9a-f]{64}$/.test(sha)) return { problem: "`cohort_stats.task.config_sha256` is not a sha256 digest" };
  if (!isRecord(v.counts)) return { problem: "`cohort_stats.counts` is missing" };
  const leaves: CohortBlock["leaves"] = {};
  const take = (prefix: string, o: Record<string, unknown>) => {
    for (const [k, x] of Object.entries(o)) if (typeof x === "number" || typeof x === "boolean") leaves[`${prefix}.${k}`] = x;
  };
  take("counts", v.counts);
  const heldOut = isRecord(v.splits) && isRecord(v.splits.by_split) ? v.splits.by_split.held_out : undefined;
  if (isRecord(heldOut)) take("splits.by_split.held_out", heldOut);
  return { block: { datasetVersion: version, configSha256: sha, leaves } };
}

/** The same leaves from a hosted file's raw JSON. */
export function hostedLeaves(json: unknown): Record<string, number | boolean> {
  const leaves: Record<string, number | boolean> = {};
  if (!isRecord(json)) return leaves;
  const take = (prefix: string, o: unknown) => {
    if (!isRecord(o)) return;
    for (const [k, x] of Object.entries(o)) if (typeof x === "number" || typeof x === "boolean") leaves[`${prefix}.${k}`] = x;
  };
  take("counts", json.counts);
  take("splits.by_split.held_out", isRecord(json.splits) && isRecord(json.splits.by_split) ? json.splits.by_split.held_out : undefined);
  return leaves;
}

export interface CohortFinding {
  path: string;
  severity: "error" | "warning";
  /** The hosted file's value (absent if the file does not report it). */
  expected?: number | boolean | string;
  got?: number | boolean | string;
  /** Why, in words: "−5.0%, over 1%". */
  note: string;
}

/**
 * The rule of `meds_summary_stats`'s `cohort` policy (`policies/cohort.yaml`) for each path a block can hold:
 * sample and subject counts fail at 1%, prevalence at 1 point (2 inside the held-out cell), other counts at 5%,
 * a change of `outcome_suppressed` is a warning. Relative changes divide by `max(|hosted|, 1)`, and only a change
 * over the threshold counts, as there.
 */
function ruleFor(path: string): { kind: "relative" | "absolute" | "flag"; error: number } {
  if (path.endsWith(".outcome_suppressed")) return { kind: "flag", error: 0 };
  if (path === "counts.n_samples" || path === "counts.n_subjects") return { kind: "relative", error: 0.01 };
  if (path === "counts.prevalence" || path === "counts.subject_prevalence") return { kind: "absolute", error: 0.01 };
  if (path.startsWith("splits.") && path.endsWith(".prevalence")) return { kind: "absolute", error: 0.02 };
  return { kind: "relative", error: 0.05 };
}

const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;

/**
 * Compares a result's block with the hosted file of its dataset version, as `MEDS_DEV.results.cohort_stats.check_block`
 * does: only the paths the block holds, under the `cohort` policy. A different task digest always fails. A value
 * the block reports and the file suppresses is a warning (the policy's `on_added_key`).
 *
 * `fail` is what MEDS-DEV rejects; `warn` passes there.
 */
export function compareCohortBlock(
  block: CohortBlock,
  hostedJson: unknown,
): { status: "pass" | "warn" | "fail"; findings: CohortFinding[] } {
  const findings: CohortFinding[] = [];
  const hostedTask = isRecord(hostedJson) && isRecord(hostedJson.task) ? hostedJson.task.config_sha256 : undefined;
  if (hostedTask !== block.configSha256)
    findings.push({
      path: "task.config_sha256",
      severity: "error",
      expected: typeof hostedTask === "string" ? hostedTask : undefined,
      got: block.configSha256,
      note: "made with another version of the task definition",
    });
  const hosted = hostedLeaves(hostedJson);
  for (const [path, got] of Object.entries(block.leaves)) {
    const expected = hosted[path];
    if (expected === undefined) {
      findings.push({ path, severity: "warning", got, note: "the hosted file does not report it" });
      continue;
    }
    const rule = ruleFor(path);
    if (rule.kind === "flag" || typeof got === "boolean" || typeof expected === "boolean") {
      if (got !== expected) findings.push({ path, severity: "warning", expected, got, note: "changed" });
      continue;
    }
    if (rule.kind === "absolute") {
      const d = got - expected;
      if (Math.abs(d) > rule.error)
        findings.push({ path, severity: "error", expected, got, note: `${d > 0 ? "+" : "−"}${(Math.abs(d) * 100).toFixed(2)} points, over ${rule.error * 100}` });
      continue;
    }
    const rel = (got - expected) / Math.max(Math.abs(expected), 1);
    if (Math.abs(rel) > rule.error)
      findings.push({ path, severity: "error", expected, got, note: `${rel > 0 ? "+" : "−"}${pct(Math.abs(rel))}, over ${pct(rule.error, 0)}` });
  }
  const status = findings.some((f) => f.severity === "error") ? "fail" : findings.length ? "warn" : "pass";
  return { status, findings };
}

/** What the site can say about a result's cohort, before or after the hosted file is read. */
export type CohortCheck =
  | { kind: "no-block" }
  | { kind: "invalid"; problem: string }
  | { kind: "no-hosted"; block: CohortBlock }
  | { kind: "hosted"; block: CohortBlock; hosted: HostedCohort };

/**
 * Finds the hosted file a result's block is compared with: the one for the result's dataset and the block's dataset
 * version, as MEDS-DEV looks it up (by the result's own dataset name, so a `MIMIC-IV-demo` result is looked up
 * under `MIMIC-IV-demo`).
 */
export function cohortCheckFor(raw: unknown, dataset: string, hosted: HostedCohort[]): CohortCheck {
  const { block, problem } = parseCohortBlock(isRecord(raw) ? raw.cohort_stats : undefined);
  if (problem) return { kind: "invalid", problem };
  if (!block) return { kind: "no-block" };
  const match = hosted.find((h) => h.dataset === dataset && safeVersion(h.datasetVersion) === safeVersion(block.datasetVersion));
  return match ? { kind: "hosted", block, hosted: match } : { kind: "no-hosted", block };
}

/** Formats a count, or says it is withheld. */
export const fmtCount = (n: number | undefined): string => (n === undefined ? "—" : n.toLocaleString("en-US"));
export const fmtPrevalence = (p: number | undefined): string => (p === undefined ? "—" : pct(p));

/**
 * The headline counts MEDS-DEV hosts for `task` on `dataset` (whole cohort, all splits), from
 * `allHostedCohorts`; undefined when no file is hosted. With several dataset versions, a fresh file wins,
 * then the first listed.
 */
export function cohortCountsFor(hosted: ReadonlyMap<string, HostedCohort[]>, dataset: string, task: string): CohortCell | undefined {
  const files = (hosted.get(task) ?? []).filter((h) => h.dataset === dataset);
  return (files.find((h) => h.status === "fresh") ?? files[0])?.counts;
}

/**
 * Whether a cohort's prediction years show its dates are shifted: some year is after `currentYear` (MIMIC-IV, for
 * example, moves its dates to 2100–2200). Such years carry no calendar meaning, so the year chart is not shown;
 * when it is shown, the years are taken as calendar years.
 */
export function yearsShifted(years: CohortTable | null, currentYear = new Date().getFullYear()): boolean {
  return !!years?.cells.some(({ key }) => /^\d{4}$/.test(key) && Number(key) > currentYear);
}
