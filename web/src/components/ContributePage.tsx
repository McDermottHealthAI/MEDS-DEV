import { useMemo, useState, type ReactNode } from "react";
import guideYaml from "../content/contribute.yaml?raw";
import { ASK_MEDS, CONTACT } from "../content/links";
import { SUBMIT_REASONS, parseGuide, resolveLink, submitCommand, trail, type LinkTargets, type Step, type Widget } from "../data/contribute";
import { formatBytes, formatDuration } from "../data/cost";
import { modelCompute } from "../data/modelCompute";
import { buildOverview, type Overview } from "../data/overview";
import type { Registry, ResultRow } from "../data/types";
import { navigateTo, useQueryState, viewSearch } from "../queryState";
import { Markdown } from "./Markdown";

/** Parsed once: the file is bundled at build time. */
const GUIDE = parseGuide(guideYaml);

const ACCESS: Record<string, string> = {
  public_with_approval: "Public, after an approval (e.g. a PhysioNet credential)",
  public_unrestricted: "Public, no restrictions",
  institutional: "Only within one institution",
  private_single_use: "Only one group or project",
  other: "Other (see the dataset's access details)",
};

const stepHref = (id: string) => viewSearch(location.search, { view: "contribute", step: id === "start" ? undefined : id });

function GuideLink({ href, children }: { href: string | null; children: ReactNode }) {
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
        onClick={(e) => {
          e.preventDefault();
          navigateTo(href);
        }}
      >
        {children}
      </a>
    );
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/**
 * The Contribute guide (`?view=contribute&step=<id>`): one step of the decision tree in
 * `content/contribute.yaml` at a time, with the path so far, the step's live panel, and its choices.
 */
export function ContributePage({ registry, rows, repo }: { registry: Registry; rows: ResultRow[]; repo: string }) {
  const [stepParam] = useQueryState("step", "start");
  const step = GUIDE.steps.get(stepParam) ?? GUIDE.steps.get("start");
  const path = useMemo(() => trail(GUIDE, step?.id ?? "start"), [step]);
  const overview = useMemo(() => buildOverview(registry, rows), [registry, rows]);
  const targets: LinkTargets = useMemo(
    () => ({
      repo,
      contact: CONTACT,
      askMeds: Object.fromEntries(Object.entries(ASK_MEDS).filter(([, v]) => typeof v !== "function")) as Record<string, string | null>,
    }),
    [repo],
  );

  if (!step) return <p className="alert alert--danger">The contribute guide is empty: {GUIDE.problems.join("; ")}</p>;

  return (
    <div className="contribute">
      {GUIDE.problems.length > 0 && (
        <div className="alert alert--warning" role="alert">
          Problems in content/contribute.yaml: {GUIDE.problems.join("; ")}
        </div>
      )}
      {path.length > 1 && (
        <nav className="contribute__trail" aria-label="Your path">
          {path.map((s, i) => (
            <span key={s.id}>
              {i > 0 && <span className="contribute__sep" aria-hidden> › </span>}
              {i === path.length - 1 ? (
                <span aria-current="step">{shortTitle(s)}</span>
              ) : (
                <GuideLink href={stepHref(s.id)}>{shortTitle(s)}</GuideLink>
              )}
            </span>
          ))}
        </nav>
      )}

      <article className="card contribute__card" key={step.id}>
        <h2 className="contribute__title">{step.title}</h2>
        {step.callout && (
          <div className={`alert contribute__callout contribute__callout--${step.callout.kind} alert--${step.callout.kind === "note" ? "info" : "warning"}`} role="note">
            <Markdown text={step.callout.text} source="README.md" />
          </div>
        )}
        {step.body && <Markdown text={step.body} source="README.md" />}
        {step.widget && <StepWidget widget={step.widget} overview={overview} rows={rows} targets={targets} />}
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
        {step.choices.length > 0 && (
          <ul className="contribute__choices">
            {step.choices.map((c) => (
              <li key={c.to + c.label}>
                <a
                  className="contribute__choice"
                  href={stepHref(c.to)}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(stepHref(c.to));
                  }}
                >
                  <span className="contribute__choice-label">{c.label}</span>
                  {c.help && <span className="contribute__choice-help">{c.help}</span>}
                </a>
              </li>
            ))}
          </ul>
        )}
      </article>
      {step.id !== "start" && (
        <p className="small">
          <GuideLink href={stepHref("start")}>Start over</GuideLink>
          {" · "}
          <GuideLink href={stepHref("contact")}>Ask the team</GuideLink>
        </p>
      )}
    </div>
  );
}

/** A breadcrumb label: the step title without a trailing question. */
const shortTitle = (s: Step) => (s.id === "start" ? "Contribute" : s.title.replace(/\?$/, ""));

