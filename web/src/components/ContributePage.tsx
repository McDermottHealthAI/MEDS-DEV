import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChartColumn, Database, ListChecks, MessageCircle, RefreshCw, Search, Server, type LucideIcon } from "lucide-react";
import guideYaml from "../content/contribute.yaml?raw";
import { ASK_MEDS, CONTACT } from "../content/links";
import {
  EMPTY_SELECTION,
  estimateRuns,
  SUBMIT_REASONS,
  askQuestionUrl,
  localScript,
  pairKey,
  parseGuide,
  prefilledResultIssue,
  resolveLink,
  selectedRuns,
  setPairs,
  slurmScripts,
  statsScript,
  submitCommand,
  trailFrom,
  type LinkTargets,
  type Selection,
  type Step,
  type ChoiceIcon,
  type RunEstimate,
  type Widget,
} from "../data/contribute";
import { formatBytes, formatDuration } from "../data/cost";
import { modelCompute } from "../data/modelCompute";
import { toRow } from "../data/normalize";
import { buildOverview, type Overview } from "../data/overview";
import type { Registry, ResultRow } from "../data/types";
import { navigateTo, useQueryState, viewSearch } from "../queryState";
import { Markdown } from "./Markdown";

/** Parsed once: the file is bundled at build time. */
const GUIDE = parseGuide(guideYaml);
/** Where questions about the guide go: the website's own repository. */
const WEBSITE_REPO = "McDermottHealthAI/MEDS-DEV";
/** The pseudo-dataset under which the transfer step keeps the tasks picked for a new dataset. */
const NEW = "(new)";

const ACCESS: Record<string, string> = {
  public_with_approval: "Public, after an approval",
  public_unrestricted: "Public, no restrictions",
  institutional: "One institution only",
  private_single_use: "One group or project only",
  other: "Other",
};

/** A step's address; `before` is the path taken to it (kept so Back returns the way the reader came). */
const stepHref = (id: string, before: string[] = []) =>
  viewSearch(location.search, { view: "contribute", step: id === "start" ? undefined : id, path: before.length ? before.join(".") : undefined });
const entityHref = (view: string, key: string, name: string) => viewSearch(location.search, { view, [key]: name });

function GuideLink({ href, children, className }: { href: string | null; children: ReactNode; className?: string }) {
  if (href === null)
    return (
      <span className="contribute__soon" title="Not set yet (web/src/content/links.ts)" aria-disabled="true">
        {children} <span className="badge badge--soon">soon</span>
      </span>
    );
  if (href.startsWith("?"))
    return (
      <a
        href={href}
        className={className}
        onClick={(e) => {
          e.preventDefault();
          navigateTo(href);
        }}
      >
        {children}
      </a>
    );
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
    </a>
  );
}

// ------------------------------------------------------------------ State shared by the steps

/** What the reader picked along the way: the runs (tasks x datasets) and the model, kept for the session. */
interface GuideState {
  overview: Overview;
  rows: ResultRow[];
  repo: string;
  targets: LinkTargets;
  sel: Selection;
  setSel: (s: Selection) => void;
  model: string;
  setModel: (m: string) => void;
}
const GuideContext = createContext<GuideState | null>(null);
const useGuide = () => useContext(GuideContext)!;

function useSessionState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = sessionStorage.getItem(key);
      return s ? (JSON.parse(s) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* private mode: keep it in memory only */
    }
  }, [key, v]);
  return [v, setV];
}

/**
 * The Contribute guide (`?view=contribute&step=<id>`): one step of the decision tree in
 * `content/contribute.yaml` at a time, with the path so far, the step's live panel, and its choices.
 */
