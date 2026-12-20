/**
 * The "Contribute" guide (`?view=contribute&step=<id>`): a decision tree written in
 * `src/content/contribute.yaml`, one step per card. This module reads and checks the tree, finds a
 * step's breadcrumb, and turns the YAML's short link forms into addresses.
 */
import { parse } from "yaml";
import type { DatasetCompute } from "./modelCompute";

export const WIDGETS = ["datasets", "matrix", "transfer", "compute", "runLocal", "runCluster", "stats", "submit", "contact", "modelCheck"] as const;
export type Widget = (typeof WIDGETS)[number];

export interface Choice {
  label: string;
  help?: string;
  to: string;
  /** The usual next step: shown first and highlighted. */
  primary?: boolean;
  /** One of `CHOICE_ICONS`, shown on the choice's card. */
  icon?: ChoiceIcon;
  /** What the contributor gets out of this path. */
  youGet?: string;
  /** What everyone else gets out of it. */
  communityGets?: string;
}

/** The icons a choice can name (the page maps each to a lucide-react icon). */
export const CHOICE_ICONS = ["model", "tasks", "dataset", "results", "explore", "compute", "other"] as const;
export type ChoiceIcon = (typeof CHOICE_ICONS)[number];

export interface StepLink {
  label: string;
  href: string;
}

export interface Callout {
  kind: "note" | "warning" | "rules";
  text: string;
}

export interface Step {
  id: string;
  title: string;
  body?: string;
  callout?: Callout;
  widget?: Widget;
  links: StepLink[];
  choices: Choice[];
}

export interface Guide {
  steps: Map<string, Step>;
  /** Everything wrong with the YAML; empty for a valid guide (`npm test` checks the bundled one). */
  problems: string[];
}

export const START = "start";

const rec = (x: unknown): Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
const str = (x: unknown) => (typeof x === "string" ? x : undefined);
const list = (x: unknown) => (Array.isArray(x) ? x : []);

/** The guide in `text`; problems are collected, not thrown, so one bad step does not blank the page. */
export function parseGuide(text: string): Guide {
  const problems: string[] = [];
  const steps = new Map<string, Step>();
  for (const [i, raw] of list(rec(parse(text)).steps).entries()) {
    const s = rec(raw);
    const id = str(s.id);
    const title = str(s.title);
    if (!id || !title) {
      problems.push(`step #${i + 1}: needs an id and a title`);
      continue;
    }
    if (steps.has(id)) problems.push(`step ${id}: id used twice`);
    const widget = str(s.widget);
    if (widget !== undefined && !(WIDGETS as readonly string[]).includes(widget)) problems.push(`step ${id}: unknown widget ${widget}`);
    const c = rec(s.callout);
    const kind = str(c.kind);
    let callout: Callout | undefined;
    if (s.callout !== undefined) {
      if ((kind === "note" || kind === "warning" || kind === "rules") && str(c.text)) callout = { kind, text: str(c.text)! };
      else problems.push(`step ${id}: a callout needs kind note|warning|rules and text`);
    }
    const links = list(s.links).flatMap((l, j) => {
      const label = str(rec(l).label);
      const href = str(rec(l).href);
      if (label && href !== undefined) return [{ label, href }];
      problems.push(`step ${id}: link #${j + 1} needs a label and an href`);
      return [];
    });
    const choices = list(s.choices).flatMap((ch, j) => {
      const label = str(rec(ch).label);
      const to = str(rec(ch).to);
      const icon = str(rec(ch).icon);
      if (icon !== undefined && !(CHOICE_ICONS as readonly string[]).includes(icon))
        problems.push(`step ${id}: choice "${label}" has unknown icon ${icon}`);
      if (label && to)
        return [
          {
            label,
            to,
            help: str(rec(ch).help),
            primary: rec(ch).primary === true,
            icon: icon as ChoiceIcon | undefined,
            youGet: str(rec(ch).you_get),
            communityGets: str(rec(ch).community_gets),
          },
        ];
      problems.push(`step ${id}: choice #${j + 1} needs a label and a to`);
      return [];
    });
    steps.set(id, { id, title, body: str(s.body), callout, widget: widget as Widget | undefined, links, choices });
  }
  if (!steps.has(START)) problems.push(`no step with id ${START}`);
  for (const s of steps.values())
    for (const ch of s.choices) if (!steps.has(ch.to)) problems.push(`step ${s.id}: choice "${ch.label}" goes to unknown step ${ch.to}`);
  const reached = parents({ steps, problems });
  for (const id of steps.keys()) if (id !== START && !reached.has(id)) problems.push(`step ${id}: cannot be reached from ${START}`);
  return { steps, problems };
}