function StepWidget({ widget, overview, rows, targets }: { widget: Widget; overview: Overview; rows: ResultRow[]; targets: LinkTargets }) {
  switch (widget) {
    case "coverage":
      return <CoverageCheck overview={overview} />;
    case "compute":
      return <ComputeReference overview={overview} rows={rows} />;
    case "submit":
      return <SubmitBuilder />;
    case "contact":
      return <Contacts targets={targets} />;
    case "modelCheck":
      return <ModelCheck overview={overview} />;
  }
}

const entityHref = (view: string, key: string, name: string) => viewSearch(location.search, { view, [key]: name });

/** Pick a dataset to see its access and tasks, or a task to see where it runs and which models ran it. */
function CoverageCheck({ overview }: { overview: Overview }) {
  const datasets = overview.datasets.filter((d) => d.registered && !d.name.endsWith("-demo"));
  const tasks = overview.tasks.filter((t) => t.registered);
  const [ds, setDs] = useState("");
  const [task, setTask] = useState("");
  const d = datasets.find((x) => x.name === ds);
  const t = tasks.find((x) => x.name === task);
  const dsTasks = d ? tasks.filter((x) => x.supportedDatasets.includes(d.name)) : [];

  return (
    <section className="contribute__widget" aria-label="Datasets and tasks">
      <div className="contribute__fields">
        <label className="field">
          <span className="field__label">Dataset ({datasets.length})</span>
          <select value={ds} onChange={(e) => setDs(e.target.value)}>
            <option value="">Choose a dataset…</option>
            {datasets.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field__label">Task ({tasks.length})</span>
          <select value={task} onChange={(e) => setTask(e.target.value)}>
            <option value="">Choose a task…</option>
            {tasks.map((x) => (
              <option key={x.name} value={x.name}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {d && (
        <div className="contribute__result">
          <p>
            <GuideLink href={entityHref("dataset", "dataset", d.name)}>
              <strong>{d.name}</strong>
            </GuideLink>
            {": "}
            access {d.accessPolicy ? (ACCESS[d.accessPolicy] ?? d.accessPolicy).toLowerCase() : "not stated"}. {dsTasks.length} task
            {dsTasks.length === 1 ? "" : "s"} run on it, {d.results} accepted result{d.results === 1 ? "" : "s"}.
          </p>
          {dsTasks.length > 0 && (
            <details>
              <summary>Its tasks</summary>
              <ul className="contribute__tasklist">
                {dsTasks.map((x) => (
                  <li key={x.name}>
                    <GuideLink href={entityHref("task", "task", x.name)}>{x.name}</GuideLink>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {t && (
        <div className="contribute__result">
          <p>
            <GuideLink href={entityHref("task", "task", t.name)}>
              <strong>{t.name}</strong>
            </GuideLink>{" "}
            runs on {t.supportedDatasets.length ? t.supportedDatasets.join(", ") : "no dataset yet"}.
          </p>
          {t.supportedDatasets.length > 0 && (
            <table className="contribute__table">
              <thead>
                <tr>
                  <th>Dataset</th>
                  <th>Models with an accepted result</th>
                </tr>
              </thead>
              <tbody>
                {t.supportedDatasets.map((name) => {
                  const cell = overview.cell(t.name, name);
                  return (
                    <tr key={name}>
                      <td>{name}</td>
                      <td>{cell.models.length ? cell.models.join(", ") : <span className="muted">none yet</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {d && !t.supportedDatasets.includes(d.name) && (
            <p className="alert alert--warning">
              {t.name} does not run on {d.name} yet: its predicates must be defined in {d.name}'s <code>predicates.yaml</code> and {d.name} added to
              the task's <code>supported_datasets</code>.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Is the model already in MEDS-DEV? */
function ModelCheck({ overview }: { overview: Overview }) {
  const [q, setQ] = useState("");
  const key = q.trim().toLowerCase();
  const registered = overview.models.filter((m) => m.registered);
  const exact = registered.find((m) => m.name.toLowerCase() === key || m.displayName?.toLowerCase() === key);
  const near = key && !exact ? registered.filter((m) => m.name.toLowerCase().includes(key) || m.displayName?.toLowerCase().includes(key)) : [];

  return (
    <section className="contribute__widget" aria-label="Is my model in MEDS-DEV">
      <label className="field">
        <span className="field__label">Is your model in MEDS-DEV already?</span>
        <input className="search" type="search" placeholder="Model name, e.g. meds_tab" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      {key && exact && (
        <p className="contribute__result">
          <GuideLink href={entityHref("model", "model", exact.name)}>{exact.displayName ?? exact.name}</GuideLink> is in MEDS-DEV, with {exact.results}{" "}
          accepted result{exact.results === 1 ? "" : "s"}. To add results for it, go to <GuideLink href={stepHref("results")}>Submit or reproduce results</GuideLink>.
        </p>
      )}
      {key && !exact && (
        <p className="contribute__result">
          Not in MEDS-DEV yet{near.length ? "; similar names: " : "."}
          {near.slice(0, 8).map((m, i) => (
            <span key={m.name}>
              {i > 0 && ", "}
              <GuideLink href={entityHref("model", "model", m.name)}>{m.displayName ?? m.name}</GuideLink>
            </span>
          ))}
          {near.length ? "." : ""} Package it as below.
        </p>
      )}
    </section>
  );
}

/** What each model's runs cost, from the results' compute blocks: the reference for planning a run. */
function ComputeReference({ overview, rows }: { overview: Overview; rows: ResultRow[] }) {
  const table = useMemo(() => {
    const accepted = rows.filter((r) => r.source === "accepted" && !r.isDemo);
    return overview.models.flatMap((m) =>
      modelCompute(accepted, m.name).map((d) => ({
        model: m.displayName ?? m.name,
        key: m.name,
        dataset: d.dataset,
        tasks: d.tasks.length,
        wall: d.wall,
        memory: d.memory,
        shared: d.shared[0]?.wallSeconds,
        hardware: d.hardware.join("; "),
      })),
    );
  }, [overview, rows]);

  if (!table.length)
    return (
      <p className="muted contribute__widget">
        No accepted result records its compute yet: be the first, and include the job's accounting when you pack your results.
      </p>
    );
  return (
    <section className="contribute__widget" aria-label="Compute used by existing models">
      <div className="table-scroll">
        <table className="contribute__table">
          <thead>
            <tr>
              <th>Model</th>
              <th>Dataset</th>
              <th title="Tasks with a compute record">Tasks</th>
              <th title="Median wall time of one task's run (labels, training, prediction)">Per task (median)</th>
              <th title="Largest peak memory of a task's run">Peak memory</th>
              <th title="Dataset-level job run once per model and dataset, e.g. pretraining">Pretraining</th>
              <th>Hardware</th>
            </tr>
          </thead>
          <tbody>
            {table.map((r) => (
              <tr key={`${r.key}|${r.dataset}`}>
                <td>
                  <GuideLink href={entityHref("model", "model", r.key)}>{r.model}</GuideLink>
                </td>
                <td>{r.dataset}</td>
                <td>{r.tasks}</td>
                <td>{r.wall ? formatDuration(r.wall.median) : "–"}</td>
                <td>{r.memory ? formatBytes(r.memory.max) : "–"}</td>
                <td>{r.shared !== undefined ? formatDuration(r.shared) : "–"}</td>
                <td className="small">{r.hardware || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Fill in the options and copy the `meds-dev-submit` command. */
function SubmitBuilder() {
  const [results, setResults] = useState("");
  const [modelDir, setModelDir] = useState("");
  const [reason, setReason] = useState("new");
  const [notes, setNotes] = useState("");
  const [yes, setYes] = useState(false);
  const [copied, setCopied] = useState(false);
  const cmd = submitCommand({ results, modelDir, reason, notes, yes });

  return (
    <section className="contribute__widget" aria-label="Build the submit command">
      <div className="contribute__fields">
        <label className="field">
          <span className="field__label">Result files</span>
          <input value={results} placeholder="results/*.json" onChange={(e) => setResults(e.target.value)} />
        </label>
        <label className="field" title="Only if the model is not in MEDS-DEV yet: the folder with model.yaml, README.md and requirements.txt">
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
          <span className="field__label">Notes for reviewers</span>
          <input value={notes} maxLength={280} placeholder="e.g. 1× A100 80GB, seed 0" onChange={(e) => setNotes(e.target.value)} />
        </label>
        <label className="contribute__check">
          <input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} /> Open them for real (<code>--yes</code>); without it, a dry run
        </label>
      </div>
      <div className="contribute__cmd">
        <pre>
          <code>{cmd}</code>
        </pre>
        <button
          type="button"
          className="button button--sm button--secondary"
          onClick={() => {
            void navigator.clipboard?.writeText(cmd).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </section>
  );
}

const CONTACTS: [string, string, string][] = [
  ["slack", "Slack", "Chat with the team and other contributors"],
  ["email", "Email", "For anything that should not be public"],
  ["github", "GitHub issues", "Questions, bugs and proposals, in public"],
  ["discussions", "GitHub Discussions", "Open-ended ideas, e.g. a new modality"],
];

function Contacts({ targets }: { targets: LinkTargets }) {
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
