import { describe, expect, it } from "vitest";
import { compareRecency, comparePrecedence, isNewer, newest, newestFirst } from "./recency";
import { rowsFromAllResults } from "./sources";
import { toRow } from "./normalize";
import type { DataConfig } from "./config";

const T = "2025-10-17T17:49:30+00:00";
const blob = (timestamp: string, note: string) => ({
  dataset: "D",
  task: "t",
  model: "m",
  timestamp,
  version: note,
  result: { w: { roc_auc_score: 0.7 } },
});
const cfg = { repo: "o/r", resultsUrl: "https://example.test/all_results.json" } as DataConfig;

describe("recency", () => {
  it("prefers the newer timestamp, whatever the issue number", () => {
    const rows = rowsFromAllResults({ "600": blob("2025-01-01T00:00:00+00:00", "old"), "547/0": blob(T, "new") }, cfg);
    expect(newest(rows)?.version).toBe("new");
    expect(newestFirst(rows).map((r) => r.version)).toEqual(["new", "old"]);
  });

  it("breaks timestamp ties by the later submission: a single result \"600\" beats a batch entry \"547/0\"", () => {
    // Object.entries puts the integer-like key "600" before "547/0", so iteration order would pick the wrong one.
    const rows = rowsFromAllResults({ "547/0": blob(T, "original"), "600": blob(T, "resubmitted") }, cfg);
    expect(rows.map((r) => r.version)).toEqual(["resubmitted", "original"]);
    expect(newest(rows)?.version).toBe("resubmitted");
    expect(newest([...rows].reverse())?.version).toBe("resubmitted");
  });

  it("then by the higher batch entry within one issue", () => {
    const rows = rowsFromAllResults({ "547/1": blob(T, "k1"), "547/0": blob(T, "k0"), "547/2": blob(T, "k2") }, cfg);
    expect(newestFirst(rows).map((r) => r.version)).toEqual(["k2", "k1", "k0"]);
  });

  it("gives full ties (local files, no issue) to the later row", () => {
    const a = toRow(blob(T, "a"), { id: "local:a", source: "local", sourceRef: "a" });
    const b = toRow(blob(T, "b"), { id: "local:b", source: "local", sourceRef: "b" });
    expect(compareRecency(a, b)).toBe(0);
    expect(newest([a, b])?.version).toBe("b");
    expect(newestFirst([a, b]).map((r) => r.version)).toEqual(["b", "a"]);
    expect(isNewer(b, a)).toBe(true);
  });

  it("ranks an unreadable timestamp as oldest", () => {
    const bad = toRow(blob("not a date", "bad"), { id: "local:x", source: "local", sourceRef: "x" });
    const good = toRow(blob(T, "good"), { id: "local:y", source: "local", sourceRef: "y" });
    expect(newest([good, bad])?.version).toBe("good");
    expect(newest([])).toBeUndefined();
  });
});

describe("recency with results on a subset of the held-out split", () => {
  const SUBSET = { selection: "balanced", seed: 0, n_samples: 40, n_positive: 20, of_n_samples: 421, of_n_positive: 40 };
  const whole = toRow(blob("2025-01-01T00:00:00+00:00", "whole"), { id: "accepted:1", source: "accepted", sourceRef: "1", issue: 1 });
  const sub = toRow({ ...blob(T, "subset"), evaluation_subset: SUBSET }, { id: "accepted:2", source: "accepted", sourceRef: "2", issue: 2 });
  const newerSub = toRow({ ...blob("2025-12-01T00:00:00+00:00", "newer subset"), evaluation_subset: SUBSET }, { id: "accepted:3", source: "accepted", sourceRef: "3", issue: 3 });

  it("never lets a newer subset result replace an older whole-split one", () => {
    expect(compareRecency(sub, whole)).toBeGreaterThan(0);
    expect(comparePrecedence(sub, whole)).toBeLessThan(0);
    expect(isNewer(sub, whole)).toBe(false);
    expect(isNewer(whole, sub)).toBe(true);
    expect(newest([whole, sub])?.version).toBe("whole");
    expect(newest([sub, whole])?.version).toBe("whole");
    expect(newestFirst([sub, newerSub, whole]).map((r) => r.version)).toEqual(["whole", "newer subset", "subset"]);
  });

  it("shows a subset result when there is nothing else, the newest of them", () => {
    expect(newest([sub])?.version).toBe("subset");
    expect(newest([newerSub, sub])?.version).toBe("newer subset");
  });

  it("treats a malformed block as a subset too", () => {
    const bad = toRow({ ...blob("2026-01-01T00:00:00+00:00", "bad subset"), evaluation_subset: { n_samples: 40 } }, { id: "local:b", source: "local", sourceRef: "b" });
    expect(bad.subset?.valid).toBe(false);
    expect(newest([whole, bad])?.version).toBe("whole");
  });
});
