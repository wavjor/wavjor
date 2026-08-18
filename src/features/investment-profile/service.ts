import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, InvestmentInterest } from "@/types/database.types";
import { resolveSession } from "@/lib/session";
import {
  DEFAULT_PERSONAL_RELEVANCE_PROFILE,
  type RiskProfile,
} from "@/features/personal-relevance/types";
import { deriveEffectiveRiskProfile } from "@/features/investment-profile/risk";
import { computePersonalInvestmentProfileCompleteness } from "@/features/investment-profile/completeness";
import { toDecisionUserProfile } from "@/features/investment-profile/normalize";
import type {
  ActivityStyle,
  BehavioralRiskReaction,
  CapitalRange,
  ConcentrationComfort,
  ContributionRange,
  DecisionUserProfile,
  ExperienceLevel,
  InvestmentGoal,
  LiquidityNeed,
  PersonalInvestmentProfile,
  PersonalInvestmentProfileCompleteness,
  PortfolioDeclineToleranceBand,
  PositionLossToleranceBand,
  ProfitProtectionPreference,
} from "@/features/investment-profile/types";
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

/**
 * Personal Investment Profile V2 — read/derive layer. Same discipline as
 * `personal-relevance/profile-service.ts`: never throws, a missing row or a
 * legacy/unrecognized stored value always degrades to an honest "unknown"
 * (`null`) rather than a fabricated opinion or a crash. `effectiveRiskProfile`
 * is always freshly re-derived from the raw stated/behavioral columns here
 * (never blindly copied from the `risk_profile` column), so this stays
 * correct even against a row written before this module existed.
 */

export type TrustedSupabaseClient = SupabaseClient<Database>;

function asEnum<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  if (value === null) return null;
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

const VALID_RISK_LABELS: readonly RiskProfile[] = ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"];
const VALID_HORIZONS = ["SHORT_TERM", "SWING", "MEDIUM_TERM", "LONG_TERM"] as const;

export const EMPTY_PERSONAL_INVESTMENT_PROFILE: PersonalInvestmentProfile = {
  goal: null,
  secondaryGoal: null,
  statedRiskLabel: null,
  behavioralRiskReaction: null,
  portfolioDeclineTolerance: null,
  effectiveRiskProfile: DEFAULT_PERSONAL_RELEVANCE_PROFILE.riskProfile,
  riskProfileConflict: false,
  riskProfileConflictReason: null,
  investmentHorizon: DEFAULT_PERSONAL_RELEVANCE_PROFILE.investmentHorizon,
  activityStyle: null,
  investableCapitalRange: null,
  monthlyContributionRange: null,
  deployableCapitalAmount: null,
  deployableCapitalTotalCash: null,
  deployableCapitalReservedCash: null,
  deployableCapitalCurrency: null,
  deployableCapitalUpdatedAt: null,
  positionLossTolerance: null,
  profitProtectionPreference: null,
  concentrationComfort: null,
  liquidityNeed: null,
  experienceLevel: null,
  maxSinglePositionWeightPercent: null,
  targetPositionCount: null,
  preferredAssetClasses: [],
  excludedAssetClasses: [],
  profileConfidence: "LOW",
  completedAt: null,
  updatedAt: null,
  version: 1,
};

type ProfileRow = {
  investment_goal: string | null;
  investment_goal_secondary: string | null;
  stated_risk_label: string | null;
  behavioral_risk_reaction: string | null;
  portfolio_decline_tolerance: string | null;
  risk_profile: string;
  investment_horizon: string;
  activity_style: string | null;
  experience_level: string | null;
  investable_capital_range: string | null;
  monthly_contribution_range: string | null;
  deployable_capital_amount: number | null;
  deployable_capital_total_cash: number | null;
  deployable_capital_reserved_cash: number | null;
  deployable_capital_currency: string | null;
  deployable_capital_updated_at: string | null;
  position_loss_tolerance: string | null;
  profit_protection_preference: string | null;
  concentration_comfort: string | null;
  liquidity_need: string | null;
  investment_interests: InvestmentInterest[] | null;
  excluded_asset_classes: InvestmentInterest[] | null;
  max_single_position_weight_percent: number | null;
  target_position_count: number | null;
  investment_profile_completed_at: string | null;
  investment_profile_version: number | null;
  updated_at: string | null;
};

