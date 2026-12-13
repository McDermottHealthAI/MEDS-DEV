import { useMemo, useState, type ReactNode } from "react";
import { metricLabel, metricName, weightingLabel } from "../data/metrics";
import { higherIsBetter } from "../data/leaderboard";
import type { ResultRow } from "../data/types";
import {
  modelWeaknesses,
  sortGroups,
  sortPairs,
  taskFamily,
  weakEntries,
  type GroupStat,
  type PairRank,
  type WeakEntry,
  type WeakSort,
} from "../data/weaknesses";
import { useQueryState } from "../queryState";
import { SourceBadge } from "./Badges";
import { TableFlow } from "./Leaderboard";
import { ModelPill, useModelLabel } from "./ModelPill";

const PAGE = 30;
const pct = (v: number) => `${Math.round(v * 100)}%`;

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
function SortHeader({ by, sort, onSort, className, title, children }: { by: WeakSort; sort: WeakSort; onSort: (by: WeakSort) => void; className?: string; title: string; children: ReactNode }) {
  const on = by === sort;
  return (
    <th className={className} title={`${title}. Click to sort the tables by this, worst first.`} aria-sort={on ? "descending" : "none"}>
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
  onSort,
}: {
  title: string;
  groups: GroupStat[];
  active: string;
  onPick: (key: string) => void;
  decimals: number;
  sort: WeakSort;
  onSort: (by: WeakSort) => void;
}) {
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
              <SortHeader by="position" sort={sort} onSort={onSort} title="Mean position over the group's pairs, from best (left) to last (right)">
                Mean position
              </SortHeader>
              <th className="num" title="Pairs where it ranked last">
                Last
              </th>
              <SortHeader by="gap" sort={sort} onSort={onSort} className="num" title="Mean distance to the best model on each pair">
                Mean gap
              </SortHeader>
            </tr>
          </thead>
          <tbody>
            {sortGroups(groups, sort).map((g) => (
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
                  {g.last} <span className="muted">({pct(g.last / g.pairs)})</span>
                </td>
                <td className="num">{g.meanGap.toFixed(decimals)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableFlow>
    </div>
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
  const shown = sortPairs(
    w.pairs.filter((p) => (!fam || taskFamily(p.task) === fam) && (!ds || p.dataset === ds)),
    sort,
  );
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
            weaknesses of one model, {higherIsBetter(metric) ? "higher is better" : "lower is better"}, {weightingLabel(weighting).toLowerCase()}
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
        <label className="field" title="Order of the three tables below">
          <span className="field__label">Sort by</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as WeakSort)}>
            <option value="position">Worst position first</option>
            <option value="gap">Biggest gap to the best first</option>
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
        last. <strong>Gap</strong> is how far behind the best model it is, in {metricText}.{" "}
        {w.pairs.length > 0 ? (
          <>
            Over its <strong>{w.pairs.length}</strong> ranked pairs it is last on <strong>{last}</strong> ({pct(last / w.pairs.length)}) and in the
            bottom half on {bottomHalf} ({pct(bottomHalf / w.pairs.length)}); mean position {pct(meanPos)}.
          </>
        ) : (
          "It shares no pair with another shown model, so it cannot be ranked."
        )}{" "}
        {w.alone > 0 && `${w.alone} pair${w.alone === 1 ? " only it has is" : "s only it has are"} not ranked. `}
        Groups with few pairs are noisy; click a group to list its pairs.
      </p>

      {w.pairs.length > 0 && (
        <>
          <div className="wk__groups">
            <GroupTable title="By task family" groups={w.byFamily} active={fam} onPick={setFam} decimals={decimals} sort={sort} onSort={setSort} />
            <GroupTable title="By dataset" groups={w.byDataset} active={ds} onPick={setDs} decimals={decimals} sort={sort} onSort={setSort} />
          </div>

          <h3 className="wk__pairs-title">
            Pairs, {sort === "gap" ? "biggest gap first" : "worst position first"}{" "}
            {(fam || ds) && (
              <span className="muted">
                · {[fam && <code key="f">{fam}</code>, ds && <code key="d">{ds}</code>].filter(Boolean).reduce<ReactNode[]>((acc, x, i) => (i ? [...acc, " and ", x] : [x]), [])}{" "}
                <button
                  className="link-button"
                  onClick={() => {
                    setFam("");
                    setDs("");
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
                  <SortHeader by="position" sort={sort} onSort={setSort} title="0% = best, 100% = last">
                    Position
                  </SortHeader>
                  <th className="num">{metricText}</th>
                  <th>Best here</th>
                  <SortHeader by="gap" sort={sort} onSort={setSort} className="num" title="How far behind the best model it is">
                    Gap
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
                    </td>
                    <td className="num" title={rankTitle(p)}>
                      {p.rank} <span className="muted">/ {p.field}</span>
                    </td>
                    <td>
                      <PositionBar position={p.position} title={rankTitle(p)} />
                    </td>
                    <td className="num">{p.value.toFixed(decimals)}</td>
                    <td>
                      {p.best.key === w.entry.key ? (
                        <span className="muted">itself</span>
                      ) : (
                        <>
                          <ModelPill name={p.best.model} color={colors.get(p.best.model)} /> <SourceBadge source={p.best.source} />{" "}
                          <span className="muted">{p.best.value.toFixed(decimals)}</span>
                        </>
                      )}
                    </td>
                    <td className="num">{p.gap ? p.gap.toFixed(decimals) : "–"}</td>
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
