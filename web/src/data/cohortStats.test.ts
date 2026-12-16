import { describe, expect, it } from "vitest";
import eicu from "../fixtures/cohort_stats_eicu_demo.json";
import mimic from "../fixtures/cohort_stats_mimic_iv_demo.json";
import {
  allHostedCohorts,
  cohortCheckFor,
  cohortCountsFor,
  cohortFileUrl,
  compareCohortBlock,
  hostedCohorts,
  parseCohortBlock,
  parseCohortStats,
  safeVersion,
  yearsShifted,
  type CohortBlock,
} from "./cohortStats";

const SHA = eicu.task.config_sha256;

/** The block `meds-dev-pack-result` would write for the eICU demo cohort (MEDS-DEV's `compact_block`). */
const eicuBlock = () => ({
  dataset: { dataset_version: "2.0.1:0.4.0" },
  task: { config_sha256: SHA },
  counts: { ...eicu.counts },
  splits: { by_split: { held_out: { ...eicu.splits.by_split.held_out } as Record<string, number | boolean> } },
});

const block = (raw: unknown): CohortBlock => {
  const { block: b, problem } = parseCohortBlock(raw);
  if (!b) throw new Error(problem ?? "no block");
  return b;
};

describe("safeVersion and cohortFileUrl", () => {
  it("names the version folder as MEDS-DEV's hosted_stats_fp does", () => {
    expect(safeVersion("2.2:0.4.0")).toBe("2.2_0.4.0");
    expect(safeVersion("3.1 (beta)/x")).toBe("3.1__beta__x");
  });
  it("reads files from MEDS-DEV's main", () => {
    expect(cohortFileUrl("o/r", "cohort_stats/eICU/2.0.1_0.4.0/t.json")).toBe(
      "https://raw.githubusercontent.com/o/r/main/cohort_stats/eICU/2.0.1_0.4.0/t.json",
    );
  });
});

describe("parseCohortStats", () => {
  it("reads the eICU demo file: headline counts, splits in order, age bins in order, suppressed cells counted", () => {
    const s = parseCohortStats(eicu);
    expect(s.dataset).toBe("eICU");
    expect(s.datasetVersion).toBe("2.0.1:0.4.0");
    expect(s.counts).toMatchObject({ nSamples: 2205, nSubjects: 1920, nPositive: 160, prevalence: 0.0724 });
    expect(s.splits?.cells.map((c) => c.key)).toEqual(["train", "tuning", "held_out"]);
    expect(s.splits?.cells[2].cell).toEqual({ nSamples: 215, nSubjects: 185, outcomeSuppressed: true });
    expect(s.age?.cells.map((c) => c.key)).toEqual(["18-29", "30-39", "40-49", "50-59", "60-69", "70-79", "80-89"]);
    expect(s.age?.suppressed).toBe(2);
    expect(s.age?.quantiles.p50).toBeCloseTo(67.5, 1);
    expect(s.sex?.cells.map((c) => c.key)).toEqual(["male"]);
    expect(s.sex?.suppressed).toBe(2);
    expect(s.years?.cells.map((c) => c.key)).toEqual(["2014", "2015"]);
    expect(s.historyDays?.p50).toBeCloseTo(1.28, 2);
    expect(s.minCellSize).toBe(20);
  });
  it("reads the MIMIC-IV demo file, where nearly everything is suppressed", () => {
    const s = parseCohortStats(mimic);
    expect(s.counts).toEqual({ nSamples: 75, nSubjects: 55, outcomeSuppressed: true, nSubjectsWithPositive: undefined, subjectPrevalence: undefined });
    expect(s.splits).toEqual({ cells: [], suppressed: 3 });
    expect(s.age?.cells).toEqual([]);
    expect(s.years?.suppressed).toBe(45);
  });
  it("refuses a file that is not a cohort document", () => {
    expect(() => parseCohortStats({ kind: "dataset" })).toThrow(/not a cohort stats file/);
  });
});

