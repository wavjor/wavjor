import type { RiskProfile, InvestmentHorizonPreference } from "@/features/personal-relevance/types";
import type { InvestmentInterest } from "@/types/database.types";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";

/**
 * Personal Investment Profile V2 — the decision-oriented foundation for the
 * future Human Action Engine (Decision Guidance V2). This module never
 * outputs a buy/sell/add/reduce instruction itself; it only answers "who is
 * this user and what can they actually tolerate" so a later engine can.
 *
 * Every field is independently nullable/unknown-capable — no field is ever
 * silently defaulted to a fabricated strong opinion just because a user
 * skipped a question (Phase 22). `effectiveRiskProfile` and
 * `investmentHorizon` are the two exceptions: they reuse the pre-existing
 * `risk_profile`/`investment_horizon` columns (Market Intelligence V2 Phase
 * 5), which are NOT NULL with a least-committal default at the DB level —
 * that default (`BALANCED`/`MEDIUM_TERM`) is what every existing engine
 * call site already treats as "no strong stated preference", so this module
 * preserves that contract rather than inventing a second "unknown" state
 * for the same two fields.
 *
 * Every enum below is declared as an `as const` tuple first (constant) with
 * its union type derived from it — same convention as
 * `onboarding/schema.ts`'s `INVESTMENT_INTERESTS` — so `schema.ts` can feed
 * the exact tuple straight into `z.enum(...)` with full literal-union
 * inference, never a widened `string`.
 */

export const INVESTMENT_GOALS = [
  "CAPITAL_GROWTH",
  "CAPITAL_PRESERVATION",
  "INCOME",
  "AGGRESSIVE_GROWTH",
  "BALANCED",
] as const;
export type InvestmentGoal = (typeof INVESTMENT_GOALS)[number];

export const ACTIVITY_STYLES = ["LOW_ACTIVITY", "BALANCED_ACTIVITY", "ACTIVE"] as const;
export type ActivityStyle = (typeof ACTIVITY_STYLES)[number];

export const EXPERIENCE_LEVELS = ["BEGINNER", "INTERMEDIATE", "EXPERIENCED"] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

export const CAPITAL_RANGES = [
  "UNDER_1K",
  "1K_5K",
  "5K_10K",
  "10K_25K",
  "25K_50K",
  "50K_100K",
  "OVER_100K",
] as const;
export type CapitalRange = (typeof CAPITAL_RANGES)[number];

export const CONTRIBUTION_RANGES = ["NONE", "SMALL", "MEDIUM", "LARGE"] as const;
export type ContributionRange = (typeof CONTRIBUTION_RANGES)[number];

/** Phase 4 — the largest temporary portfolio decline the user says they could tolerate without panicking. */
export const PORTFOLIO_DECLINE_TOLERANCE_BANDS = [
  "UNDER_5",
  "5_TO_10",
  "10_TO_20",
  "20_TO_30",
  "OVER_30",
] as const;
export type PortfolioDeclineToleranceBand = (typeof PORTFOLIO_DECLINE_TOLERANCE_BANDS)[number];

/** Phase 4 — behavioral reaction to "your portfolio fell 10% in a short period." */
export const BEHAVIORAL_RISK_REACTIONS = ["REDUCE_QUICKLY", "WAIT", "ADD_ON_WEAKNESS"] as const;
export type BehavioralRiskReaction = (typeof BEHAVIORAL_RISK_REACTIONS)[number];

/** Phase 9 — loss tolerance on a SINGLE position. A stated preference, never an automatic stop-loss rule. */
export const POSITION_LOSS_TOLERANCE_BANDS = [
  "TOL_3",
  "TOL_5",
  "TOL_10",
  "TOL_15",
  "TOL_20_PLUS",
] as const;
export type PositionLossToleranceBand = (typeof POSITION_LOSS_TOLERANCE_BANDS)[number];

export const PROFIT_PROTECTION_PREFERENCES = [
  "PROTECT_EARLY",
  "BALANCED",
  "LET_WINNERS_RUN",
] as const;
export type ProfitProtectionPreference = (typeof PROFIT_PROTECTION_PREFERENCES)[number];

export const CONCENTRATION_COMFORTS = ["SMALL_POSITIONS", "MODERATE", "CONCENTRATED"] as const;
export type ConcentrationComfort = (typeof CONCENTRATION_COMFORTS)[number];

export const LIQUIDITY_NEEDS = ["SOON", "POSSIBLY", "LONGER_TERM"] as const;
export type LiquidityNeed = (typeof LIQUIDITY_NEEDS)[number];

/**
 * HIGH: stated risk label and behavioral signal agree (or only one exists
 * and there's nothing to conflict with). MEDIUM: partial signal (e.g. only
 * a behavioral answer, no stated label). LOW: a real conflict was detected
 * and the safer interpretation had to override the user's own stated
 * label — see `risk.ts`'s `deriveEffectiveRiskProfile`.
 */
