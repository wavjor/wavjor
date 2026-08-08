import { describe, expect, it } from "vitest";
import {
  MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT,
  selectHoldingsForCompanyEnrichment,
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
