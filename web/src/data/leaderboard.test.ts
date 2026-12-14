import { describe, expect, it } from "vitest";
import {
  buildMatrix,
  CHANCE_AUROC,
  comparableValue,
  countsInComparisons,
  DATASET_ROWS,
  headToHead,
  isAuroc,
  matrixHasNoMetrics,
  matrixHasSubset,
  noMetricsReason,
  rankModels,
  unitBreakdown,
  withBaseRanks,
} from "./leaderboard";
import { toRow } from "./normalize";

const ctx = { id: "t:1", source: "accepted" as const, sourceRef: "test" };
const rowIn = (dataset: string, model: string, task: string, auc: number | null, timestamp = "2025-10-17T17:49:30+00:00") =>
  toRow(
    {
      dataset,
      task,
      model,
      timestamp,
      version: "0.0.12",
      result: { w: { roc_auc_score: auc, calibration_error: auc } },
    },
    { ...ctx, id: `accepted:${dataset}:${model}:${task}:${timestamp}` },
  );

const values = (o: Record<string, Record<string, number>>) =>
  new Map(Object.entries(o).map(([k, us]) => [k, new Map(Object.entries(us))]));

describe("headToHead", () => {
  it("counts per-pair majorities over shared units (Copeland), not means", () => {
    // a wins 2 of 3 units against b by a hair and loses one by a lot: a's mean is lower, but a wins the pair.
    const h = headToHead(values({ a: { u1: 0.81, u2: 0.81, u3: 0.5 }, b: { u1: 0.8, u2: 0.8, u3: 0.9 } }), true);
    expect(h.get("a")).toMatchObject({ wins: 1, losses: 0, ties: 0, opponents: 1, unitWins: 2, unitLosses: 1, unitTies: 0, rank: 1 });
    expect(h.get("a")?.winRate).toBeCloseTo(2 / 3, 12);
    expect(h.get("b")).toMatchObject({ wins: 0, losses: 1, rank: 2 });
    expect(h.get("a")?.vs.get("b")).toEqual({ won: 2, lost: 1, tied: 0 });
  });

  it("only compares units both models have; a model with no shared unit is ranked last", () => {
    const h = headToHead(values({ a: { u1: 0.7 }, b: { u1: 0.6, u2: 0.99 }, c: { u3: 0.99 } }), true);
    expect(h.get("a")).toMatchObject({ wins: 1, opponents: 1, rank: 1 });
    expect(h.get("b")).toMatchObject({ losses: 1, unitWins: 0, unitLosses: 1, rank: 2 });
    expect(h.get("c")).toMatchObject({ opponents: 0, rank: 3 });
    expect(h.get("c")?.winRate).toBeUndefined();
  });

  it("breaks equal Copeland scores by the mean per-unit win rate, and ranks lower-is-better metrics ascending", () => {
    // A cycle over five units (lower is better): a beats b 4-1, b beats c 3-2, c beats a 3-2.
    const h = headToHead(
      values({
        a: { u1: 0.1, u2: 0.1, u3: 0.2, u4: 0.2, u5: 0.3 },
        b: { u1: 0.2, u2: 0.2, u3: 0.3, u4: 0.3, u5: 0.1 },
        c: { u1: 0.3, u2: 0.3, u3: 0.1, u4: 0.1, u5: 0.2 },
      }),
      false,
    );
    expect([...h].map(([k, x]) => [k, x.wins, x.losses])).toEqual([
      ["a", 1, 1],
      ["b", 1, 1],
      ["c", 1, 1],
    ]);
    // Win rates: a (4/5 + 2/5) / 2 = 0.6; b (1/5 + 3/5) / 2 = 0.4; c (2/5 + 3/5) / 2 = 0.5.
    expect(h.get("a")?.winRate).toBeCloseTo(0.6, 12);
    expect([h.get("a")?.rank, h.get("c")?.rank, h.get("b")?.rank]).toEqual([1, 2, 3]);
  });

  it("counts a tied unit as half a win and a tied pair as neither", () => {
    const h = headToHead(values({ a: { u1: 0.8, u2: 0.7 }, b: { u1: 0.8, u2: 0.7 } }), true);
    expect(h.get("a")).toMatchObject({ wins: 0, losses: 0, ties: 1, unitTies: 2, winRate: 0.5, rank: 1 });
    expect(h.get("b")?.rank).toBe(1);
  });
});

