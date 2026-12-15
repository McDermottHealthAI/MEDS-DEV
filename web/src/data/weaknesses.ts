/**
 * One model's weaknesses (or strengths): on each (dataset, task) pair it has a result for, its rank among the shown
 * models with a result there, sorted worst first, and the same summarised by task family and by
 * dataset, so a pattern (e.g. "last on every in-ICU mortality task") stands out from one bad task.
 *
 * Ranks use point estimates (the newest result per entry and pair). Pairs have different numbers of
 * models, so a rank is also given as a position from 0 (best) to 1 (last), (rank − 1) / (field − 1).
 */
import { comparableValue, entryKey, higherIsBetter } from "./leaderboard";
import { isNewer } from "./recency";
import type { ResultRow, SourceKind } from "./types";

export interface WeakEntry {
  key: string;
  model: string;
  source: SourceKind;
  /** (dataset, task) pairs with a value. */
  pairs: number;
}

export interface PairRank {
  dataset: string;
  task: string;
  /** 1 = best; ties share the best rank (competition ranking). */
  rank: number;
  /** Shown models with a value on this pair, the model included. */
  field: number;
  /** 0 = best, 1 = last: (rank − 1) / (field − 1). */
  position: number;
  value: number;
  /** The best entry on this pair (the model itself when it is first). */
  best: { key: string; model: string; source: SourceKind; value: number };
  /** How far behind the best it is, ≥ 0, in the metric's units (sign flipped for lower-is-better metrics). */
  gap: number;
  /**
   * Its score minus the best other model's on this pair, in the metric's units (sign flipped for
   * lower-is-better metrics): > 0 is its lead when it is first, < 0 how far behind the best it is.
   */
  margin: number;
  /** The best other entry on this pair: the runner-up when the model is first, else the best. */
  rival: { key: string; model: string; source: SourceKind; value: number };
  /** The model's result on this pair (newest), for the result drawer. */
  row: ResultRow;
}

export interface GroupStat {
  /** A task family (e.g. `mortality/in_icu`) or a dataset. */
  key: string;
  pairs: number;
  /** Mean position over the group's pairs (0 = always best, 1 = always last). */
  meanPosition: number;
  /** Pairs where it ranked last. */
  last: number;
  /** Pairs where it ranked first (ties included). */
  first: number;
  meanGap: number;
  /** Mean `margin` (its lead over the best other model; negative when behind). */
  meanMargin: number;
  /** Sort key when groups have a natural order (horizons); unset otherwise. */
  order?: number;
}

export interface Weaknesses {
  entry: WeakEntry;
  /** Its pairs shared with at least one other shown model, worst first. */
  pairs: PairRank[];
  /** Its pairs no other shown model has: not ranked. */
  alone: number;
  byFamily: GroupStat[];
  byDataset: GroupStat[];
  /** By prediction horizon (see `taskHorizon`), shortest first. */
  byHorizon: GroupStat[];
}

/**
 * A task's prediction horizon, from its name: how far ahead the outcome is looked for. `days` is set when the
 * name states it (`..._1095d`, `fixed_horizon/28d_after_...`, `next_24h`, `within_7d`, `shorter_than_48h`);
 * otherwise a kind: until discharge (`in_icu`, `in_hospital`, `until_discharge`), the next lab result, or other.
 * `bin` groups nearby horizons, `order` sorts the bins (shortest first, the kinds last).
 */
export interface Horizon {
  days?: number;
  bin: string;
  order: number;
}

const UNIT_DAYS: Record<string, number> = { h: 1 / 24, d: 1, y: 365 };
const HORIZON_BINS: [maxDays: number, bin: string][] = [
  [1, "≤ 1 day"],
  [7, "2–7 days"],
  [32, "8–32 days"],
  [90, "1–3 months"],
  [365, "≤ 1 year"],
  [730, "≤ 2 years"],
  [1095, "≤ 3 years"],
  [1825, "≤ 5 years"],
  [Infinity, "> 5 years"],
];
const HORIZON_KINDS = ["next lab result", "until discharge", "other"];
/** Every horizon bin, in order (for an axis). */
export const HORIZON_ORDER: string[] = [...HORIZON_BINS.map(([, b]) => b), ...HORIZON_KINDS];

