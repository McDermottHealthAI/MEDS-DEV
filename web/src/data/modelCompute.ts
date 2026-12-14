/**
 * What one model's submitted runs cost, per dataset, from the results' optional `compute` blocks (scheduler
 * accounting, see `Compute` in types.ts): the dataset-level `shared` job (e.g. pretraining, run once per model
 * and dataset and repeated on each of its results there) and each task's `run` job.
 *
 * One result per (dataset, task): the newest with a compute block (`newest`, so whole-split results before
 * subset ones). Failed or unsupported runs count too: they still used the compute. Distinct shared jobs on a
 * dataset (e.g. pretraining re-run between submissions) are all kept, newest first.
 */
import { median } from "./cost";
import { comparePrecedence, newest } from "./recency";
import type { ComputeJob, ResultRow } from "./types";

export interface TaskCompute {
  task: string;
  row: ResultRow;
  wallSeconds?: number;
  peakMemoryBytes?: number;
  cpuSeconds?: number;
  /** "8 CPUs · 1 GPU" style, when the job records them. */
  hardware?: string;
  failed: boolean;
  subset: boolean;
}

export interface SharedCompute {
  wallSeconds?: number;
  peakMemoryBytes?: number;
  cpuSeconds?: number;
  hardware?: string;
  /** How many of the dataset's results carry this shared job. */
  results: number;
}

export interface Spread {
  n: number;
  median: number;
  max: number;
  total: number;
}

export interface DatasetCompute {
  dataset: string;
  /** The distinct shared (pretraining) jobs, newest first; empty when none is recorded. */
  shared: SharedCompute[];
  /** One per task with a compute block, slowest first. */
  tasks: TaskCompute[];
  wall?: Spread;
  memory?: Spread;
  /** Newest shared job + every task's run: the dataset's whole recorded wall time. */
  totalWallSeconds?: number;
  /** Distinct hardware descriptions over the shared and run jobs. */
  hardware: string[];
}

/** "8 CPUs · 1 GPU (a100)"; undefined when the job records neither. */
export function hardwareLabel(job: ComputeJob | undefined): string | undefined {
  if (!job) return undefined;
  const parts: string[] = [];
  if (job.cpus !== undefined) parts.push(`${job.cpus} CPU${job.cpus === 1 ? "" : "s"}`);
  if (job.gpus !== undefined && job.gpus > 0) parts.push(`${job.gpus} GPU${job.gpus === 1 ? "" : "s"}${job.gpuType ? ` (${job.gpuType})` : ""}`);
  else if (job.gpuType) parts.push(`GPU (${job.gpuType})`);
  return parts.length ? parts.join(" · ") : undefined;
}

function spread(xs: number[]): Spread | undefined {
  if (!xs.length) return undefined;
  return { n: xs.length, median: median(xs) as number, max: Math.max(...xs), total: xs.reduce((a, b) => a + b, 0) };
}

const sharedKey = (j: ComputeJob) => `${j.wallSeconds}|${j.peakMemoryBytes}|${j.cpuSeconds}`;

/** `model`'s compute per dataset (see the module comment), datasets with the most tasks first. */
export function modelCompute(rows: readonly ResultRow[], model: string): DatasetCompute[] {
  const byPair = new Map<string, Map<string, ResultRow[]>>();
  for (const r of rows) {
    if (r.model !== model || !r.compute) continue;
    const tasks = byPair.get(r.dataset) ?? new Map<string, ResultRow[]>();
    tasks.set(r.task, [...(tasks.get(r.task) ?? []), r]);
    byPair.set(r.dataset, tasks);
  }
  const out: DatasetCompute[] = [];
  for (const [dataset, tasks] of byPair) {
    const chosen = [...tasks.values()].map((rs) => newest(rs) as ResultRow);
    const sharedJobs = new Map<string, { job: ComputeJob; results: number; newest: ResultRow }>();
    for (const r of chosen) {
      const job = r.compute?.shared;
      if (!job) continue;
      const k = sharedKey(job);
      const prev = sharedJobs.get(k);
      sharedJobs.set(k, { job, results: (prev?.results ?? 0) + 1, newest: prev ? (newest([prev.newest, r]) as ResultRow) : r });
    }
    const shared = [...sharedJobs.values()]
      .sort((a, b) => comparePrecedence(b.newest, a.newest))
      .map(({ job, results }) => ({
        wallSeconds: job.wallSeconds,
        peakMemoryBytes: job.peakMemoryBytes,
        cpuSeconds: job.cpuSeconds,
        hardware: hardwareLabel(job),
        results,
      }));
    const taskRows: TaskCompute[] = chosen
      .filter((r) => r.compute?.run)
      .map((r) => {
        const run = r.compute?.run as ComputeJob;
        return {
          task: r.task,
          row: r,
          wallSeconds: run.wallSeconds,
          peakMemoryBytes: run.peakMemoryBytes,
          cpuSeconds: run.cpuSeconds,
          hardware: hardwareLabel(run),
          failed: !!(r.status?.failed || r.status?.unsupported),
          subset: !!r.subset,
        };
      })
      .sort((a, b) => (b.wallSeconds ?? -1) - (a.wallSeconds ?? -1) || a.task.localeCompare(b.task));
    const walls = taskRows.flatMap((t) => (t.wallSeconds === undefined ? [] : [t.wallSeconds]));
    const wall = spread(walls);
    const sharedWall = shared[0]?.wallSeconds;
    out.push({
      dataset,
      shared,
      tasks: taskRows,
      wall,
      memory: spread(taskRows.flatMap((t) => (t.peakMemoryBytes === undefined ? [] : [t.peakMemoryBytes]))),
      totalWallSeconds: wall || sharedWall !== undefined ? (wall?.total ?? 0) + (sharedWall ?? 0) : undefined,
      hardware: [...new Set([...shared.map((s) => s.hardware), ...taskRows.map((t) => t.hardware)].filter((h): h is string => !!h))],
    });
  }
  return out.sort((a, b) => b.tasks.length - a.tasks.length || a.dataset.localeCompare(b.dataset));
}
