import type {
  DecisionUserProfile,
  PersonalInvestmentProfile,
  PersonalInvestmentProfileCompleteness,
} from "@/features/investment-profile/types";

/**
 * Personalization V3 (9.9) — a single bundled diagnostic view for internal
 * inspection: RAW / NORMALIZED / CONFLICTS / MISSING DIMENSIONS /
 * EFFECTIVE_RISK / DECISION_READINESS. Every field already exists
 * elsewhere (`PersonalInvestmentProfile`, `toDecisionUserProfile()`,
 * `completeness.ts`) — this is purely a read-only packaging of already-
 * computed values, never a new derivation.
 */
export type ProfileDiagnostics = {
  raw: PersonalInvestmentProfile;
  normalized: DecisionUserProfile;
  effectiveRiskProfile: PersonalInvestmentProfile["effectiveRiskProfile"];
  conflicts: {
    hasConflict: boolean;
    reason: string | null;
  };
  completeness: PersonalInvestmentProfileCompleteness;
  decisionReadiness: {
    ready: boolean;
    missing: string[];
  };
};

export function buildProfileDiagnostics(params: {
  raw: PersonalInvestmentProfile;
  normalized: DecisionUserProfile;
  completeness: PersonalInvestmentProfileCompleteness;
}): ProfileDiagnostics {
  const { raw, normalized, completeness } = params;
  return {
    raw,
    normalized,
    effectiveRiskProfile: raw.effectiveRiskProfile,
    conflicts: {
      hasConflict: raw.riskProfileConflict,
      reason: raw.riskProfileConflictReason,
    },
    completeness,
    decisionReadiness: {
      ready: completeness.decisionReadyProfile,
      missing: completeness.missingForDecisionReady,
    },
  };
}
