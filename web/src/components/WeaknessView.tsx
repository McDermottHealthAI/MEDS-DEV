import { useMemo, useState, type ReactNode } from "react";
import { metricLabel, metricName, weightingLabel } from "../data/metrics";
import { higherIsBetter } from "../data/leaderboard";
import type { ResultRow } from "../data/types";
import {
  HORIZON_ORDER,
  modelWeaknesses,
  sortGroups,
  sortPairs,
  taskFamily,
  taskHorizon,
  weakEntries,
  type GroupStat,
  type PairRank,
  type WeakEntry,
  type WeakMode,
  type WeakSort,
} from "../data/weaknesses";
import { useQueryState } from "../queryState";
import { SourceBadge, StatusBadge } from "./Badges";
import { Positives } from "./Positives";
import { CHANCE_AUROC, isAuroc, noMetricsReason } from "../data/leaderboard";
import { TableFlow } from "./Leaderboard";
import { ModelPill, useModelLabel } from "./ModelPill";

const PAGE = 30;
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** A signed difference: +0.05, −0.10, 0.00. */
const signed = (v: number, d: number) => {
  const r = Number(v.toFixed(d));
  return `${r > 0 ? "+" : r < 0 ? "−" : ""}${Math.abs(r).toFixed(d)}`;
};
/** The first-sorted end, for header tooltips. */
const firstEnd = (mode: WeakMode) => (mode === "weak" ? "worst first" : "best first");

/** Where a rank sits in its field: a track from best (left) to last (right), with a marker. */
function PositionBar({ position, title }: { position: number; title: string }) {
  return (
    <span className="wk-pos" title={title} aria-label={title}>
      <span className="wk-pos__fill" style={{ width: `${position * 100}%`, opacity: 0.35 + 0.65 * position }} />
      <span className="wk-pos__mark" style={{ left: `calc(${position * 100}% - 1px)` }} />
    </span>
  );
}

/** A column header that sorts the tables by this column (descending); marked ▼ when it is the sort. */
function SortHeader({
  by,
  sort,
  mode,
  onSort,
  className,
  title,
  children,
}: {
  by: WeakSort;
  sort: WeakSort;
  mode: WeakMode;
  onSort: (by: WeakSort) => void;
  className?: string;
  title: string;
  children: ReactNode;
}) {
  const on = by === sort;
  return (
    <th className={className} title={`${title}. Click to sort the tables by this, ${firstEnd(mode)}.`} aria-sort={on ? "descending" : "none"}>
      <button className={`wk-sort${on ? " wk-sort--on" : ""}`} onClick={() => onSort(by)}>
        {children}
        <span aria-hidden>{on ? " ▼" : " ▽"}</span>
      </button>
    </th>
  );
}

