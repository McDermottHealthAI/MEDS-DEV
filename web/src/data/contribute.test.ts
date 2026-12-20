import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ASK_MEDS, CONTACT } from "../content/links";
import {
  askQuestionUrl,
  estimateRuns,
  localScript,
  parseGuide,
  prefilledResultIssue,
  resolveLink,
  selectedRuns,
  setPairs,
  shellQuote,
  slurmScripts,
  statsScript,
  submitCommand,
  trail,
  trailFrom,
  unknownLinkKeys,
  type LinkTargets,
} from "./contribute";

const bundled = readFileSync(resolve(__dirname, "../content/contribute.yaml"), "utf8");

const targets: LinkTargets = {
  repo: "o/MEDS-DEV",
  contact: { slack: null, github: "https://gh/issues" },
  askMeds: { home: null },
};

describe("the bundled guide", () => {
  const guide = parseGuide(bundled);

  it("has no problems: every choice leads to a step, every step is reachable", () => {
    expect(guide.problems).toEqual([]);
  });

  it("only uses contact and Ask-MEDS keys that links.ts defines", () => {
    const keys = Object.fromEntries(Object.entries(ASK_MEDS).filter(([, v]) => typeof v !== "function"));
    expect(unknownLinkKeys(guide, { repo: "x/y", contact: CONTACT, askMeds: keys as Record<string, string | null> })).toEqual([]);
  });

  it("marks estimating the compute as the usual step after choosing runs", () => {
    expect(guide.steps.get("model-data")!.choices.find((c) => c.primary)?.to).toBe("model-compute");
  });

  it("shows an icon and what the contributor gets on every starting path", () => {
    for (const c of guide.steps.get("start")!.choices) {
      expect(c.icon, c.label).toBeDefined();
      expect(c.youGet, c.label).toBeTruthy();
    }
  });

  it("rejects an unknown icon", () => {
    const g = parseGuide("steps:\n  - id: start\n    title: S\n    choices:\n      - label: A\n        to: start\n        icon: rocket\n");
    expect(g.problems).toEqual(['step start: choice "A" has unknown icon rocket']);
  });

  it("offers every path from the plan at the start", () => {
    const labels = guide.steps.get("start")!.choices.map((c) => c.to);
    expect(labels).toEqual(["model", "task", "dataset", "results", "explore", "compute-access", "other"]);
  });

  it("every path that ends has links or a widget to act on", () => {
    for (const s of guide.steps.values())
      if (!s.choices.length) expect(s.links.length + (s.widget ? 1 : 0), s.id).toBeGreaterThan(0);
  });
});

describe("parseGuide", () => {
  it("reports unknown targets, unreachable steps, duplicates and bad widgets", () => {
    const g = parseGuide(`
steps:
  - id: start
    title: Start
    choices:
      - {label: Go, to: missing}
  - id: lost
    title: Lost
    widget: teleport
  - id: lost
    title: Again
`);
    expect(g.problems).toEqual([
      "step lost: unknown widget teleport",
      "step lost: id used twice",
      'step start: choice "Go" goes to unknown step missing',
      "step lost: cannot be reached from start",
    ]);
  });
});

describe("trail", () => {
  const g = parseGuide(`
steps:
  - {id: start, title: S, choices: [{label: a, to: a}, {label: b, to: b}]}
  - {id: a, title: A, choices: [{label: c, to: c}]}
  - {id: b, title: B, choices: [{label: c, to: c}, {label: d, to: d}]}
  - {id: c, title: C}
  - {id: d, title: D, choices: [{label: back, to: start}]}
`);
  it("follows the shortest path, first listed choice first", () => {
    expect(trail(g, "c").map((s) => s.id)).toEqual(["start", "a", "c"]);
    expect(trail(g, "d").map((s) => s.id)).toEqual(["start", "b", "d"]);
  });
  it("falls back to the start for an unknown step", () => {
    expect(trail(g, "nope").map((s) => s.id)).toEqual(["start"]);
    expect(trail(g, "start").map((s) => s.id)).toEqual(["start"]);
  });
});

describe("trailFrom", () => {
  const g = parseGuide(`
steps:
  - {id: start, title: S, choices: [{label: a, to: a}, {label: b, to: b}]}
  - {id: a, title: A, choices: [{label: c, to: c}]}
  - {id: b, title: B, choices: [{label: c, to: c}]}
  - {id: c, title: C}
`);
  it("keeps the path the reader took", () => {
    expect(trailFrom(g, ["start", "b"], "c").map((s) => s.id)).toEqual(["start", "b", "c"]);
  });
  it("falls back to the shortest path when the given one is not a path of choices", () => {
    expect(trailFrom(g, ["start", "a", "b"], "c").map((s) => s.id)).toEqual(["start", "a", "c"]);
    expect(trailFrom(g, [], "c").map((s) => s.id)).toEqual(["start", "a", "c"]);
  });
});

