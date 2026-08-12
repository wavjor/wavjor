import type { FinancialEvent } from "@/features/event-intelligence/types";
import type { MarketFact, MarketFactWindow } from "@/features/market-intelligence/types";
import type { CompanyFact } from "@/features/company-intelligence/types";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { FusionFactsInput } from "@/features/intelligence-fusion/builder";
import {
  buildFinancialEventFixture,
  FIXTURE_OBSERVED_AT,
} from "@/features/relationship-graph/test-fixtures";

/**
 * Test-only fixture builders for `intelligence-fusion` — never imported by
 * production code. Reuses `relationship-graph/test-fixtures.ts`'s builders
 * (both are test-only files) so the two features' tests exercise identical
 * upstream shapes rather than drifting copies.
 */

export { FIXTURE_OBSERVED_AT };
export {
  buildCompanyIndustryFact,
  buildCompanySectorFact,
  buildCorrelationFact,
  buildFinancialEventFixture,
  buildMacroFactFixture,
  buildMoveClassificationFact,
  buildSectorBenchmarkReturnFact,
  buildSectorVsMarketFact,
} from "@/features/relationship-graph/test-fixtures";

/** A 5D event with full override control (the 5G fixture fixes direction/materiality/novelty; Fusion tests need to vary them). */
export function buildFusionEvent(
  params: { id: string; affectedAssets?: string[]; isSimulated?: boolean },
  overrides: Partial<FinancialEvent> = {},
): FinancialEvent {
  return { ...buildFinancialEventFixture(params), ...overrides };
}

export function buildMomentumFact(
  symbol: string,
  window: MarketFactWindow,
  value: number,
): MarketFact {
  return {
    id: `market:momentum:${symbol}:${window}:na:2026-08-09`,
    assetSymbol: symbol,
    factType: "MOMENTUM",
    value,
    previousValue: null,
    window,
    benchmarkSymbol: null,
    observedAt: FIXTURE_OBSERVED_AT,
    isSimulated: false,
  };
}

export function buildVolumeFact(symbol: string, value: number): MarketFact {
  return {
    id: `market:volume:${symbol}:na:na:2026-08-09`,
    assetSymbol: symbol,
    factType: "VOLUME",
    value,
    previousValue: null,
    window: null,
    benchmarkSymbol: null,
    observedAt: FIXTURE_OBSERVED_AT,
    isSimulated: false,
  };
}

export function buildNumericCompanyFact(
  symbol: string,
  factType: Exclude<CompanyFact["factType"], "SECTOR" | "INDUSTRY">,
  value: number,
): CompanyFact {
  return {
    id: `company:${factType.toLowerCase()}:${symbol}:2026-08-09`,
    assetSymbol: symbol,
    factType,
    value,
    fiscalPeriodEnd: null,
    effectiveAt: FIXTURE_OBSERVED_AT,
    observedAt: FIXTURE_OBSERVED_AT,
    isSimulated: false,
  };
}

export function buildSignalFixture(
  symbol: string,
  overrides: Partial<IntelligenceSignal> = {},
): IntelligenceSignal {
  return {
    id: `sig:test:${symbol}`,
    evaluator: "single-position-risk",
    entity: { type: "holding", symbol, label: symbol },
    direction: "negative",
    strength: "MODERATE",
    confidence: 70,
    personalImpact: 50,
    priority: 60,
    priorityBand: "MEDIUM",
    status: "active",
    headline: "test signal",
    description: "test signal",
    evidence: [],
    createdAt: FIXTURE_OBSERVED_AT,
    ...overrides,
  };
}

export function buildFusionInput(overrides: Partial<FusionFactsInput> = {}): FusionFactsInput {
  return {
    marketFacts: [],
    companyFacts: [],
    financialEvents: [],
    macroFacts: [],
    sectorFacts: [],
    relationshipGraph: {
      nodes: [],
      edges: [],
      observedAt: FIXTURE_OBSERVED_AT,
      truncated: false,
    },
    holdings: [],
    watchlistSymbols: [],
    generatedAt: FIXTURE_OBSERVED_AT,
    ...overrides,
  };
}