export type ProfileConfidence = "HIGH" | "MEDIUM" | "LOW";

/**
 * The full profile as read from storage — always resolvable (never throws),
 * degrades every unset field to `null` rather than a fabricated default.
 */
export type PersonalInvestmentProfile = {
  goal: InvestmentGoal | null;
  secondaryGoal: InvestmentGoal | null;

  statedRiskLabel: RiskProfile | null;
  behavioralRiskReaction: BehavioralRiskReaction | null;
  portfolioDeclineTolerance: PortfolioDeclineToleranceBand | null;
  /** Derived + persisted into the pre-existing `risk_profile` column — see `risk.ts`. */
  effectiveRiskProfile: RiskProfile;
  riskProfileConflict: boolean;
  /** Personalization V3 (9.3) — WHY, in plain language, when `riskProfileConflict` is true; `null` otherwise. */
  riskProfileConflictReason: string | null;

  /** Pre-existing `investment_horizon` column, exposed here for the first time via real UI. */
  investmentHorizon: InvestmentHorizonPreference;

  activityStyle: ActivityStyle | null;

  investableCapitalRange: CapitalRange | null;
  monthlyContributionRange: ContributionRange | null;

  /**
   * Cash / Deployable Capital V1 — raw user-entered fields, distinct from
   * `investableCapitalRange` above (a band, never an exact figure — see
   * `capitalContext`'s own doc comment on `DecisionUserProfile`).
   * `deployableCapitalAmount` is the explicit "treat this as available"
   * figure; `deployableCapitalTotalCash`/`deployableCapitalReservedCash` are
   * only used to DERIVE it when `deployableCapitalAmount` itself is absent
   * (`deployable-capital/builder.ts`'s `buildDeployableCapitalContext`).
   */
  deployableCapitalAmount: number | null;
  deployableCapitalTotalCash: number | null;
  deployableCapitalReservedCash: number | null;
  deployableCapitalCurrency: string | null;
  deployableCapitalUpdatedAt: string | null;

  positionLossTolerance: PositionLossToleranceBand | null;
  profitProtectionPreference: ProfitProtectionPreference | null;

  concentrationComfort: ConcentrationComfort | null;
  liquidityNeed: LiquidityNeed | null;

  experienceLevel: ExperienceLevel | null;

  /** Settings & Onboarding V1 — the largest % of the portfolio a single position should reach. A stated preference only, never an automatic rebalancing rule. `null` = never set. */
  maxSinglePositionWeightPercent: number | null;
  /** Settings & Onboarding V1 — how many distinct positions the user is aiming to hold. `null` = never set. */
  targetPositionCount: number | null;

  /** Reuses `user_settings.investment_interests` — "markets I'm interested in." */
  preferredAssetClasses: InvestmentInterest[];
  /** Net-new — "markets I explicitly don't want to see." Distinct list, not a negation of the one above. */
  excludedAssetClasses: InvestmentInterest[];

  profileConfidence: ProfileConfidence;

  completedAt: string | null;
  updatedAt: string | null;
  version: number;
};

export type PersonalInvestmentProfileCompleteness = {
  /** Enough for basic personalization (relevance/routing-level, not explicit action guidance). */
  minimumProfile: boolean;
  /** Enough for the future Human Action Engine to produce an explicit action for market-level guidance. */
  decisionReadyProfile: boolean;
  /** Additionally has real holdings to reason about position-specific add/reduce/sell guidance. */
  positionGuidanceReady: boolean;
  /** Human-readable labels of what's still missing for `decisionReadyProfile`, for a completion CTA. */
  missingForDecisionReady: string[];
};

/**
 * The single normalized contract future engines (Decision Guidance V2,
 * position sizing, opportunity ranking, notifications) should consume —
 * they must never interpret raw onboarding answers independently.
 */
export type DecisionUserProfile = {
  effectiveRiskProfile: RiskProfile;
  horizon: InvestmentHorizonPreference;
  activityStyle: ActivityStyle | null;
  lossTolerance: PositionLossToleranceBand | null;
  profitProtectionStyle: ProfitProtectionPreference | null;
  concentrationTolerance: ConcentrationComfort | null;
  capitalContext: {
    investableCapitalRange: CapitalRange | null;
    monthlyContributionRange: ContributionRange | null;
  };
  /** Cash / Deployable Capital V1 — the real, numeric, trustworthy-or-honestly-unknown answer to "how much can I actually deploy right now." Never derived from `capitalContext` above (Phase 3/23). */
  deployableCapitalContext: DeployableCapitalContext;
  liquidityConstraint: LiquidityNeed | null;
  assetPreferences: {
    preferred: InvestmentInterest[];
    excluded: InvestmentInterest[];
  };
  profileConfidence: ProfileConfidence;
  decisionReady: boolean;
};