export function taskHorizon(task: string): Horizon {
  const kind = (bin: string): Horizon => ({ bin, order: HORIZON_ORDER.indexOf(bin) });
  if (/until_discharge/.test(task)) return kind("until discharge");
  const segs = task.split("/");
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    const m =
      s.match(/(?:^|_)(?:next|within|than)_(\d+)([hdy])(?:_|$)/) ??
      s.match(/^(\d+)([hdy])(?:_|$)/) ??
      s.match(/_(\d+)([hdy])(?:_with_\d+[hdy]_history)?$/);
    // `first_24h` and `gap_4h` are the observation window and its gap, not the horizon.
    if (!m || /(?:first|gap)$/.test(s.slice(0, m.index))) continue;
    const days = Number(m[1]) * UNIT_DAYS[m[2]];
    const b = HORIZON_BINS.findIndex(([max]) => days <= max + 1e-9);
    return { days, bin: HORIZON_BINS[b][1], order: b };
  }
  if (/next_result/.test(task)) return kind("next lab result");
  if (/(?:^|\/)(?:in_icu|in_hospital)(?:\/|$)|same_hospital_stay/.test(task)) return kind("until discharge");
  return kind("other");
}

/** A task's family: its first two name parts for longer names (`mortality/in_icu`), else the first. */
export function taskFamily(task: string): string {
  const parts = task.split("/");
  return parts.length >= 3 ? parts.slice(0, 2).join("/") : parts[0];
}

type Valued = { row: ResultRow; value: number };

/** The newest valued result per entry and pair: entry key → pair key → result. */
function newestValued(rows: ResultRow[], weighting: string, metric: string, tasks?: ReadonlySet<string>) {
  const out = new Map<string, Map<string, Valued>>();
  for (const r of rows) {
    if (tasks && !tasks.has(r.task)) continue;
    const v = comparableValue(r, weighting, metric);
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const k = entryKey(r);
    const byPair = out.get(k) ?? new Map<string, Valued>();
    const u = `${r.dataset}\u0000${r.task}`;
    const prev = byPair.get(u);
    if (!prev || isNewer(r, prev.row)) byPair.set(u, { row: r, value: v });
    out.set(k, byPair);
  }
  return out;
}

/** The entries in `rows` with at least one valued result, most pairs first. */
export function weakEntries(rows: ResultRow[], weighting: string, metric: string, tasks?: ReadonlySet<string>): WeakEntry[] {
  return [...newestValued(rows, weighting, metric, tasks)]
    .map(([key, byPair]) => {
      const r = [...byPair.values()][0].row;
      return { key, model: r.model, source: r.source, pairs: byPair.size };
    })
    .sort((a, b) => b.pairs - a.pairs || a.key.localeCompare(b.key));
}

function groupBy(pairs: PairRank[], keyOf: (p: PairRank) => string): GroupStat[] {
  const groups = new Map<string, PairRank[]>();
  for (const p of pairs) groups.set(keyOf(p), [...(groups.get(keyOf(p)) ?? []), p]);
  return [...groups]
    .map(([key, ps]) => ({
      key,
      pairs: ps.length,
      meanPosition: ps.reduce((s, p) => s + p.position, 0) / ps.length,
      last: ps.filter((p) => p.rank === p.field).length,
      first: ps.filter((p) => p.rank === 1).length,
      meanGap: ps.reduce((s, p) => s + p.gap, 0) / ps.length,
      meanMargin: ps.reduce((s, p) => s + p.margin, 0) / ps.length,
    }))
    .sort((a, b) => b.meanPosition - a.meanPosition || b.meanGap - a.meanGap || b.pairs - a.pairs || a.key.localeCompare(b.key));
}

/**
 * How the tables are ordered: by position, or by distance to the others (`gap`): in weaknesses the gap to
 * the best model, biggest first; in strengths the margin over the best other model, biggest lead first.
 */
export type WeakSort = "position" | "gap";
/** Weaknesses (worst first) or strengths (best first). */
export type WeakMode = "weak" | "strong";

