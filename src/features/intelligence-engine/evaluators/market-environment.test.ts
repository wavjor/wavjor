import { describe, expect, it } from "vitest";
import { evaluateMarketEnvironment } from "@/features/intelligence-engine/evaluators/market-environment";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";
import type { EnvironmentSignal } from "@/lib/environment-signals";

const US_MARKET_UP: EnvironmentSignal = {
  id: "us-market",
  label: "US Market",
  context: "Risk appetite",
  direction: "up",
  strengthLabel: "Positive",
  description: "US equities are trending higher.",
};

describe("evaluateMarketEnvironment", () => {
  it("missing data: no environment signals produces no signals", () => {
    expect(evaluateMarketEnvironment(buildMinimalFacts({ environmentSignals: [] }))).toEqual([]);
  });

  it("states are limited to POSITIVE/NEUTRAL/NEGATIVE (section 20's hard limit)", () => {
    const [signal] = evaluateMarketEnvironment(
      buildMinimalFacts({ environmentSignals: [US_MARKET_UP] }),
    );
    expect(["positive", "negative", "neutral"]).toContain(signal.direction);
  });

  it("personal relevance: a real related holding (us-stock) boosts personalImpact over no holdings", () => {
    const noHoldings = buildMinimalFacts({ environmentSignals: [US_MARKET_UP] });
    const withHolding = buildMinimalFacts({
      environmentSignals: [US_MARKET_UP],
      holdings: [
        {
          symbol: "AAPL",
          name: "Apple",
          currency: "USD",
          weightPercent: 30,
          currentPrice: 200,
          totalReturnPercent: 5,
          totalReturn: 100,
          historicalPrices: [],
        },
      ],
    });
    expect(evaluateMarketEnvironment(withHolding)[0].personalImpact).toBeGreaterThan(
      evaluateMarketEnvironment(noHoldings)[0].personalImpact,
    );
  });

  it("never infers a macro regime/sector-breadth claim beyond the supplied signal's own description", () => {
    const [signal] = evaluateMarketEnvironment(
      buildMinimalFacts({ environmentSignals: [US_MARKET_UP] }),
    );
    expect(signal.description).toBe(US_MARKET_UP.description);
  });
});