/** Each step's parent on its shortest path from `start` (breadth first, in the order choices are listed). */
function parents(guide: Guide): Map<string, string> {
  const parent = new Map<string, string>();
  const queue = [START];
  const seen = new Set(queue);
  while (queue.length) {
    const id = queue.shift()!;
    for (const ch of guide.steps.get(id)?.choices ?? []) {
      if (seen.has(ch.to) || !guide.steps.has(ch.to)) continue;
      seen.add(ch.to);
      parent.set(ch.to, id);
      queue.push(ch.to);
    }
  }
  return parent;
}

/** The steps from `start` to `id`, both included; just `[start]` for an unknown id. */
export function trail(guide: Guide, id: string): Step[] {
  if (!guide.steps.has(id)) return guide.steps.has(START) ? [guide.steps.get(START)!] : [];
  const parent = parents(guide);
  const out: Step[] = [];
  for (let cur: string | undefined = id; cur !== undefined; cur = parent.get(cur)) {
    out.unshift(guide.steps.get(cur)!);
    if (cur === START) break;
  }
  return out;
}

/**
 * The steps the reader actually took to `current` (`ids`: the steps before it, from the address), when they
 * form a path of choices from `start`; else the shortest path ({@link trail}), e.g. for a shared link.
 */
export function trailFrom(guide: Guide, ids: readonly string[], current: string): Step[] {
  const all = [...ids, current];
  const ok =
    all[0] === START &&
    all.every((id) => guide.steps.has(id)) &&
    all.slice(1).every((id, i) => guide.steps.get(all[i])!.choices.some((c) => c.to === id));
  return ok ? all.map((id) => guide.steps.get(id)!) : trail(guide, current);
}

export interface LinkTargets {
  /** MEDS-DEV's GitHub repository, `owner/name`. */
  repo: string;
  /** Values that may be unset (`null`: shown as "coming soon"). */
  contact: Record<string, string | null>;
  askMeds: Record<string, string | null>;
}

export interface ResolvedLink {
  /** Null for a placeholder that is not set yet. */
  href: string | null;
  /** A link into this site, opened without reloading the page. */
  internal: boolean;
}

/**
 * The address for a link written in the guide:
 *
 * - `?view=...`: a page of this site;
 * - `repo:<path>`: that path in MEDS-DEV on GitHub (`repo:` alone, the repository; a `#anchor` is kept);
 * - `repo-issue:<template>`: a new MEDS-DEV issue from that template;
 * - `contact:<key>` and `askmeds:<key>`: the values set in `content/links.ts`;
 * - anything else as written.
 */
