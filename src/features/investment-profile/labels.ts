import type {
  ActivityStyle,
  BehavioralRiskReaction,
  CapitalRange,
  ConcentrationComfort,
  ContributionRange,
  ExperienceLevel,
  InvestmentGoal,
  LiquidityNeed,
  PortfolioDeclineToleranceBand,
  PositionLossToleranceBand,
  ProfitProtectionPreference,
} from "@/features/investment-profile/types";
import type { RiskProfile, InvestmentHorizonPreference } from "@/features/personal-relevance/types";

/**
 * Phase 38 — plain human language everywhere this profile is shown, never
 * the raw enum or an internal-sounding term ("risk propensity", "capital
 * deployment cadence"). One file, so copy can't drift between onboarding
 * and Settings > Investment Profile.
 */

export const GOAL_LABEL: Record<InvestmentGoal, string> = {
  CAPITAL_GROWTH: "Grow my capital",
  CAPITAL_PRESERVATION: "Protect what I have",
  INCOME: "Steadier income",
  AGGRESSIVE_GROWTH: "Higher upside, more risk",
  BALANCED: "Growth without excessive risk",
};

export const GOAL_DESCRIPTION: Record<InvestmentGoal, string> = {
  CAPITAL_GROWTH: "I want to grow my capital.",
  CAPITAL_PRESERVATION: "I care more about protecting what I have.",
  INCOME: "I prefer steadier income / cash flow.",
  AGGRESSIVE_GROWTH: "I accept more risk for higher upside.",
  BALANCED: "I want growth without excessive risk.",
};

export const RISK_LABEL_LABEL: Record<RiskProfile, string> = {
  CONSERVATIVE: "Conservative",
  BALANCED: "Moderate",
  AGGRESSIVE: "Aggressive",
};

export const BEHAVIORAL_RISK_REACTION_LABEL: Record<BehavioralRiskReaction, string> = {
  REDUCE_QUICKLY: "I would want to reduce risk quickly",
  WAIT: "I would probably wait",
  ADD_ON_WEAKNESS: "I would consider adding if the thesis remains intact",
};

export const PORTFOLIO_DECLINE_TOLERANCE_LABEL: Record<PortfolioDeclineToleranceBand, string> = {
  UNDER_5: "Under 5%",
  "5_TO_10": "5–10%",
  "10_TO_20": "10–20%",
  "20_TO_30": "20–30%",
  OVER_30: "30% or more",
};

export const HORIZON_LABEL: Record<InvestmentHorizonPreference, string> = {
  SHORT_TERM: "Short term",
  SWING: "Swing",
  MEDIUM_TERM: "Medium term",
  LONG_TERM: "Long term",
};

export const HORIZON_DESCRIPTION: Record<InvestmentHorizonPreference, string> = {
  SHORT_TERM: "Days to a few weeks",
  SWING: "Several weeks to a few months",
  MEDIUM_TERM: "Several months to about a year",
  LONG_TERM: "1+ years",
};

export const ACTIVITY_STYLE_LABEL: Record<ActivityStyle, string> = {
  LOW_ACTIVITY: "Fewer, higher-confidence decisions",
  BALANCED_ACTIVITY: "Important opportunities without constant trading",
  ACTIVE: "Comfortable with frequent opportunities and changes",
};

export const EXPERIENCE_LEVEL_LABEL: Record<ExperienceLevel, string> = {
  BEGINNER: "New to investing",
  INTERMEDIATE: "Some experience",
  EXPERIENCED: "Experienced",
};

export const CAPITAL_RANGE_LABEL: Record<CapitalRange, string> = {
  UNDER_1K: "Under $1,000",
  "1K_5K": "$1,000 – $5,000",
  "5K_10K": "$5,000 – $10,000",
  "10K_25K": "$10,000 – $25,000",
  "25K_50K": "$25,000 – $50,000",
  "50K_100K": "$50,000 – $100,000",
  OVER_100K: "$100,000+",
};

export const CONTRIBUTION_RANGE_LABEL: Record<ContributionRange, string> = {
  NONE: "No regular contribution",
  SMALL: "A small monthly amount",
  MEDIUM: "A moderate monthly amount",
  LARGE: "A large monthly amount",
};

export const LIQUIDITY_NEED_LABEL: Record<LiquidityNeed, string> = {
  SOON: "Yes, I may need access soon",
  POSSIBLY: "Possibly",
  LONGER_TERM: "No, this is longer-term capital",
};

export const POSITION_LOSS_TOLERANCE_LABEL: Record<PositionLossToleranceBand, string> = {
  TOL_3: "3%",
  TOL_5: "5%",
  TOL_10: "10%",
  TOL_15: "15%",
  TOL_20_PLUS: "20% or more",
};

export const PROFIT_PROTECTION_PREFERENCE_LABEL: Record<ProfitProtectionPreference, string> = {
  PROTECT_EARLY: "Protect gains early",
  BALANCED: "Give it room, but warn me",
  LET_WINNERS_RUN: "Let strong winners run",
};

export const PROFIT_PROTECTION_PREFERENCE_DESCRIPTION: Record<ProfitProtectionPreference, string> = {
  PROTECT_EARLY: "Protect gains early — I'd rather exit sooner.",
  BALANCED: "Give the setup some room, but warn me before gains erode materially.",
  LET_WINNERS_RUN: "Allow stronger winners more room while the thesis remains intact.",
};

export const CONCENTRATION_COMFORT_LABEL: Record<ConcentrationComfort, string> = {
  SMALL_POSITIONS: "I prefer small positions",
  MODERATE: "Moderate concentration is okay",
  CONCENTRATED: "I'm comfortable with concentrated positions",
};
