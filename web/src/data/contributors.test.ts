import { describe, expect, it } from "vitest";
import { mergeContributors } from "./contributors";

describe("mergeContributors", () => {
  it("merges repositories by login, drops bots, and sorts by contributions", () => {
    const a = [
      { login: "ann", html_url: "https://github.com/ann", avatar_url: "a.png", contributions: 3, type: "User" },
      { login: "dependabot[bot]", contributions: 50, type: "Bot" },
      { login: "bob", contributions: 2, type: "User" },
    ];
    const b = [{ login: "bob", contributions: 4, type: "User" }, { login: "ci", contributions: 9, type: "Bot" }];
    expect(mergeContributors([a, b, { message: "rate limited" }])).toEqual([
      { login: "bob", url: "https://github.com/bob", avatar: "", contributions: 6 },
      { login: "ann", url: "https://github.com/ann", avatar: "a.png", contributions: 3 },
    ]);
  });
});
