import { describe, expect, it } from "vitest";
import { PAGES, groupHas, navGroups } from "./Layout";

describe("navbar groups", () => {
  const groups = navGroups("Medical-Event-Data-Standard/MEDS-DEV");

  it("has five top-level entries", () => {
    expect(groups.map((g) => g.label)).toEqual([
      "Overview",
      "Leaderboard",
      "Benchmarks & papers",
      "Contribute",
      "About",
    ]);
  });

  it("reaches every page with a tab", () => {
    for (const [page] of PAGES)
      expect(
        groups.some((g) => groupHas(g, page)),
        page,
      ).toBe(true);
  });

  it("marks a group active for its submenu's pages", () => {
    const leaderboard = groups.find((g) => g.label === "Leaderboard")!;
    expect(
      ["leaderboard", "datasets", "tasks", "models"].every((p) =>
        groupHas(leaderboard, p as never),
      ),
    ).toBe(true);
    expect(groupHas(leaderboard, "docs")).toBe(false);
  });

  it("puts the GitHub repositories under Contribute", () => {
    const contribute = groups.find((g) => g.label === "Contribute")!;
    expect(contribute.items!.filter((i) => i.href).map((i) => i.href)).toEqual([
      "https://github.com/Medical-Event-Data-Standard/MEDS-DEV",
      "https://github.com/McDermottHealthAI/MEDS-DEV",
    ]);
  });
});
