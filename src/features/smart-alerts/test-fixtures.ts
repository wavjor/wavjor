import type { HumanAction } from "@/features/human-action-engine/types";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";

/** Test-only fixture builders for Smart Alerts V2 — never imported by production code. */

export const FIXTURE_NOW = "2026-08-14T12:00:00.000Z";
export const FIXTURE_USER_ID = "00000000-0000-0000-0000-0000000000a1";

export function buildTransitionFixture(overrides: Partial<DecisionTransition> = {}): DecisionTransition {
  return {
    userId: FIXTURE_USER_ID,
    symbol: "TSLA",
    eventId: `${FIXTURE_USER_ID}:TSLA:t:2`,
    from: "HOLD" as HumanAction,
    to: "CONSIDER_REDUCING" as HumanAction,
    changed: true,
    material: true,
    severity: "HIGH",
    reasonCodes: ["THESIS_HEALTH_DETERIORATED", "PROFIT_PROTECTION"],
    explanation: "Thesis health deteriorated while your position remained profitable.",
    occurredAt: FIXTURE_NOW,
    previousObservedAt: "2026-08-14T11:00:00.000Z",
    thesisHealthDelta: -14,
    pnlContext: { profitState: "PROFIT", positionPlPercent: 7 },
    criticalOverride: false,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
    ...overrides,
  };
}

export function buildSnapshotFixture(overrides: Partial<DecisionSnapshot> = {}): DecisionSnapshot {
  return {
    version: 2,
    userId: FIXTURE_USER_ID,
    symbol: "TSLA",
    action: "CONSIDER_REDUCING",
    humanActionConfidence: "HIGH",
    humanActionConfidenceScore: 78,
    urgency: "HIGH",
    thesisHealthState: "HEALTHY",
    thesisHealthTrend: "DETERIORATING",
    thesisHealthScore: 63,
    reason: "Evidence for this position has weakened meaningfully.",
    watchNext: ["Whether thesis health stabilizes or keeps deteriorating"],
    supportingReasons: [],
    cautionReasons: [],
    criticalOverrideApplied: false,
    decisionBasis: "MARKET_THESIS",
    stabilityHeld: false,
    engineVersion: 1,
    evidenceAgreementBand: "MIXED",
    evidenceAgreementScore: 55,
    evidenceCoverageFamilyCount: 3,
    contradictionSeverity: "MODERATE",
    owned: true,
    hasDeployableCapital: true,
    positionPlPercent: 7,
    positionWeightPercent: 8,
    costBasisKnown: true,
    profileFingerprint: "BALANCED|SWING|BALANCED_ACTIVITY|TOL_10|PROTECT_EARLY|MODERATE|READY",
    observedAt: FIXTURE_NOW,
    actionChangedAt: FIXTURE_NOW,
    thesisChangedAt: FIXTURE_NOW,
    positionContextChangedAt: "2026-08-14T09:00:00.000Z",
    primaryReasonCode: "PROFIT_PROTECTION",
    ...overrides,
  };
}
