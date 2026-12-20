/** The packages MEDS-DEV is built from or with, shown on the About page. */
export interface AboutPackage {
  name: string;
  role: string;
  links: { label: string; href: string }[];
}

export const LAB = { name: "McDermott Health AI Lab", href: "https://github.com/McDermottHealthAI" };

export const PACKAGES: AboutPackage[] = [
  {
    name: "MEDS",
    role: "The Medical Event Data Standard: the data format every MEDS-DEV dataset is built in",
    links: [
      { label: "Website", href: "https://medical-event-data-standard.github.io/" },
      { label: "GitHub", href: "https://github.com/Medical-Event-Data-Standard/meds" },
    ],
  },
  {
    name: "MEDS-DEV",
    role: "The benchmark itself: dataset recipes, task definitions, model commands and results",
    links: [
      { label: "GitHub", href: "https://github.com/Medical-Event-Data-Standard/MEDS-DEV" },
      { label: "PyPI", href: "https://pypi.org/project/MEDS-DEV/" },
    ],
  },
  {
    name: "ACES",
    role: "Automatic Cohort Extraction System: defines each task and extracts its labels",
    links: [
      { label: "Docs", href: "https://eventstreamaces.readthedocs.io/en/latest/" },
      { label: "GitHub", href: "https://github.com/justin13601/ACES" },
    ],
  },
  {
    name: "meds-evaluation",
    role: "Evaluates a model's predictions the same way for every result",
    links: [{ label: "GitHub", href: "https://github.com/kamilest/meds-evaluation" }],
  },
  {
    name: "MEDS-Transforms",
    role: "Pipelines that build MEDS datasets from their source data",
    links: [{ label: "GitHub", href: "https://github.com/mmcdermott/MEDS_transforms" }],
  },
  {
    name: "meds-algorithm",
    role: "The shared contract and tests for porting a model to MEDS-DEV, with its project template",
    links: [
      { label: "Docs", href: "https://meds-algorithm.readthedocs.io/en/latest/" },
      { label: "GitHub", href: "https://github.com/McDermottHealthAI/meds-algorithm" },
      { label: "Template", href: "https://github.com/McDermottHealthAI/MEDS_algorithm_template" },
    ],
  },
  {
    name: "MEDS-DEV website",
    role: "This website: the leaderboard, the datasets, tasks and models, and the contribute guide",
    links: [{ label: "GitHub", href: "https://github.com/McDermottHealthAI/MEDS-DEV" }],
  },
];

/** The repositories whose contributors the About page lists. */
export const CONTRIBUTOR_REPOS = ["Medical-Event-Data-Standard/MEDS-DEV", "McDermottHealthAI/MEDS-DEV"];

export const CITATION = `@misc{meds_dev,
  title        = {{MEDS-DEV}: Establishing Reproducibility and Comparability in Health {AI}},
  author       = {{MEDS-DEV contributors}},
  howpublished = {\\url{https://github.com/Medical-Event-Data-Standard/MEDS-DEV}},
  note         = {McDermott Health AI Lab}
}`;
