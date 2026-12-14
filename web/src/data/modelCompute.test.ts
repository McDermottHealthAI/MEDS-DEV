import { describe, expect, it } from "vitest";
import { hardwareLabel, modelCompute, taskCompute } from "./modelCompute";
import { toRow } from "./normalize";
import type { ResultRow } from "./types";

// Synthetic numbers only.
const GB = 1024 ** 3;
let n = 0;
const row = (
  model: string,
  dataset: string,
  task: string,
  compute?: { run?: Record<string, unknown>; shared?: Record<string, unknown> },
  opts: { ts?: string; status?: Record<string, unknown>; source?: ResultRow["source"] } = {},
): ResultRow =>
  toRow(
    {
      dataset,
      task,
      model,
      timestamp: opts.ts ?? "2025-01-01T00:00:00Z",
      version: "0.0.12",
      result: { w: { roc_auc_score: 0.7 } },
      ...(opts.status && { status: opts.status }),
      ...(compute && {
        compute: { jobs: Object.fromEntries(Object.entries(compute).map(([k, v]) => [k, { source: "scheduler", ...v }])) },
      }),
    },
    { id: `t:${n++}`, source: opts.source ?? "accepted", sourceRef: "test" },
  );

const PRE = { wall_seconds: 7200, peak_memory_bytes: 100 * GB, cpu_seconds: 20000, cpus: 8, gpus: 1 };
const run = (wall: number, gb: number) => ({ wall_seconds: wall, peak_memory_bytes: gb * GB, cpus: 8, gpus: 1 });

describe("modelCompute", () => {
  it("gives each dataset its pretraining job once, and the spread of its task runs", () => {
    const rows = [
      row("m", "D1", "a", { run: run(60, 4), shared: PRE }),
      row("m", "D1", "b", { run: run(180, 8), shared: PRE }),
      row("m", "D1", "c", { run: run(120, 6), shared: PRE }),
      row("m", "D2", "a", { run: run(30, 2) }),
      row("other", "D1", "a", { run: run(1, 1) }),
      row("m", "D3", "a"), // no compute block
    ];
    const [d1, d2] = modelCompute(rows, "m");
    expect(modelCompute(rows, "m")).toHaveLength(2);
    expect(d1.dataset).toBe("D1");
    expect(d1.shared).toEqual([{ wallSeconds: 7200, peakMemoryBytes: 100 * GB, cpuSeconds: 20000, hardware: "8 CPUs · 1 GPU", results: 3 }]);
    expect(d1.tasks.map((t) => t.task)).toEqual(["b", "c", "a"]); // slowest first
    expect(d1.wall).toEqual({ n: 3, median: 120, max: 180, total: 360 });
    expect(d1.memory).toMatchObject({ median: 6 * GB, max: 8 * GB });
    expect(d1.totalWallSeconds).toBe(7200 + 360);
    expect(d1.hardware).toEqual(["8 CPUs · 1 GPU"]);
    expect(d2.shared).toEqual([]);
    expect(d2.totalWallSeconds).toBe(30);
  });

  it("uses the newest result per task, keeps distinct pretraining runs newest first, and marks failed runs", () => {
    const pre2 = { ...PRE, wall_seconds: 9000 };
    const rows = [
      row("m", "D", "a", { run: run(10, 1), shared: PRE }, { ts: "2025-01-01T00:00:00Z" }),
      row("m", "D", "a", { run: run(20, 1), shared: pre2 }, { ts: "2025-02-01T00:00:00Z" }),
      row("m", "D", "b", { run: run(5, 1), shared: PRE }, { ts: "2025-01-01T00:00:00Z", status: { failed: true } }),
    ];
    const [d] = modelCompute(rows, "m");
    expect(d.tasks.map((t) => [t.task, t.wallSeconds, t.failed])).toEqual([
      ["a", 20, false],
      ["b", 5, true],
    ]);
    expect(d.shared.map((s) => [s.wallSeconds, s.results])).toEqual([
      [9000, 1],
      [7200, 1],
    ]);
    expect(d.totalWallSeconds).toBe(9000 + 25);
  });

  it("describes hardware from what the job records", () => {
    expect(hardwareLabel({ cpus: 1 })).toBe("1 CPU");
    expect(hardwareLabel({ cpus: 4, gpus: 2, gpuType: "a100" })).toBe("4 CPUs · 2 GPUs (a100)");
    expect(hardwareLabel({ cpus: 8, gpus: 0 })).toBe("8 CPUs");
    expect(hardwareLabel({ wallSeconds: 3 })).toBeUndefined();
  });
});

describe("taskCompute", () => {
  it("gives each dataset's models on one task, fastest first, with their pretraining", () => {
    const rows = [
      row("slow", "D1", "t", { run: run(300, 9) }),
      row("pre", "D1", "t", { run: run(60, 4), shared: PRE }),
      row("pre", "D1", "t", { run: run(50, 4), shared: PRE }, { ts: "2025-03-01T00:00:00Z", source: "pending" }),
      row("old", "D1", "t", { run: run(5, 1) }, { ts: "2024-01-01T00:00:00Z" }),
      row("old", "D1", "t", { run: run(7, 1) }, { ts: "2025-01-01T00:00:00Z" }),
      row("pre", "D2", "t", { run: run(40, 3), shared: PRE }),
      row("pre", "D1", "other", { run: run(1, 1) }),
      row("none", "D1", "t"),
    ];
    const [d1, d2] = taskCompute(rows, "t");
    expect(d1.dataset).toBe("D1");
    expect(d1.entries.map((e) => [e.key, e.run?.wallSeconds])).toEqual([
      ["old", 7],
      ["pre [pending]", 50],
      ["pre", 60],
      ["slow", 300],
    ]);
    expect(d1.entries[2].shared?.wallSeconds).toBe(7200);
    expect(d1.entries[2].hardware).toBe("8 CPUs · 1 GPU");
    expect(d2.entries.map((e) => e.key)).toEqual(["pre"]);
  });
});
