MEDS-DEV (MEDS Decentralized, Extensible Validation) is a benchmark for health AI built on the
[Medical Event Data Standard (MEDS)](https://medical-event-data-standard.github.io/). It differs from earlier
benchmarks in three ways.

### Reproducibility first

Every model's training recipe is meant to run on any MEDS dataset, and every task is an
[ACES](https://eventstreamaces.readthedocs.io/en/latest/) configuration that can be extracted from any compatible
dataset once its data owner maps the predicates it needs. You can take any model listed here and use it as a
baseline on your own data.

### Decentralized benchmarking

Health data is fragmented: experiments on a dataset have to be run by the people who can access it, not by model
authors. Datasets stay where they are, but results, recipes and insights are shared. A model or task profiled on
only some datasets is still welcome, as long as its recipe and definition are public: over time, contributors
complete the grid of datasets, tasks and models.

### An extensible set of tasks

Health AI has countless prediction targets, and they change as care and needs change. MEDS-DEV keeps a shared,
growing repository of task definitions. Adding a task, even one that no dataset supports yet, opens it to
comment and refinement, so the community decides together what is worth studying.

### How it works

The [MEDS-DEV repository](https://github.com/Medical-Event-Data-Standard/MEDS-DEV) holds no model code: it holds
the recipe to build each dataset, the definition of each task, the commands that run each model, and the results.
Anyone with access to a dataset runs a model with MEDS-DEV's own commands, evaluates its predictions with
meds-evaluation, and submits the result as a GitHub issue; a workflow checks it and adds it to the results this
website shows.
