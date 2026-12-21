The [MEDS-DEV repository](https://github.com/Medical-Event-Data-Standard/MEDS-DEV) holds no model code: it holds
the recipe to build each dataset, the definition of each task, the commands that run each model, and the results.
Anyone with access to a dataset runs a model with MEDS-DEV's own commands, evaluates its predictions with
meds-evaluation, and submits the result as a GitHub issue; a workflow checks it and adds it to the results this
website shows.