describe("buildMatrix with several units per cell", () => {
  it("does not star the highest mean when that model loses its head-to-heads", () => {
    // `easy` has the highest mean (only the easy dataset E), but on E it loses to `steady`.
    const m = buildMatrix(
      [
        rowIn("E", "easy", "t", 0.95),
        rowIn("E", "steady", "t", 0.97),
        rowIn("H1", "steady", "t", 0.7),
        rowIn("H2", "steady", "t", 0.72),
        rowIn("H1", "other", "t", 0.69),
        rowIn("H2", "other", "t", 0.71),
      ],
      "w",
      "roc_auc_score",
      { rows: "task", over: "dataset" },
    );
    const cell = (k: string) => m.entries.find((e) => e.key === k)?.cells.get("t");
    expect(cell("easy")?.value).toBeGreaterThan(cell("steady")?.value as number);
    expect(cell("steady")?.best).toBe(true);
    expect(cell("steady")?.rank).toBe(1);
    expect(cell("steady")?.h2h).toMatchObject({ wins: 2, losses: 0, opponents: 2, unitWins: 3, unitLosses: 0 });
    expect(cell("easy")?.best).toBe(false);
    expect(cell("easy")?.h2h).toMatchObject({ wins: 0, losses: 1 });
    expect(cell("other")?.best).toBe(false);
    expect(m.entries[0].key).toBe("steady");
  });

  it("keeps ranking single-unit rows by value", () => {
    const m = buildMatrix([rowIn("A", "a", "t", 0.7), rowIn("A", "b", "t", 0.8)], "w", "roc_auc_score", { rows: "task", over: "dataset" });
    const cell = (k: string) => m.entries.find((e) => e.key === k)?.cells.get("t");
    expect(cell("b")).toMatchObject({ rank: 1, best: true });
    expect(cell("b")?.h2h).toBeUndefined();
    expect(cell("a")).toMatchObject({ rank: 2, best: false });
  });

  it("gives no star when the models in a row share no unit", () => {
    const m = buildMatrix([rowIn("A", "a", "t", 0.7), rowIn("B", "b", "t", 0.8)], "w", "roc_auc_score", { rows: "task", over: "dataset" });
    expect(m.entries.map((e) => e.cells.get("t")?.best)).toEqual([false, false]);
  });
});

describe("unitBreakdown", () => {
  it("lists a row's units with each model's value and the best per unit", () => {
    const m = buildMatrix(
      [rowIn("A", "a", "t", 0.7), rowIn("B", "a", "t", 0.9), rowIn("A", "b", "t", 0.8), rowIn("C", "b", "t", null)],
      "w",
      "roc_auc_score",
      { rows: "task", over: "dataset" },
    );
    const units = unitBreakdown(m, "t", true);
    expect(units.map((u) => u.unit)).toEqual(["A", "B", "C"]);
    expect(units[0].parts.get("a")?.value).toBe(0.7);
    expect([...units[0].best]).toEqual(["b"]);
    expect([...units[1].best]).toEqual(["a"]);
    expect(units[2].best.size).toBe(0);
    expect(units[2].parts.has("a")).toBe(false);
  });
});