export function mapProfileRow(row: ProfileRow): PersonalInvestmentProfile {
  const statedRiskLabel = asEnum(row.stated_risk_label, VALID_RISK_LABELS);
  const behavioralRiskReaction = asEnum(
    row.behavioral_risk_reaction,
    BEHAVIORAL_RISK_REACTIONS,
  ) as BehavioralRiskReaction | null;
  const portfolioDeclineTolerance = asEnum(
    row.portfolio_decline_tolerance,
    PORTFOLIO_DECLINE_TOLERANCE_BANDS,
  ) as PortfolioDeclineToleranceBand | null;

  const {
    effectiveRiskProfile,
    riskProfileConflict,
    conflictReason: riskProfileConflictReason,
    confidence: riskConfidence,
  } = deriveEffectiveRiskProfile({
    statedRiskLabel,
    behavioralRiskReaction,
    portfolioDeclineTolerance,
  });

  const investmentHorizon =
    asEnum(row.investment_horizon, VALID_HORIZONS) ??
    DEFAULT_PERSONAL_RELEVANCE_PROFILE.investmentHorizon;

  const activityStyle = asEnum(row.activity_style, ACTIVITY_STYLES) as ActivityStyle | null;
  const positionLossTolerance = asEnum(
    row.position_loss_tolerance,
    POSITION_LOSS_TOLERANCE_BANDS,
  ) as PositionLossToleranceBand | null;
  const profitProtectionPreference = asEnum(
    row.profit_protection_preference,
    PROFIT_PROTECTION_PREFERENCES,
  ) as ProfitProtectionPreference | null;

  // Overall confidence: the risk-derivation confidence is the dominant signal
  // (a stated/behavioral conflict is the one case that must actively downgrade
  // trust in the whole profile), but a profile with almost nothing else
  // filled in can't honestly claim HIGH just because risk alone agreed.
  const goal = asEnum(row.investment_goal, INVESTMENT_GOALS) as InvestmentGoal | null;
  const filledCount = [
    goal,
    activityStyle,
    positionLossTolerance,
    profitProtectionPreference,
    asEnum(row.concentration_comfort, CONCENTRATION_COMFORTS),
    asEnum(row.liquidity_need, LIQUIDITY_NEEDS),
  ].filter((value) => value !== null).length;
  const profileConfidence =
    riskConfidence === "LOW"
      ? "LOW"
      : filledCount >= 4
        ? riskConfidence
        : filledCount >= 1
          ? "MEDIUM"
          : "LOW";

  return {
    goal,
    secondaryGoal: asEnum(row.investment_goal_secondary, INVESTMENT_GOALS) as InvestmentGoal | null,
    statedRiskLabel,
    behavioralRiskReaction,
    portfolioDeclineTolerance,
    effectiveRiskProfile,
    riskProfileConflict,
    riskProfileConflictReason,
    investmentHorizon,
    activityStyle,
    investableCapitalRange: asEnum(
      row.investable_capital_range,
      CAPITAL_RANGES,
    ) as CapitalRange | null,
    monthlyContributionRange: asEnum(
      row.monthly_contribution_range,
      CONTRIBUTION_RANGES,
    ) as ContributionRange | null,
    deployableCapitalAmount: row.deployable_capital_amount,
    deployableCapitalTotalCash: row.deployable_capital_total_cash,
    deployableCapitalReservedCash: row.deployable_capital_reserved_cash,
    deployableCapitalCurrency: row.deployable_capital_currency,
    deployableCapitalUpdatedAt: row.deployable_capital_updated_at,
    positionLossTolerance,
    profitProtectionPreference,
    concentrationComfort: asEnum(
      row.concentration_comfort,
      CONCENTRATION_COMFORTS,
    ) as ConcentrationComfort | null,
    liquidityNeed: asEnum(row.liquidity_need, LIQUIDITY_NEEDS) as LiquidityNeed | null,
    experienceLevel: asEnum(row.experience_level, EXPERIENCE_LEVELS) as ExperienceLevel | null,
    maxSinglePositionWeightPercent: row.max_single_position_weight_percent,
    targetPositionCount: row.target_position_count,
    preferredAssetClasses: row.investment_interests ?? [],
    excludedAssetClasses: row.excluded_asset_classes ?? [],
    profileConfidence,
    completedAt: row.investment_profile_completed_at,
    updatedAt: row.updated_at,
    version: row.investment_profile_version ?? 1,
  };
}

