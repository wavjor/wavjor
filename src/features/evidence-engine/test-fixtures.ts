import type { CauseContradiction, CauseDriver, CauseSnapshot } from "@/features/cause-attribution/types";
import type { CompanyFact } from "@/features/company-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import type { EnvironmentSignal } from "@/lib/environment-signals";

/** Test-only fixture builders for Evidence Engine V2.1 — never imported by production code. */

export const FIXTURE_NOW = "2026-08-14T12:00:00.000Z";

export function buildCauseDriver(overrides: Partial<CauseDriver> = {}): CauseDriver {
  return {
    driverType: "MOMENTUM",
    isCatalystLike: false,
    evidenceRefId: "market-fact:NVDA:momentum:20D",
    family: "market",
    direction: "POSITIVE",
    effectiveAt: FIXTURE_NOW,
    observedAt: FIXTURE_NOW,
    provenance: "LIVE",
    isSimulated: false,
    supportScore: 72,
    timing: "EVENT_DURING_MOVE",
    temporalFit: "STRONG",
    reasonCode: "supporting:live-fresh-directional",
    headline: null,
    sourceName: "FMP quote/history",
    sourceUrl: null,
    rawMetricValue: 8.4,
    benchmarkSymbol: null,
    ...overrides,
  };
}

export function buildCauseContradiction(overrides: Partial<CauseContradiction> = {}): CauseContradiction {
  return {
    evidenceRefId: "market-fact:NVDA:volume:1D",
    driverType: "VOLUME",
    direction: "NEGATIVE",
    reasonCode: "contradicting:volume-divergence",
    ...overrides,
  };
}

export function buildCauseSnapshot(overrides: Partial<CauseSnapshot> = {}): CauseSnapshot {
  return {
    classification: "LIKELY_DRIVER",
    primaryDriver: buildCauseDriver(),
    supportingDrivers: [],
    contradictingEvidence: [],
    confidenceScore: 65,
    temporalFit: "STRONG",
    directionFit: "ALIGNED",
    reasonCodes: ["supporting:live-fresh-directional"],
    ...overrides,
  };
}

export function buildPersonalRelevanceAssessment(
  overrides: Partial<PersonalRelevanceAssessment> = {},
): PersonalRelevanceAssessment {
  return {
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: true,
    isWatchlisted: false,
    portfolioWeightPercent: 12,
    riskAlignment: "ALIGNED",
    horizonAlignment: "ALIGNED",
    reasonCodes: [],
    ...overrides,
  };
}

export function buildDecisionUserProfile(overrides: Partial<DecisionUserProfile> = {}): DecisionUserProfile {
  return {
    effectiveRiskProfile: "BALANCED",
    horizon: "MEDIUM_TERM",
    activityStyle: null,
    lossTolerance: null,
    profitProtectionStyle: null,
    concentrationTolerance: "MODERATE",
    capitalContext: { investableCapitalRange: null, monthlyContributionRange: null },
    liquidityConstraint: null,
    assetPreferences: { preferred: [], excluded: [] },
    profileConfidence: "HIGH",
    decisionReady: true,
    ...overrides,
  };
}

export function buildCompanyFact(overrides: Partial<CompanyFact> = {}): CompanyFact {
  return {
    id: "company-fact:NVDA:REVENUE_GROWTH",
    assetSymbol: "NVDA",
    factType: "REVENUE_GROWTH",
    value: 15.2,
    fiscalPeriodEnd: null,
    effectiveAt: FIXTURE_NOW,
    observedAt: FIXTURE_NOW,
    isSimulated: false,
    ...overrides,
  } as CompanyFact;
}

export function buildMacroFact(overrides: Partial<MacroFact> = {}): MacroFact {
  return {
    id: "macro-fact:CPI_YOY:2026-07-01",
    factType: "CPI_YOY",
    seriesId: "CPIAUCSL",
    value: 2.9,
    previousValue: 3.1,
    change: -0.2,
    changePercent: null,
    period: "2026-07-01",
    effectiveAt: "2026-07-01T00:00:00.000Z",
    observedAt: FIXTURE_NOW,
    unit: "PERCENT",
    frequency: "MONTHLY",
    trend: "DECELERATING",
    regime: null,
    sourceFamily: "FRED (Federal Reserve Bank of St. Louis)",
    provenance: "LIVE",
    isSimulated: false,
    ...overrides,
  };
}

export function buildEnvironmentSignal(overrides: Partial<EnvironmentSignal> = {}): EnvironmentSignal {
  return {
    id: "us-market",
    label: "US markets",
    context: "S&P 500",
    direction: "up",
    strengthLabel: "Strong",
    description: "US equities are broadly higher today.",
    ...overrides,
  };
}
