import "server-only";
import type { CauseClassification } from "@/features/cause-attribution/types";
import type { SetupQualityBand } from "@/features/decision-guidance/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import { buildCalibrationReport } from "@/features/outcome-evaluation/calibration";
import { evaluateOutcome } from "@/features/outcome-evaluation/evaluator";
import type { OutcomeEvaluationRepository } from "@/features/outcome-evaluation/in-memory-repository";
import { getOutcomeEvaluationRepository } from "@/features/outcome-evaluation/persistence";
import type { CalibrationReport, OutcomeEvaluation } from "@/features/outcome-evaluation/types";
import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import { getHistoricalPricesForSymbol, type AssetChartPoint } from "@/lib/market-data";

/**
 * Market Intelligence V2 Phase 10 — server-only production entry point for
 * Outcome Evaluation. Consumes already-known situation facts (never
 * re-derives them) plus real EOD closes, produces one `OutcomeEvaluation`
 * per situation, persists it, and never mutates the source
 * `RadarSituationRecord`/`DecisionGuidanceAssessment` in any way — same
 * "measurement is read-only, never feeds back into a live decision"
 * discipline the phase spec requires.
 */

export type EvaluateSituationInput = {
  radarSituationId: string;
  symbol: string;
  expectedDirection: FinancialEventDirection;
  horizon: ThesisHorizon;
  anchorAt: string;
  setupQualityBand: SetupQualityBand | null;
  causeClassification: CauseClassification | null;
  invalidatedAt: string | null;
};

export type RunOutcomeEvaluationParams = {
  situations: EvaluateSituationInput[];
  now?: string;
  repository?: OutcomeEvaluationRepository;
  /** Injectable for tests; defaults to the real `getHistoricalPricesForSymbol()`. */
  fetchCloses?: (symbol: string) => Promise<AssetChartPoint[]>;
};

export type RunOutcomeEvaluationResult = {
  evaluations: OutcomeEvaluation[];
  persisted: boolean;
  warnings: string[];
};

export async function runOutcomeEvaluation(
  params: RunOutcomeEvaluationParams,
): Promise<RunOutcomeEvaluationResult> {
  const now = params.now ?? new Date().toISOString();
  const fetchCloses = params.fetchCloses ?? getHistoricalPricesForSymbol;
  const warnings: string[] = [];

  const evaluations = await Promise.all(
    params.situations.map(async (situation) => {
      const closes = await fetchCloses(situation.symbol);
      return evaluateOutcome({
        radarSituationId: situation.radarSituationId,
        symbol: situation.symbol,
        expectedDirection: situation.expectedDirection,
        horizon: situation.horizon,
        anchorAt: situation.anchorAt,
        setupQualityBand: situation.setupQualityBand,
        causeClassification: situation.causeClassification,
        closes,
        invalidatedAt: situation.invalidatedAt,
        now,
      });
    }),
  );

  let persisted = false;
  try {
    const repository = params.repository ?? (await getOutcomeEvaluationRepository());
    for (const evaluation of evaluations) {
      await repository.saveEvaluation(evaluation);
    }
    persisted = true;
  } catch (error) {
    console.error(
      "[outcome-evaluation/service] persisting outcome evaluations failed — returning in-memory result only",
      error,
    );
    warnings.push("persistence-failed");
  }

  return { evaluations, persisted, warnings };
}

/** MEASURE (already-persisted evaluations) -> AGGREGATE -> REPORT, over whatever this environment has evaluated so far. */
export async function getCalibrationReport(
  repository?: OutcomeEvaluationRepository,
  now: string = new Date().toISOString(),
): Promise<CalibrationReport> {
  const repo = repository ?? (await getOutcomeEvaluationRepository());
  const evaluations = await repo.listEvaluations();
  return buildCalibrationReport(evaluations, now);
}