export function resolveLink(href: string, t: LinkTargets): ResolvedLink {
  if (href.startsWith("?")) return { href, internal: true };
  const gh = `https://github.com/${t.repo}`;
  const [scheme, ...rest] = href.split(":");
  const arg = rest.join(":");
  switch (scheme) {
    case "repo": {
      if (!arg) return { href: gh, internal: false };
      const [path, anchor] = arg.split("#");
      const kind = /\.[a-z]+$/i.test(path) ? "blob" : "tree";
      return { href: `${gh}/${kind}/main/${path}${anchor ? `#${anchor}` : ""}`, internal: false };
    }
    case "repo-issue":
      return { href: `${gh}/issues/new?template=${encodeURIComponent(arg)}`, internal: false };
    case "contact":
      return { href: t.contact[arg] ?? null, internal: false };
    case "askmeds":
      return { href: t.askMeds[arg] ?? null, internal: false };
    default:
      return { href, internal: false };
  }
}

/** Every `contact:`/`askmeds:` key the guide uses that `t` does not define (a typo, not a placeholder). */
export function unknownLinkKeys(guide: Guide, t: LinkTargets): string[] {
  const out: string[] = [];
  for (const s of guide.steps.values())
    for (const l of s.links) {
      const [scheme, arg] = l.href.split(":");
      if (scheme === "contact" && !(arg in t.contact)) out.push(`${s.id}: ${l.href}`);
      if (scheme === "askmeds" && !(arg in t.askMeds)) out.push(`${s.id}: ${l.href}`);
    }
  return out;
}

export const SUBMIT_REASONS: [string, string][] = [
  ["new", "New results"],
  ["reproduction", "Reproducing a published result"],
  ["hardware", "Different hardware or software"],
  ["correction", "A correction"],
];

export interface SubmitOptions {
  /** One file, folder or glob per line. Spaces are part of the path. */
  results: string;
  modelDir?: string;
  reason?: string;
  notes?: string;
  /** Only print the plan (the command's default). */
  dryRun?: boolean;
}

/** POSIX shell quoting: bare when safe, else single quotes. */
export function shellQuote(s: string): string {
  if (/^[\w@%+=:,./-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** Quote the literal parts of a path, leaving only * and ? for shell expansion. */
function resultPattern(path: string): string {
  return path.replace(/[^*?]+/g, shellQuote);
}

/** Build a dry run unless the submitter explicitly opts in. */
export function submitCommand(o: SubmitOptions): string {
  const parts = ["meds-dev-submit"];
  if (o.modelDir?.trim()) parts.push(`--model-dir=${shellQuote(o.modelDir.trim())}`);
  if (o.reason) parts.push(`--reason=${shellQuote(o.reason)}`);
  if (o.notes?.trim()) parts.push(`--notes=${shellQuote(o.notes.trim())}`);
  if (o.dryRun === false) parts.push("--yes");

  // Even a glob match named --yes must be a positional argument to argparse.
  const results = (o.results.trim() || "results/").split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean);
  return parts.concat("--", results.map(resultPattern)).join(" ");
}

// ------------------------------------------------------------------ The task x dataset selection

/**
 * Which (task, dataset) runs a reader picked: the dataset columns they added, minus the pairs they unticked.
 * Every task a dataset supports is in by default, so "all tasks of these datasets" needs no clicks.
 */
export interface Selection {
  datasets: string[];
  /** `task \u0000 dataset` keys unticked. */
  off: string[];
}

export const EMPTY_SELECTION: Selection = { datasets: [], off: [] };
export const pairKey = (task: string, dataset: string) => `${task}\u0000${dataset}`;

export interface TaskSupport {
  name: string;
  supportedDatasets: string[];
}

/** The picked tasks of each picked dataset, in column order; datasets with none are left out. */
export function selectedRuns(sel: Selection, tasks: readonly TaskSupport[]): Map<string, string[]> {
  const off = new Set(sel.off);
  const out = new Map<string, string[]>();
  for (const d of sel.datasets) {
    const picked = tasks.filter((t) => t.supportedDatasets.includes(d) && !off.has(pairKey(t.name, d))).map((t) => t.name);
    if (picked.length) out.set(d, picked);
  }
  return out;
}

/** `sel` with these pairs ticked (`on`) or unticked. */
export function setPairs(sel: Selection, pairs: readonly [string, string][], on: boolean): Selection {
  const off = new Set(sel.off);
  for (const [t, d] of pairs) {
    if (on) off.delete(pairKey(t, d));
    else off.add(pairKey(t, d));
  }
  return { ...sel, off: [...off] };
}

// ------------------------------------------------------------------ Generated scripts

const MODEL_PLACEHOLDER = "my_model";

/** The bash function that runs one model on some tasks of one dataset, then evaluates and packs each result. */
function runFunction(): string[] {
  return [
    "# run_dataset DATASET DATASET_DIR TASK...: labels, model, evaluation and packed result for each task.",
    "run_dataset() {",
    '  local DATASET=$1 DATASET_DIR=$2; shift 2',
    '  local LABELS_ROOT=$WORK/labels/$DATASET RUN_DIR=$WORK/runs/$MODEL',
    '  for TASK in "$@"; do',
    "    meds-dev-task task=$TASK dataset=$DATASET dataset_dir=$DATASET_DIR output_dir=$LABELS_ROOT/$TASK",
    "  done",
    "  # One call for every task: dataset-level steps (e.g. pretraining) run once and are shared.",
    "  # Some models also need the dataset's predicates file: add predicates_path=...",
    "  meds-dev-model model=$MODEL dataset_dir=$DATASET_DIR dataset_name=$DATASET \\",
    '    "tasks=[$(IFS=,; echo "$*")]" labels_root=$LABELS_ROOT output_dir=$RUN_DIR',
    '  for TASK in "$@"; do',
    "    local OUT=$RUN_DIR/$DATASET/$TASK",
    "    meds-dev-evaluation predictions_dir=$OUT/predict output_dir=$OUT/evaluation",
    "    meds-dev-pack-result evaluation_fp=$OUT/evaluation/results.json \\",
    "      result_fp=$WORK/results/$DATASET/$TASK/result.json dataset=$DATASET task=$TASK model=$MODEL",
    "  done",
    "}",
  ];
}

const header = (model: string) => [
  "#!/usr/bin/env bash",
  "set -euo pipefail",
  `MODEL=${shellQuote(model || MODEL_PLACEHOLDER)}`,
  "WORK=${WORK:-$PWD/meds-dev-work}   # labels, runs and packed results go here",
  "",
];

const datasetDir = (d: string) => `/path/to/${d}/MEDS`;

const taskArgs = (tasks: readonly string[]) => tasks.map((t) => `  ${shellQuote(t)}`).join(" \\\n");

/** A script that runs `model` on the picked runs, dataset after dataset, on this machine. */
export function localScript(model: string, runs: Map<string, string[]>): string {
  const lines = [...header(model), ...runFunction(), ""];
  if (!runs.size) lines.push("# Pick datasets and tasks above.");
  for (const [d, tasks] of runs) {
    lines.push(`# ${d}: ${tasks.length} task${tasks.length === 1 ? "" : "s"}. Build it first with:`);
    lines.push(`#   meds-dev-dataset dataset=${d} output_dir=${datasetDir(d)}`);
    lines.push(`run_dataset ${shellQuote(d)} ${datasetDir(d)} \\`, taskArgs(tasks), "");
  }
  return lines.join("\n");
}

export interface SlurmOptions {
  /** Wall time to ask for, in hours (default 24). */
  hours?: number;
  gpus?: number;
  cpus?: number;
  memGb?: number;
}

const hhmm = (h: number) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}:00`;

/**
 * For SLURM: a job script (the same steps, one dataset per job) and the `sbatch` lines that submit one job per
 * dataset. `hours` maps each dataset to the wall time to ask for.
 */
export function slurmScripts(model: string, runs: Map<string, string[]>, o: SlurmOptions & { hoursBy?: Map<string, number> } = {}): {
  job: string;
  submit: string;
} {
  const job = [
    ...header(model).slice(0, 1),
    `#SBATCH --gres=gpu:${o.gpus ?? 1}`,
    `#SBATCH --cpus-per-task=${o.cpus ?? 8}`,
    `#SBATCH --mem=${o.memGb ?? 64}G`,
    "#SBATCH --output=meds-dev-%x-%j.log",
    ...header(model).slice(1),
    ...runFunction(),
    "",
    'run_dataset "$@"',
  ].join("\n");
  const lines = [
    "# One job per dataset. --time is the job's time limit: 1.5x the compute estimate, or 24 h without one.",
    "# Add your cluster's --partition / --account as needed.",
  ];
  if (!runs.size) lines.push("# Pick datasets and tasks above.");
  for (const [d, tasks] of runs) {
    const h = Math.max(1, Math.ceil(o.hoursBy?.get(d) ?? o.hours ?? 24));
    lines.push(`sbatch --job-name=${shellQuote(`meds-dev-${d}`)} --time=${hhmm(h)} meds_dev_job.sh ${shellQuote(d)} ${datasetDir(d)} \\`, taskArgs(tasks), "");
  }
  return { job, submit: lines.join("\n") };
}

