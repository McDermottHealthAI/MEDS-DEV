import { useEffect, useState } from "react";
import { Blocks, Compass, Info, Mail, Network, Package, Quote, RotateCcw, Scale, Users, Workflow } from "lucide-react";
import aboutMd from "../content/about.md?raw";
import howMd from "../content/about-how.md?raw";
import { CITATION, CONTRIBUTOR_REPOS, LAB, PACKAGES, PRINCIPLES } from "../content/about";
import { CONTACT } from "../content/links";
import { mergeContributors, type Contributor } from "../data/contributors";
import { CodeBlock } from "./ContributePage";
import { Markdown } from "./Markdown";

/** The About page: what MEDS-DEV is, what it is built with, who builds it, and how to cite and reach it. */
export function AboutPage() {
  return (
    <div className="about">
      <section className="about__section">
        <h2>
          <Info aria-hidden size={22} /> What MEDS-DEV is
        </h2>
        <div className="about__lead">
          <Markdown text={aboutMd} source="README.md" />
        </div>
      </section>

      <section className="about__section">
        <h2>
          <Compass aria-hidden size={22} /> Three principles
        </h2>
        <p>What sets MEDS-DEV apart from earlier benchmarks:</p>
        <ol className="about__principles">
          {PRINCIPLES.map((p, i) => {
            const Icon = PRINCIPLE_ICONS[p.icon];
            return (
              <li key={p.title} className="card about__principle">
                <span className="about__principle-icon" aria-hidden>
                  <Icon size={26} strokeWidth={1.75} />
                </span>
                <h3>
                  <span className="about__principle-n">{i + 1}.</span> {p.title}
                </h3>
                <Markdown text={p.text} source="README.md" />
              </li>
            );
          })}
        </ol>
      </section>

      <section className="about__section">
        <h2>
          <Workflow aria-hidden size={22} /> How it works
        </h2>
        <Markdown text={howMd} source="README.md" />
      </section>

      <section className="about__section">
        <h2>
          <Package aria-hidden size={22} /> Packages
        </h2>
        <ul className="about__packages">
          {PACKAGES.map((p) => (
            <li key={p.name} className="card about__package">
              <strong>{p.name}</strong>
              <span className="small">{p.role}</span>
              <span className="small about__package-links">
                {p.links.map((l) => (
                  <a key={l.href} href={l.href} target="_blank" rel="noreferrer">
                    {l.label}
                  </a>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="about__section">
        <h2>
          <Users aria-hidden size={22} /> Who builds it
        </h2>
        <p>
          MEDS-DEV is maintained by the{" "}
          <a href={LAB.href} target="_blank" rel="noreferrer">
            {LAB.name}
          </a>{" "}
          and built by everyone who contributes datasets, tasks, models, results and code. Contributors to{" "}
          {CONTRIBUTOR_REPOS.map((r, i) => (
            <span key={r}>
              {i > 0 && " and "}
              <a href={`https://github.com/${r}/graphs/contributors`} target="_blank" rel="noreferrer">
                {r}
              </a>
            </span>
          ))}
          :
        </p>
        <ContributorList />
      </section>

      <section className="about__section">
        <h2>
          <Quote aria-hidden size={22} /> How to cite
        </h2>
        <p>If you use MEDS-DEV, its results or its recipes, please cite it:</p>
        <CodeBlock text={CITATION} label="BibTeX" />
        <p className="about__note">
          <strong>Paper to come.</strong> A MEDS-DEV paper is in preparation; once it is published, please cite it
          instead, and this entry will be replaced.
        </p>
        <p className="small muted">Each dataset, task and model page also lists what to cite for that entry.</p>
      </section>

      <section className="about__section">
        <h2>
          <Scale aria-hidden size={22} /> License
        </h2>
        <p>
          MEDS-DEV and this website are released under the MIT license (
          <a href="https://github.com/Medical-Event-Data-Standard/MEDS-DEV/blob/main/LICENSE" target="_blank" rel="noreferrer">
            MEDS-DEV
          </a>
          ,{" "}
          <a href="https://github.com/McDermottHealthAI/MEDS-DEV/blob/main/LICENSE" target="_blank" rel="noreferrer">
            website
          </a>
          ). Datasets keep their own access policies, and models their own licenses.
        </p>
      </section>

      <section className="about__section">
        <h2>
          <Mail aria-hidden size={22} /> Contact
        </h2>
        <ul>
          {CONTACT.github && (
            <li>
              <a href={CONTACT.github} target="_blank" rel="noreferrer">
                GitHub issues
              </a>{" "}
              or{" "}
              {CONTACT.discussions && (
                <a href={CONTACT.discussions} target="_blank" rel="noreferrer">
                  Discussions
                </a>
              )}{" "}
              (preferred): public questions help the next person too.
            </li>
          )}
          {CONTACT.email && (
            <li>
              Email <a href={CONTACT.email}>{CONTACT.email.replace(/^mailto:/, "")}</a>, for what cannot be public.
            </li>
          )}
          {CONTACT.slack && (
            <li>
              <a href={CONTACT.slack} target="_blank" rel="noreferrer">
                Slack
              </a>
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}

const PRINCIPLE_ICONS = { reproducible: RotateCcw, decentralized: Network, extensible: Blocks };

type Loaded = { state: "loading" } | { state: "ok"; people: Contributor[] } | { state: "error" };

/** The contributors of `CONTRIBUTOR_REPOS`, read from GitHub's public API when the page opens. */
function ContributorList() {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    let live = true;
    Promise.all(
      CONTRIBUTOR_REPOS.map((r) =>
        fetch(`https://api.github.com/repos/${r}/contributors?per_page=100`).then((res) => (res.ok ? res.json() : [])),
      ),
    )
      .then((lists) => live && setLoaded({ state: "ok", people: mergeContributors(lists) }))
      .catch(() => live && setLoaded({ state: "error" }));
    return () => {
      live = false;
    };
  }, []);
  if (loaded.state === "loading") return <p className="muted small">Loading contributors…</p>;
  if (loaded.state === "error" || !loaded.people.length)
    return <p className="muted small">The list could not be loaded from GitHub; follow the links above.</p>;
  return (
    <ul className="about__people">
      {loaded.people.map((p) => (
        <li key={p.login}>
          <a href={p.url} target="_blank" rel="noreferrer" title={`${p.contributions} contributions`}>
            {p.avatar && <img src={`${p.avatar}${p.avatar.includes("?") ? "&" : "?"}s=64`} alt="" width={32} height={32} loading="lazy" />}
            <span>{p.login}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
