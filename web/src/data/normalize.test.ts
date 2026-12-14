import { describe, expect, it } from "vitest";
import { describeSubset, parseCompute, parseStatus, parseSubset, toRow } from "./normalize";

const ctx = { id: "accepted:1", source: "accepted" as const, sourceRef: "test" };
const blob = (extra: Record<string, unknown> = {}) => ({
  dataset: "MIMIC-IV",
  task: "mortality/in_icu/first_24h",
  model: "m",
  timestamp: "2025-10-17T17:49:30+00:00",
  version: "0.0.12",
  result: { w: { roc_auc_score: 0.8 } },
  ...extra,
});
// Synthetic numbers, in the shape of MEDS-DEV's `compute` block (src/MEDS_DEV/results/compute.py).
const RUN = { wall_seconds: 5400, peak_memory_bytes: 31744000000, cpu_seconds: 30000, cpus: 8, gpus: 1, gpu_type: "a100", source: "scheduler" };
const SHARED = { wall_seconds: 86000, source: "scheduler" };

describe("parseCompute", () => {
  it("reads both jobs, in camelCase", () => {
    const problems: string[] = [];
    expect(parseCompute({ jobs: { run: RUN, shared: SHARED } }, problems)).toEqual({
      run: { wallSeconds: 5400, peakMemoryBytes: 31744000000, cpuSeconds: 30000, cpus: 8, gpus: 1, gpuType: "a100", source: "scheduler" },
      shared: { wallSeconds: 86000, source: "scheduler" },
    });
    expect(problems).toEqual([]);
  });

  it("is undefined without a block, or with no job in it", () => {
    const problems: string[] = [];
    expect(parseCompute(undefined, problems)).toBeUndefined();
    expect(parseCompute(null, problems)).toBeUndefined();
    expect(parseCompute({ jobs: {} }, problems)).toBeUndefined();
    expect(parseCompute({}, problems)).toBeUndefined();
    expect(problems).toEqual([]);
  });

  it("keeps what it can of a partial or malformed block and reports the rest", () => {
    const problems: string[] = [];
    const c = parseCompute(
      { jobs: { run: { wall_seconds: 60, peak_memory_bytes: -1, gpus: "1", gpu_type: 7, source: "scheduler" }, pretrain: { wall_seconds: 1 } } },
      problems,
    );
    expect(c).toEqual({ run: { wallSeconds: 60, source: "scheduler" } });
    expect(problems).toEqual([
      "compute.jobs.run.peak_memory_bytes must be a non-negative number",
      "compute.jobs.run.gpus must be a non-negative number",
      "compute.jobs.run.gpu_type must be a string",
      "compute.jobs.pretrain: unknown job (known: run, shared)",
    ]);
    expect(parseCompute("lots", problems)).toBeUndefined();
    expect(problems.at(-1)).toBe("`compute` is not an object");
  });
});

describe("parseStatus", () => {
  it("reads the booleans and reports anything else", () => {
    const problems: string[] = [];
    expect(parseStatus({ converged: false }, problems)).toEqual({ converged: false });
    expect(parseStatus(undefined, problems)).toBeUndefined();
    expect(parseStatus({ failed: "yes", unsupported: true }, problems)).toEqual({ unsupported: true });
    expect(problems).toEqual(["status.failed must be true or false"]);
  });
});

describe("toRow with compute and status", () => {
  it("puts both on the row", () => {
    const row = toRow(blob({ compute: { jobs: { run: RUN } }, status: { converged: true } }), ctx);
    expect(row.compute?.run?.wallSeconds).toBe(5400);
    expect(row.compute?.shared).toBeUndefined();
    expect(row.status).toEqual({ converged: true });
    expect(row.problems).toEqual([]);
  });

  it("leaves both out of an ordinary result", () => {
    const row = toRow(blob(), ctx);
    expect(row.compute).toBeUndefined();
    expect(row.status).toBeUndefined();
  });

  it("does not flag a failed or unsupported result for having no metrics", () => {
    expect(toRow(blob({ result: {}, status: { failed: true } }), ctx).problems).toEqual([]);
    expect(toRow(blob({ result: {}, status: { unsupported: true } }), ctx).problems).toEqual([]);
    expect(toRow(blob({ result: {} }), ctx).problems).toEqual(["`result` holds no metrics"]);
  });
});

