import type {
  ConcentrationComfort,
  DecisionUserProfile,
  ProfitProtectionPreference,
} from "@/features/investment-profile/types";
import type { AgreementBand, ThesisHealthState } from "@/features/evidence-engine/health-types";
import type { SetupQualityBand } from "@/features/decision-guidance/types";

/**
 * Decision Guidance V2 Phase 19/20/21 — centralized, deterministic
 * personalization of the ACTION THRESHOLDS a profile-aware user needs to
 * clear — never a second read on whether the market thesis itself is true.
 *
 * Phase 21's hard rule, enforced structurally here: `minAgreementBandForBuy`/
 * `minCoverageForBuy`/`minSetupBandForBuy` are IDENTICAL for every risk
 * profile — an aggressive user never gets a weaker evidence bar, only a
 * higher concentration ceiling and slightly later reduce/sell reflexes.
 * Conservative users get the opposite: same evidence bar, tighter
 * concentration ceiling, earlier reduce reflexes (Phase 21).
 *
 * Horizon sensitivity (Phase 19) is NOT reimplemented here — it already
 * lives in `evidence-engine/horizon-weights.ts` and is baked into the
 * `ThesisHealth` this engine consumes (Phase 6). This module only adjusts
 * how eagerly THIS user should act once a given health/agreement/coverage
 * read already exists.
 */

export type PolicyThresholds = {
  minAgreementBandForBuy: AgreementBand;
  minCoverageForBuy: number;
  minSetupBandForBuy: SetupQualityBand;
  minThesisHealthStateForBuy: ThesisHealthState;
  /** The Thesis Health state AT OR BELOW which meaningful deterioration on an owned, profitable position should trigger `CONSIDER_REDUCING` — earlier (higher) for `PROTECT_EARLY`, later (lower) for `LET_WINNERS_RUN` (Phase 17). */
  reduceTriggerHealthFloor: ThesisHealthState;
  /** Portfolio-weight ceiling (0-100) beyond which a position reads as over-concentrated for THIS user (Phase 13/22). */
  concentrationCeilingPercent: number;
  /** `ACTIVE` users may act one confirmation-step earlier on a genuinely improving setup; `LOW_ACTIVITY` users need one full step more confirmation. Never bypasses a hard evidence gate (Phase 20: "Active does NOT mean reckless"). */
  requiresExtraConfirmation: boolean;
  allowsEarlierConfirmation: boolean;
};

const AGREEMENT_BAND_RANK: Record<AgreementBand, number> = {
  VERY_LOW: 0,
  LOW: 1,
  MIXED: 2,
  HIGH: 3,
  VERY_HIGH: 4,
};
export function agreementAtLeast(band: AgreementBand, floor: AgreementBand): boolean {
  return AGREEMENT_BAND_RANK[band] >= AGREEMENT_BAND_RANK[floor];
}

const SETUP_BAND_RANK: Record<SetupQualityBand, number> = {
  IGNORE: 0,
  WATCHING: 1,
  EARLY_SETUP: 2,
  HIGH_QUALITY: 3,
  EXCEPTIONAL: 4,
};
export function setupBandAtLeast(band: SetupQualityBand, floor: SetupQualityBand): boolean {
  return SETUP_BAND_RANK[band] >= SETUP_BAND_RANK[floor];
}

const HEALTH_STATE_RANK: Record<ThesisHealthState, number> = {
  INVALIDATING: 0,
  WEAK: 1,
  FRAGILE: 2,
  HEALTHY: 3,
  STRONG: 4,
  VERY_STRONG: 5,
};
export function healthStateAtLeast(state: ThesisHealthState, floor: ThesisHealthState): boolean {
  return HEALTH_STATE_RANK[state] >= HEALTH_STATE_RANK[floor];
}
export function healthStateAtMost(state: ThesisHealthState, ceiling: ThesisHealthState): boolean {
  return HEALTH_STATE_RANK[state] <= HEALTH_STATE_RANK[ceiling];
}

const CONCENTRATION_CEILING_BY_COMFORT: Record<ConcentrationComfort, number> = {
  SMALL_POSITIONS: 12,
  MODERATE: 20,
  CONCENTRATED: 35,
};
const DEFAULT_CONCENTRATION_CEILING = 20; // MODERATE's own value — the least-committal default absent a stated preference

const REDUCE_TRIGGER_FLOOR_BY_PROTECTION_STYLE: Record<ProfitProtectionPreference, ThesisHealthState> = {
  PROTECT_EARLY: "HEALTHY", // reacts as soon as a still-healthy thesis shows real deterioration
  BALANCED: "FRAGILE",
  LET_WINNERS_RUN: "WEAK", // only reacts once the thesis has genuinely broken down
};
const DEFAULT_REDUCE_TRIGGER_FLOOR: ThesisHealthState = "FRAGILE"; // BALANCED's own value

export function derivePolicyThresholds(profile: DecisionUserProfile | null): PolicyThresholds {
  const concentrationCeilingPercent = profile?.concentrationTolerance
    ? CONCENTRATION_CEILING_BY_COMFORT[profile.concentrationTolerance]
    : DEFAULT_CONCENTRATION_CEILING;

  const reduceTriggerHealthFloor = profile?.profitProtectionStyle
    ? REDUCE_TRIGGER_FLOOR_BY_PROTECTION_STYLE[profile.profitProtectionStyle]
    : DEFAULT_REDUCE_TRIGGER_FLOOR;

  return {
    // Identical for every risk profile — Phase 21's hard rule.
    minAgreementBandForBuy: "HIGH",
    minCoverageForBuy: 3,
    minSetupBandForBuy: "HIGH_QUALITY",
    minThesisHealthStateForBuy: "STRONG",
    reduceTriggerHealthFloor,
    concentrationCeilingPercent,
    requiresExtraConfirmation: profile?.activityStyle === "LOW_ACTIVITY",
    allowsEarlierConfirmation: profile?.activityStyle === "ACTIVE",
  };
}
