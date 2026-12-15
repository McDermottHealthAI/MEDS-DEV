import { describe, expect, it } from "vitest";
import type { ResultRow } from "./types";
import { HORIZON_ORDER, modelWeaknesses, sortGroups, sortPairs, taskFamily, taskHorizon, weakEntries } from "./weaknesses";

const W = "subjects_equally_weighted";
const M = "roc_auc_score";
let n = 0;
const row = (model: string, dataset: string, task: string, auc: number | null, extra: Partial<ResultRow> = {}): ResultRow => ({
  id: `t:${n++}`,
  source: "accepted",
  sourceRef: "",
  dataset,
  task,
  model,
  timestamp: "2026-01-01T00:00:00Z",
  version: "",
  metrics: { [W]: { [M]: auc } },
  askMeds: false,
  isDemo: false,
  unregistered: [],
  problems: [],
  raw: null,
  ...extra,
});

const ROWS = [
  // mortality/in_icu: m is last on both.
  row("m", "D1", "mortality/in_icu/first_24h", 0.6), row("a", "D1", "mortality/in_icu/first_24h", 0.8), row("b", "D1", "mortality/in_icu/first_24h", 0.7),
  row("m", "D2", "mortality/in_icu/first_24h", 0.5), row("a", "D2", "mortality/in_icu/first_24h", 0.9),
  // abnormal_lab/cbc: m is best on one, middle on the other.
  row("m", "D1", "abnormal_lab/cbc/anemia/first_24h", 0.9), row("a", "D1", "abnormal_lab/cbc/anemia/first_24h", 0.8),
  row("m", "D2", "abnormal_lab/cbc/anemia/first_24h", 0.75), row("a", "D2", "abnormal_lab/cbc/anemia/first_24h", 0.8), row("b", "D2", "abnormal_lab/cbc/anemia/first_24h", 0.7),
  // Only m: not ranked. A failed run of a: ignored.
  row("m", "D3", "readmission/30d", 0.7),
  row("a", "D3", "readmission/30d", null),
];