/** `pairs` ordered by `by` in `mode` (a new array); ties fall back to the other key, then field size and names. */
export function sortPairs(pairs: readonly PairRank[], by: WeakSort, mode: WeakMode = "weak"): PairRank[] {
  const pos = (a: PairRank, b: PairRank) => (mode === "weak" ? b.position - a.position : a.position - b.position);
  const dist = (a: PairRank, b: PairRank) => (mode === "weak" ? b.gap - a.gap : b.margin - a.margin);
  const primary = by === "gap" ? (a: PairRank, b: PairRank) => dist(a, b) || pos(a, b) : (a: PairRank, b: PairRank) => pos(a, b) || dist(a, b);
  return [...pairs].sort((a, b) => primary(a, b) || b.field - a.field || a.dataset.localeCompare(b.dataset) || a.task.localeCompare(b.task));
}

/** `groups` ordered by `by` in `mode` (mean position, or mean gap / mean margin; a new array). */
export function sortGroups(groups: readonly GroupStat[], by: WeakSort, mode: WeakMode = "weak"): GroupStat[] {
  const pos = (a: GroupStat, b: GroupStat) => (mode === "weak" ? b.meanPosition - a.meanPosition : a.meanPosition - b.meanPosition);
  const dist = (a: GroupStat, b: GroupStat) => (mode === "weak" ? b.meanGap - a.meanGap : b.meanMargin - a.meanMargin);
  const primary = by === "gap" ? (a: GroupStat, b: GroupStat) => dist(a, b) || pos(a, b) : (a: GroupStat, b: GroupStat) => pos(a, b) || dist(a, b);
  return [...groups].sort((a, b) => primary(a, b) || b.pairs - a.pairs || a.key.localeCompare(b.key));
}

/** `key`'s weaknesses over `rows` (see the module comment); undefined when it has no valued result. */
export function modelWeaknesses(
  rows: ResultRow[],
  weighting: string,
  metric: string,
  key: string,
  tasks?: ReadonlySet<string>,
): Weaknesses | undefined {
  const byEntry = newestValued(rows, weighting, metric, tasks);
  const mine = byEntry.get(key);
  if (!mine) return undefined;
  const sign = higherIsBetter(metric) ? 1 : -1;
  const pairs: PairRank[] = [];
  let alone = 0;
  for (const [u, own] of mine) {
    const field = [...byEntry].flatMap(([k, m]) => {
      const x = m.get(u);
      return x ? [{ key: k, ...x }] : [];
    });
    if (field.length < 2) {
      alone++;
      continue;
    }
    const score = (x: { value: number }) => sign * x.value;
    const rank = 1 + field.filter((o) => score(o) > score(own)).length;
    const best = field.reduce((a, b) => (score(b) > score(a) ? b : a));
    const others = field.filter((o) => o.key !== key);
    const bestOther = others.reduce((a, b) => (score(b) > score(a) ? b : a));
    pairs.push({
      dataset: own.row.dataset,
      task: own.row.task,
      rank,
      field: field.length,
      position: (rank - 1) / (field.length - 1),
      value: own.value,
      best: { key: best.key, model: best.row.model, source: best.row.source, value: best.value },
      gap: Math.max(0, score(best) - score(own)),
      margin: score(own) - score(bestOther),
      rival: { key: bestOther.key, model: bestOther.row.model, source: bestOther.row.source, value: bestOther.value },
      row: own.row,
    });
  }
  pairs.sort(
    (a, b) =>
      b.position - a.position || b.gap - a.gap || b.field - a.field || a.dataset.localeCompare(b.dataset) || a.task.localeCompare(b.task),
  );
  const r = [...mine.values()][0].row;
  return {
    entry: { key, model: r.model, source: r.source, pairs: mine.size },
    pairs,
    alone,
    byFamily: groupBy(pairs, (p) => taskFamily(p.task)),
    byDataset: groupBy(pairs, (p) => p.dataset),
    byHorizon: (() => {
      const order = new Map(pairs.map((p) => [taskHorizon(p.task).bin, taskHorizon(p.task).order]));
      return groupBy(pairs, (p) => taskHorizon(p.task).bin)
        .map((g) => ({ ...g, order: order.get(g.key) }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    })(),
  };
}
