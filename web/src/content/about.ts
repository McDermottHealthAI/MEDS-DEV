/** The packages MEDS-DEV is built from or with, shown on the About page. */
export interface AboutPackage {
  name: string;
  role: string;
  links: { label: string; href: string }[];
}

/** MEDS-DEV's three principles, from its README; `icon` names one of the About page's icons. */
export const PRINCIPLES: { icon: "reproducible" | "decentralized" | "extensible"; title: string; text: string }[] = [
  { icon: "reproducible", title: "Reproducibility first", text: "Every model's training recipe is meant to run on any MEDS dataset, and every task is an [ACES](https://eventstreamaces.readthedocs.io/en/latest/) configuration that can be extracted from any compatible dataset once its data owner maps the predicates it needs. You can take any model listed here and use it as a baseline on your own data." },
  { icon: "decentralized", title: "Decentralized benchmarking", text: "Health data is fragmented: experiments on a dataset have to be run by the people who can access it, not by model authors. Datasets stay where they are, but results, recipes and insights are shared. A model or task profiled on only some datasets is still welcome, as long as its recipe and definition are public: over time, contributors complete the grid of datasets, tasks and models." },
  { icon: "extensible", title: "An extensible set of tasks", text: "Health AI has countless prediction targets, and they change as care and needs change. MEDS-DEV keeps a shared, growing repository of task definitions. Adding a task, even one that no dataset supports yet, opens it to comment and refinement, so the community decides together what is worth studying." },
];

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
