import type {
  PersonalInvestmentProfile,
  PersonalInvestmentProfileCompleteness,
} from "@/features/investment-profile/types";

/**
 * Phase 24 — deterministic completeness, never a single arbitrary "80%"
 * score. Two named tiers, each with an explicit field list a reader can
 * verify against `types.ts` directly:
 *
 * MINIMUM_PROFILE — enough for basic personalization (relevance/routing).
 * DECISION_READY_PROFILE — additionally enough for the future Human Action
 * Engine to produce an explicit market-level action. `investment_horizon`/
 * `risk_profile` are deliberately NOT required here on their own (they're
 * NOT NULL DB columns and always resolve to a real value even when the
 * user has never visited this profile at all) — `completedAt` is the
 * signal that the user actually reviewed/confirmed those values rather
 * than silently inheriting the column default (Phase 22).
 */

const DECISION_READY_FIELD_LABELS: Array<{
  check: (profile: PersonalInvestmentProfile) => boolean;
  label: string;
}> = [
  { check: (p) => p.goal !== null, label: "Investment goal" },
  {
    check: (p) => p.statedRiskLabel !== null || p.behavioralRiskReaction !== null || p.portfolioDeclineTolerance !== null,
    label: "Risk tolerance",
  },
  { check: (p) => p.completedAt !== null, label: "Time horizon confirmation" },
  { check: (p) => p.activityStyle !== null, label: "Activity style" },
  { check: (p) => p.positionLossTolerance !== null, label: "Position loss tolerance" },
  { check: (p) => p.profitProtectionPreference !== null, label: "Profit protection preference" },
];

export function isMinimumProfile(profile: PersonalInvestmentProfile): boolean {
  return (
    profile.goal !== null &&
    profile.activityStyle !== null &&
    (profile.statedRiskLabel !== null ||
      profile.behavioralRiskReaction !== null ||
      profile.portfolioDeclineTolerance !== null)
  );
}

export function isDecisionReadyProfile(profile: PersonalInvestmentProfile): boolean {
  return DECISION_READY_FIELD_LABELS.every(({ check }) => check(profile));
}

export function computePersonalInvestmentProfileCompleteness(
  profile: PersonalInvestmentProfile,
  holdingsCount: number,
): PersonalInvestmentProfileCompleteness {
  const decisionReadyProfile = isDecisionReadyProfile(profile);
  const missingForDecisionReady = DECISION_READY_FIELD_LABELS.filter(({ check }) => !check(profile)).map(
    ({ label }) => label,
  );

  return {
    minimumProfile: isMinimumProfile(profile),
    decisionReadyProfile,
    positionGuidanceReady: decisionReadyProfile && holdingsCount > 0,
    missingForDecisionReady,
  };
}
