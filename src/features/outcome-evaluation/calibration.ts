import type {
  CalibrationReport,
  CalibrationSlice,
  OutcomeEvaluation,
} from "@/features/outcome-evaluation/types";

/**
 * Market Intelligence V2 Phase 10 — Calibration. MEASURE (one
 * `OutcomeEvaluation` per situation, `evaluator.ts`) -> AGGREGATE (this
 * file) -> REPORT (`buildCalibrationReport`). Purely descriptive: this
 * module returns a `CalibrationReport` object and nothing else — it never
 * writes to any threshold constant, never calls an AI provider, never
 * mutates a live `RadarSituationRecord`/`DecisionGuidanceAssessment`. A
 * human (or a LATER, explicitly separate phase) reads this report and
 * decides whether a threshold should change; this module has no such
 * authority itself.
 *
 * Only `RESOLVED` evaluations are aggregated — a `PENDING`/
 * `INSUFFICIENT_DATA` evaluation has no real outcome yet to measure
 * calibration against.
 */

function aggregateSlice(key: string, evaluations: OutcomeEvaluation[]): CalibrationSlice {
  let correctCount = 0;
  let incorrectCount = 0;
  let flatCount = 0;
  let unknownCount = 0;
  let returnSum = 0;
  let returnCount = 0;

  for (const evaluation of evaluations) {
    switch (evaluation.directionOutcome) {
      case "CORRECT":
        correctCount += 1;
        break;
      case "INCORRECT":
        incorrectCount += 1;
        break;
      case "FLAT":
        flatCount += 1;
        break;
      case "UNKNOWN":
        unknownCount += 1;
        break;
    }
    if (evaluation.realizedReturnPercent !== null) {
      returnSum += evaluation.realizedReturnPercent;
      returnCount += 1;
    }
  }

  const directionalTotal = correctCount + incorrectCount;

  return {
    key,
    sampleSize: evaluations.length,
    correctCount,
    incorrectCount,
    flatCount,
    unknownCount,
    hitRatePercent: directionalTotal > 0 ? (correctCount / directionalTotal) * 100 : null,
    averageRealizedReturnPercent: returnCount > 0 ? returnSum / returnCount : null,
  };
}

function aggregateBy(
  evaluations: OutcomeEvaluation[],
  keyFor: (evaluation: OutcomeEvaluation) => string,
): CalibrationSlice[] {
  const groups = new Map<string, OutcomeEvaluation[]>();
  for (const evaluation of evaluations) {
    const key = keyFor(evaluation);
    const group = groups.get(key) ?? [];
    group.push(evaluation);
    groups.set(key, group);
  }
  return Array.from(groups.entries())
    .map(([key, group]) => aggregateSlice(key, group))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export function buildCalibrationReport(
  evaluations: OutcomeEvaluation[],
  generatedAt: string,
): CalibrationReport {
  const resolved = evaluations.filter((evaluation) => evaluation.status === "RESOLVED");

  return {
    generatedAt,
    totalEvaluations: evaluations.length,
    resolvedEvaluations: resolved.length,
    overall: aggregateSlice("overall", resolved),
    bySetupQuality: aggregateBy(resolved, (evaluation) => evaluation.setupQualityBand ?? "UNKNOWN"),
    byCauseClassification: aggregateBy(
      resolved,
      (evaluation) => evaluation.causeClassification ?? "UNKNOWN",
    ),
    byHorizon: aggregateBy(resolved, (evaluation) => evaluation.horizon),
  };
}
