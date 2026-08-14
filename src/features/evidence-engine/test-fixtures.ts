import type { CauseContradiction, CauseDriver, CauseSnapshot } from "@/features/cause-attribution/types";
import type { CompanyFact } from "@/features/company-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { buildDeployableCapitalContext } from "@/features/deployable-capital/builder";
import type { EnvironmentSignal } from "@/lib/environment-signals";
import { computeEvidenceCoverage } from "@/features/evidence-engine/coverage";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { EvidenceBundle, EvidenceItem } from "@/features/evidence-engine/types";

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
    deployableCapitalContext: buildDeployableCapitalContext(
      { amount: null, totalCash: null, reservedCash: null, currency: null, updatedAt: null },
      FIXTURE_NOW,
    ),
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

// ---------------------------------------------------------------------------
// Evidence Engine V2.2 — Agreement / Contradiction Severity / Thesis Health
// ---------------------------------------------------------------------------

/** A raw, fully-controllable `EvidenceItem` builder — V2.2's tests need direct control over family/direction/strength/reliability/freshness that going through a `CauseSnapshot` adapter can't cleanly express for every scenario. */
export function buildEvidenceItem(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: `evidence:fixture:${Math.random().toString(36).slice(2)}`,
    family: "PRICE_MOMENTUM",
    kind: "fixture",
    scope: "ASSET",
    assetSymbol: "NVDA",
    direction: "SUPPORTIVE",
    strength: { score: 70, band: "STRONG" },
    reliability: "HIGH",
    freshness: "FRESH",
    observedAt: FIXTURE_NOW,
    source: { type: "MARKET_DATA", name: "fixture", refId: null, url: null },
    provenance: "LIVE",
    isSimulated: false,
    title: "Fixture evidence",
    summary: "Fixture evidence summary.",
    rawMetric: null,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: {},
    ...overrides,
  };
}

/** Builds a real `EvidenceBundle` from hand-built items — same coverage/provenanceSummary computation `collectEvidence()` uses, so V2.2 fixtures stay consistent with V2.1's own contract. */
export function buildEvidenceBundle(items: EvidenceItem[], overrides: Partial<EvidenceBundle> = {}): EvidenceBundle {
  const liveCount = items.filter((item) => isEvidentiaryProvenance(item.provenance)).length;
  const simulatedCount = items.filter((item) => item.isSimulated).length;
  return {
    assetSymbol: "NVDA",
    asOf: FIXTURE_NOW,
    items,
    coverage: computeEvidenceCoverage(items),
    provenanceSummary: { liveCount, simulatedCount, totalCount: items.length },
    version: 1,
    ...overrides,
  };
}