describe("rankModels", () => {
  it("ranks models over every (dataset, task) unit by head-to-head, with coverage and mean", () => {
    const rows = [
      rowIn("E", "easy", "t1", 0.99),
      rowIn("E", "steady", "t1", 0.995),
      rowIn("H", "steady", "t1", 0.7),
      rowIn("H", "steady", "t2", 0.6),
      rowIn("H", "other", "t1", 0.65),
      rowIn("H", "other", "t2", 0.62),
      rowIn("E", "other", "t1", 0.5, "2025-01-01T00:00:00Z"),
      rowIn("E", "other", "t1", 0.98, "2025-12-01T00:00:00Z"),
      rowIn("H", "nan", "t1", null),
    ];
    const r = rankModels(rows, "w", "roc_auc_score");
    // steady beats easy 1-0 and other 2-1; easy beats other 1-0 (on E/t1, the only unit they share).
    expect(r.map((m) => [m.key, m.rank])).toEqual([
      ["steady", 1],
      ["easy", 2],
      ["other", 3],
      ["nan", undefined],
    ]);
    const steady = r[0];
    expect(steady).toMatchObject({ units: 3, datasets: 2, tasks: 2, best: true });
    expect(steady.h2h).toMatchObject({ wins: 2, losses: 0, unitWins: 3, unitLosses: 1 });
    expect(steady.stats?.mean).toBeCloseTo((0.995 + 0.7 + 0.6) / 3, 12);
    // other's newest E/t1 result (0.98) counts, not the older 0.5.
    const other = r.find((m) => m.key === "other");
    expect(other?.h2h?.vs.get("easy")).toEqual({ won: 0, lost: 1, tied: 0 });
    expect(other?.stats?.n).toBe(3);
    expect(r[3]).toMatchObject({ units: 0, best: false });
    expect(r[3].h2h).toBeUndefined();
  });
});

describe("rankModels over a set of tasks", () => {
  const rows = [
    rowIn("E", "easy", "t1", 0.99),
    rowIn("E", "steady", "t1", 0.995),
    rowIn("H", "steady", "t1", 0.7),
    rowIn("H", "steady", "t2", 0.6),
    rowIn("H", "other", "t1", 0.65),
    rowIn("H", "other", "t2", 0.62),
    rowIn("F", "other", "t2", 0.7),
    rowIn("F", "steady", "t2", 0.66),
    // On t1, steady beats other on E, H and F, and easy beats other on E.
    rowIn("E", "other", "t1", 0.9),
    rowIn("F", "steady", "t1", 0.8),
    rowIn("F", "other", "t1", 0.7),
  ];
  it("ranks only on the chosen tasks, across every dataset that has them", () => {
    const r = rankModels(rows, "w", "roc_auc_score", new Set(["t2"]));
    // On t2, other beats steady on H and F; easy has no t2 result.
    expect(r.map((m) => [m.key, m.rank])).toEqual([
      ["other", 1],
      ["steady", 2],
    ]);
    expect(r[0]).toMatchObject({ units: 2, datasets: 2, tasks: 1, best: true });
    expect(r[0].h2h?.winRate).toBe(1);
  });
  it("marks each model's rank over all tasks, so the change can be shown", () => {
    const all = rankModels(rows, "w", "roc_auc_score");
    const sub = withBaseRanks(rankModels(rows, "w", "roc_auc_score", new Set(["t2"])), all);
    expect(all.map((m) => [m.key, m.rank])).toEqual([
      ["steady", 1],
      ["easy", 2],
      ["other", 3],
    ]);
    expect(sub.map((m) => [m.key, m.rank, m.baseRank])).toEqual([
      ["other", 1, 3],
      ["steady", 2, 1],
    ]);
  });
});

describe("newest result on equal timestamps", () => {
  // A resubmission of the same run (to add compute) keeps its timestamp: the later issue must win,
  // even though Object.entries lists the integer-like key "600" before "547/0".
  const sub = (key: string, auc: number) => {
    const [issue, k] = key.split("/");
    return toRow(
      { dataset: "D", task: "t", model: "m", timestamp: "2025-10-17T17:49:30+00:00", version: "0.0.12", result: { w: { roc_auc_score: auc } } },
      { id: `accepted:${key}`, source: "accepted", sourceRef: "test", issue: Number(issue), batchEntry: k === undefined ? undefined : Number(k) },
    );
  };
  const rows = [sub("600", 0.8), sub("547/0", 0.6)];

  it("buildMatrix shows the later submission", () => {
    for (const rs of [rows, [...rows].reverse()]) {
      const cell = buildMatrix(rs, "w", "roc_auc_score").entries[0].cells.get("t");
      expect(cell?.value).toBe(0.8);
      expect(cell?.all.map((r) => r.id)).toEqual(["accepted:600", "accepted:547/0"]);
    }
  });

  it("rankModels counts the later submission", () => {
    expect(rankModels(rows, "w", "roc_auc_score")[0].stats?.mean).toBe(0.8);
    expect(rankModels([...rows].reverse(), "w", "roc_auc_score")[0].stats?.mean).toBe(0.8);
  });
});