describe("resolveLink", () => {
  it("resolves each short form", () => {
    expect(resolveLink("?view=leaderboard", targets)).toEqual({ href: "?view=leaderboard", internal: true });
    expect(resolveLink("repo:", targets).href).toBe("https://github.com/o/MEDS-DEV");
    expect(resolveLink("repo:README.md#adding-a-task", targets).href).toBe("https://github.com/o/MEDS-DEV/blob/main/README.md#adding-a-task");
    expect(resolveLink("repo:src/MEDS_DEV/models", targets).href).toBe("https://github.com/o/MEDS-DEV/tree/main/src/MEDS_DEV/models");
    expect(resolveLink("repo-issue:benchmark-result.yml", targets).href).toBe(
      "https://github.com/o/MEDS-DEV/issues/new?template=benchmark-result.yml",
    );
    expect(resolveLink("contact:github", targets).href).toBe("https://gh/issues");
    expect(resolveLink("contact:slack", targets).href).toBeNull();
    expect(resolveLink("askmeds:home", targets).href).toBeNull();
    expect(resolveLink("https://x.org/a:b", targets)).toEqual({ href: "https://x.org/a:b", internal: false });
  });
});

describe("submitCommand", () => {
  it("is a dry run on a results folder by default", () => {
    expect(submitCommand({ results: "" })).toBe("meds-dev-submit -- results/");
    expect(submitCommand({ results: " \n " })).toBe("meds-dev-submit -- results/");
  });
  it("adds the options, quoting what the shell would split; submits only when the dry run is off", () => {
    expect(
      submitCommand({ results: "out/*.json", modelDir: "my model", reason: "hardware", notes: "H100, it's fp16", dryRun: false }),
    ).toBe(`meds-dev-submit --model-dir='my model' --reason=hardware --notes='H100, it'\\''s fp16' --yes -- out/*.json`);
  });
  it("keeps option-like filenames positional and treats spaces within a line literally", () => {
    const results = "one run/a.json\r\n\n--yes\n--force\nr/ --yes";
    expect(submitCommand({ results, dryRun: true })).toBe("meds-dev-submit -- 'one run/a.json' --yes --force 'r/ --yes'");
  });
  it("quotes shell syntax next to a wildcard without disabling the wildcard", () => {
    expect(submitCommand({ results: "run $(printf x); #1/*.json" })).toBe(
      "meds-dev-submit -- 'run $(printf x); #1/'*.json",
    );
  });
  it("keeps option values literal even when they look like flags or globs", () => {
    expect(submitCommand({ results: "r/", modelDir: "--yes", notes: "*", reason: "new --yes" })).toBe(
      "meds-dev-submit --model-dir=--yes --reason='new --yes' --notes='*' -- r/",
    );
  });
  it.skipIf(process.platform === "win32")("expands only result wildcards and passes matches after --", () => {
    const cwd = mkdtempSync(resolve(tmpdir(), "submit-"));
    try {
      for (const name of ["--yes", "run 1.json", "run 2.json"]) writeFileSync(resolve(cwd, name), "");
      const literal = "it's $HOME; $(printf surprise) & `printf surprise` #.json";
      const cmd = submitCommand({ results: ["--y*", "run ?.json", literal].join("\n") });
      const mock = 'meds-dev-submit() { printf "%s\\0" "$@"; }';
      const output = execFileSync("bash", ["-c", `${mock}\n${cmd}`], { cwd, encoding: "utf8", env: { LC_ALL: "C" } });
      expect(output.split("\0")).toEqual(["--", "--yes", "run 1.json", "run 2.json", literal, ""]);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
  it("leaves safe words bare", () => {
    expect(shellQuote("src/MEDS_DEV/models/x")).toBe("src/MEDS_DEV/models/x");
  });
});

const TASKS = [
  { name: "a/x", supportedDatasets: ["D1", "D2"] },
  { name: "b/y", supportedDatasets: ["D1"] },
  { name: "c/z", supportedDatasets: ["D3"] },
];

describe("selection", () => {
  it("takes every task a picked dataset defines, minus the unticked pairs", () => {
    const sel = { datasets: ["D1", "D2"], off: [] };
    expect([...selectedRuns(sel, TASKS)]).toEqual([
      ["D1", ["a/x", "b/y"]],
      ["D2", ["a/x"]],
    ]);
    const narrowed = setPairs(sel, [["a/x", "D1"], ["a/x", "D2"]], false);
    expect([...selectedRuns(narrowed, TASKS)]).toEqual([["D1", ["b/y"]]]);
    expect([...selectedRuns(setPairs(narrowed, [["a/x", "D2"]], true), TASKS)]).toEqual([
      ["D1", ["b/y"]],
      ["D2", ["a/x"]],
    ]);
  });
});

describe("generated scripts", () => {
  const runs = new Map([
    ["D1", ["a/x", "b/y"]],
    ["D2", ["a/x"]],
  ]);
  it("runs each dataset with all its tasks in one meds-dev-model call", () => {
    const s = localScript("meds_tab/lr", runs);
    expect(s).toContain("MODEL=meds_tab/lr");
    expect(s).toContain('"tasks=[$(IFS=,; echo "$*")]" labels_root=$LABELS_ROOT');
    expect(s).toContain("run_dataset D1 /path/to/D1/MEDS \\\n  a/x \\\n  b/y");
    expect(s).toContain("meds-dev-pack-result");
    expect(localScript("", new Map())).toContain("MODEL=my_model");
  });
  it("submits one SLURM job per dataset, with the estimated time", () => {
    const { job, submit } = slurmScripts("m", runs, { hoursBy: new Map([["D1", 2.2]]), gpus: 2 });
    expect(job).toMatch(/^#!\/usr\/bin\/env bash\n#SBATCH --gres=gpu:2/);
    expect(job.trimEnd().endsWith('run_dataset "$@"')).toBe(true);
    expect(submit).toContain("sbatch --job-name=meds-dev-D1 --time=03:00:00 meds_dev_job.sh D1 /path/to/D1/MEDS");
    expect(submit).toContain("--time=24:00:00 meds_dev_job.sh D2");
  });
  it("computes summary and cohort stats for the ported tasks", () => {
    const s = statsScript("MY-DS", ["a/x"]);
    expect(s).toContain("extract_MEDS_summary_stats $DATASET_DIR -o summary_stats.json");
    expect(s).toContain("  a/x\n)");
    expect(s).toContain("-o cohort_stats/$DATASET/$VERSION/$TASK.json --task-config src/MEDS_DEV/tasks/$TASK.yaml");
    expect(statsScript("", [])).toContain("DATASET=MY_DATASET");
  });
});

describe("estimateRuns", () => {
  const dc = (dataset: string, walls: Record<string, number>, shared?: number) =>
    ({
      dataset,
      shared: shared === undefined ? [] : [{ wallSeconds: shared, peakMemoryBytes: 100, results: 1 }],
      tasks: Object.entries(walls).map(([task, wallSeconds]) => ({ task, wallSeconds, peakMemoryBytes: 10, failed: false, subset: false })),
      memory: { n: 1, median: 10, max: 10, total: 10 },
      hardware: ["8 CPUs"],
    }) as unknown as import("./modelCompute").DatasetCompute;

  it("adds each task's own run, the mean for the others, and the shared steps once", () => {
    const [e] = estimateRuns([dc("D1", { a: 100, b: 300 }, 1000)], new Map([["D1", ["a", "b", "c"]]]));
    expect(e.recorded).toBe(2);
    expect(e.perTask).toEqual({ median: 200, min: 100, max: 300 });
    expect(e.shared).toBe(1000);
    expect(e.total).toBe(100 + 300 + 200 + 1000);
    expect(e.memory).toBe(100);
    expect(e.borrowed).toBe(false);
  });

  it("borrows from the model's other datasets when it has no record on this one", () => {
    const [e] = estimateRuns([dc("D1", { a: 100, b: 300 }, 1000), dc("D2", { a: 200 }, 3000)], new Map([["D3", ["a", "b"]]]));
    expect(e.borrowed).toBe(true);
    expect(e.recorded).toBe(0);
    expect(e.shared).toBe(2000);
    expect(e.total).toBe(2 * 200 + 2000);
  });
});

describe("links to GitHub", () => {
  it("fills the result form's fields by their ids", () => {
    const url = new URL(prefilledResultIssue("o/r", { dataset: "D", task: "t/x", model: "m" }, '{"a":1}')!);
    expect(url.pathname).toBe("/o/r/issues/new");
    expect(url.searchParams.get("template")).toBe("benchmark-result.yml");
    expect(url.searchParams.get("title")).toBe("[Result Submission] m on D: t/x");
    expect(url.searchParams.get("result")).toBe('{"a":1}');
    expect(prefilledResultIssue("o/r", { dataset: "D", task: "t", model: "m" }, "x".repeat(9000))).toBeNull();
  });
  it("asks a question about one step", () => {
    const url = new URL(askQuestionUrl("o/site", { id: "submit", title: "Submit" }, "https://x/?view=contribute&step=submit"));
    expect(url.searchParams.get("title")).toBe("Contribute guide: Submit");
    expect(url.searchParams.get("body")).toContain("`submit`");
  });
});