/** A summary table (by task family, or by dataset), worst first; a click filters the pair list. */
function GroupTable({
  title,
  groups,
  active,
  onPick,
  decimals,
  sort,
  mode,
  onSort,
  ordered,
}: {
  title: string;
  groups: GroupStat[];
  active: string;
  onPick: (key: string) => void;
  decimals: number;
  sort: WeakSort;
  mode: WeakMode;
  onSort: (by: WeakSort) => void;
  /** Keep the groups' own order (horizons, shortest first) instead of sorting. */
  ordered?: boolean;
}) {
  const weak = mode === "weak";
  return (
    <div className="wk-group">
      <h3>{title}</h3>
      <TableFlow>
        <table className="ranking wk-table">
          <thead>
            <tr>
              <th>{title.replace(/^By /, "").replace(/^./, (c) => c.toUpperCase())}</th>
              <th className="num" title="Pairs ranked (shared with at least one other shown model)">
                Pairs
              </th>
              {ordered ? (
                <th title="Mean position over the group's pairs, from best (left) to last (right)">Mean position</th>
              ) : (
                <SortHeader by="position" sort={sort} mode={mode} onSort={onSort} title="Mean position over the group's pairs, from best (left) to last (right)">
                  Mean position
                </SortHeader>
              )}
              <th className="num" title={weak ? "Pairs where it ranked last" : "Pairs where it ranked first (ties included)"}>
                {weak ? "Last" : "First"}
              </th>
              {ordered ? (
                <th className="num" title={weak ? "Mean distance to the best model on each pair" : "Mean lead over the best other model on each pair (negative: behind it)"}>
                  {weak ? "Mean gap" : "Mean lead"}
                </th>
              ) : (
                <SortHeader
                  by="gap"
                  sort={sort}
                  mode={mode}
                  onSort={onSort}
                  className="num"
                  title={weak ? "Mean distance to the best model on each pair" : "Mean lead over the best other model on each pair (negative: behind it)"}
                >
                  {weak ? "Mean gap" : "Mean lead"}
                </SortHeader>
              )}
            </tr>
          </thead>
          <tbody>
            {(ordered ? groups : sortGroups(groups, sort, mode)).map((g) => (
              <tr
                key={g.key}
                className={`wk-row${g.key === active ? " wk-row--active" : ""}`}
                tabIndex={0}
                onClick={() => onPick(g.key === active ? "" : g.key)}
                onKeyDown={(e) => e.key === "Enter" && onPick(g.key === active ? "" : g.key)}
                title={g.key === active ? "Show all pairs again" : "Show only these pairs below"}
              >
                <td>
                  <code>{g.key}</code>
                </td>
                <td className="num">{g.pairs}</td>
                <td>
                  <PositionBar position={g.meanPosition} title={`Mean position ${pct(g.meanPosition)} (0% = always best, 100% = always last)`} />{" "}
                  <span className="muted">{pct(g.meanPosition)}</span>
                </td>
                <td className="num">
                  {weak ? g.last : g.first} <span className="muted">({pct((weak ? g.last : g.first) / g.pairs)})</span>
                </td>
                <td className="num">{weak ? g.meanGap.toFixed(decimals) : signed(g.meanMargin, decimals)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFlow>
    </div>
  );
}

/** Short axis labels for the horizon bins (the full name is in the column's tooltip). */
const HORIZON_SHORT: Record<string, string> = {
  "≤ 1 day": "≤1d",
  "2–7 days": "2–7d",
  "8–32 days": "8–32d",
  "1–3 months": "1–3mo",
  "≤ 1 year": "≤1y",
  "≤ 2 years": "≤2y",
  "≤ 3 years": "≤3y",
  "≤ 5 years": "≤5y",
  "> 5 years": ">5y",
  "next lab result": "next lab",
  "until discharge": "stay",
  other: "other",
};

/**
 * Position against prediction horizon: one column per horizon bin (shortest first, then the kinds without a
 * stated length), a dot per (dataset, task) pair (jittered sideways) and a bar at the mean. Best is at the top.
 */
function HorizonPlot({ pairs, groups, active, onPick }: { pairs: PairRank[]; groups: GroupStat[]; active: string; onPick: (bin: string) => void }) {
  const bins = HORIZON_ORDER.filter((b) => groups.some((g) => g.key === b));
  const W = 640;
  const H = 230;
  const L = 44;
  const T = 10;
  const B = 44;
  const colW = (W - L) / Math.max(1, bins.length);
  const y = (pos: number) => T + pos * (H - T - B);
  const byBin = new Map<string, PairRank[]>(bins.map((b) => [b, []]));
  for (const p of pairs) byBin.get(taskHorizon(p.task).bin)?.push(p);
  // Deterministic jitter from the pair's name, so the dots do not move between renders.
  const jitter = (p: PairRank) => {
    let h = 0;
    for (const c of `${p.dataset}/${p.task}`) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return ((h % 1000) / 1000 - 0.5) * 0.6;
  };
  return (
    <svg className="wk-hz" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Position against prediction horizon">
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line className="wk-hz__grid" x1={L} x2={W} y1={y(v)} y2={y(v)} />
          <text className="wk-hz__tick" x={L - 6} y={y(v) + 4} textAnchor="end">
            {v === 0 ? "best" : v === 1 ? "last" : "50%"}
          </text>
        </g>
      ))}
      {bins.map((b, i) => {
        const ps = byBin.get(b) ?? [];
        const g = groups.find((x) => x.key === b);
        const cx = L + colW * (i + 0.5);
        const on = b === active;
        return (
          <g
            key={b}
            className={`wk-hz__col${on ? " wk-hz__col--on" : ""}${active && !on ? " wk-hz__col--off" : ""}`}
            onClick={() => onPick(on ? "" : b)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && onPick(on ? "" : b)}
          >
            <title>{`${b}: ${ps.length} pair${ps.length === 1 ? "" : "s"}, mean position ${pct(g?.meanPosition ?? 0)}. Click to list them.`}</title>
            <rect className="wk-hz__hit" x={cx - colW / 2} y={0} width={colW} height={H} />
            {ps.map((p) => (
              <circle key={`${p.dataset}/${p.task}`} className="wk-hz__dot" cx={cx + jitter(p) * colW} cy={y(p.position)} r={2.6} />
            ))}
            {g && <line className="wk-hz__mean" x1={cx - colW * 0.36} x2={cx + colW * 0.36} y1={y(g.meanPosition)} y2={y(g.meanPosition)} />}
            <text className="wk-hz__label" x={cx} y={H - B + 16} textAnchor="middle">
              {HORIZON_SHORT[b] ?? b}
            </text>
            <text className="wk-hz__n" x={cx} y={H - B + 30} textAnchor="middle">
              n={ps.length}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * A leaderboard view of one model's weaknesses (see data/weaknesses.ts): on each (dataset, task) pair,
 * its rank among the shown models with a result there, worst first, summarised by task family and by
 * dataset.
 */
export function WeaknessView({
  rows,
  weighting,
  metric,
  order,
  tasks,
  colors,
  decimals,
  onSelect,
  onOpenTask,
  onOpenDataset,
}: {
  rows: ResultRow[];
  weighting: string;
  metric: string;
  /** Entry keys in the overall ranking's order: the default model is the first. */
  order: string[];
  tasks?: ReadonlySet<string>;
  colors: Map<string, string>;
  decimals: number;
  onSelect: (row: ResultRow) => void;
  onOpenTask: (task: string) => void;
  onOpenDataset: (name: string) => void;
}) {
  const [modelParam, setModel] = useQueryState("wk_model", "");
  const [famParam, setFam] = useQueryState("wk_fam", "");
  const [dsParam, setDs] = useQueryState("wk_ds", "");
  // Order of all three tables: worst position (default) or biggest gap to the best model.
  const [sortParam, setSortParam] = useQueryState("wk_sort", "position");
  const sort: WeakSort = sortParam === "gap" ? "gap" : "position";
  const setSort = (by: WeakSort) => setSortParam(by);
  // Weaknesses (worst first, the default) or strengths (best first).
  const [modeParam, setModeParam] = useQueryState("wk_mode", "weak");
  const mode: WeakMode = modeParam === "strong" ? "strong" : "weak";
  const weak = mode === "weak";
  const [hzParam, setHz] = useQueryState("wk_hz", "");
  const [showAll, setShowAll] = useState(false);
  const label = useModelLabel();
  const entries = useMemo(() => {
    const es = weakEntries(rows, weighting, metric, tasks);
    const pos = new Map(order.map((k, i) => [k, i]));
    return es.sort((a, b) => (pos.get(a.key) ?? Infinity) - (pos.get(b.key) ?? Infinity) || b.pairs - a.pairs);
  }, [rows, weighting, metric, tasks, order]);
  const key = entries.some((e) => e.key === modelParam) ? modelParam : (entries[0]?.key ?? "");
  const w = useMemo(() => (key ? modelWeaknesses(rows, weighting, metric, key, tasks) : undefined), [rows, weighting, metric, key, tasks]);
  const name = (e: Pick<WeakEntry, "model" | "source">) => `${label(e.model)}${e.source === "accepted" ? "" : ` [${e.source}]`}`;
  const metricText = metricLabel(metric);

  if (!w) return <div className="alert alert--info">No model has a {metricText} result here.</div>;
  const fam = w.byFamily.some((g) => g.key === famParam) ? famParam : "";
  const ds = w.byDataset.some((g) => g.key === dsParam) ? dsParam : "";
  const hz = w.byHorizon.some((g) => g.key === hzParam) ? hzParam : "";
  const shown = sortPairs(
    w.pairs.filter((p) => (!fam || taskFamily(p.task) === fam) && (!ds || p.dataset === ds) && (!hz || taskHorizon(p.task).bin === hz)),
    sort,
    mode,
  );
  const first = w.pairs.filter((p) => p.rank === 1).length;
  const topHalf = w.pairs.filter((p) => p.position <= 0.5).length;
  const listed = showAll ? shown : shown.slice(0, PAGE);
  const last = w.pairs.filter((p) => p.rank === p.field).length;
  const bottomHalf = w.pairs.filter((p) => p.position >= 0.5).length;
  const meanPos = w.pairs.length ? w.pairs.reduce((s, p) => s + p.position, 0) / w.pairs.length : 0;
  const rankTitle = (p: PairRank) =>
    `Rank ${p.rank} of the ${p.field} shown models with a result on ${p.dataset} · ${p.task}; position ${pct(p.position)} (0% = best, 100% = last)`;

  return (
    <section className="lb-board wk">
      <div className="card-head">
        <h2>
          <span title={metricName(metric)}>{metricText}</span>{" "}
          <span className="muted">
            {weak ? "weaknesses" : "strengths"} of one model, {higherIsBetter(metric) ? "higher is better" : "lower is better"}, {weightingLabel(weighting).toLowerCase()}
          </span>
        </h2>
      </div>
      <div className="filters wk__controls">
        <label className="field">
          <span className="field__label">Model</span>
          <select
            value={key}
            onChange={(e) => {
              setModel(e.target.value);
              setFam("");
              setDs("");
              setHz("");
              setShowAll(false);
            }}
          >
            {entries.map((e) => (
              <option key={e.key} value={e.key}>
                {name(e)} ({e.pairs} pairs)
              </option>
            ))}
          </select>
        </label>
        <label className="field" title="Where the model does worst against the others, or where it does best">
          <span className="field__label">Show</span>
          <select
            value={mode}
            onChange={(e) => {
              setModeParam(e.target.value);
              setShowAll(false);
            }}
          >
            <option value="weak">Weaknesses</option>
            <option value="strong">Strengths</option>
          </select>
        </label>
        <label className="field" title="Order of the tables below">
          <span className="field__label">Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as WeakSort)}>
            <option value="position">{weak ? "Worst position first" : "Best position first"}</option>
            <option value="gap">{weak ? "Biggest gap to the best first" : "Biggest lead over the others first"}</option>
          </select>
        </label>
        <div className="wk__who">
          <ModelPill name={w.entry.model} color={colors.get(w.entry.model)} />
          <SourceBadge source={w.entry.source} />
        </div>
      </div>
      <p className="wk__intro">
        On each (dataset, task) pair it has a result for, {name(w.entry)} is ranked among the shown models with a result there (newest result
        each; ties share the best rank). <strong>Position</strong> puts that rank on one scale whatever the number of models: 0% = best, 100% =
        last.{" "}
        {weak ? (
          <>
            <strong>Gap</strong> is how far behind the best model it is, in {metricText}.
          </>
        ) : (
          <>
            <strong>Lead</strong> is its {metricText} minus the best other model&rsquo;s: positive when it is first, negative when behind.
          </>
        )}{" "}
        {w.pairs.length > 0 ? (
          weak ? (
            <>
              Over its <strong>{w.pairs.length}</strong> ranked pairs it is last on <strong>{last}</strong> ({pct(last / w.pairs.length)}) and in
              the bottom half on {bottomHalf} ({pct(bottomHalf / w.pairs.length)}); mean position {pct(meanPos)}.
            </>
          ) : (
            <>
              Over its <strong>{w.pairs.length}</strong> ranked pairs it is first on <strong>{first}</strong> ({pct(first / w.pairs.length)}) and
              in the top half on {topHalf} ({pct(topHalf / w.pairs.length)}); mean position {pct(meanPos)}.
            </>
          )
        ) : (
          "It shares no pair with another shown model, so it cannot be ranked."
        )}{" "}
        {w.alone > 0 && `${w.alone} pair${w.alone === 1 ? " only it has is" : "s only it has are"} not ranked. `}
        {(() => {
          const atChance = w.pairs.filter((p) => noMetricsReason(p.row) === "unsupported").length;
          return atChance > 0 && isAuroc(metric) ? (
            <>
              <strong>{atChance}</strong> of its ranked pairs are tasks it marks unsupported (cannot express), counted at chance ({CHANCE_AUROC}); set{" "}
              <em>Unsupported tasks: Leave out</em> above to judge it only on the tasks it ran.{" "}
            </>
          ) : null;
        })()}
        Groups with few pairs are noisy; click a group to list its pairs.
      </p>

      {w.pairs.length > 0 && (
        <>
          <div className="wk__groups">
            <GroupTable title="By task family" groups={w.byFamily} active={fam} onPick={setFam} decimals={decimals} sort={sort} mode={mode} onSort={setSort} />
            <GroupTable title="By dataset" groups={w.byDataset} active={ds} onPick={setDs} decimals={decimals} sort={sort} mode={mode} onSort={setSort} />
          </div>

          <div className="wk__vs">
            <div>
              <div className="wk__vs-head">
                <h3>Position vs</h3>
                <label className="field field--narrow">
                  <select value="horizon" onChange={() => undefined} aria-label="Plot position against">
                    <option value="horizon">prediction horizon</option>
                    <option value="prevalence" disabled>
                      prevalence (not published yet)
                    </option>
                  </select>
                </label>
              </div>
              <HorizonPlot pairs={w.pairs} groups={w.byHorizon} active={hz} onPick={setHz} />
              <p className="muted small">
                Each dot is one (dataset, task) pair; the bar is the mean position, n the number of pairs. &ldquo;stay&rdquo; = until discharge
                (variable length). The horizon is read from the task name
                (e.g. <code>_1095d</code>, <code>fixed_horizon/28d_after_…</code>, <code>next_24h</code>); in-ICU and in-hospital tasks run until
                discharge. Prevalence is not in the published results yet (MEDS-DEV&rsquo;s <code>cohort_stats</code> files cover two pairs so far),
                so it cannot be plotted. Click a column to list its pairs.
              </p>
            </div>
            <GroupTable title="By horizon" groups={w.byHorizon} active={hz} onPick={setHz} decimals={decimals} sort={sort} mode={mode} onSort={setSort} ordered />
          </div>

          <h3 className="wk__pairs-title">
            Pairs, {sort === "gap" ? (weak ? "biggest gap first" : "biggest lead first") : weak ? "worst position first" : "best position first"}{" "}
            {(fam || ds || hz) && (
              <span className="muted">
                · {[fam && <code key="f">{fam}</code>, ds && <code key="d">{ds}</code>, hz && <code key="h">{hz}</code>].filter(Boolean).reduce<ReactNode[]>((acc, x, i) => (i ? [...acc, " and ", x] : [x]), [])}{" "}
                <button
                  className="link-button"
                  onClick={() => {
                    setFam("");
                    setDs("");
                    setHz("");
                  }}
                >
                  show all
                </button>
              </span>
            )}
          </h3>
          <TableFlow>
            <table className="ranking wk-table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Task</th>
                  <th className="num" title="Rank among the shown models with a result on this pair">
                    Rank
                  </th>
                  <SortHeader by="position" sort={sort} mode={mode} onSort={setSort} title="0% = best, 100% = last">
                    Position
                  </SortHeader>
                  <th className="num">{metricText}</th>
                  <th title={weak ? "The best model on this pair" : "The best other model on this pair: the runner-up when it is first"}>
                    {weak ? "Best here" : "Best other"}
                  </th>
                  <SortHeader
                    by="gap"
                    sort={sort}
                    mode={mode}
                    onSort={setSort}
                    className="num"
                    title={weak ? "How far behind the best model it is" : "Its lead over the best other model (negative: behind it)"}
                  >
                    {weak ? "Gap" : "Lead"}
                  </SortHeader>
                </tr>
              </thead>
              <tbody>
                {listed.map((p) => (
                  <tr
                    key={`${p.dataset}\u0000${p.task}`}
                    className="wk-row"
                    tabIndex={0}
                    onClick={() => onSelect(p.row)}
                    onKeyDown={(e) => e.key === "Enter" && onSelect(p.row)}
                    title="Open this result"
                  >
                    <td>
                      <button
                        className="link-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDataset(p.dataset);
                        }}
                      >
                        {p.dataset}
                      </button>
                    </td>
                    <td>
                      <button
                        className="link-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTask(p.task);
                        }}
                      >
                        <code>{p.task}</code>
                      </button>
                      <Positives dataset={p.dataset} task={p.task} />
                      {noMetricsReason(p.row) && (
                        <>
                          {" "}
                          <StatusBadge row={p.row} />
                        </>
                      )}
                    </td>
                    <td className="num" title={rankTitle(p)}>
                      {p.rank} <span className="muted">/ {p.field}</span>
                    </td>
                    <td>
                      <PositionBar position={p.position} title={rankTitle(p)} />
                    </td>
                    <td className="num">{p.value.toFixed(decimals)}</td>
                    <td>
                      {weak && p.best.key === w.entry.key ? (
                        <span className="muted">itself</span>
                      ) : (
                        <>
                          <ModelPill name={(weak ? p.best : p.rival).model} color={colors.get((weak ? p.best : p.rival).model)} />{" "}
                          <SourceBadge source={(weak ? p.best : p.rival).source} />{" "}
                          <span className="muted">{(weak ? p.best : p.rival).value.toFixed(decimals)}</span>
                        </>
                      )}
                    </td>
                    <td className="num">{weak ? (p.gap ? p.gap.toFixed(decimals) : "–") : signed(p.margin, decimals)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFlow>
          {shown.length > PAGE && (
            <button className="button button--sm button--secondary margin-top--sm" onClick={() => setShowAll((s) => !s)}>
              {showAll ? `Show the first ${PAGE}` : `Show all ${shown.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
