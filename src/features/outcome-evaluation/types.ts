import type { CauseClassification } from "@/features/cause-attribution/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type { SetupQualityBand } from "@/features/decision-guidance/types";
import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Market Intelligence V2 Phase 10 — Outcome Evaluation + Calibration.
 * Deterministic, EOD-close-only measurement of what actually happened
 * after a thesis was established — never intraday (this app has no
 * sub-daily price history, same honest limit `thesis-lifecycle/types.ts`'s
 * `ThesisHorizon` already documents), never a fabricated result before the
 * real window has elapsed.
 */

export type OutcomeEvaluationStatus = "PENDING" | "RESOLVED" | "INSUFFICIENT_DATA";

/** `FLAT` covers a real move too small to count as a directional confirmation either way (see `evaluator.ts`'s `FLAT_THRESHOLD_PERCENT`); `UNKNOWN` covers a genuinely unassessable expected direction. */
export type DirectionOutcome = "CORRECT" | "INCORRECT" | "FLAT" | "UNKNOWN";

/** Trading-day window per horizon label — deliberately no `SHORT_TERM`/intraday entry (see `ThesisHorizon`'s own doc comment); `UNKNOWN` horizon can never be resolved to a window, only `INSUFFICIENT_DATA`. */
export const HORIZON_WINDOW_TRADING_DAYS: Record<ThesisHorizon, number | null> = {
  SWING: 10,
  MEDIUM_TERM: 40,
  LONG_TERM: 120,
  UNKNOWN: null,
};

export type OutcomeEvaluationInput = {
  radarSituationId: string;
  symbol: string;
  expectedDirection: FinancialEventDirection;
  horizon: ThesisHorizon;
  /** The thesis's own `sinceAt` — when the expectation was established. */
  anchorAt: string;
  /** Copied verbatim for calibration slicing — never recomputed here. */
  setupQualityBand: SetupQualityBand | null;
  causeClassification: CauseClassification | null;
  /** Real EOD closes, oldest-first, already fetched by the caller (same "caller fetches, pure function evaluates" discipline as `market-intelligence/metrics.ts`). */
  closes: AssetChartPoint[];
  /** When the thesis was later marked `INVALIDATED`, if it was — `null` otherwise. */
  invalidatedAt: string | null;
  /** Explicit evaluation clock for determinism/testing. */
  now: string;
};

export type OutcomeEvaluation = {
  radarSituationId: string;
  symbol: string;
  expectedDirection: FinancialEventDirection;
  horizon: ThesisHorizon;
  anchorAt: string;
  anchorPrice: number | null;
  windowTradingDays: number | null;
  elapsedTradingDays: number;
  status: OutcomeEvaluationStatus;
  /** Real close-to-close return as of the current evaluation point — interim while `PENDING`, final once `RESOLVED`. `null` when unassessable. */
  realizedReturnPercent: number | null;
  directionOutcome: DirectionOutcome;
  /** Max Favorable/Adverse Excursion over the full window — ONLY populated when `status === "RESOLVED"` (a real, complete window of closes exists to scan). */
  mfePercent: number | null;
  maePercent: number | null;
  /** Real trading-day distance from `anchorAt` to `invalidatedAt` — `null` when never invalidated. */
  invalidationTimingTradingDays: number | null;
  setupQualityBand: SetupQualityBand | null;
  causeClassification: CauseClassification | null;
  evaluatedAt: string;
  reasonCodes: string[];
};

// ---------------------------------------------------------------------------
// Calibration — MEASURE (one OutcomeEvaluation per situation) -> AGGREGATE
// (this section) -> REPORT (CalibrationReport below). Purely descriptive:
// never self-trains an LLM, never auto-tunes a production threshold, never
// silently modifies a live decision — see `calibration.ts`'s own doc
// comment.
// ---------------------------------------------------------------------------

export type CalibrationSlice = {
  key: string;
  sampleSize: number;
  correctCount: number;
  incorrectCount: number;
  flatCount: number;
  unknownCount: number;
  /** `correct / (correct + incorrect)` — `flat`/`unknown` excluded from the denominator (neither confirms nor refutes direction). `null` when that denominator is 0. */
  hitRatePercent: number | null;
  averageRealizedReturnPercent: number | null;
  /**
   * Research Gap Closure (Pre-Phase-31 completion pass) — a real 95%
   * Wilson score interval around `hitRatePercent` (in percentage points),
   * so "70% over 6 evaluations" and "70% over 600" are never presented as
   * equally trustworthy. `null` under the exact same condition as
   * `hitRatePercent` (no directional sample to bound).
   */
  hitRateConfidenceInterval95Percent: [number, number] | null;
  /**
   * `true` once the directional sample (`correctCount + incorrectCount`)
   * reaches `MIN_RELIABLE_SAMPLE_SIZE` (`calibration.ts`). A caller (the
   * admin UI) must gate "worth trusting" language behind this — never
   * present a bare percentage from a handful of evaluations as if it were
   * a settled number.
   */
  isReliableSampleSize: boolean;
};

export type CalibrationDimension = "SETUP_QUALITY" | "CAUSE_CLASSIFICATION" | "HORIZON";

export type CalibrationReport = {
  generatedAt: string;
  /** Sample size BEFORE filtering to `RESOLVED` — lets a reader see how much was excluded as still-pending/unassessable. */
  totalEvaluations: number;
  resolvedEvaluations: number;
  overall: CalibrationSlice;
  bySetupQuality: CalibrationSlice[];
  byCauseClassification: CalibrationSlice[];
  byHorizon: CalibrationSlice[];
};
