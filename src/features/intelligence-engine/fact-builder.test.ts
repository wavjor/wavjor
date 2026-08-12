import { describe, expect, it } from "vitest";
import {
  MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT,
  MAX_SYMBOLS_FOR_EVENT_NEWS,
  hasHoldingResolvingToBist,
  resolveUniqueSectorBenchmarkSymbols,
  selectHoldingsForCompanyEnrichment,
  selectSymbolsForEventNews,
} from "@/features/intelligence-engine/fact-builder";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";

/**
 * Phase 5C — `buildIntelligenceFacts()` itself is `server-only` and does
 * real Supabase/FMP I/O (no dedicated test, same as `market-data.ts`'s own
 * convention); `selectHoldingsForCompanyEnrichment()` is exported
 * specifically because it's pure deterministic logic worth testing in
 * isolation — the actual bound on how many (and which) holdings ever pay
 * the company-fundamentals FMP cost.
 */

function holding(overrides: Partial<Parameters<typeof buildHolding>[0]> = {}): PortfolioHolding {
  return buildHolding({
    symbol: overrides.symbol ?? "AAPL",
    name: overrides.name ?? "Apple Inc.",
    shares: overrides.shares ?? 10,
    avgPrice: overrides.avgPrice ?? 100,
    currentPrice: overrides.currentPrice ?? 150,
    currency: overrides.currency ?? "USD",
    assetType: overrides.assetType ?? "equity",
  });
}

function weightMap(entries: [string, number][]): Map<string, number> {
  return new Map(entries);
}