describe("modelWeaknesses", () => {
  it("ranks each shared pair, worst first, with the best model and the gap", () => {
    const w = modelWeaknesses(ROWS, W, M, "m")!;
    expect(w.alone).toBe(1);
    expect(w.entry.pairs).toBe(5);
    expect(w.pairs.map((p) => [p.dataset, p.task, p.rank, p.field, p.position])).toEqual([
      ["D2", "mortality/in_icu/first_24h", 2, 2, 1], // gap 0.4
      ["D1", "mortality/in_icu/first_24h", 3, 3, 1], // gap 0.2
      ["D2", "abnormal_lab/cbc/anemia/first_24h", 2, 3, 0.5],
      ["D1", "abnormal_lab/cbc/anemia/first_24h", 1, 2, 0],
    ]);
    expect(w.pairs[0].gap).toBeCloseTo(0.4);
    expect(w.pairs[0].best).toMatchObject({ key: "a", value: 0.9 });
    expect(w.pairs[3].best.key).toBe("m");
    expect(w.pairs[3].gap).toBe(0);
  });

  it("summarises by task family and by dataset, worst first", () => {
    const w = modelWeaknesses(ROWS, W, M, "m")!;
    expect(w.byFamily.map((g) => [g.key, g.pairs, g.meanPosition, g.last])).toEqual([
      ["mortality/in_icu", 2, 1, 2],
      ["abnormal_lab/cbc", 2, 0.25, 0],
    ]);
    expect(w.byDataset.map((g) => [g.key, g.meanPosition])).toEqual([
      ["D2", 0.75],
      ["D1", 0.5],
    ]);
  });

  it("flips the direction for lower-is-better metrics, and keeps pending entries apart", () => {
    const err = ROWS.map((r) => ({ ...r, metrics: { [W]: { calibration_error: r.metrics[W][M] } } }));
    const w = modelWeaknesses(err, W, "calibration_error", "m")!;
    // m's low values are now good: best on both mortality pairs.
    expect(w.pairs.find((p) => p.dataset === "D2" && p.task.startsWith("mortality"))?.rank).toBe(1);
    const pend = [...ROWS, row("m", "D1", "mortality/in_icu/first_24h", 0.99, { source: "pending" })];
    expect(modelWeaknesses(pend, W, M, "m")!.pairs.find((p) => p.dataset === "D1" && p.task.startsWith("mortality"))).toMatchObject({ rank: 4, field: 4 });
    expect(modelWeaknesses(pend, W, M, "m [pending]")!.pairs[0]).toMatchObject({ rank: 1, gap: 0 });
  });

  it("respects a task subset, and lists entries by coverage", () => {
    const w = modelWeaknesses(ROWS, W, M, "m", new Set(["mortality/in_icu/first_24h"]))!;
    expect(w.pairs).toHaveLength(2);
    expect(weakEntries(ROWS, W, M).map((e) => [e.key, e.pairs])).toEqual([
      ["m", 5],
      ["a", 4],
      ["b", 2],
    ]);
    expect(modelWeaknesses(ROWS, W, M, "nobody")).toBeUndefined();
  });

  it("sorts by biggest gap instead of worst position", () => {
    const w = modelWeaknesses(ROWS, W, M, "m")!;
    // A pair near last but close to the best, and one mid-field but far behind: the orders differ.
    const near = { ...w.pairs[0], dataset: "X", position: 0.9, gap: 0.01 };
    const far = { ...w.pairs[0], dataset: "Y", position: 0.5, gap: 0.3 };
    expect(sortPairs([near, far], "position").map((p) => p.dataset)).toEqual(["X", "Y"]);
    expect(sortPairs([near, far], "gap").map((p) => p.dataset)).toEqual(["Y", "X"]);
    // On the sample data: biggest gap first.
    expect(sortPairs(w.pairs, "gap").map((p) => [p.dataset, p.task.split("/")[0], +p.gap.toFixed(2)])).toEqual([
      ["D2", "mortality", 0.4],
      ["D1", "mortality", 0.2],
      ["D2", "abnormal_lab", 0.05],
      ["D1", "abnormal_lab", 0],
    ]);
    expect(sortPairs(w.pairs, "position")).toEqual(w.pairs);
    // Datasets: D2 mean gap (0.4 + 0.05) / 2 = 0.225 > D1 (0.2 + 0) / 2 = 0.1.
    expect(sortGroups(w.byDataset, "gap").map((g) => [g.key, +g.meanGap.toFixed(3)])).toEqual([
      ["D2", 0.225],
      ["D1", 0.1],
    ]);
    // A group with a smaller mean position but bigger gap moves up when sorting by gap.
    const groups = [
      { key: "near-last", pairs: 3, meanPosition: 0.9, last: 2, first: 0, meanGap: 0.02, meanMargin: -0.02 },
      { key: "far-behind", pairs: 3, meanPosition: 0.6, last: 0, first: 0, meanGap: 0.2, meanMargin: -0.2 },
    ];
    expect(sortGroups(groups, "position").map((g) => g.key)).toEqual(["near-last", "far-behind"]);
    expect(sortGroups(groups, "gap").map((g) => g.key)).toEqual(["far-behind", "near-last"]);
  });

  it("names task families", () => {
    expect(taskFamily("mortality/in_icu/first_24h")).toBe("mortality/in_icu");
    expect(taskFamily("abnormal_lab/cbc/anemia/first_24h")).toBe("abnormal_lab/cbc");
    expect(taskFamily("readmission/30d")).toBe("readmission");
  });
});

// Synthetic counts, as parsed from MEDS-DEV's `evaluation_subset` block.
const SUBSET = { selection: "balanced", seed: 0, nSamples: 40, nPositive: 20, ofNSamples: 421, ofNPositive: 40, valid: true };

