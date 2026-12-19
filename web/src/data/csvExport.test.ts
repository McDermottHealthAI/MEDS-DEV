import { describe, expect, it } from "vitest";
import { csvCell, csvFileName, resultsCsv } from "./csvExport";
import type { ResultRow } from "./types";

const W = "subjects_equally_weighted";

const row = (p: Partial<ResultRow> & { draws?: number[] } = {}): ResultRow => {
  const { draws, ...rest } = p;
  return {
    id: "x",
    source: "accepted",
    sourceRef: "ref",
    dataset: "D",
    task: "t",
    model: "m",
    timestamp: "2026-01-01T00:00:00Z",
    version: "1",
    metrics: { [W]: { roc_auc_score: 0.8, average_precision_score: 0.3, brier: 0.1 } },
    askMeds: false,
    isDemo: false,
    unregistered: [],
    problems: [],
    raw: draws ? { bootstrap: { [W]: { roc_auc_score: draws } } } : {},
    ...rest,
  };
};

/** CSV text to rows of fields (enough for these tests: no line breaks inside fields). */
const table = (csv: string) => csv.trimEnd().split("\r\n").map((l) => l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/));

describe("csvCell", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell("plain")).toBe("plain");
  });
  it("defuses spreadsheet formulas in text, not in numbers", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1+2")).toBe("'-1+2");
    expect(csvCell(-0.5)).toBe("-0.5");
  });
  it("writes empty for missing and non-finite values", () => {
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(null)).toBe("");
    expect(csvCell(Number.NaN)).toBe("");
    expect(csvCell(false)).toBe("false");
  });
});

describe("resultsCsv", () => {
  it("puts AUROC, then AUPRC, then the rest; the chosen metric first", () => {
    const [header] = table(resultsCsv([row()]));
    const metrics = header.filter((h) => h.startsWith(W));
    expect(metrics).toEqual([`${W}.roc_auc_score`, `${W}.average_precision_score`, `${W}.brier`]);
    const [h2] = table(resultsCsv([row()], { metricFirst: "brier" }));
    expect(h2.filter((h) => h.startsWith(W))[0]).toBe(`${W}.brier`);
  });

  it("adds a 95% bootstrap interval only for metrics some row has draws for", () => {
    const draws = Array.from({ length: 101 }, (_, i) => 0.7 + i / 1000);
    const [header, a, b] = table(resultsCsv([row({ model: "a", draws }), row({ model: "b" })]));
    const lo = header.indexOf(`${W}.roc_auc_score.ci_low`);
    expect(lo).toBeGreaterThan(0);
    expect(header).not.toContain(`${W}.brier.ci_low`);
    expect(Number(a[lo])).toBeCloseTo(0.7025, 6);
    expect(Number(a[lo + 1])).toBeCloseTo(0.7975, 6);
    expect(b[lo]).toBe("");
  });

  it("sorts rows, uses display names, and keeps only the weightings asked for", () => {
    const rows = [
      row({ dataset: "B", model: "z" }),
      row({ dataset: "A", model: "y", metrics: { [W]: { roc_auc_score: 0.6 }, other: { roc_auc_score: 0.5 } } }),
    ];
    const [header, first, second] = table(resultsCsv(rows, { weightings: [W], modelLabel: (k) => `Model ${k}` }));
    expect(header.some((h) => h.startsWith("other."))).toBe(false);
    expect(first.slice(0, 4)).toEqual(["A", "t", "y", "Model y"]);
    expect(second[0]).toBe("B");
  });

  it("keeps status, issue and compute fields", () => {
    const csv = resultsCsv([
      row({ issue: 12, issueUrl: "https://gh/12", status: { failed: true }, compute: { run: { wallSeconds: 60 } }, problems: ["a, b"] }),
    ]);
    const [header, r] = table(csv);
    const get = (h: string) => r[header.indexOf(h)];
    expect(get("issue")).toBe("12");
    expect(get("failed")).toBe("true");
    expect(get("wall_seconds")).toBe("60");
    expect(get("problems")).toBe('"a, b"');
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});

describe("csvFileName", () => {
  it("slugs the parts", () => {
    expect(csvFileName("meds-dev", "results", "MIMIC-IV", undefined)).toBe("meds-dev_results_mimic-iv.csv");
    expect(csvFileName()).toBe("results.csv");
  });
});
