/**
 * Where to reach the MEDS-DEV team (the Contribute guide's "Talk to the team"). A `null` value is shown as
 * "coming soon" (not clickable) until it is filled in here.
 */
export const CONTACT = {
  /** GitHub issues on MEDS-DEV: public questions and proposals. */
  github: "https://github.com/Medical-Event-Data-Standard/MEDS-DEV/issues" as string | null,
  /** GitHub Discussions on MEDS-DEV. */
  discussions: "https://github.com/Medical-Event-Data-Standard/MEDS-DEV/discussions" as string | null,
  /** An invitation link to the team's Slack workspace. */
  slack: null as string | null,
  /** The team's email, as a `mailto:` link: for what cannot be public (GitHub issues or Discussions preferred). */
  email: "mailto:mm6677@cumc.columbia.edu" as string | null,
};

/**
 * Links to Ask-MEDS, in one place. Ask-MEDS is not public yet, so every link is a PLACEHOLDER:
 * while a value is `null` the site shows the link as "coming soon" (not clickable). Fill in a URL here
 * and every page that uses it becomes a real link.
 *
 * The per-task and per-dataset links get the MEDS-DEV name; return null to keep the placeholder.
 */
export const ASK_MEDS = {
  /** The Ask-MEDS app or landing page. */
  home: null as string | null,
  /** Documentation: how Ask-MEDS works. */
  docs: null as string | null,
  /** Documentation: submitting an Ask-MEDS result to MEDS-DEV (docs/meds-dev.md in Ask-MEDS). */
  submitGuide: null as string | null,
  /** Run a MEDS-DEV task in Ask-MEDS ("Bring an ACES config" with the task preselected). */
  runTask: (_task: string): string | null => null,
  /** Open a dataset in Ask-MEDS (one Ask-MEDS knows through `meds_dev:` in its datasets.yaml). */
  openDataset: (_dataset: string): string | null => null,
};