describe("hostedCohorts", () => {
  const manifest = {
    "mortality/in_hospital/first_24h_of_icu": {
      name: "mortality/in_hospital/first_24h_of_icu",
      data: {
        type: "task",
        cohort_stats: [
          { dataset: "eICU", dataset_version: "2.0.1:0.4.0", path: "cohort_stats/eICU/2.0.1_0.4.0/x.json", counts: { n_samples: 2205 }, status: "fresh" },
          { dataset: "MIMIC-IV", path: "cohort_stats/MIMIC-IV/3.1/x.json", status: "weird" },
          { path: "no dataset" },
        ],
      },
    },
    "mortality/in_icu/first_24h": { name: "mortality/in_icu/first_24h", data: { type: "task" } },
  };
  it("reads the entries MEDS-DEV lists under data.cohort_stats, skipping malformed ones", () => {
    expect(hostedCohorts(manifest, "mortality/in_hospital/first_24h_of_icu")).toEqual([
      { dataset: "eICU", datasetVersion: "2.0.1:0.4.0", path: "cohort_stats/eICU/2.0.1_0.4.0/x.json", counts: { nSamples: 2205 }, status: "fresh" },
      { dataset: "MIMIC-IV", datasetVersion: "", path: "cohort_stats/MIMIC-IV/3.1/x.json", counts: {}, status: "unknown" },
    ]);
  });
  it("has none for a task without hosted files, an unknown task or no manifest (before MEDS-DEV publishes them)", () => {
    expect(hostedCohorts(manifest, "mortality/in_icu/first_24h")).toEqual([]);
    expect(hostedCohorts(manifest, "nope")).toEqual([]);
    expect(hostedCohorts(undefined, "nope")).toEqual([]);
  });
  it("lists every task that has some", () => {
    expect([...allHostedCohorts(manifest).keys()]).toEqual(["mortality/in_hospital/first_24h_of_icu"]);
  });});

describe("cohortCountsFor", () => {
  const entry = (dataset: string, version: string, status: string, n: number) => ({
    dataset,
    dataset_version: version,
    path: `cohort_stats/${dataset}/${version}/t.json`,
    counts: { n_samples: n * 10, n_positive: n, prevalence: 0.1 },
    status,
  });
  const hosted = allHostedCohorts({
    t: {
      data: {
        cohort_stats: [entry("D", "1", "stale", 5), entry("D", "2", "fresh", 7), entry("E", "1", "unknown", 3), { dataset: "S", path: "p", counts: { n_samples: 40, outcome_suppressed: true } }],
      },
    },
  });
  it("gives a dataset's counts for a task, a fresh file first", () => {
    expect(cohortCountsFor(hosted, "D", "t")).toEqual({ nSamples: 70, nPositive: 7, prevalence: 0.1 });
    expect(cohortCountsFor(hosted, "E", "t")?.nPositive).toBe(3);
    expect(cohortCountsFor(hosted, "S", "t")).toEqual({ nSamples: 40, outcomeSuppressed: true });
  });
  it("has none for a dataset or task without a hosted file", () => {
    expect(cohortCountsFor(hosted, "X", "t")).toBeUndefined();
    expect(cohortCountsFor(hosted, "D", "other")).toBeUndefined();
  });
});

describe("parseCohortBlock", () => {
  it("has nothing to say about a result without a block", () => {
    expect(parseCohortBlock(undefined)).toEqual({});
  });
  it("keeps the counts and the held-out cell by their stats-file paths", () => {
    const b = block(eicuBlock());
    expect(b.datasetVersion).toBe("2.0.1:0.4.0");
    expect(b.leaves["counts.n_subjects"]).toBe(1920);
    expect(b.leaves["splits.by_split.held_out.outcome_suppressed"]).toBe(true);
  });
  it("names what is wrong with a malformed block", () => {
    expect(parseCohortBlock([]).problem).toMatch(/must be an object/);
    expect(parseCohortBlock({ ...eicuBlock(), task: { config_sha256: "abc" } }).problem).toMatch(/sha256/);
    expect(parseCohortBlock({ ...eicuBlock(), dataset: {} }).problem).toMatch(/dataset_version/);
  });
});

