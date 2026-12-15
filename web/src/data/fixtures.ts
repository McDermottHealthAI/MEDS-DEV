/**
 * Offline data for `?data=fixtures` and the unit tests. `all_results.json` is a 10-result subset of
 * the real public MEDS-DEV aggregate; the issues and the local file are SYNTHETIC Ask-MEDS results.
 * The task page's files for `mortality/in_icu/first_24h` (config, Taskviz figure and tables) are SYNTHETIC,
 * and so are the dataset locations and the map's outline (`dataset_locations.yaml`, `world_outline.txt`),
 * and so are the docs and API reference (`docs.json`, `api.json`), which follow the `_web` schema.
 * The two cohort stats files are MEDS-DEV's own (`cohort_stats/`, from the open MIMIC-IV and eICU demos), listed in
 * `entities_tasks.json` as `meds-dev-collate-entities` lists them; the cohort blocks of pending results #9001 and
 * #9005 are SYNTHETIC (#9001's dataset version has no hosted file, #9005's cohort lost subjects).
 */
// Imported as text: like the live file, it contains bare NaN values that JSON.parse rejects.
import allResultsText from "../fixtures/all_results.json?raw";
import api from "../fixtures/api.json";
import cohortEicuDemo from "../fixtures/cohort_stats_eicu_demo.json";
import cohortMimicDemo from "../fixtures/cohort_stats_mimic_iv_demo.json";
import docs from "../fixtures/docs.json";
import datasets from "../fixtures/entities_datasets.json";
import models from "../fixtures/entities_models.json";
import tasks from "../fixtures/entities_tasks.json";
import statsSnapshot from "../fixtures/etl_summary_stats.snapshot.json";
import datasetLocations from "../fixtures/dataset_locations.yaml?raw";
import issues from "../fixtures/issues.json";
import localResult from "../fixtures/local_result.json";
import taskConfig from "../fixtures/task_config.yaml?raw";
import taskFigure from "../fixtures/task_figure.svg?url";
import taskPredicates from "../fixtures/task_predicates.md?raw";
import taskWindows from "../fixtures/task_windows.md?raw";
import worldOutline from "../fixtures/world_outline.txt?raw";
import { cohortFileUrl } from "./cohortStats";
import { resolveConfig, type DataConfig } from "./config";
import { parseWithNote, type Fetcher } from "./sources";
import { taskFigureUrls, taskFiles, type TextFetcher } from "./tasks";

/** A `Fetcher` answering the configured URLs from the fixtures, after a short fake delay. */
export function fixtureFetcher(cfg: DataConfig, delayMs = 0): Fetcher {
  const table: Record<string, unknown> = {
    [cfg.resultsUrl]: allResultsText,
    [cfg.entitiesUrls.datasets]: datasets,
    [cfg.entitiesUrls.tasks]: tasks,
    [cfg.entitiesUrls.models]: models,
    [cfg.pendingUrl]: issues,
    [cfg.localUrl]: { files: [{ name: "fixture_ask_meds_result.json", data: localResult }] },
    [cfg.statsSnapshotUrl]: statsSnapshot,
    [cfg.docsUrl]: docs,
    [cfg.apiUrl]: api,
    [cohortFileUrl(cfg.repo, "cohort_stats/eICU-demo/2.0.1_0.4.0/mortality/in_hospital/first_24h_of_icu.json")]: cohortEicuDemo,
    [cohortFileUrl(cfg.repo, "cohort_stats/MIMIC-IV-demo/2.2_0.4.0/mortality/in_icu/first_24h.json")]: cohortMimicDemo,
  };
  return async (url, note) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (!(url in table)) throw new Error(`No fixture for ${url}`);
    const v = table[url];
    return typeof v === "string" ? parseWithNote(v, note) : structuredClone(v);
  };
}

/** The one task whose page has its files in the fixtures. */
export const FIXTURE_TASK = "mortality/in_icu/first_24h";

/** A `TextFetcher` for the task page: the fixture task's config and Taskviz tables; anything else fails. */
export function fixtureTextFetcher(cfg: Pick<DataConfig, "repo" | "webRef"> = resolveConfig(""), delayMs = 0): TextFetcher {
  const fig = taskFigureUrls(cfg, FIXTURE_TASK);
  const table: Record<string, string> = {
    [taskFiles(cfg.repo, FIXTURE_TASK).raw]: taskConfig,
    [fig.windows]: taskWindows,
    [fig.predicates]: taskPredicates,
  };
  return async (url) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (!(url in table)) throw new Error(`No fixture for ${url}`);
    return table[url];
  };
}

/** The bundled figure for the fixture task (other tasks: none, as before the figures workflow ran). */
export const fixtureFigureUrl = (task: string): string | undefined => (task === FIXTURE_TASK ? taskFigure : undefined);

/** A `TextFetcher` for where the datasets come from: the configured locations file and map outline, from the fixtures. */
export function fixturePlacesFetcher(cfg: Pick<DataConfig, "locationsUrl" | "worldOutlineUrl">, delayMs = 0): TextFetcher {
  const table: Record<string, string> = { [cfg.locationsUrl]: datasetLocations, [cfg.worldOutlineUrl]: worldOutline };
  return async (url) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (!(url in table)) throw new Error(`No fixture for ${url}`);
    return table[url];
  };
}
