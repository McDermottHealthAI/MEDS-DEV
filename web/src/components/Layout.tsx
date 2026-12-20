import { Fragment, useEffect, useState, type ReactNode } from "react";
import { ASK_MEDS } from "../content/links";
import type { SourceStatus } from "../data/types";
import { navigateTo, viewHref } from "../queryState";
import { AskMedsLink } from "./AskMedsLink";

/** Links into the MEDS website's MEDS-DEV docs and into the MEDS-DEV repository. */
export const MEDS_SITE = "https://medical-event-data-standard.github.io";
export const DOCS = `${MEDS_SITE}/docs/MEDS-DEV`;

/** `explore` is a prototype reached only by its address (`?view=explore`): no navbar tab. */
export type Page =
  | "home"
  | "leaderboard"
  | "datasets"
  | "tasks"
  | "models"
  | "papers"
  | "docs"
  | "api"
  | "contribute"
  | "about"
  | "explore";
export const PAGES: [Page, string][] = [
  ["home", "Overview"],
  ["leaderboard", "Leaderboard"],
  ["datasets", "Datasets"],
  ["tasks", "Tasks"],
  ["models", "Models"],
  ["papers", "Benchmarks & papers"],
  ["docs", "Docs"],
  ["api", "API"],
  ["contribute", "Contribute"],
  ["about", "About"],
];

/** The website's own repository (its old name, MEDS-DEV-Website, redirects here). */
export const WEBSITE_REPO_URL = "https://github.com/McDermottHealthAI/MEDS-DEV";

/** A navbar entry: one of this site's pages, or an external link. */
type NavLink =
  | { label: string; page: Page; href?: never }
  | { label: string; href: string; page?: never };
/** A top-level navbar entry; with `items`, its label opens `page` and hovering it shows the submenu. */
type NavGroup = { label: string; page: Page; items?: NavLink[] };

/** The navbar: few top-level entries, so it fits before collapsing into the menu button. */
export function navGroups(repo: string): NavGroup[] {
  return [
    { label: "Overview", page: "home" },
    {
      label: "Leaderboard",
      page: "leaderboard",
      items: [
        { label: "Leaderboard", page: "leaderboard" },
        { label: "Datasets", page: "datasets" },
        { label: "Tasks", page: "tasks" },
        { label: "Models", page: "models" },
      ],
    },
    { label: "Benchmarks & papers", page: "papers" },
    {
      label: "Contribute",
      page: "contribute",
      items: [
        { label: "How to contribute", page: "contribute" },
        { label: "Docs", page: "docs" },
        { label: "API", page: "api" },
        { label: "MEDS-DEV GitHub", href: `https://github.com/${repo}` },
        { label: "Website GitHub", href: WEBSITE_REPO_URL },
      ],
    },
    { label: "About", page: "about" },
  ];
}

/** Whether `page` is the group's page or one of its items' (the group is then shown as active). */
export function groupHas(group: NavGroup, page: Page): boolean {
  return (
    group.page === page || (group.items ?? []).some((i) => i.page === page)
  );
}

function External({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
      <svg
        width="13.5"
        height="13.5"
        aria-hidden
        viewBox="0 0 24 24"
        className="external-icon"
      >
        <path
          fill="currentColor"
          d="M21 13v10h-21v-19h12v2h-10v15h17v-8h2zm3-12h-10.988l4.035 4-6.977 7.07 2.828 2.828 6.977-7.07 4.125 4.172v-11z"
        />
      </svg>
    </a>
  );
}

/** One dot for all data sources: green when everything loaded, amber with warnings, red on errors. */
function DataStatus({
  statuses,
  onClick,
}: {
  statuses: SourceStatus[];
  onClick: () => void;
}) {
  if (!statuses.length)
    return <span className="data-status muted">Loading data…</span>;
  const errors = statuses.filter((s) => s.state === "error");
  const warnings = statuses.filter((s) => s.warnings?.length);
  const level = errors.length ? "error" : warnings.length ? "warn" : "ok";
  const label = errors.length
    ? `${errors.map((s) => s.label).join(", ")} failed`
    : warnings.length
      ? "Loaded with warnings"
      : "Live data";
  const title = statuses
    .map(
      (s) =>
        `${s.label}: ${s.state}${s.count !== undefined ? ` (${s.count})` : ""}${s.error ? ` - ${s.error}` : ""}`,
    )
    .join("\n");
  return (
    <button
      className={`data-status data-status--${level}`}
      onClick={onClick}
      title={`${title}\n\nClick for details (or press d)`}
    >
      <span className="data-status__dot" aria-hidden /> {label}
    </button>
  );
}