describe("results on a subset of the held-out split", () => {
  // Synthetic counts, in the shape of MEDS-DEV's `evaluation_subset` block. Each row's AUROC and calibration
  // error hold the same number: AUROC counts on a subset (it does not depend on prevalence), calibration does not.
  const SUBSET = { selection: "balanced", seed: 0, n_samples: 40, n_positive: 20, of_n_samples: 421, of_n_positive: 40 };
  const subIn = (dataset: string, model: string, task: string, auc: number, timestamp = "2025-12-01T00:00:00Z", block: object = SUBSET) => {
    const r = rowIn(dataset, model, task, auc, timestamp);
    return toRow({ ...(r.raw as object), evaluation_subset: block }, { ...ctx, id: `${r.id}:subset` });
  };
  const AUC = "roc_auc_score";
  const CAL = "calibration_error";

  it("count for AUROC only, and only from a valid block", () => {
    expect(isAuroc("roc_auc_score")).toBe(true);
    expect(isAuroc("average_precision_score")).toBe(false);
    const sub = subIn("D", "g", "t1", 0.9);
    expect(comparableValue(sub, "w", AUC)).toBe(0.9);
    expect(comparableValue(sub, "w", CAL)).toBeUndefined();
    expect(countsInComparisons(sub, AUC)).toBe(true);
    expect(countsInComparisons(subIn("D", "g", "t1", 0.9, undefined, { n_samples: 40 }), AUC)).toBe(false);
    expect(comparableValue(rowIn("D", "g", "t1", 0.9), "w", CAL)).toBe(0.9);
  });

  it("buildMatrix: a newer subset result does not replace an older whole-split one", () => {
    const rows = [rowIn("D", "a", "t1", 0.7, "2025-01-01T00:00:00Z"), subIn("D", "a", "t1", 0.95)];
    for (const metric of [AUC, CAL]) {
      const cell = buildMatrix(rows, "w", metric).entries[0].cells.get("t1");
      expect(cell?.value).toBe(0.7);
      expect(cell?.parts[0].subsetValue).toBeUndefined();
      expect(cell?.all.map((r) => Boolean(r.subset))).toEqual([false, true]);
    }
  });

  const only = [rowIn("D", "a", "t1", 0.7), rowIn("D", "b", "t1", 0.6), subIn("D", "g", "t1", 0.99), rowIn("D", "g", "t2", 0.5)];

  it("buildMatrix: ranks and colours a subset AUROC where it is the only result", () => {
    const m = buildMatrix(only, "w", AUC);
    const g = m.entries.find((e) => e.key === "g");
    const cell = g?.cells.get("t1");
    expect(cell).toMatchObject({ value: 0.99, rank: 1, best: true });
    expect(cell?.valueScaled).toBe(1);
    expect(cell?.parts[0].subsetValue).toBeUndefined();
    expect(cell?.row.subset?.nSamples).toBe(40);
    expect(m.entries.find((e) => e.key === "a")?.cells.get("t1")).toMatchObject({ rank: 2, best: false });
    expect(g?.tasksCovered).toBe(2);
    expect(g?.meanValue).toBeCloseTo((0.99 + 0.5) / 2, 12);
    expect(m.range).toEqual([0.5, 0.99]);
    expect(matrixHasSubset(m)).toBe(true);
  });

  it("buildMatrix: shows another metric's subset value where it is the only result, without ranking, colouring or averaging it", () => {
    const m = buildMatrix(only, "w", CAL);
    const g = m.entries.find((e) => e.key === "g");
    const cell = g?.cells.get("t1");
    expect(cell?.value).toBeNull();
    expect(cell?.rank).toBeUndefined();
    expect(cell?.valueScaled).toBeUndefined();
    expect(cell?.parts[0]).toMatchObject({ value: null, subsetValue: 0.99 });
    // The whole-split models keep their ranks (lower is better); g's only counted value is its t2 result.
    expect(m.entries.find((e) => e.key === "b")?.cells.get("t1")).toMatchObject({ rank: 1, best: true });
    expect(g).toMatchObject({ tasksCovered: 1, meanValue: 0.5 });
    expect(m.range).toEqual([0.5, 0.7]);
    // The table shows a subset value, so it gets the asterisk's legend; without g's subset result it does not.
    expect(matrixHasSubset(m)).toBe(true);
    expect(matrixHasSubset(buildMatrix(only.filter((r) => !r.subset), "w", CAL))).toBe(false);
  });

  it("buildMatrix: averages a subset AUROC unit into a cell's mean and head-to-heads, but no other metric's", () => {
    const rows = [rowIn("D1", "a", "t", 0.6), rowIn("D2", "a", "t", 0.7), rowIn("D1", "g", "t", 0.8), subIn("D2", "g", "t", 0.2)];
    const auc = buildMatrix(rows, "w", AUC).entries.find((e) => e.key === "g")?.cells.get("t");
    expect(auc?.value).toBeCloseTo(0.5, 12);
    expect(auc?.h2h).toMatchObject({ unitWins: 1, unitLosses: 1 });
    const cal = buildMatrix(rows, "w", CAL);
    const cell = cal.entries.find((e) => e.key === "g")?.cells.get("t");
    expect(cell?.value).toBe(0.8);
    expect(cell?.stats?.n).toBe(1);
    expect(cell?.h2h).toMatchObject({ unitWins: 0, unitLosses: 1 });
    expect(cell?.parts.map((p) => p.subsetValue)).toEqual([undefined, 0.2]);
    const line = unitBreakdown(cal, "t", false).find((l) => l.unit === "D2");
    expect([...(line?.best ?? [])]).toEqual(["a"]);
    expect(buildMatrix(rows, "w", CAL, DATASET_ROWS).entries.find((e) => e.key === "g")?.cells.get("D2")?.value).toBeNull();
    expect(buildMatrix(rows, "w", AUC, DATASET_ROWS).entries.find((e) => e.key === "g")?.cells.get("D2")?.value).toBe(0.2);
  });

  it("rankModels: counts a subset AUROC but no other subset metric, and keeps an older whole-split result over a newer subset one", () => {
    const rows = [rowIn("D", "a", "t1", 0.7, "2025-01-01T00:00:00Z"), subIn("D", "a", "t1", 0.1), rowIn("D", "b", "t1", 0.6), subIn("D", "g", "t1", 0.99)];
    const auc = rankModels(rows, "w", AUC);
    expect(auc.map((m) => [m.key, m.rank, m.units])).toEqual([
      ["g", 1, 1],
      ["a", 2, 1],
      ["b", 3, 1],
    ]);
    expect(auc[1].stats?.mean).toBe(0.7);
    const cal = rankModels(rows, "w", CAL);
    expect(cal.map((m) => [m.key, m.rank, m.units])).toEqual([
      ["b", 1, 1],
      ["a", 2, 1],
      ["g", undefined, 0],
    ]);
  });
});