export function ContributePage({ registry, rows, repo }: { registry: Registry; rows: ResultRow[]; repo: string }) {
  const [stepParam] = useQueryState("step", "start");
  const [pathParam] = useQueryState("path", "");
  const step = GUIDE.steps.get(stepParam) ?? GUIDE.steps.get("start");
  const path = useMemo(() => trailFrom(GUIDE, pathParam ? pathParam.split(".") : [], step?.id ?? "start"), [step, pathParam]);
  const ids = path.map((s) => s.id);
  const overview = useMemo(() => buildOverview(registry, rows), [registry, rows]);
  const [sel, setSel] = useSessionState<Selection>("meds-dev:contribute:selection", EMPTY_SELECTION);
  const [model, setModel] = useSessionState("meds-dev:contribute:model", "");
  const targets: LinkTargets = useMemo(
    () => ({
      repo,
      contact: CONTACT,
      askMeds: Object.fromEntries(Object.entries(ASK_MEDS).filter(([, v]) => typeof v !== "function")) as Record<string, string | null>,
    }),
    [repo],
  );
  const state = useMemo(() => ({ overview, rows, repo, targets, sel, setSel, model, setModel }), [overview, rows, repo, targets, sel, setSel, model, setModel]);

  if (!step) return <p className="alert alert--danger">The contribute guide is empty: {GUIDE.problems.join("; ")}</p>;
  const parent = path.length > 1 ? path[path.length - 2] : undefined;

  return (
    <GuideContext.Provider value={state}>
      <div className="contribute">
        {GUIDE.problems.length > 0 && (
          <div className="alert alert--warning" role="alert">
            Problems in content/contribute.yaml: {GUIDE.problems.join("; ")}
          </div>
        )}
        {path.length > 1 && (
          <nav className="contribute__trail" aria-label="Your answers so far">
            {path.map((s, i) => (
              <span key={s.id}>
                {i > 0 && (
                  <span className="contribute__sep" aria-hidden>
                    {" › "}
                  </span>
                )}
                {i === path.length - 1 ? <span aria-current="step">{shortTitle(s)}</span> : <GuideLink href={stepHref(s.id, ids.slice(0, i))}>{shortTitle(s)}</GuideLink>}
              </span>
            ))}
          </nav>
        )}

        <article className={`card contribute__card${step.id === "start" ? " contribute__card--start" : ""}`} key={step.id}>
          <div className="contribute__head">
            {parent ? (
              <GuideLink href={stepHref(parent.id, ids.slice(0, -2))} className="button button--outline button--primary contribute__back">
                ← Back: change my answer
              </GuideLink>
            ) : (
              <span />
            )}
            <a
              className="button button--outline button--secondary contribute__ask"
              href={askQuestionUrl(WEBSITE_REPO, step, location.href)}
              target="_blank"
              rel="noreferrer"
              title="Something unclear or missing on this step? Ask on GitHub"
            >
              ? Ask a question
            </a>
          </div>
          <h2 className="contribute__title">{step.title}</h2>
          {step.callout && (
            <div className={`alert contribute__callout contribute__callout--${step.callout.kind} alert--${step.callout.kind === "note" ? "info" : "warning"}`} role="note">
              <Markdown text={step.callout.text} source="README.md" />
            </div>
          )}
          {step.body && <Markdown text={step.body} source="README.md" />}
          {step.widget && <StepWidget widget={step.widget} />}
          {step.links.length > 0 && (
            <div className="contribute__links">
              <h3>Useful links</h3>
              <ul>
                {step.links.map((l) => (
                  <li key={l.label + l.href}>
                    <GuideLink href={resolveLink(l.href, targets).href}>{l.label}</GuideLink>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {step.choices.length > 0 ? (
            <section className="contribute__next" aria-label="Next step">
              <h3>{step.choices.length === 1 ? "Next step" : "Next step: choose the answer that fits"}</h3>
              <ul className={`contribute__choices${step.choices.some((c) => c.icon) ? " contribute__choices--cards" : ""}`}>
                {[...step.choices.filter((c) => c.primary), ...step.choices.filter((c) => !c.primary)].map((c) => (
                  <li key={c.to + c.label} className={c.primary ? "contribute__primary" : undefined}>
                    <a
                      className={`contribute__choice${c.primary ? " contribute__choice--primary" : ""}`}
                      href={stepHref(c.to, ids)}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(stepHref(c.to, ids));
                      }}
                    >
                      {c.icon && <ChoiceIconView icon={c.icon} />}
                      <span className="contribute__choice-label">
                        {c.primary && <span className="badge badge--primary contribute__usual">Usual next step</span>}
                        {c.label}
                        {"\u00a0→"}
                      </span>
                      {c.help && <span className="contribute__choice-help">{c.help}</span>}
                      {(c.youGet || c.communityGets) && (
                        <span className="contribute__gains">
                          {c.youGet && (
                            <span>
                              <strong>You get:</strong> {c.youGet}
                            </span>
                          )}
                          {c.communityGets && (
                            <span>
                              <strong>Everyone gets:</strong> {c.communityGets}
                            </span>
                          )}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="contribute__end muted">End of this path. Go back to change an answer, or start over.</p>
          )}
        </article>
        {step.id !== "start" && (
          <p className="small">
            <GuideLink href={stepHref("start")}>Start over</GuideLink>
            {" · "}
            <GuideLink href={stepHref("contact")}>Talk to the team</GuideLink>
          </p>
        )}
      </div>
    </GuideContext.Provider>
  );
}

const ICONS: Record<ChoiceIcon, LucideIcon> = {
  model: ChartColumn,
  tasks: ListChecks,
  dataset: Database,
  results: RefreshCw,
  explore: Search,
  compute: Server,
  other: MessageCircle,
};

function ChoiceIconView({ icon }: { icon: ChoiceIcon }) {
  const Icon = ICONS[icon];
  return (
    <span className="contribute__icon" aria-hidden>
      <Icon size={26} strokeWidth={1.75} />
    </span>
  );
}

/** A breadcrumb label: the step title without a trailing question. */
const shortTitle = (s: Step) => (s.id === "start" ? "Contribute" : s.title.replace(/\?$/, ""));

function StepWidget({ widget }: { widget: Widget }) {
  switch (widget) {
    case "datasets":
      return <DatasetList />;
    case "matrix":
      return <RunMatrix />;
    case "transfer":
      return <TransferMatrix />;
    case "compute":
      return <ComputeEstimate />;
    case "runLocal":
      return <RunScript where="local" />;
    case "runCluster":
      return <RunScript where="cluster" />;
    case "stats":
      return <StatsCommands />;
    case "submit":
      return <SubmitPanel />;
    case "contact":
      return <Contacts />;
    case "modelCheck":
      return <ModelCheck />;
  }
}

export function CodeBlock({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="contribute__cmd">
      {label && <div className="contribute__cmd-label">{label}</div>}
      <div className="contribute__cmd-body">
        <pre>
          <code>{text}</code>
        </pre>
        <button
          type="button"
          className="button button--sm button--secondary"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

const fullDatasets = (o: Overview) => o.datasets.filter((d) => d.registered && !d.name.endsWith("-demo"));

/** Every registered dataset: access, tasks, results. */
function DatasetList() {
  const { overview } = useGuide();
  return (
    <section className="contribute__widget" aria-label="Datasets in MEDS-DEV">
      <div className="table-scroll">
        <table className="contribute__table">
          <thead>
            <tr>
              <th>Dataset</th>
              <th>Access</th>
              <th>Tasks</th>
              <th>Accepted results</th>
            </tr>
          </thead>
          <tbody>
            {fullDatasets(overview).map((d) => (
              <tr key={d.name}>
                <td>
                  <GuideLink href={entityHref("dataset", "dataset", d.name)}>{d.name}</GuideLink>
                </td>
                <td className="small">{d.accessPolicy ? (ACCESS[d.accessPolicy] ?? d.accessPolicy) : "–"}</td>
                <td>{d.supportedTasks}</td>
                <td>{d.results}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Adds a dataset column: a select of the datasets not shown yet. */
function AddDataset({ shown, onAdd, label = "Add a dataset" }: { shown: string[]; onAdd: (d: string) => void; label?: string }) {
  const { overview } = useGuide();
  const rest = fullDatasets(overview).filter((d) => !shown.includes(d.name));
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <select value="" onChange={(e) => e.target.value && onAdd(e.target.value)} disabled={!rest.length}>
        <option value="">{rest.length ? "Choose…" : "All datasets are shown"}</option>
        {rest.map((d) => (
          <option key={d.name} value={d.name}>
            {d.name} ({d.supportedTasks} tasks{d.accessPolicy ? `, ${(ACCESS[d.accessPolicy] ?? d.accessPolicy).toLowerCase()}` : ""})
          </option>
        ))}
      </select>
    </label>
  );
}

/** Registered tasks that one of `columns` defines (every task with `all`), filtered by `q`. */
function useTaskRows(columns: string[], q: string, all = false) {
  const { overview } = useGuide();
  return useMemo(() => {
    const k = q.trim().toLowerCase();
    return overview.tasks.filter((t) => t.registered && (all || t.supportedDatasets.some((d) => columns.includes(d))) && (!k || t.name.toLowerCase().includes(k)));
  }, [overview, columns, q, all]);
}

/**
 * The runs to do: one column per dataset the reader adds, one row per task. A task a dataset does not define
 * is greyed out; every other cell starts ticked, so "all tasks of these datasets" is the default.
 */
function RunMatrix() {
  const { sel, setSel, overview } = useGuide();
  const [q, setQ] = useState("");
  const rows = useTaskRows(sel.datasets, q);
  const runs = selectedRuns(sel, overview.tasks);
  const total = [...runs.values()].reduce((n, ts) => n + ts.length, 0);
  const off = new Set(sel.off);
  type Row = (typeof rows)[number];
  const supported = (t: Row, d: string) => t.supportedDatasets.includes(d);
  const toggleColumn = (d: string, on: boolean) => setSel(setPairs(sel, rows.filter((t) => supported(t, d)).map((t): [string, string] => [t.name, d]), on));
  const toggleRow = (t: Row, on: boolean) => setSel(setPairs(sel, sel.datasets.filter((d) => supported(t, d)).map((d): [string, string] => [t.name, d]), on));

  return (
    <section className="contribute__widget" aria-label="Datasets and tasks to run">
      <div className="contribute__fields">
        <AddDataset shown={sel.datasets} onAdd={(d) => setSel({ ...sel, datasets: [...sel.datasets, d] })} />
        {sel.datasets.length > 0 && (
          <label className="field">
            <span className="field__label">Filter tasks</span>
            <input className="search" type="search" value={q} placeholder="e.g. mortality" onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
        {sel.datasets.length > 0 && (
          <button type="button" className="button button--sm button--link" onClick={() => setSel({ ...EMPTY_SELECTION, off: sel.off.filter((k) => k.endsWith(`\u0000${NEW}`)) })}>
            Clear
          </button>
        )}
      </div>
      {sel.datasets.length === 0 ? (
        <p className="muted">Add the datasets you can run on. Every task they define is selected; untick what you want to leave out.</p>
      ) : (
        <>
          <p className="contribute__summary">
            <strong>{total}</strong> run{total === 1 ? "" : "s"} selected: {[...runs].map(([d, ts]) => `${d} ${ts.length}`).join(", ") || "none"}.
          </p>
          <div className="table-scroll contribute__matrix-wrap">
            <table className="contribute__matrix">
              <thead>
                <tr>
                  <th>Task</th>
                  {sel.datasets.map((d) => {
                    const cells = rows.filter((t) => supported(t, d));
                    const allOn = cells.length > 0 && cells.every((t) => !off.has(pairKey(t.name, d)));
                    return (
                      <th key={d}>
                        <div className="contribute__colhead">
                          <span>{d}</span>
                          <button
                            type="button"
                            className="contribute__x"
                            title={`Remove ${d}`}
                            onClick={() => setSel({ datasets: sel.datasets.filter((x) => x !== d), off: sel.off.filter((k) => !k.endsWith(`\u0000${d}`)) })}
                          >
                            ×
                          </button>
                        </div>
                        <label className="contribute__all">
                          <input type="checkbox" checked={allOn} onChange={(e) => toggleColumn(d, e.target.checked)} /> all
                        </label>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => {
                  const rowOn = sel.datasets.filter((d) => supported(t, d)).every((d) => !off.has(pairKey(t.name, d)));
                  return (
                    <tr key={t.name}>
                      <th scope="row">
                        <label className="contribute__rowhead">
                          <input type="checkbox" checked={rowOn} onChange={(e) => toggleRow(t, e.target.checked)} title="On every dataset" />
                          <GuideLink href={entityHref("task", "task", t.name)}>{t.name}</GuideLink>
                        </label>
                      </th>
                      {sel.datasets.map((d) =>
                        supported(t, d) ? (
                          <td key={d} className="contribute__cell">
                            <input
                              type="checkbox"
                              aria-label={`${t.name} on ${d}`}
                              checked={!off.has(pairKey(t.name, d))}
                              onChange={(e) => setSel(setPairs(sel, [[t.name, d]], e.target.checked))}
                            />
                          </td>
                        ) : (
                          <td key={d} className="contribute__cell contribute__cell--na" title={`${t.name} is not defined on ${d}`}>
                            –
                          </td>
                        ),
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** The tasks picked to port to a new dataset (kept under the pseudo-dataset `NEW`, ticked = in `off`). */
function usePortedTasks(): [string[], (task: string, on: boolean) => void] {
  const { sel, setSel } = useGuide();
  const picked = sel.off.filter((k) => k.endsWith(`\u0000${NEW}`)).map((k) => k.split("\u0000")[0]);
  const toggle = (task: string, on: boolean) => {
    const key = pairKey(task, NEW);
    setSel({ ...sel, off: on ? [...sel.off.filter((k) => k !== key), key] : sel.off.filter((k) => k !== key) });
  };
  return [picked, toggle];
}

/**
 * For a new dataset: which existing tasks may transfer. Columns are existing datasets to compare with; a task
 * that many datasets already define uses predicates most datasets can express, so it comes first. The last
 * column picks the tasks to port.
 */
function TransferMatrix() {
  const { overview } = useGuide();
  const [columns, setColumns] = useState<string[]>(() => fullDatasets(overview).slice(0, 3).map((d) => d.name));
  const [q, setQ] = useState("");
  const [picked, toggle] = usePortedTasks();
  const pickedSet = new Set(picked);
  const rows = useTaskRows(columns, q, true)
    .map((t) => ({ t, n: t.supportedDatasets.length }))
    .sort((a, b) => b.n - a.n || a.t.name.localeCompare(b.t.name));

  return (
    <section className="contribute__widget" aria-label="Tasks that may transfer">
      <div className="contribute__fields">
        <AddDataset shown={columns} onAdd={(d) => setColumns([...columns, d])} label="Compare with a dataset" />
        <label className="field">
          <span className="field__label">Filter tasks</span>
          <input className="search" type="search" value={q} placeholder="e.g. readmission" onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>
      <p className="contribute__summary">
        <strong>{picked.length}</strong> task{picked.length === 1 ? "" : "s"} picked to port. Tasks that most datasets define come first.
      </p>
      <div className="table-scroll contribute__matrix-wrap">
        <table className="contribute__matrix">
          <thead>
            <tr>
              <th>Task</th>
              <th title="How many MEDS-DEV datasets define it">Datasets</th>
              {columns.map((d) => (
                <th key={d}>
                  <div className="contribute__colhead">
                    <span>{d}</span>
                    <button type="button" className="contribute__x" title={`Remove ${d}`} onClick={() => setColumns(columns.filter((x) => x !== d))}>
                      ×
                    </button>
                  </div>
                </th>
              ))}
              <th className="contribute__yours">Port to mine</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, n }) => (
              <tr key={t.name}>
                <th scope="row">
                  <GuideLink href={entityHref("task", "task", t.name)}>{t.name}</GuideLink>
                </th>
                <td>{n}</td>
                {columns.map((d) => (
                  <td key={d} className={`contribute__cell${t.supportedDatasets.includes(d) ? "" : " contribute__cell--na"}`}>
                    {t.supportedDatasets.includes(d) ? "✓" : "–"}
                  </td>
                ))}
                <td className="contribute__cell contribute__yours">
                  <input type="checkbox" aria-label={`Port ${t.name}`} checked={pickedSet.has(t.name)} onChange={(e) => toggle(t.name, e.target.checked)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Summary and cohort stats commands for the new dataset and the tasks picked to port. */
function StatsCommands() {
  const [tasks] = usePortedTasks();
  const [name, setName] = useSessionState("meds-dev:contribute:new-dataset", "");
  return (
    <section className="contribute__widget" aria-label="Stats commands">
      <label className="field">
        <span className="field__label">Your dataset's MEDS-DEV name</span>
        <input value={name} placeholder="e.g. MY-HOSPITAL" onChange={(e) => setName(e.target.value)} />
      </label>
      <p className="small muted">
        {tasks.length
          ? `${tasks.length} task${tasks.length === 1 ? "" : "s"} picked in the previous step.`
          : "No task picked in the previous step: the commands use a placeholder."}
      </p>
      <CodeBlock text={statsScript(name, tasks)} />
    </section>
  );
}

/** Is the model in MEDS-DEV? Picking it also sets the model for the later steps. */
function ModelCheck() {
  const { overview, model, setModel } = useGuide();
  const [q, setQ] = useState(model);
  const key = q.trim().toLowerCase();
  const registered = overview.models.filter((m) => m.registered);
  const exact = registered.find((m) => m.name.toLowerCase() === key || m.displayName?.toLowerCase() === key);
  const near = key ? registered.filter((m) => m !== exact && (m.name.toLowerCase().includes(key) || m.displayName?.toLowerCase().includes(key))) : [];
  useEffect(() => {
    if (exact) setModel(exact.name);
  }, [exact, setModel]);

  return (
    <section className="contribute__widget" aria-label="Is my model in MEDS-DEV">
      <label className="field">
        <span className="field__label">Search MEDS-DEV's {registered.length} models by name</span>
        <input className="search" type="search" list="contribute-models" placeholder="e.g. meds_tab/lr or MOTOR" value={q} onChange={(e) => setQ(e.target.value)} />
        <datalist id="contribute-models">
          {registered.map((m) => (
            <option key={m.name} value={m.name}>
              {m.displayName}
            </option>
          ))}
        </datalist>
      </label>
      {key && exact && (
        <p className="contribute__result">
          <strong>Found:</strong> <GuideLink href={entityHref("model", "model", exact.name)}>{exact.displayName ?? exact.name}</GuideLink> (
          <code>{exact.name}</code>), {exact.results} accepted result{exact.results === 1 ? "" : "s"}. Open its page to see the package version its{" "}
          <code>requirements.txt</code> pins, and compare with yours.
        </p>
      )}
      {key && !exact && (
        <p className="contribute__result">
          <strong>No model with that name.</strong>
          {near.length > 0 && " Similar: "}
          {near.slice(0, 8).map((m, i) => (
            <span key={m.name}>
              {i > 0 && ", "}
              <GuideLink href={entityHref("model", "model", m.name)}>{m.displayName ?? m.name}</GuideLink>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/** A model picker over the registered models (shared across steps). */
function ModelSelect({ label = "Model" }: { label?: string }) {
  const { overview, model, setModel } = useGuide();
  const registered = overview.models.filter((m) => m.registered);
  return (
    <label className="field">
      <span className="field__label">{label}</span>
      <select value={model} onChange={(e) => setModel(e.target.value)}>
        <option value="">Choose a model…</option>
        {model && !registered.some((m) => m.name === model) && <option value={model}>{model}</option>}
        {registered.map((m) => (
          <option key={m.name} value={m.name}>
            {m.displayName ? `${m.displayName} (${m.name})` : m.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The chosen model's recorded compute, applied to the selected runs. */
function useEstimate(): RunEstimate[] {
  const { rows, sel, overview, model } = useGuide();
  return useMemo(() => {
    if (!model) return [];
    const accepted = rows.filter((r) => r.source === "accepted" && !r.isDemo);
    return estimateRuns(modelCompute(accepted, model), selectedRuns(sel, overview.tasks));
  }, [rows, sel, overview, model]);
}

const dur = (s: number | undefined) => (s === undefined ? "–" : formatDuration(s));

function ComputeEstimate() {
  const { model, sel, overview } = useGuide();
  const est = useEstimate();
  const runs = selectedRuns(sel, overview.tasks);
  const total = est.reduce((s, e) => s + (e.total ?? 0), 0);
  return (
    <section className="contribute__widget" aria-label="Compute estimate">
      <div className="contribute__fields">
        <ModelSelect label="Model (yours, or the closest one in MEDS-DEV)" />
      </div>
      {!runs.size && (
        <p className="muted">
          No runs selected yet: pick datasets and tasks in <GuideLink href={stepHref("model-data")}>Which datasets and tasks</GuideLink>.
        </p>
      )}
      {!model && runs.size > 0 && <p className="muted">Choose a model to see what the selected runs cost it.</p>}
      {model && runs.size > 0 && (
        <>
          <div className="table-scroll">
            <table className="contribute__table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th title="Selected tasks; how many have this model's own run recorded">Tasks (recorded)</th>
                  <th title="One task's run: its labels, training and prediction. Median, and fastest to slowest">One task</th>
                  <th title="Dataset-level steps such as pretraining: run once, shared by every task">Shared, once</th>
                  <th title="Shared steps once, plus each selected task's run (its own record, else the mean), one after another">Total</th>
                  <th title="Largest peak memory of a run or of the shared steps">Peak memory</th>
                  <th>Hardware it ran on</th>
                </tr>
              </thead>
              <tbody>
                {est.map((e) => (
                  <tr key={e.dataset}>
                    <td>
                      {e.dataset}
                      {e.borrowed && e.perTask && (
                        <span className="muted small" title="No record on this dataset: from the model's runs on its other datasets">
                          {" "}
                          (from other datasets)
                        </span>
                      )}
                    </td>
                    <td>
                      {e.tasks} ({e.recorded})
                    </td>
                    <td>
                      {e.perTask ? (
                        <>
                          {formatDuration(e.perTask.median)}{" "}
                          <span className="muted small">
                            ({formatDuration(e.perTask.min)}–{formatDuration(e.perTask.max)})
                          </span>
                        </>
                      ) : (
                        "no record"
                      )}
                    </td>
                    <td>{dur(e.shared)}</td>
                    <td>
                      <strong>{dur(e.total)}</strong>
                    </td>
                    <td>{e.memory !== undefined ? formatBytes(e.memory) : "–"}</td>
                    <td className="small">{e.hardware.join("; ") || "–"}</td>
                  </tr>
                ))}
              </tbody>
              {est.length > 1 && (
                <tfoot>
                  <tr>
                    <th>All datasets</th>
                    <th>{est.reduce((s, e) => s + e.tasks, 0)}</th>
                    <th />
                    <th />
                    <th>{total ? formatDuration(total) : "–"}</th>
                    <th colSpan={2} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <p className="small muted">
            From the job accounting that accepted results carry. The total runs the tasks one after another, as the generated scripts do; datasets can run
            in parallel on a cluster. Datasets differ in size, so numbers borrowed from other datasets are a rough guide.
          </p>
        </>
      )}
    </section>
  );
}

function RunScript({ where }: { where: "local" | "cluster" }) {
  const { model, sel, overview } = useGuide();
  const runs = selectedRuns(sel, overview.tasks);
  const est = useEstimate();
  const [hours, setHours] = useState("");
  const fixed = Number(hours) > 0 ? Number(hours) : undefined;
  const hoursBy = new Map(
    est.flatMap((e): [string, number][] => (fixed !== undefined ? [[e.dataset, fixed]] : e.total !== undefined ? [[e.dataset, (e.total / 3600) * 1.5]] : [])),
  );
  const [gpus, setGpus] = useState(1);
  const [cpus, setCpus] = useState(8);
  const [mem, setMem] = useState(64);
  const slurm = slurmScripts(model, runs, { hoursBy, gpus, cpus, memGb: mem });
  const summary = runs.size ? [...runs].map(([d, ts]) => `${d} (${ts.length} tasks)`).join(", ") : "none selected";

  return (
    <section className="contribute__widget" aria-label="Run commands">
      <div className="contribute__fields">
        <ModelSelect />
        {where === "cluster" && (
          <>
            <label className="field field--narrow">
              <span className="field__label">GPUs</span>
              <input type="number" min={0} value={gpus} onChange={(e) => setGpus(Number(e.target.value))} />
            </label>
            <label className="field field--narrow">
              <span className="field__label">CPUs</span>
              <input type="number" min={1} value={cpus} onChange={(e) => setCpus(Number(e.target.value))} />
            </label>
            <label className="field field--narrow">
              <span className="field__label">Memory (GB)</span>
              <input type="number" min={1} value={mem} onChange={(e) => setMem(Number(e.target.value))} />
            </label>
            <label className="field field--narrow" title="The --time of each job. Empty: 1.5× the compute estimate of its dataset, or 24 h without one">
              <span className="field__label">Hours per job</span>
              <input type="number" min={1} value={hours} placeholder="auto" onChange={(e) => setHours(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <p className="small">
        Runs: {summary}. <GuideLink href={stepHref("model-data")}>Change them</GuideLink>. Replace each <code>/path/to/…/MEDS</code> with where that dataset
        is built.
      </p>
      {where === "local" ? (
        <CodeBlock label="run_meds_dev.sh" text={localScript(model, runs)} />
      ) : (
        <>
          <CodeBlock label="meds_dev_job.sh: one job runs one dataset" text={slurm.job} />
          <CodeBlock label="Submit: one job per dataset; --time is each job's time limit" text={slurm.submit} />
        </>
      )}
    </section>
  );
}

/** The `meds-dev-submit` command, or, without a command line, one result through the issue form. */
function SubmitPanel() {
  const [results, setResults] = useState("");
  const [modelDir, setModelDir] = useState("");
  const [reason, setReason] = useState("new");
  const [notes, setNotes] = useState("");
  const [dryRun, setDryRun] = useState(true);
  const [mode, setMode] = useState<"cli" | "browser">("cli");
  const cmd = submitCommand({ results, modelDir, reason, notes, dryRun });
  const TABS: [typeof mode, string][] = [
    ["cli", "With meds-dev-submit (recommended)"],
    ["browser", "In the browser, a few results"],
  ];

  return (
    <section className="contribute__widget" aria-label="Submit">
      <ul className="tabs contribute__tabs" role="tablist">
        {TABS.map(([m, label]) => (
          <li
            key={m}
            role="tab"
            tabIndex={0}
            aria-selected={mode === m}
            className={`tabs__item${mode === m ? " tabs__item--active" : ""}`}
            onClick={() => setMode(m)}
            onKeyDown={(e) => e.key === "Enter" && setMode(m)}
          >
            {label}
          </li>
        ))}
      </ul>
      {mode === "cli" ? (
        <>
          <div className="contribute__fields">
            <label className="field">
              <span className="field__label">Result files or folders (one per line)</span>
              <textarea rows={2} value={results} placeholder="results/" onChange={(e) => setResults(e.target.value)} />
              <span className="muted small">Use * or ? for wildcards. Enter paths without quotes.</span>
            </label>
            <label className="field" title="Only if the model is not in MEDS-DEV yet: its folder, with model.yaml and README.md">
              <span className="field__label">Model folder (new model only)</span>
              <input value={modelDir} placeholder="src/MEDS_DEV/models/my_model" onChange={(e) => setModelDir(e.target.value)} />
            </label>
            <label className="field">
              <span className="field__label">Reason</span>
              <select value={reason} onChange={(e) => setReason(e.target.value)}>
                {SUBMIT_REASONS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field contribute__notes">
              <span className="field__label">Notes for reviewers (public, 280 characters)</span>
              <input value={notes} maxLength={280} placeholder="e.g. 1× A100 80GB, seed 0" onChange={(e) => setNotes(e.target.value)} />
            </label>
            <label className="contribute__check">
              <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} /> Dry run: only print what it would open. Untick to submit.
            </label>
          </div>
          <CodeBlock text={cmd} />
        </>
      ) : (
        <BrowserSubmit />
      )}
    </section>
  );
}

interface Checked {
  name: string;
  json: string;
  row?: ResultRow;
  problems: string[];
}

/** Choose packed result files: they are checked here, and each opens GitHub's result form filled in. */
function BrowserSubmit() {
  const { overview, repo } = useGuide();
  const [files, setFiles] = useState<Checked[]>([]);
  const check = async (list: FileList | null) => {
    const out: Checked[] = [];
    for (const f of Array.from(list ?? [])) {
      const text = await f.text();
      try {
        const raw = JSON.parse(text) as unknown;
        const row = toRow(raw, { id: `drop:${f.name}`, source: "local", sourceRef: f.name });
        const problems = [...row.problems];
        const task = overview.tasks.find((t) => t.name === row.task && t.registered);
        if (!overview.datasets.some((d) => d.name === row.dataset && d.registered)) problems.push(`dataset ${row.dataset} is not in MEDS-DEV`);
        if (!task) problems.push(`task ${row.task} is not in MEDS-DEV`);
        else if (!task.supportedDatasets.includes(row.dataset.replace(/-demo$/, ""))) problems.push(`task ${row.task} does not list ${row.dataset}`);
        if (!overview.models.some((m) => m.name === row.model && m.registered)) problems.push(`model ${row.model} is not in MEDS-DEV (merge its pull request first)`);
        out.push({ name: f.name, json: JSON.stringify(raw), row, problems });
      } catch {
        out.push({ name: f.name, json: "", problems: ["not valid JSON"] });
      }
    }
    setFiles(out);
  };
  return (
    <div>
      <p className="small">
        Choose result files packed by <code>meds-dev-pack-result</code>. They are checked here, in your browser; nothing is uploaded. Each button opens
        GitHub's result form already filled in, to submit as yourself.
      </p>
      <input type="file" accept=".json,application/json" multiple onChange={(e) => void check(e.target.files)} />
      {files.length > 0 && (
        <ul className="contribute__drops">
          {files.map((f) => {
            const url = f.row && !f.problems.length ? prefilledResultIssue(repo, f.row, f.json) : null;
            return (
              <li key={f.name}>
                <code>{f.name}</code>
                {f.row && ` ${f.row.model} · ${f.row.dataset} · ${f.row.task} `}
                {f.problems.length ? (
                  <span className="contribute__bad">✗ {f.problems.join("; ")}</span>
                ) : url ? (
                  <a className="button button--sm button--primary" href={url} target="_blank" rel="noreferrer">
                    Open the filled-in issue
                  </a>
                ) : (
                  <span className="contribute__bad">too large for a link: use meds-dev-submit</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const CONTACTS: [string, string, string][] = [
  ["github", "GitHub issues (preferred)", "Questions, bugs and proposals, in public: the answer helps the next person too"],
  ["discussions", "GitHub Discussions (preferred)", "Open-ended ideas, e.g. a new modality"],
  ["slack", "Slack", "Chat with the team and other contributors"],
  ["email", "Email: mm6677@cumc.columbia.edu", "Only for what cannot be public, e.g. data access"],
];

function Contacts() {
  const { targets } = useGuide();
  return (
    <ul className="contribute__contacts contribute__widget">
      {CONTACTS.map(([key, label, help]) => (
        <li key={key}>
          <GuideLink href={resolveLink(`contact:${key}`, targets).href}>
            <strong>{label}</strong>
          </GuideLink>
          <span className="muted small"> {help}</span>
        </li>
      ))}
    </ul>
  );
}
