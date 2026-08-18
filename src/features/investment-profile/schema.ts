import { z } from "zod";
import {
  ACTIVITY_STYLES,
  BEHAVIORAL_RISK_REACTIONS,
  CAPITAL_RANGES,
  CONCENTRATION_COMFORTS,
  CONTRIBUTION_RANGES,
  EXPERIENCE_LEVELS,
  INVESTMENT_GOALS,
  LIQUIDITY_NEEDS,
  PORTFOLIO_DECLINE_TOLERANCE_BANDS,
  POSITION_LOSS_TOLERANCE_BANDS,
  PROFIT_PROTECTION_PREFERENCES,
} from "@/features/investment-profile/types";
import { INVESTMENT_INTERESTS } from "@/features/onboarding/schema";

const riskLabelSchema = z.enum(["CONSERVATIVE", "BALANCED", "AGGRESSIVE"]);
const horizonSchema = z.enum(["SHORT_TERM", "SWING", "MEDIUM_TERM", "LONG_TERM"]);

export const saveInvestmentGoalSchema = z.object({
  goal: z.enum(INVESTMENT_GOALS),
  secondaryGoal: z.enum(INVESTMENT_GOALS).nullable().optional(),
});
export type SaveInvestmentGoalInput = z.infer<typeof saveInvestmentGoalSchema>;

/** One step captures the self-label, both behavioral signals, and concentration comfort (Phase 19's "intelligent grouping" of Phase 4 + Phase 11). All three risk-adjacent answers are optional individually — a user may answer only some — but at least one must be present, matching Phase 4's "don't rely only on labels" without making the whole step mandatory. */
export const saveRiskPreferencesSchema = z
  .object({
    statedRiskLabel: riskLabelSchema.nullable(),
    behavioralRiskReaction: z.enum(BEHAVIORAL_RISK_REACTIONS).nullable(),
    portfolioDeclineTolerance: z.enum(PORTFOLIO_DECLINE_TOLERANCE_BANDS).nullable(),
    concentrationComfort: z.enum(CONCENTRATION_COMFORTS).nullable(),
  })
  .refine(
    (data) =>
      data.statedRiskLabel !== null ||
      data.behavioralRiskReaction !== null ||
      data.portfolioDeclineTolerance !== null,
    { message: "Answer at least one risk question.", path: ["statedRiskLabel"] },
  );
export type SaveRiskPreferencesInput = z.infer<typeof saveRiskPreferencesSchema>;

export const saveHorizonAndActivitySchema = z.object({
  investmentHorizon: horizonSchema,
  activityStyle: z.enum(ACTIVITY_STYLES).nullable(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
});
export type SaveHorizonAndActivityInput = z.infer<typeof saveHorizonAndActivitySchema>;

export const saveCapitalContextSchema = z.object({
  investableCapitalRange: z.enum(CAPITAL_RANGES).nullable(),
  monthlyContributionRange: z.enum(CONTRIBUTION_RANGES).nullable(),
  liquidityNeed: z.enum(LIQUIDITY_NEEDS).nullable(),
});
export type SaveCapitalContextInput = z.infer<typeof saveCapitalContextSchema>;

/**
 * Cash / Deployable Capital V1 (Phase 6/21) — the simplest safe model: an
 * explicit deployable amount, with optional total/reserved context only
 * used to DERIVE a figure when `amount` itself is left blank. `amount`,
 * `totalCash`, and `reservedCash` are independently nullable/skippable —
 * clearing a previously-set figure back to "unknown" is a valid, honest
 * action, never blocked.
 */
export const saveDeployableCapitalSchema = z.object({
  amount: z.number().min(0).nullable(),
  totalCash: z.number().min(0).nullable(),
  reservedCash: z.number().min(0).nullable(),
});
export type SaveDeployableCapitalInput = z.infer<typeof saveDeployableCapitalSchema>;

export const saveLossAndProfitPreferencesSchema = z.object({
  positionLossTolerance: z.enum(POSITION_LOSS_TOLERANCE_BANDS).nullable(),
  profitProtectionPreference: z.enum(PROFIT_PROTECTION_PREFERENCES).nullable(),
});
export type SaveLossAndProfitPreferencesInput = z.infer<typeof saveLossAndProfitPreferencesSchema>;

export const saveAssetClassPreferencesSchema = z.object({
  preferred: z.array(z.enum(INVESTMENT_INTERESTS)),
  excluded: z.array(z.enum(INVESTMENT_INTERESTS)),
});
export type SaveAssetClassPreferencesInput = z.infer<typeof saveAssetClassPreferencesSchema>;

/** Settings & Onboarding V1 — independently nullable, same "clearing back to blank is a valid, honest 'unknown'" contract as `saveDeployableCapitalSchema`. */
export const savePositionSizingSchema = z.object({
  maxSinglePositionWeightPercent: z.number().min(0).max(100).nullable(),
  targetPositionCount: z.number().int().min(1).nullable(),
});
export type SavePositionSizingInput = z.infer<typeof savePositionSizingSchema>;

/** Phase 42/23 — marks the profile reviewed/confirmed; the one write that flips `investment_profile_completed_at`, mirroring `completeOnboarding()`'s role for the wizard as a whole. */
export const completeInvestmentProfileReviewSchema = z.object({});
export type CompleteInvestmentProfileReviewInput = z.infer<
  typeof completeInvestmentProfileReviewSchema
>;