describe("weaknesses with results on a subset of the held-out split", () => {
  const rows = [
    ...ROWS,
    // b's only D2 mortality result is on a subset.
    row("b", "D2", "mortality/in_icu/first_24h", 0.99, { subset: SUBSET }),
    // A newer subset result of a's does not replace its whole-split 0.9.
    row("a", "D2", "mortality/in_icu/first_24h", 0.1, { subset: SUBSET, timestamp: "2026-06-01T00:00:00Z" }),
  ];
  const d2 = (w: ReturnType<typeof modelWeaknesses>) => w?.pairs.find((p) => p.dataset === "D2" && p.task.startsWith("mortality"));

  it("rank a subset AUROC in the field, and keep an older whole-split result over a newer subset one", () => {
    expect(d2(modelWeaknesses(rows, W, M, "m"))).toMatchObject({ rank: 3, field: 3, best: { key: "b", value: 0.99 } });
    expect(weakEntries([row("g", "D1", "t", 0.9, { subset: SUBSET })], W, M).map((e) => e.key)).toEqual(["g"]);
  });

  it("leave a subset's other metrics out of the field", () => {
    const AP = "average_precision_score";
    const ap = rows.map((r) => ({ ...r, metrics: { [W]: { [AP]: r.metrics[W][M] } } }));
    expect(d2(modelWeaknesses(ap, W, AP, "m"))).toMatchObject({ rank: 2, field: 2, best: { key: "a", value: 0.9 } });
    expect(weakEntries([{ ...row("g", "D1", "t", null, { subset: SUBSET }), metrics: { [W]: { [AP]: 0.9 } } }], W, AP)).toEqual([]);
  });
});

describe("taskHorizon", () => {
  it("reads the horizon from task names", () => {
    const h = (t: string) => {
      const x = taskHorizon(t);
      return x.days ?? x.bin;
    };
    expect(h("disease_progression/stroke_mortality_1095d")).toBe(1095);
    expect(h("disease_progression/heart_failure_to_acute_kidney_failure_1y")).toBe(365);
    expect(h("new_diagnosis/after_discharge_30d_blackout/lung_cancer_2190d")).toBe(2190);
    expect(h("new_diagnosis/after_discharge/steatotic_liver_disease_1y_with_2y_history")).toBe(365);
    expect(h("mortality/fixed_horizon/28d_after_first_24h_of_icu")).toBe(28);
    expect(h("readmission/hospital/30d_after_chronic_kidney_disease_stay")).toBe(30);
    expect(h("icu_transfer/next_24h/first_24h")).toBe(1);
    expect(h("abnormal_lab/vital/hypotension/within_24h_after_first_surgery")).toBe(1);
    expect(h("length_of_stay/hospital/shorter_than_7d_after_24h")).toBe(7);
    expect(h("mortality/decompensation/icu_hourly_24h")).toBe(1);
    expect(h("mortality/in_icu/first_24h_gap_4h")).toBe("until discharge");
    expect(h("mortality/in_hospital/first_48h")).toBe("until discharge");
    expect(h("abnormal_lab/cbc/anemia/until_discharge_after_24h")).toBe("until discharge");
    expect(h("readmission/icu/same_hospital_stay")).toBe("until discharge");
    expect(h("abnormal_lab/blood_chemistry/hyperkalemia/next_result_severe")).toBe("next lab result");
    expect(h("abnormal_lab/cbc/anemia/first_24h")).toBe("other");
    expect(h("new_diagnosis/sliding_monthly/end_stage_renal_disease")).toBe("other");
    expect(taskHorizon("readmission/hospital/30d").bin).toBe("8–32 days");
    expect(HORIZON_ORDER.indexOf(taskHorizon("x/y_1095d").bin)).toBeLessThan(HORIZON_ORDER.indexOf("until discharge"));
  });
});

describe("strengths", () => {
  it("orders best first, by position or by lead over the best other model", () => {
    const w = modelWeaknesses(ROWS, W, M, "m")!;
    const best = w.pairs.find((p) => p.dataset === "D1" && p.task.startsWith("abnormal"))!;
    expect(best.margin).toBeCloseTo(0.1); // 0.9 vs a's 0.8
    expect(w.pairs.find((p) => p.dataset === "D2" && p.task.startsWith("mortality"))!.margin).toBeCloseTo(-0.4);
    expect(sortPairs(w.pairs, "position", "strong")[0]).toBe(best);
    expect(sortPairs(w.pairs, "gap", "strong").map((p) => +p.margin.toFixed(2))).toEqual([0.1, -0.05, -0.2, -0.4]);
    expect(sortGroups(w.byFamily, "position", "strong")[0].key).toBe("abnormal_lab/cbc");
    expect(w.byFamily.find((g) => g.key === "abnormal_lab/cbc")!.first).toBe(1);
  });

  it("summarises by horizon, shortest first", () => {
    const w = modelWeaknesses(ROWS, W, M, "m")!;
    expect(w.byHorizon.map((g) => [g.key, g.pairs])).toEqual([
      ["until discharge", 2],
      ["other", 2],
    ]);
  });
});
