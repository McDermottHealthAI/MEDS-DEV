import { describe, expect, it } from "vitest";
import { toRow } from "./normalize";
import { SUBSET_LEGEND, formatValue, hasSubsetValue, subsetMarkTitle } from "./subsetMark";

// Synthetic counts, as parsed from MEDS-DEV's `evaluation_subset` block.
const SUBSET = { selection: "balanced", seed: 0, nSamples: 40, nPositive: 20, ofNSamples: 421, ofNPositive: 40, valid: true };
const ctx = { id: "local:x", source: "local" as const, sourceRef: "x" };
const blob = (extra: Record<string, unknown> = {}) => ({
  dataset: "D",
  task: "t",
  model: "m",
  timestamp: "2025-10-17T17:49:30+00:00",
  version: "0.0.12",
  result: { w: { roc_auc_score: 0.694 } },
  ...extra,
});
const RAW_SUBSET = { selection: "balanced", seed: 0, n_samples: 40, n_positive: 20, of_n_samples: 421, of_n_positive: 40 };

describe("formatValue", () => {
  it("marks a subset value with an asterisk, and only then", () => {
    expect(formatValue(0.6941, 3, SUBSET)).toBe("0.694*");
    expect(formatValue(0.6941, 3)).toBe("0.694");
    expect(formatValue(0.6941, 4, SUBSET)).toBe("0.6941*");
  });

  it("writes null as NaN (marked on a subset) and leaves an absent value unmarked", () => {
    expect(formatValue(null, 3)).toBe("NaN");
    expect(formatValue(null, 3, SUBSET)).toBe("NaN*");
    expect(formatValue(undefined, 3)).toBe("–");
    expect(formatValue(undefined, 3, SUBSET)).toBe("–");
  });
});

describe("subsetMarkTitle", () => {
  it("gives the counts, or says the block is malformed", () => {
    expect(subsetMarkTitle(SUBSET)).toBe(
      "Evaluated on a subset of the held-out split: 40 of 421 prediction times (20 positive). " +
        "Not comparable with whole-split results; left out of rankings and averages.",
    );
    expect(subsetMarkTitle({ valid: false })).toMatch(/malformed/);
    expect(SUBSET_LEGEND).toBe("* evaluated on a held-out subset");
  });
});

describe("hasSubsetValue (the legend)", () => {
  const whole = toRow(blob(), ctx);
  const sub = toRow(blob({ evaluation_subset: RAW_SUBSET }), ctx);
  it("is true only when a subset row has a value for the metric shown", () => {
    expect(hasSubsetValue([whole], "w", "roc_auc_score")).toBe(false);
    expect(hasSubsetValue([whole, sub], "w", "roc_auc_score")).toBe(true);
    expect(hasSubsetValue([whole, sub], "w", "average_precision_score")).toBe(false);
    expect(hasSubsetValue([], "w", "roc_auc_score")).toBe(false);
  });
});