const PROFILE_COLUMNS =
  "investment_goal, investment_goal_secondary, stated_risk_label, behavioral_risk_reaction, portfolio_decline_tolerance, risk_profile, investment_horizon, activity_style, experience_level, investable_capital_range, monthly_contribution_range, deployable_capital_amount, deployable_capital_total_cash, deployable_capital_reserved_cash, deployable_capital_currency, deployable_capital_updated_at, position_loss_tolerance, profit_protection_preference, concentration_comfort, liquidity_need, investment_interests, excluded_asset_classes, max_single_position_weight_percent, target_position_count, investment_profile_completed_at, investment_profile_version, updated_at";

/** Sessionless core, same contract as `loadPersonalRelevanceProfileForUser` — never throws, `userId` must already be trusted. */
export async function loadPersonalInvestmentProfileForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<PersonalInvestmentProfile> {
  try {
    const { data, error } = await client
      .from("user_settings")
      .select(PROFILE_COLUMNS)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return EMPTY_PERSONAL_INVESTMENT_PROFILE;
    return mapProfileRow(data as ProfileRow);
  } catch (error) {
    console.error(
      "[investment-profile/service] loading personal investment profile failed — defaulting safely",
      error,
    );
    return EMPTY_PERSONAL_INVESTMENT_PROFILE;
  }
}

/** Counts real holdings across every portfolio the user owns — the input `positionGuidanceReady` needs. RLS-scoped, never throws. */
export async function countHoldingsForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<number> {
  try {
    const { data: portfolios } = await client.from("portfolios").select("id").eq("user_id", userId);
    const portfolioIds = (portfolios ?? []).map((row) => row.id);
    if (portfolioIds.length === 0) return 0;
    const { count } = await client
      .from("portfolio_holdings")
      .select("id", { count: "exact", head: true })
      .in("portfolio_id", portfolioIds);
    return count ?? 0;
  } catch (error) {
    console.error("[investment-profile/service] counting holdings failed — defaulting to 0", error);
    return 0;
  }
}

export type PersonalInvestmentProfileBundle = {
  profile: PersonalInvestmentProfile;
  completeness: PersonalInvestmentProfileCompleteness;
  decisionUserProfile: DecisionUserProfile;
  holdingsCount: number;
};

export async function loadPersonalInvestmentProfileBundleForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<PersonalInvestmentProfileBundle> {
  const [profile, holdingsCount] = await Promise.all([
    loadPersonalInvestmentProfileForUser(userId, client),
    countHoldingsForUser(userId, client),
  ]);
  const completeness = computePersonalInvestmentProfileCompleteness(profile, holdingsCount);
  return {
    profile,
    completeness,
    decisionUserProfile: toDecisionUserProfile(profile, completeness, new Date().toISOString()),
    holdingsCount,
  };
}

/** Session-resolving wrapper — dev-preview and unauthenticated callers get the honest empty profile, never fabricated data. */
export async function getServerPersonalInvestmentProfileBundle(): Promise<PersonalInvestmentProfileBundle> {
  const { user, supabase } = await resolveSession();
  if (!user) {
    return {
      profile: EMPTY_PERSONAL_INVESTMENT_PROFILE,
      completeness: computePersonalInvestmentProfileCompleteness(
        EMPTY_PERSONAL_INVESTMENT_PROFILE,
        0,
      ),
      decisionUserProfile: toDecisionUserProfile(
        EMPTY_PERSONAL_INVESTMENT_PROFILE,
        computePersonalInvestmentProfileCompleteness(EMPTY_PERSONAL_INVESTMENT_PROFILE, 0),
        new Date().toISOString(),
      ),
      holdingsCount: 0,
    };
  }
  return loadPersonalInvestmentProfileBundleForUser(user.id, supabase);
}