describe("runs without metrics (status unsupported or failed)", () => {
  // MEDS-DEV's `status` block: such a result has no metrics (`result` is `{}`).
  const statusIn = (dataset: string, model: string, task: string, status: object, timestamp = "2025-10-17T17:49:30+00:00") =>
    toRow(
      { dataset, task, model, timestamp, version: "0.0.12", result: {}, status },
      { ...ctx, id: `accepted:${dataset}:${model}:${task}:${timestamp}:status` },
    );
  const AUC = "roc_auc_score";
  const CAL = "calibration_error";
  const unsupported = (d: string, m: string, t: string) => statusIn(d, m, t, { unsupported: true });
  const failed = (d: string, m: string, t: string) => statusIn(d, m, t, { failed: true });

  it("reads the reason from the status block", () => {
    expect(noMetricsReason(unsupported("D", "a", "t"))).toBe("unsupported");
    expect(noMetricsReason(failed("D", "a", "t"))).toBe("failed");
    expect(noMetricsReason(statusIn("D", "a", "t", { converged: false }))).toBeUndefined();
    expect(noMetricsReason(rowIn("D", "a", "t", 0.7))).toBeUndefined();
  });

  it("counts at chance level for AUROC, and not at all for a metric without a fixed chance level", () => {
    expect(CHANCE_AUROC).toBe(0.5);
    expect(comparableValue(unsupported("D", "a", "t"), "w", AUC)).toBe(0.5);
    expect(comparableValue(failed("D", "a", "t"), "w", AUC)).toBe(0.5);
    expect(comparableValue(unsupported("D", "a", "t"), "w", CAL)).toBeUndefined();
    // Under any weighting: the run has no metrics under any.
    expect(comparableValue(unsupported("D", "a", "t"), "other", AUC)).toBe(0.5);
  });

  it("buildMatrix: ranks an unsupported run at chance level instead of leaving the row out", () => {
    const rows = [rowIn("D", "a", "t1", 0.8), unsupported("D", "b", "t1"), rowIn("D", "a", "t2", 0.6), rowIn("D", "b", "t2", 0.7)];
    const m = buildMatrix(rows, "w", AUC);
    const b = m.entries.find((e) => e.key === "b");
    expect(b?.cells.get("t1")).toMatchObject({ value: 0.5, rank: 2 });
    expect(b?.cells.get("t1")?.parts[0]).toMatchObject({ value: 0.5, noMetrics: "unsupported" });
    expect(b).toMatchObject({ tasksCovered: 2, meanRank: 1.5 });
    expect(b?.meanValue).toBeCloseTo((0.5 + 0.7) / 2, 12);
    // t1 is b's last place, as for a missing result, but now with a value: its mean includes chance level.
    expect(m.entries.map((e) => e.key)).toEqual(["a", "b"]);
    expect(matrixHasNoMetrics(m)).toBe(true);
  });

  it("buildMatrix: below chance loses to an unsupported run", () => {
    const m = buildMatrix([rowIn("D", "a", "t1", 0.45), failed("D", "b", "t1")], "w", AUC);
    expect(m.entries.find((e) => e.key === "b")?.cells.get("t1")).toMatchObject({ rank: 1, best: true });
  });

  it("buildMatrix: shows the run, unranked, for a metric without a fixed chance level", () => {
    const m = buildMatrix([rowIn("D", "a", "t1", 0.1), unsupported("D", "b", "t1")], "w", CAL);
    const cell = m.entries.find((e) => e.key === "b")?.cells.get("t1");
    expect(cell?.value).toBeNull();
    expect(cell?.rank).toBeUndefined();
    expect(cell?.parts[0]).toMatchObject({ value: null, noMetrics: "unsupported" });
    expect(matrixHasNoMetrics(m)).toBe(true);
    expect(matrixHasNoMetrics(buildMatrix([rowIn("D", "a", "t1", 0.1)], "w", CAL))).toBe(false);
  });

  it("rankModels: an unsupported unit counts at chance level in head-to-heads", () => {
    // b beats a on t2 but cannot do t1 and t3: at chance level there, b loses the pair (1 unit of 3).
    const rows = [
      rowIn("D", "a", "t1", 0.8),
      rowIn("D", "a", "t2", 0.6),
      rowIn("D", "a", "t3", 0.7),
      unsupported("D", "b", "t1"),
      rowIn("D", "b", "t2", 0.9),
      unsupported("D", "b", "t3"),
    ];
    const r = rankModels(rows, "w", AUC);
    expect(r.map((m) => [m.key, m.rank, m.units])).toEqual([
      ["a", 1, 3],
      ["b", 2, 3],
    ]);
    // Leaving them out (the old behaviour) would have made b win its only shared unit.
    expect(rankModels(rows, "w", CAL).map((m) => [m.key, m.units])).toEqual([
      ["a", 3],
      ["b", 1],
    ]);
  });
});
