import { describe, expect, it } from "vitest";
import { buildCalibrationReport } from "@/features/outcome-evaluation/calibration";
import type { OutcomeEvaluation } from "@/features/outcome-evaluation/types";

function evaluation(overrides: Partial<OutcomeEvaluation> = {}): OutcomeEvaluation {
  return {
    radarSituationId: "radar:asset:AAPL",
    symbol: "AAPL",
    expectedDirection: "POSITIVE",
    horizon: "SWING",
    anchorAt: "2026-08-01",
    anchorPrice: 100,
    windowTradingDays: 10,
    elapsedTradingDays: 10,
    status: "RESOLVED",
    realizedReturnPercent: 5,
    directionOutcome: "CORRECT",
    mfePercent: 6,
    maePercent: -1,
    invalidationTimingTradingDays: null,
    setupQualityBand: "HIGH_QUALITY",
    causeClassification: "LIKELY_DRIVER",
    evaluatedAt: "2026-08-13T00:00:00.000Z",
    reasonCodes: [],
    ...overrides,
  };
}

describe("outcome-evaluation/calibration — buildCalibrationReport", () => {
  it("1. only RESOLVED evaluations are aggregated — PENDING/INSUFFICIENT_DATA are excluded from the measured slices", () => {
    const evaluations = [
      evaluation({ status: "RESOLVED", directionOutcome: "CORRECT" }),
      evaluation({ status: "PENDING", directionOutcome: "UNKNOWN" }),
      evaluation({ status: "INSUFFICIENT_DATA", directionOutcome: "UNKNOWN" }),
    ];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.totalEvaluations).toBe(3);
    expect(report.resolvedEvaluations).toBe(1);
    expect(report.overall.sampleSize).toBe(1);
  });

  it("2. hit rate excludes FLAT/UNKNOWN from the denominator", () => {
    const evaluations = [
      evaluation({ directionOutcome: "CORRECT" }),
      evaluation({ directionOutcome: "CORRECT" }),
      evaluation({ directionOutcome: "INCORRECT" }),
      evaluation({ directionOutcome: "FLAT" }),
      evaluation({ directionOutcome: "UNKNOWN" }),
    ];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.overall.hitRatePercent).toBeCloseTo((2 / 3) * 100);
  });

  it("3. hit rate is null when there's no directional (correct/incorrect) sample at all", () => {
    const evaluations = [evaluation({ directionOutcome: "FLAT" })];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.overall.hitRatePercent).toBeNull();
  });

  it("4. slices by setup quality band", () => {
    const evaluations = [
      evaluation({ setupQualityBand: "EXCEPTIONAL", directionOutcome: "CORRECT" }),
      evaluation({ setupQualityBand: "EARLY_SETUP", directionOutcome: "INCORRECT" }),
    ];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    const exceptional = report.bySetupQuality.find((slice) => slice.key === "EXCEPTIONAL");
    const early = report.bySetupQuality.find((slice) => slice.key === "EARLY_SETUP");
    expect(exceptional?.hitRatePercent).toBe(100);
    expect(early?.hitRatePercent).toBe(0);
  });

  it("5. slices by cause classification and horizon independently", () => {
    const evaluations = [
      evaluation({ causeClassification: "CONFIRMED_CATALYST", horizon: "SWING" }),
      evaluation({ causeClassification: "CAUSE_UNKNOWN", horizon: "LONG_TERM" }),
    ];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.byCauseClassification.map((s) => s.key).sort()).toEqual([
      "CAUSE_UNKNOWN",
      "CONFIRMED_CATALYST",
    ]);
    expect(report.byHorizon.map((s) => s.key).sort()).toEqual(["LONG_TERM", "SWING"]);
  });

  it("6. a null setupQualityBand groups under an honest UNKNOWN key, never silently dropped", () => {
    const evaluations = [evaluation({ setupQualityBand: null })];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.bySetupQuality.map((s) => s.key)).toEqual(["UNKNOWN"]);
  });

  it("7. an empty evaluation set produces an honest zero-sample report, never an error", () => {
    const report = buildCalibrationReport([], "2026-08-13T00:00:00.000Z");
    expect(report.totalEvaluations).toBe(0);
    expect(report.overall.sampleSize).toBe(0);
    expect(report.overall.hitRatePercent).toBeNull();
  });

  it("8. determinism — identical input produces an identical report", () => {
    const evaluations = [evaluation()];
    expect(buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z")).toEqual(
      buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z"),
    );
  });

  it("9. Research Gap Closure — a tiny sample is flagged unreliable and gets a wide confidence interval", () => {
    const evaluations = [
      evaluation({ directionOutcome: "CORRECT" }),
      evaluation({ directionOutcome: "CORRECT" }),
    ];
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.overall.hitRatePercent).toBe(100);
    expect(report.overall.isReliableSampleSize).toBe(false);
    const interval = report.overall.hitRateConfidenceInterval95Percent!;
    // A 2-of-2 record could honestly be anywhere from ~34% to 100% —
    // the interval must be wide, not a false-precision 100%.
    expect(interval[0]).toBeLessThan(50);
    expect(interval[1]).toBeLessThanOrEqual(100);
  });

  it("10. a large, consistent sample is flagged reliable with a tight confidence interval", () => {
    const evaluations = Array.from({ length: 40 }, (_, i) =>
      evaluation({ directionOutcome: i < 30 ? "CORRECT" : "INCORRECT" }),
    );
    const report = buildCalibrationReport(evaluations, "2026-08-13T00:00:00.000Z");
    expect(report.overall.hitRatePercent).toBeCloseTo(75);
    expect(report.overall.isReliableSampleSize).toBe(true);
    const interval = report.overall.hitRateConfidenceInterval95Percent!;
    expect(interval[1] - interval[0]).toBeLessThan(30); // meaningfully tighter than the n=2 case
  });

  it("11. no directional sample -> null confidence interval, never a fabricated range", () => {
    const report = buildCalibrationReport([evaluation({ directionOutcome: "FLAT" })], "2026-08-13T00:00:00.000Z");
    expect(report.overall.hitRateConfidenceInterval95Percent).toBeNull();
    expect(report.overall.isReliableSampleSize).toBe(false);
  });
});
