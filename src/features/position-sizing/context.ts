import type { DecisionSnapshot } from "@/features/decision-tracking/types";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import type { RiskAlignment } from "@/features/personal-relevance/types";
import type { SetupQualityBand } from "@/features/decision-guidance/types";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { derivePolicyThresholds } from "@/features/human-action-engine/policy-thresholds";
import type { SizingInput } from "@/features/position-sizing/types";

/**
 * Position Sizing V1 — the ONE place a `SizingInput` gets assembled from
 * already-computed sources, never a re-derivation of any of them:
 * - action/confidence/urgency/owned/weight: the canonical `DecisionSnapshot`
 *   (same resolver every other surface reads).
 * - capital: `DeployableCapitalContext` verbatim.
 * - concentration/volatility: the existing `concentration`/
 *   `historical-volatility` Intelligence Engine signals — read, never
 *   recomputed (same `evaluator === "..." && status === "active"` pattern
 *   `radar-engine/relevance.ts`/`priority.ts` already established).
 *
 * `riskAlignment`/`setupQualityBand` are passed in explicitly (they live on
 * the Radar/personal-relevance layer, not the snapshot) — kept as separate
 * params rather than bundled into a new context type, matching this app's
 * existing "small, explicit function params over ad-hoc context objects"
 * pattern for cross-cutting reads like this.
 */
export function buildSizingInputFromSnapshot(params: {
  snapshot: DecisionSnapshot;
  deployableCapitalContext: DeployableCapitalContext;
  riskAlignment: RiskAlignment;
  setupQualityBand: SetupQualityBand | null;
  evaluatorSignals: IntelligenceSignal[];
  /** Personalization V3 (9.7) — same `DecisionUserProfile` the Human Action policy layer already reads; `null` degrades to the same least-committal defaults `derivePolicyThresholds()` itself uses. */
  decisionProfile: DecisionUserProfile | null;
}): SizingInput {
  const { snapshot, deployableCapitalContext, evaluatorSignals } = params;
  const symbol = snapshot.symbol.toUpperCase();

  const isConcentrationActive = evaluatorSignals.some(
    (signal) =>
      signal.evaluator === "concentration" &&
      signal.status === "active" &&
      signal.direction === "negative",
  );

  const volatilitySignal = evaluatorSignals.find(
    (signal) =>
      signal.evaluator === "historical-volatility" &&
      signal.status === "active" &&
      signal.entity.symbol?.toUpperCase() === symbol,
  );
  // The evaluator never emits a NORMAL-band signal at all (see its own doc
  // comment) — but "no signal found" can ALSO mean insufficient historical
  // observations. These two cases are genuinely indistinguishable from the
  // signal list alone, so this stays honestly `null` (unavailable) rather
  // than assuming NORMAL.
  const volatilityBand = volatilitySignal
    ? (volatilitySignal.strength === "VERY_STRONG" || volatilitySignal.strength === "STRONG"
        ? "HIGH"
        : "ELEVATED")
    : null;

  return {
    action: snapshot.action,
    owned: snapshot.owned,
    currentPositionWeightPercent: snapshot.positionWeightPercent,
    deployableCapitalStatus: deployableCapitalContext.status,
    deployableCapital: deployableCapitalContext.deployableCapital,
    riskAlignment: params.riskAlignment,
    setupQualityBand: params.setupQualityBand,
    humanActionConfidence: snapshot.humanActionConfidence,
    urgency: snapshot.urgency,
    isConcentrationActive,
    volatilityBand,
    concentrationCeilingPercent: derivePolicyThresholds(params.decisionProfile).concentrationCeilingPercent,
    liquidityConstraint: params.decisionProfile?.liquidityConstraint ?? null,
  };
}
