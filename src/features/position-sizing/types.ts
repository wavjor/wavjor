import type { HumanAction, HumanActionConfidenceBand, HumanActionUrgency } from "@/features/human-action-engine/types";
import type { RiskAlignment } from "@/features/personal-relevance/types";
import type { SetupQualityBand } from "@/features/decision-guidance/types";
import type { DeployableCapitalStatus } from "@/features/deployable-capital/types";
import type { VolatilityBand } from "@/features/intelligence-engine/evaluators/historical-volatility";

/**
 * Position Sizing V1 — deterministic, qualitative sizing GUIDANCE, never an
 * exact dollar/share figure ("Do not produce false exact precision" — the
 * roadmap's own instruction). Sizing CONSUMES Human Action; it never
 * decides it (no circular dependency — see `computeSizingGuidance`'s own
 * doc comment).
 */

export type BuyAddSizingBand = "DO_NOT_INCREASE" | "SMALL" | "MODERATE" | "MEANINGFUL";
export type ReduceSizingBand = "SMALL_REDUCTION" | "MODERATE_REDUCTION" | "MEANINGFUL_REDUCTION";


export type SizingInput = {
  action: HumanAction;
  owned: boolean;
  /** `null` when unowned or genuinely unknown — never assumed 0. */
  currentPositionWeightPercent: number | null;
  deployableCapitalStatus: DeployableCapitalStatus;
  /** `null` whenever `deployableCapitalStatus` isn't `KNOWN` — never defaulted (mirrors `DeployableCapitalContext.deployableCapital`'s own contract). */
  deployableCapital: number | null;
  riskAlignment: RiskAlignment;
  setupQualityBand: SetupQualityBand | null;
  humanActionConfidence: HumanActionConfidenceBand;
  urgency: HumanActionUrgency;
  /** Read from the existing `concentration` evaluator signal (never recomputed) — true when this symbol/portfolio already has an active negative concentration finding. */
  isConcentrationActive: boolean;
  /** Read from the existing `historical-volatility` evaluator signal — `null` when no volatility signal exists for this symbol (never invented). */
  volatilityBand: VolatilityBand | null;
};

export type SizingGuidance =
  | { availability: "NOT_APPLICABLE_FOR_ACTION" }
  | { availability: "UNAVAILABLE_CAPITAL_UNKNOWN"; reasons: string[] }
  | { availability: "AVAILABLE"; direction: "INCREASE"; band: BuyAddSizingBand; reasons: string[] }
  | { availability: "AVAILABLE"; direction: "DECREASE"; band: ReduceSizingBand; reasons: string[] };
