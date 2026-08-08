import { describe, expect, it } from "vitest";
import { evaluateEmergingOpportunity } from "@/features/intelligence-engine/evaluators/emerging-opportunity";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";
import type { PortfolioIntelligence } from "@/features/personal-intelligence/types";
import type { EnvironmentSignal } from "@/lib/environment-signals";
import type { MarketFact } from "@/features/market-intelligence/types";
import type { CompanyFact } from "@/features/company-intelligence/types";

const NOW = new Date().toISOString();

/** Phase 5B — a real `MOMENTUM`/`20D` MarketFact, the exact shape `market-intelligence/builder.ts` would produce for a real 20-day price move (`evaluateEmergingOpportunity` now reads this instead of the all-time `totalReturnPercent` it used before). */
function momentumFact(symbol: string, value: number): MarketFact {
  return {
    id: `test-momentum-${symbol}`,
    assetSymbol: symbol,
    factType: "MOMENTUM",
    value,
    previousValue: null,
    window: "20D",
    benchmarkSymbol: null,
    observedAt: NOW,
    isSimulated: false,
  };
}

function benchmarkRelativeReturnFact(symbol: string, value: number): MarketFact {
  return {
    id: `test-relative-${symbol}`,
    assetSymbol: symbol,
    factType: "BENCHMARK_RELATIVE_RETURN",
    value,
    previousValue: null,
    window: "20D",
    benchmarkSymbol: "SPX",
    observedAt: NOW,
    isSimulated: false,
  };
}

/** Phase 5C — a real `SECTOR` CompanyFact, the exact shape `company-intelligence/builder.ts` would produce. */
function sectorFact(symbol: string, value: string): CompanyFact {
  return {
    id: `test-sector-${symbol}`,
    assetSymbol: symbol,
    factType: "SECTOR",
    value,
    fiscalPeriodEnd: null,
    effectiveAt: NOW,
    observedAt: NOW,
    isSimulated: false,
  };
}

const US_MARKET_UP: EnvironmentSignal = {
  id: "us-market",
  label: "US Market",
  context: "Risk appetite",
  direction: "up",
  strengthLabel: "Positive",
  description: "US equities are trending higher.",
};

const US_MARKET_DOWN: EnvironmentSignal = {
  ...US_MARKET_UP,
  id: "us-market",
  direction: "down",
  strengthLabel: "Cautious",
};

function factsWithContributor(
  momentumPercent: number,
  environmentSignals: EnvironmentSignal[],
  extraMarketFacts: MarketFact[] = [],
  companyFacts: CompanyFact[] = [],
) {
  const portfolioIntelligence: PortfolioIntelligence = {
    // NVDA is a real "us-stock" entry in mock-assets-data.ts, matched by
    // `isCategoryConfirmedByEnvironment` against the "us-market" signal.
    // `totalReturn`/`totalReturnPercent` here are intentionally NOT what
    // drives the evaluator anymore (Phase 5B) — the real `MOMENTUM`/`20D`
    // MarketFact below is.
    topContributors: [
      {
        symbol: "NVDA",
        name: "NVIDIA",
        totalReturn: 1000,
        totalReturnPercent: 0,
        weightPercent: 15,
      },
    ],
    topDetractors: [],
    concentration: [],
    riskObservations: [],
    healthScore: 60,
    healthLevel: "Fair",
    diversificationIndex: 50,
    riskRating: "moderate",
    generatedAt: new Date().toISOString(),
  };
  return buildMinimalFacts({
    hasPortfolio: true,
    portfolioIntelligence,
    environmentSignals,
    marketFacts: [momentumFact("NVDA", momentumPercent), ...extraMarketFacts],
    companyFacts,
  });
}

describe("evaluateEmergingOpportunity — section 23's strict gate", () => {
  it("missing evidence: momentum alone (no market confirmation) produces no signal", () => {
    expect(evaluateEmergingOpportunity(factsWithContributor(8, []))).toEqual([]);
  });

  it("missing evidence: market confirmation without momentum produces no signal", () => {
    expect(evaluateEmergingOpportunity(factsWithContributor(1, [US_MARKET_UP]))).toEqual([]);
  });

  it("missing evidence: momentum present but the market signal disagrees (down) produces no signal", () => {
    expect(evaluateEmergingOpportunity(factsWithContributor(8, [US_MARKET_DOWN]))).toEqual([]);
  });

  it("all three real evidence sources present -> EMERGING (moderate momentum)", () => {
    const [signal] = evaluateEmergingOpportunity(factsWithContributor(6, [US_MARKET_UP]));
    expect(signal).toBeDefined();
    expect(signal.evidence).toHaveLength(3);
    expect(signal.headline).toContain("emerging");
    expect(signal.headline).toContain("observe");
  });

  it("boundary: momentum >= 10% escalates to CONFIRMED/investigate", () => {
    const [signal] = evaluateEmergingOpportunity(factsWithContributor(10, [US_MARKET_UP]));
    expect(signal.headline).toContain("confirmed");
    expect(signal.headline).toContain("investigate");
  });

  it("never outputs an imperative buy/sell instruction (the disclaimer itself may name 'buy'/'sell' only to rule them out)", () => {
    const [signal] = evaluateEmergingOpportunity(factsWithContributor(12, [US_MARKET_UP]));
    const text = `${signal.headline} ${signal.description}`.toLowerCase();
    expect(text).not.toMatch(/\b(strong )?buy\b(?! or sell)/);
    expect(text).not.toMatch(/\bsell\b(?! instruction)/);
  });

  it("Phase 5C: attaches a real sector evidence item when a CompanyFact exists, without changing the 3-item gate or inventing a valuation judgment", () => {
    const facts = factsWithContributor(6, [US_MARKET_UP], [], [sectorFact("NVDA", "Technology")]);
    const [signal] = evaluateEmergingOpportunity(facts);
    expect(signal.evidence).toContainEqual(
      expect.objectContaining({ metric: "Sector", value: "Technology" }),
    );
  });

  it("a held candidate with no MOMENTUM/20D fact (insufficient close history) is never a candidate — never falls back to all-time return", () => {
    const portfolioIntelligence: PortfolioIntelligence = {
      topContributors: [
        {
          symbol: "NVDA",
          name: "NVIDIA",
          totalReturn: 1000,
          totalReturnPercent: 50,
          weightPercent: 15,
        },
      ],
      topDetractors: [],
      concentration: [],
      riskObservations: [],
      healthScore: 60,
      healthLevel: "Fair",
      diversificationIndex: 50,
      riskRating: "moderate",
      generatedAt: new Date().toISOString(),
    };
    const facts = buildMinimalFacts({
      hasPortfolio: true,
      portfolioIntelligence,
      environmentSignals: [US_MARKET_UP],
      marketFacts: [], // no MOMENTUM fact for NVDA at all
    });
    expect(evaluateEmergingOpportunity(facts)).toEqual([]);
  });

  it("attaches a real benchmark-relative-return evidence item when a MarketFact exists for it, without changing the 3-item gate", () => {
    const facts = factsWithContributor(
      6,
      [US_MARKET_UP],
      [benchmarkRelativeReturnFact("NVDA", 3.2)],
    );
    const [signal] = evaluateEmergingOpportunity(facts);
    expect(signal.evidence).toHaveLength(4);
    expect(signal.evidence[3]).toMatchObject({ metric: "Return vs. SPX", value: "+3.2%" });
  });
});
