/** A repository contributor, from GitHub's `GET /repos/{repo}/contributors`. */
export interface Contributor {
  login: string;
  url: string;
  avatar: string;
  contributions: number;
}

/**
 * The people in GitHub's contributor lists of several repositories, merged by login (their contributions
 * added up), without bots, most contributions first.
 */
export function mergeContributors(lists: unknown[]): Contributor[] {
  const byLogin = new Map<string, Contributor>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const c = raw as Record<string, unknown>;
      const login = typeof c.login === "string" ? c.login : undefined;
      if (!login || c.type === "Bot" || login.endsWith("[bot]")) continue;
      const n = typeof c.contributions === "number" ? c.contributions : 0;
      const known = byLogin.get(login);
      if (known) known.contributions += n;
      else
        byLogin.set(login, {
          login,
          url: typeof c.html_url === "string" ? c.html_url : `https://github.com/${login}`,
          avatar: typeof c.avatar_url === "string" ? c.avatar_url : "",
          contributions: n,
        });
    }
  }
  return [...byLogin.values()].sort((a, b) => b.contributions - a.contributions || a.login.localeCompare(b.login));
}
