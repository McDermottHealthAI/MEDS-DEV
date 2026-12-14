import { describe, expect, it } from "vitest";
import { NO_METRICS_LABEL, noMetricsLegend, noMetricsTitle } from "./noMetrics";

describe("runs without metrics, as shown", () => {
  it("says why, and that AUROC counts them at chance level", () => {
    expect(NO_METRICS_LABEL).toEqual({ unsupported: "n/a", failed: "failed" });
    expect(noMetricsTitle("unsupported", "roc_auc_score")).toMatch(/^Unsupported: .*Counted at chance level \(AUROC 0\.5\)/);
    expect(noMetricsTitle("failed", "roc_auc_score")).toMatch(/^Failed: the run broke/);
  });

  it("says they are left out for a metric without a fixed chance level", () => {
    expect(noMetricsTitle("unsupported", "average_precision_score")).toMatch(/Left out of rankings and means: .* has no fixed chance level\.$/);
    expect(noMetricsLegend("f1_score")).toMatch(/^n\/a: unsupported by the model; failed: the run failed\. Left out/);
  });
});