/** Commands that compute a dataset's summary stats and the cohort stats of each task on it. */
export function statsScript(dataset: string, tasks: readonly string[]): string {
  const d = dataset.trim() || "MY_DATASET";
  const lines = [
    `DATASET=${shellQuote(d)}`,
    `DATASET_DIR=${datasetDir(d)}`,
    "LABELS_ROOT=$PWD/labels/$DATASET",
    "",
    "# 1. Dataset summary stats, published by the dataset's ETL repository (aggregates only).",
    "uvx --from meds_summary_stats extract_MEDS_summary_stats $DATASET_DIR -o summary_stats.json",
    "",
    "# 2. Each task's labels and cohort stats, from a MEDS-DEV checkout (cohort_stats/<dataset>/<version>/<task>.json).",
  ];
  const list = tasks.length ? tasks : ["my/task"];
  lines.push("TASKS=(", ...list.map((t) => `  ${shellQuote(t)}`), ")");
  lines.push(
    'for TASK in "${TASKS[@]}"; do',
    "  meds-dev-task task=$TASK dataset=$DATASET dataset_dir=$DATASET_DIR output_dir=$LABELS_ROOT/$TASK",
    "  VERSION=$(python -c \"import json,re,sys; v=json.load(open(sys.argv[1]))['dataset_version']; print(re.sub(r'[^A-Za-z0-9._-]','_',v))\" $DATASET_DIR/metadata/dataset.json)",
    "  mkdir -p cohort_stats/$DATASET/$VERSION/$(dirname $TASK)",
    "  uvx --from meds_summary_stats extract_MEDS_cohort_stats $LABELS_ROOT/$TASK $DATASET_DIR \\",
    "    -o cohort_stats/$DATASET/$VERSION/$TASK.json --task-config src/MEDS_DEV/tasks/$TASK.yaml --task-name $TASK",
    "done",
    "",
    "# 3. Restricted data only: check the batch before publishing (the ledger stays with the data).",
    "uvx --from meds_summary_stats check_MEDS_cohort_release \\",
    '  $(for T in "${TASKS[@]}"; do echo "$T=$LABELS_ROOT/$T"; done) \\',
    "  --meds-dir $DATASET_DIR --ledger /secure/release-ledger --record",
  );
  return lines.join("\n");
}

