/**
 * The "Contribute" guide (`?view=contribute&step=<id>`): a decision tree written in
 * `src/content/contribute.yaml`, one step per card. This module reads and checks the tree, finds a
 * step's breadcrumb, and turns the YAML's short link forms into addresses.
 */
import { parse } from "yaml";

export const WIDGETS = ["coverage", "compute", "submit", "contact", "modelCheck"] as const;
export type Widget = (typeof WIDGETS)[number];

export interface Choice {
  label: string;
  help?: string;
  to: string;
}

export interface StepLink {
  label: string;
  href: string;
}

export interface Callout {
  kind: "note" | "warning" | "rules";
  text: string;
}

export interface Step {
  id: string;
  title: string;
  body?: string;
  callout?: Callout;
  widget?: Widget;
  links: StepLink[];
  choices: Choice[];
}

export interface Guide {
  steps: Map<string, Step>;
  /** Everything wrong with the YAML; empty for a valid guide (`npm test` checks the bundled one). */
  problems: string[];
}

export const START = "start";

const rec = (x: unknown): Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
const str = (x: unknown) => (typeof x === "string" ? x : undefined);
const list = (x: unknown) => (Array.isArray(x) ? x : []);

/** The guide in `text`; problems are collected, not thrown, so one bad step does not blank the page. */
export function parseGuide(text: string): Guide {
  const problems: string[] = [];
  const steps = new Map<string, Step>();
  for (const [i, raw] of list(rec(parse(text)).steps).entries()) {
    const s = rec(raw);
    const id = str(s.id);
    const title = str(s.title);
    if (!id || !title) {
      problems.push(`step #${i + 1}: needs an id and a title`);
      continue;
    }
    if (steps.has(id)) problems.push(`step ${id}: id used twice`);
    const widget = str(s.widget);
    if (widget !== undefined && !(WIDGETS as readonly string[]).includes(widget)) problems.push(`step ${id}: unknown widget ${widget}`);
    const c = rec(s.callout);
    const kind = str(c.kind);
    let callout: Callout | undefined;
    if (s.callout !== undefined) {
      if ((kind === "note" || kind === "warning" || kind === "rules") && str(c.text)) callout = { kind, text: str(c.text)! };
      else problems.push(`step ${id}: a callout needs kind note|warning|rules and text`);
    }
    const links = list(s.links).flatMap((l, j) => {
      const label = str(rec(l).label);
      const href = str(rec(l).href);
      if (label && href !== undefined) return [{ label, href }];
      problems.push(`step ${id}: link #${j + 1} needs a label and an href`);
      return [];
    });
    const choices = list(s.choices).flatMap((ch, j) => {
      const label = str(rec(ch).label);
      const to = str(rec(ch).to);
      if (label && to) return [{ label, to, help: str(rec(ch).help) }];
      problems.push(`step ${id}: choice #${j + 1} needs a label and a to`);
      return [];
    });
    steps.set(id, { id, title, body: str(s.body), callout, widget: widget as Widget | undefined, links, choices });
  }
  if (!steps.has(START)) problems.push(`no step with id ${START}`);
  for (const s of steps.values())
    for (const ch of s.choices) if (!steps.has(ch.to)) problems.push(`step ${s.id}: choice "${ch.label}" goes to unknown step ${ch.to}`);
  const reached = parents({ steps, problems });
  for (const id of steps.keys()) if (id !== START && !reached.has(id)) problems.push(`step ${id}: cannot be reached from ${START}`);
  return { steps, problems };
}

/** Each step's parent on its shortest path from `start` (breadth first, in the order choices are listed). */
function parents(guide: Guide): Map<string, string> {
  const parent = new Map<string, string>();
  const queue = [START];
  const seen = new Set(queue);
  while (queue.length) {
    const id = queue.shift()!;
    for (const ch of guide.steps.get(id)?.choices ?? []) {
      if (seen.has(ch.to) || !guide.steps.has(ch.to)) continue;
      seen.add(ch.to);
      parent.set(ch.to, id);
      queue.push(ch.to);
    }
  }
  return parent;
}