describe("selectHoldingsForCompanyEnrichment", () => {
  it("prioritizes by real portfolio weight, largest first", () => {
    const holdings = [holding({ symbol: "SMALL" }), holding({ symbol: "BIG" })];
    const weights = weightMap([
      ["SMALL", 5],
      ["BIG", 40],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(["BIG", "SMALL"]);
  });

  it("excludes crypto/commodity/cash — company fundamentals never make sense for them", () => {
    const holdings = [
      holding({ symbol: "BTC", assetType: "crypto" }),
      holding({ symbol: "GLD", assetType: "commodity" }),
      holding({ symbol: "CASH", assetType: "cash" }),
      holding({ symbol: "AAPL", assetType: "equity" }),
    ];
    const weights = weightMap([
      ["BTC", 50],
      ["GLD", 30],
      ["CASH", 10],
      ["AAPL", 10],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(["AAPL"]);
  });

  it("dedupes a symbol that appears more than once, keeping the larger position", () => {
    const holdings = [
      holding({ symbol: "AAPL", shares: 1, currentPrice: 10 }), // totalValue 10
      holding({ symbol: "AAPL", shares: 100, currentPrice: 10 }), // totalValue 1000
    ];
    const weights = weightMap([["AAPL", 20]]);
    const selected = selectHoldingsForCompanyEnrichment(holdings, weights);
    expect(selected).toEqual(["AAPL"]);
    expect(selected).toHaveLength(1);
  });

  it("never selects more than MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT symbols", () => {
    const holdings = Array.from({ length: MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT + 10 }, (_, i) =>
      holding({ symbol: `SYM${i}` }),
    );
    const weights = weightMap(holdings.map((h, i) => [h.symbol, holdings.length - i] as const));
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toHaveLength(
      MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT,
    );
  });

  it("is deterministic — the same input always produces the same selection and order", () => {
    const holdings = [holding({ symbol: "A" }), holding({ symbol: "B" }), holding({ symbol: "C" })];
    const weights = weightMap([
      ["A", 10],
      ["B", 30],
      ["C", 20],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(
      selectHoldingsForCompanyEnrichment(holdings, weights),
    );
  });

  it("handles an empty holdings list safely", () => {
    expect(selectHoldingsForCompanyEnrichment([], weightMap([]))).toEqual([]);
  });
});

describe("selectHoldingsForCompanyEnrichment — Phase 5 audit fix: ETF exclusion", () => {
  it("excludes a known/curated ETF held as a position, even with assetType 'equity' and top weight", () => {
    const holdings = [holding({ symbol: "SPY" }), holding({ symbol: "AAPL" })];
    const weights = weightMap([
      ["SPY", 90],
      ["AAPL", 10],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(["AAPL"]);
  });

  it("excludes a sector benchmark ETF held as a position — the real gap `resolveCategory()` defaults to 'us-stock' for", () => {
    const holdings = [holding({ symbol: "XLK" }), holding({ symbol: "AAPL" })];
    const weights = weightMap([
      ["XLK", 90],
      ["AAPL", 10],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(["AAPL"]);
  });

  it("still selects a genuine operating company at assetType 'equity' — normal equity peer behavior unaffected", () => {
    const holdings = [holding({ symbol: "AAPL" }), holding({ symbol: "MSFT" })];
    const weights = weightMap([
      ["AAPL", 60],
      ["MSFT", 40],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(["AAPL", "MSFT"]);
  });

  it("excludes every known ETF/benchmark symbol regardless of weight, never partially", () => {
    const holdings = [
      holding({ symbol: "SPY" }),
      holding({ symbol: "QQQ" }),
      holding({ symbol: "XLV" }),
      holding({ symbol: "AAPL" }),
    ];
    const weights = weightMap([
      ["SPY", 40],
      ["QQQ", 30],
      ["XLV", 20],
      ["AAPL", 10],
    ]);
    expect(selectHoldingsForCompanyEnrichment(holdings, weights)).toEqual(["AAPL"]);
  });
});

describe("selectSymbolsForEventNews", () => {
  it("prioritizes portfolio symbols by weight, then appends watchlist symbols", () => {
    const holdings = [holding({ symbol: "SMALL" }), holding({ symbol: "BIG" })];
    const weights = weightMap([
      ["SMALL", 5],
      ["BIG", 40],
    ]);
    expect(selectSymbolsForEventNews(holdings, weights, ["WATCH"])).toEqual([
      "BIG",
      "SMALL",
      "WATCH",
    ]);
  });

  it("dedupes a symbol held in both portfolio and watchlist", () => {
    const holdings = [holding({ symbol: "AAPL" })];
    expect(selectSymbolsForEventNews(holdings, weightMap([["AAPL", 100]]), ["AAPL"])).toEqual([
      "AAPL",
    ]);
  });

  it("never selects more than MAX_SYMBOLS_FOR_EVENT_NEWS symbols — the worst-case news-call bound", () => {
    const holdings = Array.from({ length: MAX_SYMBOLS_FOR_EVENT_NEWS + 5 }, (_, i) =>
      holding({ symbol: `SYM${i}` }),
    );
    const weights = weightMap(holdings.map((h, i) => [h.symbol, holdings.length - i] as const));
    const selected = selectSymbolsForEventNews(holdings, weights, ["EXTRA1", "EXTRA2"]);
    expect(selected).toHaveLength(MAX_SYMBOLS_FOR_EVENT_NEWS);
  });

  it("returns only watchlist symbols when there is no portfolio", () => {
    expect(selectSymbolsForEventNews([], weightMap([]), ["TSLA", "NVDA"])).toEqual([
      "TSLA",
      "NVDA",
    ]);
  });

  it("is deterministic and safe for empty input", () => {
    expect(selectSymbolsForEventNews([], weightMap([]), [])).toEqual([]);
  });
});

describe("resolveUniqueSectorBenchmarkSymbols", () => {
  it("resolves each real sector to its catalog benchmark symbol", () => {
    expect(resolveUniqueSectorBenchmarkSymbols(["Technology", "Energy"])).toEqual(["XLK", "XLE"]);
  });

  it("deduplicates by benchmark SYMBOL, not by sector — two real sector labels sharing one fund only fetch it once", () => {
    expect(resolveUniqueSectorBenchmarkSymbols(["Financials", "Financial Services"])).toEqual([
      "XLF",
    ]);
  });

  it("drops an unsupported/unrecognized sector rather than guessing a benchmark", () => {
    expect(resolveUniqueSectorBenchmarkSymbols(["Technology", "Not A Real Sector"])).toEqual([
      "XLK",
    ]);
  });

  it("is deterministic and safe for empty input", () => {
    expect(resolveUniqueSectorBenchmarkSymbols([])).toEqual([]);
  });
});

describe("hasHoldingResolvingToBist (Market Intelligence V2 Phase 2 — relative strength)", () => {
  it("is true when a real known BIST symbol is held", () => {
    expect(hasHoldingResolvingToBist([holding({ symbol: "THYAO" })])).toBe(true);
  });

  it("is false for a portfolio of only US equities/crypto/commodity — never fetches the BIST benchmark needlessly (test #9 — inappropriate benchmark not used)", () => {
    expect(
      hasHoldingResolvingToBist([
        holding({ symbol: "AAPL", assetType: "equity" }),
        holding({ symbol: "BTC", assetType: "crypto" }),
        holding({ symbol: "GLD", assetType: "commodity" }),
      ]),
    ).toBe(false);
  });

  it("is false for an empty portfolio", () => {
    expect(hasHoldingResolvingToBist([])).toBe(false);
  });
});
