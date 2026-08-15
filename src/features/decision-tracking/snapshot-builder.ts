import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { HUMAN_ACTION_ENGINE_VERSION } from "@/features/human-action-engine/builder";
import type { HumanActionDecision, HumanActionDecisionSnapshot } from "@/features/human-action-engine/types";
import type { ThesisHealthComparisonInput } from "@/features/evidence-engine/health-types";
import type { DecisionEventReasonCode, DecisionSnapshot } from "@/features/decision-tracking/types";

/**
 * Position Protection & Decision Tracking V1 Phase 2/6/7 — converts between
 * the Human Action Engine's own small `HumanActionDecisionSnapshot`/
 * `ThesisHealthComparisonInput` shapes (which already existed, unused, from
 * Decision Guidance V2's Phase 51/Evidence V2.2's Phase 18) and the durable,
 * persistable `DecisionSnapshot` this phase adds. Nothing here does I/O.
 */

/** Phase 42 — a deterministic fingerprint of only the profile fields the action policy reads, so a real profile-driven action change can be told apart from a market-driven one without persisting the whole profile. */
export function buildProfileFingerprint(profile: DecisionUserProfile | null): string | null {
  if (!profile) return null;
  return [
    profile.effectiveRiskProfile,
    profile.horizon,
    profile.activityStyle ?? "NONE",
    profile.lossTolerance ?? "NONE",
    profile.profitProtectionStyle ?? "NONE",
    profile.concentrationTolerance ?? "NONE",
    profile.decisionReady ? "READY" : "NOT_READY",
  ].join("|");
}

function derivePrimaryReasonCode(decision: HumanActionDecision): DecisionEventReasonCode | null {
  if (decision.criticalOverrideApplied && decision.thesisContext.health.state === "INVALIDATING") {
    return "THESIS_INVALIDATING";
  }
  if (decision.action === "CONSIDER_REDUCING" || decision.action === "CONSIDER_SELLING") {
    const pl = decision.positionContext?.unrealizedPLPercent ?? null;
    if (pl !== null) return pl > 0 ? "PROFIT_PROTECTION" : "LOSS_PROTECTION";
  }
  return null;
}

export function buildDecisionSnapshot(params: {
  userId: string;
  decision: HumanActionDecision;
  previous: DecisionSnapshot | null;
  profile: DecisionUserProfile | null;
  observedAt: string;
}): DecisionSnapshot {
  const { userId, decision, previous, profile, observedAt } = params;
  const position = decision.positionContext;
  const health = decision.thesisContext.health;
  const owned = position !== null;
  // `PositionContext.unrealizedPLPercent` is already `null` whenever cost
  // basis is unknown OR estimated (its own doc comment) — reusing that
  // signal here means "cost basis known" never has to be re-derived from
  // `costBasisEstimated` independently.
  const costBasisKnown = position !== null && position.unrealizedPLPercent !== null;
  const profileFingerprint = buildProfileFingerprint(profile);
  const version = (previous?.version ?? 0) + 1;

  return {
    version,
    userId,
    symbol: decision.assetSymbol,
    action: decision.action,
    humanActionConfidence: decision.confidence,
    humanActionConfidenceScore: decision.confidenceScore,
    urgency: decision.urgency,
    thesisHealthState: health.state,
    thesisHealthTrend: health.trend,
    thesisHealthScore: health.score,
    reason: decision.reason,
    watchNext: decision.watchNext,
    supportingReasons: decision.supportingReasons.map((r) => r.text),
    cautionReasons: decision.cautionReasons.map((r) => r.text),
    criticalOverrideApplied: decision.criticalOverrideApplied,
    decisionBasis: decision.decisionBasis,
    stabilityHeld: decision.stabilityHeld,
    evidenceAgreementBand: health.agreement.band,
    evidenceAgreementScore: health.agreement.score,
    evidenceCoverageFamilyCount: health.coverage.independentFamilyCount,
    contradictionSeverity: health.contradiction.severity,
    owned,
    hasDeployableCapital: decision.personalContext.hasDeployableCapital,
    positionPlPercent: position?.unrealizedPLPercent ?? null,
    positionWeightPercent: position?.portfolioWeightPercent ?? null,
    costBasisKnown,
    profileFingerprint,
    observedAt,
    actionChangedAt:
      previous && previous.action !== decision.action ? observedAt : (previous?.actionChangedAt ?? observedAt),
    thesisChangedAt:
      previous && (previous.thesisHealthState !== health.state || previous.thesisHealthTrend !== health.trend)
        ? observedAt
        : (previous?.thesisChangedAt ?? observedAt),
    positionContextChangedAt:
      previous && (previous.owned !== owned || previous.costBasisKnown !== costBasisKnown)
        ? observedAt
        : (previous?.positionContextChangedAt ?? observedAt),
    primaryReasonCode: derivePrimaryReasonCode(decision),
    engineVersion: HUMAN_ACTION_ENGINE_VERSION,
  };
}

/** Feeds `human-action-engine/stability.ts`'s hysteresis and `technical-compat.ts` reconciliation via `HumanActionInput.previous`. */
export function toHumanActionSnapshot(snapshot: DecisionSnapshot): HumanActionDecisionSnapshot {
  return {
    assetSymbol: snapshot.symbol,
    action: snapshot.action,
    confidence: snapshot.humanActionConfidence,
    urgency: snapshot.urgency,
    thesisHealthScore: snapshot.thesisHealthScore,
    thesisHealthState: snapshot.thesisHealthState,
    observedAt: snapshot.observedAt,
    version: snapshot.version,
  };
}

/**
 * Feeds `evidence-engine/thesis-health.ts`'s `computeThesisHealth(bundle, horizon, previous)`
 * for a REAL trend/materiality/hysteresis read instead of the always-`null`
 * fixture dependency `human-action-engine/from-radar-situation.ts` shipped
 * with in Action-First UX V1. `familyStates: []` is the honest limitation
 * documented on `DecisionSnapshot` itself: `detectRapidDeterioration`'s
 * family-flip path and `buildFamilyChangeReasons`'s per-family text both
 * degrade to "no match" against an empty previous set — the severity-rank-
 * jump path and the score/agreement/severity-delta change-reason text (which
 * do NOT depend on family states) are unaffected and still produce real
 * output. `evidenceBundleVersion: 0` is a safe placeholder — nothing in
 * `computeThesisHealth`'s comparison path reads it.
 */
export function toThesisHealthComparisonInput(snapshot: DecisionSnapshot | null): ThesisHealthComparisonInput | null {
  if (!snapshot) return null;
  return {
    snapshot: {
      score: snapshot.thesisHealthScore,
      state: snapshot.thesisHealthState,
      agreementScore: snapshot.evidenceAgreementScore,
      coverageCount: snapshot.evidenceCoverageFamilyCount,
      contradictionSeverity: snapshot.contradictionSeverity,
      observedAt: snapshot.observedAt,
      evidenceBundleVersion: 0,
    },
    familyStates: [],
  };
}