/**
 * A link to MEDS-DEV's result issue form, filled in with one packed result (GitHub fills an issue form's fields
 * from query parameters named by their ids). Null when the URL would be too long for GitHub.
 */
export function prefilledResultIssue(repo: string, r: { dataset: string; task: string; model: string }, json: string): string | null {
  const q = new URLSearchParams({
    template: "benchmark-result.yml",
    title: `[Result Submission] ${r.model} on ${r.dataset}: ${r.task}`,
    dataset: r.dataset,
    task: r.task,
    model: r.model,
    result: json,
  });
  const url = `https://github.com/${repo}/issues/new?${q.toString()}`;
  return url.length <= 8000 ? url : null;
}

/** A new issue on the website's repository about one step of the guide. */
export function askQuestionUrl(websiteRepo: string, step: Pick<Step, "id" | "title">, pageUrl: string): string {
  const q = new URLSearchParams({
    title: `Contribute guide: ${step.title}`,
    body: `**Step**: \`${step.id}\` (${pageUrl})\n\n**What is unclear or missing?**\n\n`,
    labels: "contribute-guide",
  });
  return `https://github.com/${websiteRepo}/issues/new?${q.toString()}`;
}

// ------------------------------------------------------------------ Compute estimate

export interface RunEstimate {
  dataset: string;
  tasks: number;
  /** Selected tasks whose own run on this dataset is recorded (the others use the mean per task). */
  recorded: number;
  /** One task's run (labels, training, prediction): median, fastest and slowest recorded, in seconds. */
  perTask?: { median: number; min: number; max: number };
  /** The dataset-level steps (e.g. pretraining), run once and shared by every task, in seconds. */
  shared?: number;
  /** The shared steps once, plus every selected task's run (recorded, else the mean), in seconds. */
  total?: number;
  /** The largest peak memory of a run or of the shared steps, in bytes. */
  memory?: number;
  hardware: string[];
  /** No record on this dataset: the numbers come from the model's runs on its other datasets. */
  borrowed: boolean;
}

const nums = (xs: (number | undefined)[]) => xs.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** What `runs` (dataset -> tasks) cost a model, from its recorded compute per dataset (`per`). */
export function estimateRuns(per: readonly DatasetCompute[], runs: Map<string, string[]>): RunEstimate[] {
  const allTaskWalls = nums(per.flatMap((d) => d.tasks.map((t) => t.wallSeconds)));
  const allShared = nums(per.map((d) => d.shared[0]?.wallSeconds));
  return [...runs].map(([dataset, tasks]) => {
    const d = per.find((x) => x.dataset === dataset);
    const own = new Map(d?.tasks.flatMap((t) => (t.wallSeconds !== undefined ? [[t.task, t.wallSeconds] as const] : [])) ?? []);
    const borrowed = own.size === 0;
    const walls = borrowed ? allTaskWalls : [...own.values()];
    const mean = walls.length ? walls.reduce((a, b) => a + b, 0) / walls.length : undefined;
    const shared = borrowed ? (allShared.length ? median(allShared) : undefined) : d?.shared[0]?.wallSeconds;
    const recorded = tasks.filter((t) => own.has(t)).length;
    const total = mean === undefined ? undefined : tasks.reduce((s, t) => s + (own.get(t) ?? mean), 0) + (shared ?? 0);
    const memory = nums(
      borrowed ? per.flatMap((x) => [x.memory?.max, x.shared[0]?.peakMemoryBytes]) : [d?.memory?.max, d?.shared[0]?.peakMemoryBytes],
    );
    return {
      dataset,
      tasks: tasks.length,
      recorded,
      perTask: walls.length ? { median: median(walls), min: Math.min(...walls), max: Math.max(...walls) } : undefined,
      shared,
      total,
      memory: memory.length ? Math.max(...memory) : undefined,
      hardware: d?.hardware.length ? d.hardware : [...new Set(per.flatMap((x) => x.hardware))],
      borrowed,
    };
  });
}
