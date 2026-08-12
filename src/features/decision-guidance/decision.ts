import type { PersonalRelevanceAssessment, RiskProfile } from "@/features/personal-relevance/types";
import type {
  DecisionGuidanceAction,
  PositionSizingGuidance,
  SetupQualityAssessment,
  StrongActionEligibility,
} from "@/features/decision-guidance/types";

/**
 * Market Intelligence V2 Phase 6 — Decision Guidance action selection,
 * strong-action eligibility, and position sizing. Reads only already-
 * computed `SetupQualityAssessment`/`PersonalRelevanceAssessment` fields —
 * never a second scoring pass.
 *
 * GLOBAL TRUTH AND PERSONAL ACTION STAY SEPARATE (Scenario B in the phase
 * spec): a bullish market-wide setup on a symbol the user holds at a
 * dangerous concentration still resolves to `REVIEW_RISK`, never a
 * "buy more" signal — concentration risk on an EXISTING holding always
 * outranks the setup's own quality when choosing the action.
 */

/** A single held position at or above this share of the portfolio is a concentration risk regardless of setup quality — same order of magnitude as `personal-intelligence/service.ts`'s `SINGLE_HOLDING_RISK_THRESHOLD` (30), kept as this module's own named constant rather than a cross-feature import since the two thresholds are allowed to diverge independently. */
const CONCENTRATION_RISK_WEIGHT_THRESHOLD_PERCENT = 25;

function isConcentrationRisk(personalRelevance: PersonalRelevanceAssessment | null): boolean {
  return (
    (personalRelevance?.isHeld ?? false) &&
    (personalRelevance?.portfolioWeightPercent ?? 0) >= CONCENTRATION_RISK_WEIGHT_THRESHOLD_PERCENT
  );
}

/**
 * `"ELIGIBLE"` is DELIBERATELY UNREACHABLE in this phase — even a
 * hard-gate-clearing, risk-aligned, high-quality setup resolves to
 * `"BLOCKED_POLICY"`, never `"ELIGIBLE"`. Activating real BUY/ADD/REDUCE/
 * SELL guidance requires a genuine, currently-unresolved legal/product
 * policy decision (see `types.ts`'s `StrongAction` doc comment) — this
 * function exists so that decision, once made, is a config/threshold
 * change here, never a new code path or type change.
 */
export function resolveStrongActionEligibility(
  setupQuality: SetupQualityAssessment,
  personalRelevance: PersonalRelevanceAssessment | null,
): StrongActionEligibility {
  if (setupQuality.hardGateApplied || setupQuality.band === "WATCHING") {
    return "BLOCKED_INSUFFICIENT_EVIDENCE";
  }
  if (isConcentrationRisk(personalRelevance)) return "BLOCKED_RISK";
  if (personalRelevance?.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE") {
    return "BLOCKED_RISK";
  }
  if (!personalRelevance || personalRelevance.riskAlignment === "UNKNOWN") {
    return "BLOCKED_COVERAGE";
  }
  return "BLOCKED_POLICY";
}

/**
 * Deterministic, priority-ordered action selection. Concentration risk on
 * an existing holding is evaluated FIRST (Scenario B) — it always wins over
 * a strong setup, since a dangerous position stays dangerous regardless of
 * how bullish the market read is. `REVIEW_POSITION` covers a held position
 * whose thesis has genuinely weakened/invalidated. `INVESTIGATE` is the
 * strongest safely-available action for a genuine, non-held, high-quality
 * opportunity (never a fabricated BUY). `WAIT_FOR_CONFIRMATION` covers a
 * real-but-early, non-held setup. Everything else falls back to `MONITOR`/
 * `NO_ACTION`.
 */
export function resolveDecisionGuidanceAction(
  setupQuality: SetupQualityAssessment,
  personalRelevance: PersonalRelevanceAssessment | null,
): { action: DecisionGuidanceAction; reasonCodes: string[] } {
  const reasonCodes: string[] = [];
  const isHeld = personalRelevance?.isHeld ?? false;

  if (isConcentrationRisk(personalRelevance)) {
    reasonCodes.push("decision:concentration-risk");
    return { action: "REVIEW_RISK", reasonCodes };
  }

  if (setupQuality.hardGateApplied) {
    reasonCodes.push("decision:no-trustworthy-evidence");
    return { action: isHeld ? "MONITOR" : "NO_ACTION", reasonCodes };
  }

  if (isHeld && personalRelevance?.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE") {
    reasonCodes.push("decision:held-position-risk-misaligned");
    return { action: "REVIEW_RISK", reasonCodes };
  }

  if (isHeld) {
    if (setupQuality.band === "WATCHING" || setupQuality.band === "EARLY_SETUP") {
      reasonCodes.push("decision:held-position-weakening-evidence");
      return { action: "REVIEW_POSITION", reasonCodes };
    }
    reasonCodes.push("decision:held-position-stable");
    return { action: "MONITOR", reasonCodes };
  }

  if (setupQuality.band === "HIGH_QUALITY" || setupQuality.band === "EXCEPTIONAL") {
    reasonCodes.push("decision:non-held-high-quality-setup");
    return { action: "INVESTIGATE", reasonCodes };
  }

  if (setupQuality.band === "EARLY_SETUP") {
    reasonCodes.push("decision:non-held-early-setup");
    return { action: "WAIT_FOR_CONFIRMATION", reasonCodes };
  }

  reasonCodes.push("decision:non-held-watching-only");
  return {
    action: personalRelevance?.relevanceClass === "MARKET_WIDE" ? "NO_ACTION" : "MONITOR",
    reasonCodes,
  };
}

/** A deterministic per-risk-profile ceiling on a single position's portfolio share — a policy ceiling, never a "buy N shares" recommendation. */
const MAX_POSITION_WEIGHT_BY_RISK_PROFILE: Record<RiskProfile, number> = {
  CONSERVATIVE: 10,
  BALANCED: 15,
  AGGRESSIVE: 25,
};

/**
 * `POSITION_SIZE_UNAVAILABLE` whenever a required input is missing: no
 * Personal Relevance layer at all, no single assessable asset
 * (`MARKET_WIDE`), or Setup Quality's hard gate failed (nothing trustworthy
 * to size against) — missing data stays missing, never a guessed
 * percentage.
 */
export function resolvePositionSizing(
  setupQuality: SetupQualityAssessment,
  personalRelevance: PersonalRelevanceAssessment | null,
  riskProfile: RiskProfile,
): PositionSizingGuidance {
  if (setupQuality.hardGateApplied) {
    return {
      status: "POSITION_SIZE_UNAVAILABLE",
      reasonCodes: ["position-sizing:no-trustworthy-evidence"],
    };
  }
  if (!personalRelevance || personalRelevance.relevanceClass === "MARKET_WIDE") {
    return {
      status: "POSITION_SIZE_UNAVAILABLE",
      reasonCodes: ["position-sizing:no-single-assessable-asset"],
    };
  }

  const maxWeightPercent = MAX_POSITION_WEIGHT_BY_RISK_PROFILE[riskProfile];
  const currentWeightPercent = personalRelevance.portfolioWeightPercent;
  const headroomPercent = Math.max(0, maxWeightPercent - currentWeightPercent);

  return {
    status: "AVAILABLE",
    maxWeightPercent,
    currentWeightPercent,
    headroomPercent,
    reasonCodes: [`position-sizing:${riskProfile.toLowerCase()}-ceiling=${maxWeightPercent}`],
  };
}
