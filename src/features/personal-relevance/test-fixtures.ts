import type {
  PersonalRelevanceHolding,
  PersonalRelevanceInput,
  PersonalRelevanceProfile,
} from "@/features/personal-relevance/types";

/** Test-only fixture builders for the Personal Relevance module — never imported by production code. */

export function buildPersonalRelevanceProfile(
  overrides: Partial<PersonalRelevanceProfile> = {},
): PersonalRelevanceProfile {
  return { riskProfile: "BALANCED", investmentHorizon: "MEDIUM_TERM", ...overrides };
}

export function buildPersonalRelevanceHolding(
  overrides: Partial<PersonalRelevanceHolding> = {},
): PersonalRelevanceHolding {
  return { symbol: "AAPL", weightPercent: 10, assetType: "equity", ...overrides };
}

export function buildPersonalRelevanceInput(
  overrides: Partial<PersonalRelevanceInput> = {},
): PersonalRelevanceInput {
  return {
    primarySymbol: "AAPL",
    affectedAssets: ["AAPL"],
    isQualifyingOpportunity: true,
    magnitudeBand: "MEDIUM",
    situationHorizon: "SWING",
    holdings: [],
    watchlistSymbols: [],
    profile: buildPersonalRelevanceProfile(),
    ...overrides,
  };
}