// Synthetic counts, in the shape of MEDS-DEV's `evaluation_subset` block (src/MEDS_DEV/evaluation/subset.py).
const SUBSET = { selection: "balanced", seed: 0, n_samples: 40, n_positive: 20, of_n_samples: 421, of_n_positive: 40 };

describe("parseSubset", () => {
  it("reads a valid block, in camelCase", () => {
    const problems: string[] = [];
    expect(parseSubset(SUBSET, problems)).toEqual({
      selection: "balanced",
      seed: 0,
      nSamples: 40,
      nPositive: 20,
      ofNSamples: 421,
      ofNPositive: 40,
      valid: true,
    });
    expect(parseSubset({ ...SUBSET, selection: "stratified", n_positive: 4, n_samples: 42 }, problems)?.valid).toBe(true);
    expect(problems).toEqual([]);
  });

  it("is undefined without a block", () => {
    const problems: string[] = [];
    expect(parseSubset(undefined, problems)).toBeUndefined();
    expect(parseSubset(null, problems)).toBeUndefined();
    expect(problems).toEqual([]);
  });

  it("reports a malformed block, and keeps it as an (invalid) subset", () => {
    const problems: string[] = [];
    const { seed: _seed, ...noSeed } = SUBSET;
    expect(parseSubset({ ...noSeed, selection: "first_40", n_samples: 40.5, subject_ids: [1] }, problems)).toEqual({
      nPositive: 20,
      ofNSamples: 421,
      ofNPositive: 40,
      valid: false,
    });
    expect(problems).toEqual([
      "evaluation_subset has unexpected keys: subject_ids",
      "evaluation_subset is missing keys: seed",
      "evaluation_subset.selection must be one of balanced, stratified",
      "evaluation_subset.n_samples must be a non-negative integer",
    ]);
    expect(parseSubset("40 of 421", problems)).toEqual({ valid: false });
    expect(problems.at(-1)).toBe("`evaluation_subset` is not an object");
    expect(parseSubset({ ...SUBSET, seed: -1 }, problems)?.valid).toBe(false);
    expect(parseSubset({ ...SUBSET, of_n_positive: true }, problems)?.valid).toBe(false);
  });

  it("checks the counts as MEDS-DEV does", () => {
    const bad = [
      { n_positive: 41 }, // n_positive > n_samples
      { of_n_positive: 500 }, // of_n_positive > of_n_samples
      { n_samples: 500 }, // n_samples > of_n_samples
      { n_positive: 30, n_samples: 60, of_n_positive: 25 }, // n_positive > of_n_positive
      { n_samples: 40, n_positive: 0, of_n_samples: 60, of_n_positive: 40 }, // 40 negatives of only 20
    ];
    for (const b of bad) {
      const problems: string[] = [];
      expect(parseSubset({ ...SUBSET, ...b }, problems)?.valid, JSON.stringify(b)).toBe(false);
      expect(problems).toEqual([expect.stringMatching(/^evaluation_subset counts are inconsistent/)]);
    }
  });
});

describe("toRow with evaluation_subset", () => {
  it("puts the block on the row", () => {
    const row = toRow(blob({ evaluation_subset: SUBSET }), ctx);
    expect(row.subset).toMatchObject({ nSamples: 40, ofNSamples: 421, valid: true });
    expect(row.problems).toEqual([]);
    expect(toRow(blob(), ctx).subset).toBeUndefined();
  });

  it("flags a malformed block but still marks the row as a subset result", () => {
    const row = toRow(blob({ evaluation_subset: { ...SUBSET, n_positive: 41 } }), ctx);
    expect(row.subset?.valid).toBe(false);
    expect(row.problems).toHaveLength(1);
  });
});

describe("describeSubset", () => {
  it("labels and explains a subset result", () => {
    const problems: string[] = [];
    expect(describeSubset(parseSubset(SUBSET, problems)!)).toEqual({
      label: "subset 40/421",
      text:
        "Evaluated on 40 of 421 held-out prediction times (20 of 40 positives), balanced selection, seed 0. " +
        "AUROC does not depend on prevalence, so it is ranked with whole-split results (with more noise); every other " +
        "metric is not comparable with whole-split results and is left out of rankings and averages.",
    });
    expect(describeSubset({ valid: false })).toEqual({
      label: "subset (invalid)",
      text:
        "Evaluated on a subset of the held-out split, but its `evaluation_subset` block is malformed (see the problems). " +
        "Not comparable with whole-split results; left out of rankings and averages.",
    });
  });
});
