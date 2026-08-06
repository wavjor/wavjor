import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { buildResearchRequest } from "@/features/research-engine/test-fixtures";
import type { MarketDataEvidencePayload } from "@/features/research-engine/sources/connectors/market-data-connector";

const plan = buildResearchPlan(buildResearchRequest());

describe("marketDataConnector", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    delete process.env.VITE_FMP_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("supports a holding/watchlist-asset entity with a symbol, rejects one without", async () => {
    const { marketDataConnector } =
      await import("@/features/research-engine/sources/connectors/market-data-connector");
    expect(marketDataConnector.supports({ type: "holding", symbol: "NVDA", label: "NVDA" })).toBe(
      true,
    );
    expect(
      marketDataConnector.supports({ type: "watchlist-asset", symbol: "AAPL", label: "AAPL" }),
    ).toBe(true);
    expect(
      marketDataConnector.supports({ type: "category", symbol: null, label: "US Stocks" }),
    ).toBe(false);
    expect(marketDataConnector.supports({ type: "holding", symbol: null, label: "?" })).toBe(false);
  });

  it("labels a real FMP response LIVE (real result normalization)", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => [{ symbol: "AAPL", name: "Apple Inc.", price: 230, changePercentage: 1.2 }],
    })) as unknown as typeof fetch;
    process.env.VITE_FMP_API_KEY = "test-key";

    const { marketDataConnector } =
      await import("@/features/research-engine/sources/connectors/market-data-connector");
    const entity = { type: "holding" as const, symbol: "AAPL", label: "AAPL" };
    const result = await marketDataConnector.fetch(
      { plan, entity },
      { costCeiling: "STANDARD", timeoutMs: 5000, signal: new AbortController().signal },
    );

    expect(result.failure).toBeNull();
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].provenanceStatus).toBe("LIVE");
    const payload = result.candidates[0].payload as MarketDataEvidencePayload;
    expect(payload.symbol).toBe("AAPL");
    expect(payload.price).toBe(230);
  });

  it("labels a no-key (simulated fallback) quote FALLBACK, never LIVE — the Critical Data Integrity Rule", async () => {
    // No VITE_FMP_API_KEY set — getQuotes() falls straight to getSimulatedQuote() for a known symbol (NVDA is in mockAssets), with zero network calls.
    const { marketDataConnector } =
      await import("@/features/research-engine/sources/connectors/market-data-connector");
    const entity = { type: "holding" as const, symbol: "NVDA", label: "NVDA" };
    const result = await marketDataConnector.fetch(
      { plan, entity },
      { costCeiling: "STANDARD", timeoutMs: 5000, signal: new AbortController().signal },
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].provenanceStatus).toBe("FALLBACK");
  });

  it("returns a structured failure (not a thrown error) when no quote is available at all", async () => {
    const { marketDataConnector } =
      await import("@/features/research-engine/sources/connectors/market-data-connector");
    // A symbol with no mockAssets/FX baseline and no FMP key -> getQuotes() returns nothing for it at all.
    const entity = { type: "holding" as const, symbol: "TOTALLY-UNKNOWN-SYMBOL", label: "?" };
    const result = await marketDataConnector.fetch(
      { plan, entity },
      { costCeiling: "STANDARD", timeoutMs: 5000, signal: new AbortController().signal },
    );
    expect(result.candidates).toEqual([]);
    expect(result.failure).not.toBeNull();
  });

  it("carries the exact queried entity through onto the candidate", async () => {
    const { marketDataConnector } =
      await import("@/features/research-engine/sources/connectors/market-data-connector");
    const entity = { type: "watchlist-asset" as const, symbol: "NVDA", label: "NVDA" };
    const result = await marketDataConnector.fetch(
      { plan, entity },
      { costCeiling: "STANDARD", timeoutMs: 5000, signal: new AbortController().signal },
    );
    expect(result.candidates[0].entity).toEqual(entity);
  });

  it("declares a real, non-evidentiary-blocking descriptor", async () => {
    const { marketDataConnector } =
      await import("@/features/research-engine/sources/connectors/market-data-connector");
    expect(marketDataConnector.descriptor.canProduceEvidentiaryResults).toBe(true);
    expect(marketDataConnector.descriptor.sourceClass).toBe("market-data");
  });
});
