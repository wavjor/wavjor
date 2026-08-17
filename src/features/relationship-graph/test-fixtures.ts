import type { CompanyFact } from "@/features/company-intelligence/types";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import type { MacroFact, MacroFactType } from "@/features/macro-intelligence/types";
import type { MarketFact } from "@/features/market-intelligence/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";
import type { SectorFact, SectorMoveClassification } from "@/features/sector-intelligence/types";
import type { BuildRelationshipGraphInput } from "@/features/relationship-graph/builder";

/**
 * Test-only fixture builders for `relationship-graph` — never imported by
 * production code (same convention as every other feature's
 * `test-fixtures.ts`). Each builds a real, fully-shaped fact from the
 * upstream family's own contract, so graph tests exercise the exact input
 * shapes the Fact Builder feeds in.
 */

export const FIXTURE_OBSERVED_AT = "2026-08-09T12:00:00.000Z";

export function buildCompanySectorFact(
  symbol: string,
  sector: string,
  overrides: Partial<CompanyFact> = {},
): CompanyFact {
  return {
    id: `company:sector:${symbol}:2026-08-09`,
    assetSymbol: symbol,
    factType: "SECTOR",
    value: sector,
    fiscalPeriodEnd: null,
    effectiveAt: FIXTURE_OBSERVED_AT,
    observedAt: FIXTURE_OBSERVED_AT,
    isSimulated: false,
    ...overrides,
  } as CompanyFact;
}

export function buildCompanyIndustryFact(
  symbol: string,
  industry: string,
  overrides: Partial<CompanyFact> = {},
): CompanyFact {
  return {
    id: `company:industry:${symbol}:2026-08-09`,
    assetSymbol: symbol,
    factType: "INDUSTRY",
    value: industry,
    fiscalPeriodEnd: null,
    effectiveAt: FIXTURE_OBSERVED_AT,
    observedAt: FIXTURE_OBSERVED_AT,
    isSimulated: false,
    ...overrides,
  } as CompanyFact;
}

export function buildMoveClassificationFact(params: {
  assetSymbol: string;
  sector: string;
  window?: MarketFactWindow;
  value?: SectorMoveClassification;
  classificationReasons?: string[];
  isSimulated?: boolean;
}): SectorFact {
  const window = params.window ?? "5D";
  return {
    id: `sector:move_classification:${params.sector.toLowerCase()}:${params.assetSymbol}:${window}:2026-08-09`,
    factType: "MOVE_CLASSIFICATION",
    sector: params.sector,
    industry: null,
    assetSymbol: params.assetSymbol,
    affectedAssets: [params.assetSymbol],
    window,
    benchmarkSymbol: "XLK",
    previousValue: null,
    value: params.value ?? "MARKET_ALIGNED",
    classificationReasons: params.classificationReasons ?? [
      "asset-tracked-sector",
      "sector-tracked-market",
    ],
    observedAt: FIXTURE_OBSERVED_AT,
    sourceFamily: "Sector ETF (SPDR Select Sector)",
    provenance: params.isSimulated ? "FALLBACK" : "LIVE",
    isSimulated: params.isSimulated ?? false,
  };
}

export function buildSectorBenchmarkReturnFact(params: {
  sector: string;
  benchmarkSymbol: string;
  window?: MarketFactWindow;
}): SectorFact {
  const window = params.window ?? "5D";
  return {
    id: `sector:sector_benchmark_return:${params.sector.toLowerCase()}:na:${window}:2026-08-09`,
    factType: "SECTOR_BENCHMARK_RETURN",
    sector: params.sector,
    industry: null,
    assetSymbol: null,
    affectedAssets: [],
    window,
    benchmarkSymbol: params.benchmarkSymbol,
    previousValue: null,
    value: 2.5,
    observedAt: FIXTURE_OBSERVED_AT,
    sourceFamily: "Sector ETF (SPDR Select Sector)",
    provenance: "LIVE",
    isSimulated: false,
  };
}

