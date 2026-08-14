import { describe, expect, it } from "vitest";
import { toPositionContext } from "@/features/human-action-engine/context-loader";
import { buildHolding } from "@/lib/mock-portfolio-data";

/**
 * Holdings/Watchlist/Search V1 (10.3) — regression coverage for a real bug
 * found during this phase's audit: `costBasisEstimated` was hardcoded
 * `false` here regardless of the real `portfolio_holdings.cost_basis_estimated`
 * value, so P/L-aware policy (profit protection, position sizing, Smart
 * Alerts) never actually respected a user's "I don't know my cost basis"
 * flag — a live violation of this module's own documented "never fabricate
 * P/L-aware advice" rule.
 */
describe("toPositionContext", () => {
  it("carries a known cost basis and real P/L through unchanged", () => {
    const holding = buildHolding({
      symbol: "AAPL",
      name: "Apple Inc.",
      shares: 10,
      avgPrice: 100,
      currentPrice: 120,
      currency: "USD",
      assetType: "equity",
      costBasisEstimated: false,
    });
    const context = toPositionContext(holding, 25);
    expect(context.costBasisEstimated).toBe(false);
    expect(context.unrealizedPLPercent).toBe(20);
    expect(context.unrealizedPLAbsolute).toBe(200);
  });

  it("an estimated cost basis nulls out unrealized P/L rather than presenting a fabricated number", () => {
    const holding = buildHolding({
      symbol: "AAPL",
      name: "Apple Inc.",
      shares: 10,
      avgPrice: 100, // a neutral live-quote placeholder, not a real cost basis
      currentPrice: 120,
      currency: "USD",
      assetType: "equity",
      costBasisEstimated: true,
    });
    const context = toPositionContext(holding, 25);
    expect(context.costBasisEstimated).toBe(true);
    expect(context.unrealizedPLPercent).toBeNull();
    expect(context.unrealizedPLAbsolute).toBeNull();
  });

  it("defaults to a known cost basis when the caller doesn't specify (backward compatible)", () => {
    const holding = buildHolding({
      symbol: "AAPL",
      name: "Apple Inc.",
      shares: 10,
      avgPrice: 100,
      currentPrice: 120,
      currency: "USD",
      assetType: "equity",
    });
    const context = toPositionContext(holding, 25);
    expect(context.costBasisEstimated).toBe(false);
  });
});
