/**
 * One model's weaknesses: on each (dataset, task) pair it has a result for, its rank among the shown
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
  meanGap: number;
}

export interface Weaknesses {
  entry: WeakEntry;
  /** Its pairs shared with at least one other shown model, worst first. */
  pairs: PairRank[];
  /** Its pairs no other shown model has: not ranked. */
  alone: number;
  byFamily: GroupStat[];
  byDataset: GroupStat[];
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
      meanGap: ps.reduce((s, p) => s + p.gap, 0) / ps.length,
    }))
    .sort((a, b) => b.meanPosition - a.meanPosition || b.meanGap - a.meanGap || b.pairs - a.pairs || a.key.localeCompare(b.key));
}

/** How the weakness tables are ordered: worst position first, or biggest gap to the best first. */
export type WeakSort = "position" | "gap";

/** `pairs` ordered by `by` (a new array); ties fall back to the other key, then field size and names. */
export function sortPairs(pairs: readonly PairRank[], by: WeakSort): PairRank[] {
  const primary = by === "gap" ? (a: PairRank, b: PairRank) => b.gap - a.gap || b.position - a.position : (a: PairRank, b: PairRank) => b.position - a.position || b.gap - a.gap;
  return [...pairs].sort((a, b) => primary(a, b) || b.field - a.field || a.dataset.localeCompare(b.dataset) || a.task.localeCompare(b.task));
}

/** `groups` ordered by `by` (mean position or mean gap; a new array). */
export function sortGroups(groups: readonly GroupStat[], by: WeakSort): GroupStat[] {
  const primary =
    by === "gap"
      ? (a: GroupStat, b: GroupStat) => b.meanGap - a.meanGap || b.meanPosition - a.meanPosition
      : (a: GroupStat, b: GroupStat) => b.meanPosition - a.meanPosition || b.meanGap - a.meanGap;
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
    pairs.push({
      dataset: own.row.dataset,
      task: own.row.task,
      rank,
      field: field.length,
      position: (rank - 1) / (field.length - 1),
      value: own.value,
      best: { key: best.key, model: best.row.model, source: best.row.source, value: best.value },
      gap: Math.max(0, score(best) - score(own)),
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
  };
}
