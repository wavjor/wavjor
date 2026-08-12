import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/outcome-evaluation/persistence", () => ({
  getOutcomeEvaluationRepository: vi.fn(async () => {
    throw new Error("real persistence must not be reached from tests");
  }),
}));

import { getCalibrationReport, runOutcomeEvaluation } from "@/features/outcome-evaluation/service";
import { createInMemoryOutcomeEvaluationRepository } from "@/features/outcome-evaluation/in-memory-repository";
import { buildCloses } from "@/features/outcome-evaluation/test-fixtures";

describe("outcome-evaluation/service — runOutcomeEvaluation", () => {
  it("1. evaluates and persists one OutcomeEvaluation per situation using injected closes", async () => {
    const repository = createInMemoryOutcomeEvaluationRepository();
    const result = await runOutcomeEvaluation({
      situations: [
        {
          radarSituationId: "radar:asset:AAPL",
          symbol: "AAPL",
          expectedDirection: "POSITIVE",
          horizon: "SWING",
          anchorAt: "2026-08-01",
          setupQualityBand: "HIGH_QUALITY",
          causeClassification: "LIKELY_DRIVER",
          invalidatedAt: null,
        },
      ],
      now: "2026-08-13T00:00:00.000Z",
      repository,
      fetchCloses: async () => buildCloses([100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]),
    });

    expect(result.evaluations).toHaveLength(1);
    expect(result.evaluations[0].status).toBe("RESOLVED");
    expect(result.persisted).toBe(true);
    expect(await repository.listEvaluations()).toHaveLength(1);
  });

  it("2. degrades to a non-persisted result when the repository write fails, without losing the in-memory evaluations", async () => {
    const broken = {
      listEvaluations: async () => [],
      saveEvaluation: async () => {
        throw new Error("write failed");
      },
      clear: async () => {},
    };
    const result = await runOutcomeEvaluation({
      situations: [
        {
          radarSituationId: "radar:asset:AAPL",
          symbol: "AAPL",
          expectedDirection: "POSITIVE",
          horizon: "SWING",
          anchorAt: "2026-08-01",
          setupQualityBand: null,
          causeClassification: null,
          invalidatedAt: null,
        },
      ],
      repository: broken,
      fetchCloses: async () => buildCloses([100, 101]),
    });
    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("persistence-failed");
    expect(result.evaluations).toHaveLength(1);
  });
});

describe("outcome-evaluation/service — getCalibrationReport", () => {
  it("3. builds a report from whatever is currently persisted", async () => {
    const repository = createInMemoryOutcomeEvaluationRepository();
    await runOutcomeEvaluation({
      situations: [
        {
          radarSituationId: "radar:asset:AAPL",
          symbol: "AAPL",
          expectedDirection: "POSITIVE",
          horizon: "SWING",
          anchorAt: "2026-08-01",
          setupQualityBand: "HIGH_QUALITY",
          causeClassification: "LIKELY_DRIVER",
          invalidatedAt: null,
        },
      ],
      now: "2026-08-13T00:00:00.000Z",
      repository,
      fetchCloses: async () => buildCloses([100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]),
    });

    const report = await getCalibrationReport(repository, "2026-08-13T00:00:00.000Z");
    expect(report.resolvedEvaluations).toBe(1);
    expect(report.overall.hitRatePercent).toBe(100);
  });
});