describe("compareCohortBlock (the cohort policy, for the paths a block holds)", () => {
  it("passes the block of the hosted cohort itself", () => {
    expect(compareCohortBlock(block(eicuBlock()), eicu)).toEqual({ status: "pass", findings: [] });
  });
  it("fails over 1% fewer subjects, and passes a change within 1%", () => {
    const over = eicuBlock();
    over.counts.n_subjects = 1890; // −1.6%
    const r = compareCohortBlock(block(over), eicu);
    expect(r.status).toBe("fail");
    expect(r.findings).toEqual([{ path: "counts.n_subjects", severity: "error", expected: 1920, got: 1890, note: "−1.6%, over 1%" }]);
    const within = eicuBlock();
    within.counts.n_samples = 2190; // −0.7%
    expect(compareCohortBlock(block(within), eicu).status).toBe("pass");
  });
  it("fails prevalence over 1 point, and allows other counts 5%", () => {
    const b = eicuBlock();
    b.counts.prevalence = 0.0850;
    b.counts.n_positive = 166; // +3.75%: within 5%
    const r = compareCohortBlock(block(b), eicu);
    expect(r.findings.map((f) => [f.path, f.note])).toEqual([["counts.prevalence", "+1.26 points, over 1"]]);
  });
  it("always fails another task definition, whatever the numbers say", () => {
    const b = eicuBlock();
    b.task.config_sha256 = "0".repeat(64);
    const r = compareCohortBlock(block(b), eicu);
    expect(r.status).toBe("fail");
    expect(r.findings[0].path).toBe("task.config_sha256");
  });
  it("warns, without failing, about an outcome the hosted file suppresses", () => {
    const b = eicuBlock();
    b.splits.by_split.held_out = { n_samples: 215, n_subjects: 185, n_positive: 20, prevalence: 0.093 };
    const r = compareCohortBlock(block(b), eicu);
    expect(r.status).toBe("warn");
    expect(r.findings.map((f) => f.path).sort()).toEqual([
      "splits.by_split.held_out.n_positive",
      "splits.by_split.held_out.prevalence",
    ]);
  });
});

describe("cohortCheckFor", () => {
  const hosted = hostedCohorts(
    { t: { data: { cohort_stats: [{ dataset: "eICU", dataset_version: "2.0.1:0.4.0", path: "p", status: "fresh" }] } } },
    "t",
  );
  it("finds the file of the result's dataset and the block's dataset version", () => {
    const c = cohortCheckFor({ cohort_stats: eicuBlock() }, "eICU", hosted);
    expect(c.kind).toBe("hosted");
  });
  it("says when nothing is hosted for that version, or the dataset is named otherwise (as MEDS-DEV looks it up)", () => {
    const other = eicuBlock();
    other.dataset.dataset_version = "2.0.2:0.4.0";
    expect(cohortCheckFor({ cohort_stats: other }, "eICU", hosted).kind).toBe("no-hosted");
    expect(cohortCheckFor({ cohort_stats: eicuBlock() }, "eICU-demo", hosted).kind).toBe("no-hosted");
  });
  it("tells a result without a block from a malformed one", () => {
    expect(cohortCheckFor({}, "eICU", hosted)).toEqual({ kind: "no-block" });
    expect(cohortCheckFor({ cohort_stats: 3 }, "eICU", hosted).kind).toBe("invalid");
  });
});

describe("fixtures", () => {
  it("serve every hosted file the fixture manifest lists, at its URL on main", async () => {
    const { resolveConfig } = await import("./config");
    const { fixtureFetcher } = await import("./fixtures");
    const tasks = (await import("../fixtures/entities_tasks.json")).default;
    const cfg = resolveConfig("?data=fixtures");
    const fetch = fixtureFetcher(cfg);
    const hosted = [...allHostedCohorts(tasks).values()].flat();
    expect(hosted.map((h) => h.dataset).sort()).toEqual(["MIMIC-IV", "eICU"]);
    for (const h of hosted) {
      const stats = parseCohortStats(await fetch(cohortFileUrl(cfg.repo, h.path), () => {}));
      expect([stats.dataset, stats.datasetVersion]).toEqual([h.dataset, h.datasetVersion]);
    }
  });
});

describe("yearsShifted", () => {
  const years = (...keys: string[]) => ({ cells: keys.map((key) => ({ key, cell: {} })), suppressed: 0 });
  it("is true when a prediction year is after the current one (date-shifted data)", () => {
    expect(yearsShifted(years("2148", "2150"), 2026)).toBe(true);
    expect(yearsShifted(years("2019", "2027"), 2026)).toBe(true);
  });
  it("is false for plausible years, no years, or no table", () => {
    expect(yearsShifted(years("1998", "2026"), 2026)).toBe(false);
    expect(yearsShifted(years(), 2026)).toBe(false);
    expect(yearsShifted(null, 2026)).toBe(false);
  });
});
