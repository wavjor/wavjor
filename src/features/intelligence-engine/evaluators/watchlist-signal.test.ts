import { describe, expect, it } from "vitest";
import { evaluateWatchlistSignal } from "@/features/intelligence-engine/evaluators/watchlist-signal";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";

describe("evaluateWatchlistSignal", () => {
  it("missing data: an empty watchlist intelligence produces no signals", () => {
    expect(evaluateWatchlistSignal(buildMinimalFacts())).toEqual([]);
  });

  it("positive case: a significant positive mover produces an active positive signal", () => {
    const facts = buildMinimalFacts({
      watchlistIntelligence: {
        positiveMovers: [
          {
            symbol: "SOL",
            name: "Solana",
            price: 180,
            changePercent: 6,
            currency: "USD",
            severity: "opportunity",
          },
        ],
        negativeMovers: [],
        recentChanges: [],
        generatedAt: new Date().toISOString(),
      },
    });
    const [signal] = evaluateWatchlistSignal(facts);
    expect(signal.direction).toBe("positive");
    expect(signal.description).toContain("watchlist");
  });

  it("personal context: a held symbol gets a higher personalImpact than a watchlist-only one", () => {
    const mover = {
      symbol: "AAPL",
      name: "Apple",
      price: 200,
      changePercent: 5,
      currency: "USD" as const,
      severity: "opportunity" as const,
    };
    const notHeld = buildMinimalFacts({
      watchlistIntelligence: {
        positiveMovers: [mover],
        negativeMovers: [],
        recentChanges: [],
        generatedAt: new Date().toISOString(),
      },
    });
    const held = buildMinimalFacts({
      watchlistIntelligence: {
        positiveMovers: [mover],
        negativeMovers: [],
        recentChanges: [],
        generatedAt: new Date().toISOString(),
      },
      holdings: [
        {
          symbol: "AAPL",
          name: "Apple",
          currency: "USD",
          weightPercent: 40,
          currentPrice: 200,
          totalReturnPercent: 10,
          totalReturn: 100,
          historicalPrices: [],
        },
      ],
    });
    expect(evaluateWatchlistSignal(held)[0].personalImpact).toBeGreaterThan(
      evaluateWatchlistSignal(notHeld)[0].personalImpact,
    );
  });

  it("novelty: a matching fresh alert (real, from the existing Trigger Engine) boosts novelty/priority over an identical signal with no alert", () => {
    const mover = {
      symbol: "SOL",
      name: "Solana",
      price: 180,
      changePercent: 6,
      currency: "USD" as const,
      severity: "opportunity" as const,
    };
    const withoutAlert = buildMinimalFacts({
      watchlistIntelligence: {
        positiveMovers: [mover],
        negativeMovers: [],
        recentChanges: [],
        generatedAt: new Date().toISOString(),
      },
    });
    const withFreshAlert = buildMinimalFacts({
      watchlistIntelligence: {
        positiveMovers: [mover],
        negativeMovers: [],
        recentChanges: [],
        generatedAt: new Date().toISOString(),
      },
      activeAlertRules: [
        {
          id: "1",
          category: "price",
          targetLabel: "SOL",
          symbol: "SOL",
          enabled: true,
          triggeredToday: true,
          conditionMet: true,
        },
      ],
    });
    expect(evaluateWatchlistSignal(withFreshAlert)[0].priority).toBeGreaterThan(
      evaluateWatchlistSignal(withoutAlert)[0].priority,
    );
  });

  it("recent watchlist additions: novelty reflects real recency (section 11)", () => {
    const facts = buildMinimalFacts({
      watchlistIntelligence: {
        positiveMovers: [],
        negativeMovers: [],
        recentChanges: [
          { symbol: "NVDA", addedAt: new Date().toISOString(), label: "Added just now" },
        ],
        generatedAt: new Date().toISOString(),
      },
    });
    const [signal] = evaluateWatchlistSignal(facts);
    expect(signal.direction).toBe("neutral");
    expect(signal.headline).toContain("added");
  });
});
