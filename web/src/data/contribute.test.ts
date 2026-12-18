import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ASK_MEDS, CONTACT } from "../content/links";
import { parseGuide, resolveLink, shellQuote, submitCommand, trail, unknownLinkKeys, type LinkTargets } from "./contribute";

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
  it("prints a dry run by default with a glob placeholder", () => {
    expect(submitCommand({ results: "" })).toBe("meds-dev-submit results/*.json");
  });
  it("adds the options, quoting what the shell would split", () => {
    expect(
      submitCommand({ results: "out/*.json", modelDir: "my model", reason: "hardware", notes: "H100, it's fp16", yes: true }),
    ).toBe(`meds-dev-submit out/*.json --model-dir 'my model' --reason hardware --notes 'H100, it'\\''s fp16' --yes`);
  });
  it("leaves safe words bare", () => {
    expect(shellQuote("src/MEDS_DEV/models/x")).toBe("src/MEDS_DEV/models/x");
  });
});