/** The steps from `start` to `id`, both included; just `[start]` for an unknown id. */
export function trail(guide: Guide, id: string): Step[] {
  if (!guide.steps.has(id)) return guide.steps.has(START) ? [guide.steps.get(START)!] : [];
  const parent = parents(guide);
  const out: Step[] = [];
  for (let cur: string | undefined = id; cur !== undefined; cur = parent.get(cur)) {
    out.unshift(guide.steps.get(cur)!);
    if (cur === START) break;
  }
  return out;
}

export interface LinkTargets {
  /** MEDS-DEV's GitHub repository, `owner/name`. */
  repo: string;
  /** Values that may be unset (`null`: shown as "coming soon"). */
  contact: Record<string, string | null>;
  askMeds: Record<string, string | null>;
}

export interface ResolvedLink {
  /** Null for a placeholder that is not set yet. */
  href: string | null;
  /** A link into this site, opened without reloading the page. */
  internal: boolean;
}

/**
 * The address for a link written in the guide:
 *
 * - `?view=...`: a page of this site;
 * - `repo:<path>`: that path in MEDS-DEV on GitHub (`repo:` alone, the repository; a `#anchor` is kept);
 * - `repo-issue:<template>`: a new MEDS-DEV issue from that template;
 * - `contact:<key>` and `askmeds:<key>`: the values set in `content/links.ts`;
 * - anything else as written.
 */
export function resolveLink(href: string, t: LinkTargets): ResolvedLink {
  if (href.startsWith("?")) return { href, internal: true };
  const gh = `https://github.com/${t.repo}`;
  const [scheme, ...rest] = href.split(":");
  const arg = rest.join(":");
  switch (scheme) {
    case "repo": {
      if (!arg) return { href: gh, internal: false };
      const [path, anchor] = arg.split("#");
      const kind = /\.[a-z]+$/i.test(path) ? "blob" : "tree";
      return { href: `${gh}/${kind}/main/${path}${anchor ? `#${anchor}` : ""}`, internal: false };
    }
    case "repo-issue":
      return { href: `${gh}/issues/new?template=${encodeURIComponent(arg)}`, internal: false };
    case "contact":
      return { href: t.contact[arg] ?? null, internal: false };
    case "askmeds":
      return { href: t.askMeds[arg] ?? null, internal: false };
    default:
      return { href, internal: false };
  }
}

/** Every `contact:`/`askmeds:` key the guide uses that `t` does not define (a typo, not a placeholder). */
export function unknownLinkKeys(guide: Guide, t: LinkTargets): string[] {
  const out: string[] = [];
  for (const s of guide.steps.values())
    for (const l of s.links) {
      const [scheme, arg] = l.href.split(":");
      if (scheme === "contact" && !(arg in t.contact)) out.push(`${s.id}: ${l.href}`);
      if (scheme === "askmeds" && !(arg in t.askMeds)) out.push(`${s.id}: ${l.href}`);
    }
  return out;
}

export const SUBMIT_REASONS: [string, string][] = [
  ["new", "New results"],
  ["reproduction", "Reproducing a published result"],
  ["hardware", "Different hardware or software"],
  ["correction", "A correction"],
];

export interface SubmitOptions {
  results: string;
  modelDir?: string;
  reason?: string;
  notes?: string;
  yes?: boolean;
}

/** POSIX shell quoting: bare when safe, else single quotes. */
export function shellQuote(s: string): string {
  if (/^[\w@%+=:,./*-]+$/.test(s)) return s;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/** The `meds-dev-submit` command for these options (the results argument is left unquoted, to allow a glob). */
export function submitCommand(o: SubmitOptions): string {
  const parts = ["meds-dev-submit", o.results.trim() || "results/*.json"];
  if (o.modelDir?.trim()) parts.push("--model-dir", shellQuote(o.modelDir.trim()));
  if (o.reason) parts.push("--reason", o.reason);
  if (o.notes?.trim()) parts.push("--notes", shellQuote(o.notes.trim()));
  if (o.yes) parts.push("--yes");
  return parts.join(" ");
}
