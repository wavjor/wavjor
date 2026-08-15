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

/** Research Gap Closure (Pre-Phase-31 pass) — below this, `hitRatePercent` must never be presented as a settled number (same 5-sample bar Controlled Learning/the Experiment Framework each independently established — deliberately duplicated, not imported, same cross-module-tuning-isolation discipline as `radar-engine/freshness.ts`'s own constants). */
export const MIN_RELIABLE_SAMPLE_SIZE = 5;

const WILSON_Z_95 = 1.96;

/**
 * A real 95% Wilson score interval (not a normal approximation, which
 * breaks down exactly where it matters most — small `n` or `p` near 0/1).
 * Returns bounds in percent (0-100), clamped to that range for float
 * safety. `null` when there's no directional sample at all.
 */
function wilsonConfidenceInterval95Percent(correctCount: number, directionalTotal: number): [number, number] | null {
  if (directionalTotal === 0) return null;
  const n = directionalTotal;
  const phat = correctCount / n;
  const z2 = WILSON_Z_95 * WILSON_Z_95;
  const denominator = 1 + z2 / n;
  const center = (phat + z2 / (2 * n)) / denominator;
  const margin = (WILSON_Z_95 * Math.sqrt((phat * (1 - phat)) / n + z2 / (4 * n * n))) / denominator;
  const lower = Math.max(0, center - margin) * 100;
  const upper = Math.min(1, center + margin) * 100;
  return [lower, upper];
}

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
    hitRateConfidenceInterval95Percent: wilsonConfidenceInterval95Percent(correctCount, directionalTotal),
    isReliableSampleSize: directionalTotal >= MIN_RELIABLE_SAMPLE_SIZE,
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