export function Navbar({
  page,
  onNavigate,
  statuses,
  onOpenDebug,
  repo,
}: {
  page: Page;
  onNavigate: (p: Page) => void;
  statuses: SourceStatus[];
  onOpenDebug: () => void;
  repo: string;
}) {
  const href = (p: Page) => viewHref({ view: p === "home" ? undefined : p });
  // Below Infima's 997px breakpoint the navbar links are hidden: a menu button opens them in a panel.
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: KeyboardEvent) =>
      e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);
  const go = (p: Page) => {
    setMenuOpen(false);
    onNavigate(p);
  };
  // A submenu opens on hover or keyboard focus; leaving focus on its link after a click would keep it open.
  const follow = (p: Page) => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    onNavigate(p);
  };
  const groups = navGroups(repo);
  return (
    <nav className="navbar navbar--fixed-top shadow--lw" aria-label="Main">
      <div className="navbar__inner">
        <div className="navbar__items">
          <button
            className="navbar__toggle clean-btn"
            type="button"
            aria-label={menuOpen ? "Close the menu" : "Open the menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((o) => !o)}
          >
            <svg width="26" height="26" viewBox="0 0 30 30" aria-hidden>
              {menuOpen ? (
                <path
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="2"
                  d="M8 8l14 14M22 8L8 22"
                />
              ) : (
                <path
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeMiterlimit="10"
                  strokeWidth="2"
                  d="M4 7h22M4 15h22M4 23h22"
                />
              )}
            </svg>
          </button>
          <a
            className="navbar__brand"
            href={href("home")}
            onClick={(e) => {
              e.preventDefault();
              go("home");
            }}
          >
            <div className="navbar__logo">
              <img
                src={`${import.meta.env.BASE_URL}img/logo.svg`}
                alt="MEDS logo"
              />
            </div>
            <b className="navbar__title">MEDS-DEV</b>
          </a>
          {groups.map((g) => {
            const active = groupHas(g, page);
            const top = (
              <a
                href={href(g.page)}
                className={`navbar__link${g.items ? "" : " navbar__item"}${active ? " navbar__link--active" : ""}`}
                aria-current={g.page === page ? "page" : undefined}
                aria-haspopup={g.items ? "true" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  follow(g.page);
                }}
              >
                {g.label}
              </a>
            );
            if (!g.items) return <Fragment key={g.label}>{top}</Fragment>;
            return (
              <div
                key={g.label}
                className="navbar__item dropdown dropdown--hoverable"
              >
                {top}
                <ul className="dropdown__menu">
                  {g.items.map((i) => (
                    <li key={i.label}>
                      {i.page ? (
                        <a
                          href={href(i.page)}
                          className={`dropdown__link${i.page === page ? " dropdown__link--active" : ""}`}
                          aria-current={i.page === page ? "page" : undefined}
                          onClick={(e) => {
                            e.preventDefault();
                            follow(i.page);
                          }}
                        >
                          {i.label}
                        </a>
                      ) : (
                        <External href={i.href} className="dropdown__link">
                          {i.label}
                        </External>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <div className="navbar__items navbar__items--right">
          <DataStatus statuses={statuses} onClick={onOpenDebug} />
          <AskMedsLink
            href={ASK_MEDS.home}
            className="navbar__item navbar__link"
          >
            Ask-MEDS
          </AskMedsLink>
        </div>
      </div>
      {menuOpen && (
        <>
          <div
            className="mobile-menu__backdrop"
            onClick={() => setMenuOpen(false)}
            aria-hidden
          />
          <div id="mobile-menu" className="mobile-menu">
            <ul className="menu__list">
              {groups.map((g) => (
                <li key={g.label} className="menu__list-item">
                  <a
                    href={href(g.page)}
                    className={`menu__link${g.page === page ? " menu__link--active" : ""}`}
                    aria-current={g.page === page ? "page" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      go(g.page);
                    }}
                  >
                    {g.label}
                  </a>
                  {g.items && (
                    <ul className="menu__list">
                      {g.items
                        .filter((i) => i.page !== g.page)
                        .map((i) => (
                          <li key={i.label} className="menu__list-item">
                            {i.page ? (
                              <a
                                href={href(i.page)}
                                className={`menu__link${i.page === page ? " menu__link--active" : ""}`}
                                aria-current={
                                  i.page === page ? "page" : undefined
                                }
                                onClick={(e) => {
                                  e.preventDefault();
                                  go(i.page);
                                }}
                              >
                                {i.label}
                              </a>
                            ) : (
                              <External href={i.href} className="menu__link">
                                {i.label}
                              </External>
                            )}
                          </li>
                        ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            <ul className="menu__list mobile-menu__external">
              <li className="menu__list-item">
                <AskMedsLink href={ASK_MEDS.home} className="menu__link">
                  Ask-MEDS
                </AskMedsLink>
              </li>
            </ul>
          </div>
        </>
      )}
    </nav>
  );
}

export function Footer({
  repo,
  webRef,
  loadedAt,
  onOpenDebug,
}: {
  repo: string;
  webRef: string;
  loadedAt?: string;
  onOpenDebug: () => void;
}) {
  // Links starting with "?" are this site's own views; the rest open in a new tab.
  const issue = (template: string) =>
    `https://github.com/${repo}/issues/new?template=${template}`;
  const cols: [string, [string, string][]][] = [
    [
      "MEDS-DEV",
      [
        ["Docs", "?view=docs"],
        ["Contributing", `?view=docs&page=CONTRIBUTORS.md`],
        [
          "Templates",
          `?view=docs&page=${encodeURIComponent("templates/README.md")}`,
        ],
        ["API reference", "?view=api"],
      ],
    ],
    [
      "Contribute",
      [
        ["Submit a result", issue("benchmark-result.yml")],
        ["Add a dataset", issue("add-a-dataset.md")],
        ["Add a task", issue("add-a-task.md")],
        ["Add a model", issue("add-a-model.md")],
      ],
    ],
    [
      "Ask-MEDS",
      [
        ["Open Ask-MEDS", ASK_MEDS.home ?? ""],
        ["How Ask-MEDS works", ASK_MEDS.docs ?? ""],
        ["Submit an Ask-MEDS result", ASK_MEDS.submitGuide ?? ""],
      ],
    ],
    [
      "More",
      [
        ["MEDS website", MEDS_SITE],
        ["MEDS-DEV on GitHub", `https://github.com/${repo}`],
        ["MEDS on GitHub", "https://github.com/Medical-Event-Data-Standard"],
      ],
    ],
  ];
  return (
    <footer className="footer footer--dark">
      <div className="container container-fluid">
        <div className="row footer__links">
          {cols.map(([title, links]) => (
            <div key={title} className="col footer__col">
              <div className="footer__title">{title}</div>
              <ul className="footer__items clean-list">
                {links
                  .filter(([, url]) => url)
                  .map(([label, url]) => (
                    <li key={label} className="footer__item">
                      {url.startsWith("?") ? (
                        <a
                          href={url}
                          className="footer__link-item"
                          onClick={(e) => {
                            e.preventDefault();
                            navigateTo(url);
                          }}
                        >
                          {label}
                        </a>
                      ) : (
                        <External href={url} className="footer__link-item">
                          {label}
                        </External>
                      )}
                    </li>
                  ))}
                {links.every(([, url]) => !url) && (
                  <li className="footer__item footer__soon">Coming soon</li>
                )}
              </ul>
            </div>
          ))}
        </div>
        <div className="footer__bottom text--center">
          <div className="footer__copyright">
            Results from <code>{repo}</code> ({webRef}), loaded{" "}
            {loadedAt ? new Date(loadedAt).toLocaleString() : "…"}, build{" "}
            <code>{__BUILD_INFO__.sha.slice(0, 7)}</code>.{" "}
            <button className="link-button" onClick={onOpenDebug}>
              Debug panel
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