export function buildSectorVsMarketFact(params: {
  sector: string;
  window?: MarketFactWindow;
}): SectorFact {
  const window = params.window ?? "5D";
  return {
    id: `sector:sector_vs_market_return:${params.sector.toLowerCase()}:na:${window}:2026-08-09`,
    factType: "SECTOR_VS_MARKET_RETURN",
    sector: params.sector,
    industry: null,
    assetSymbol: null,
    affectedAssets: [],
    window,
    benchmarkSymbol: "SPX",
    previousValue: null,
    value: 1.2,
    observedAt: FIXTURE_OBSERVED_AT,
    sourceFamily: "Sector ETF (SPDR Select Sector)",
    provenance: "LIVE",
    isSimulated: false,
  };
}

export function buildCorrelationFact(symbol: string, value: number): MarketFact {
  return {
    id: `market:correlation:${symbol}:na:SPX:2026-08-09`,
    assetSymbol: symbol,
    factType: "CORRELATION",
    value,
    previousValue: null,
    window: null,
    benchmarkSymbol: "SPX",
    observedAt: FIXTURE_OBSERVED_AT,
    isSimulated: false,
  };
}

export function buildMacroFactFixture(
  factType: MacroFactType,
  overrides: Partial<MacroFact> = {},
): MacroFact {
  return {
    id: `macro:${factType.toLowerCase()}:2026-07-01`,
    factType,
    seriesId: "FEDFUNDS",
    value: 5.38,
    previousValue: null,
    change: null,
    changePercent: null,
    period: "2026-07-01",
    effectiveAt: "2026-07-01T00:00:00.000Z",
    observedAt: FIXTURE_OBSERVED_AT,
    unit: "PERCENT",
    frequency: "MONTHLY",
    trend: null,
    regime: null,
    sourceFamily: "FRED (Federal Reserve Bank of St. Louis)",
    provenance: "LIVE",
    isSimulated: false,
    ...overrides,
  };
}

export function buildFinancialEventFixture(params: {
  id: string;
  affectedAssets?: string[];
  isSimulated?: boolean;
}): FinancialEvent {
  const affectedAssets = params.affectedAssets ?? ["AAPL"];
  const isSimulated = params.isSimulated ?? false;
  return {
    id: params.id,
    eventType: "EARNINGS",
    canonicalTitle: "Apple reports quarterly earnings",
    primaryEntity: affectedAssets.length > 0 ? { symbol: affectedAssets[0], name: null } : null,
    affectedAssets,
    sourceArticleIds: ["article-1"],
    sourceCount: 1,
    sourceFamilies: ["Reuters"],
    publishedAt: FIXTURE_OBSERVED_AT,
    effectiveAt: FIXTURE_OBSERVED_AT,
    detectedAt: FIXTURE_OBSERVED_AT,
    direction: "UNKNOWN",
    materiality: "MODERATE",
    materialityReasons: ["base:earnings=MODERATE"],
    timeHorizon: "UNKNOWN",
    confidence: "MODERATE",
    classificationRuleIds: ["earnings:report-verb"],
    novelty: "NEW",
    isSimulated,
    provenance: isSimulated ? "MOCK" : "LIVE",
    relevance: {
      affectsHolding: false,
      affectsWatchlist: false,
      heldAffectedSymbols: [],
      watchedAffectedSymbols: [],
    },
    contentLevel: "HEADLINE_ONLY",
  };
}

export function buildGraphInput(
  overrides: Partial<BuildRelationshipGraphInput> = {},
): BuildRelationshipGraphInput {
  return {
    marketFacts: [],
    companyFacts: [],
    financialEvents: [],
    macroFacts: [],
    sectorFacts: [],
    portfolioSymbols: [],
    watchlistSymbols: [],
    observedAt: FIXTURE_OBSERVED_AT,
    ...overrides,
  };
}
