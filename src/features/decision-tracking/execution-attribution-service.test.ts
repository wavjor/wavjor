import { describe, expect, it, vi } from "vitest";

const listRecentEvents = vi.fn();

vi.mock("@/features/decision-tracking/persistence", () => ({
  getDecisionTrackingRepository: async () => ({
    listRecentEvents,
  }),
}));

import { attributeTransactionsForUser } from "@/features/decision-tracking/execution-attribution-service";
import type { DecisionTransition } from "@/features/decision-tracking/types";
import type { PortfolioTransaction } from "@/features/portfolio/position-types";

function buildTransaction(overrides: Partial<PortfolioTransaction> = {}): PortfolioTransaction {
  return {
    id: "txn-1",
    portfolioId: "p1",
    holdingId: "h1",
    symbol: "ETH",
    kind: "REDUCE",
    quantity: 1,
    executionPrice: 3000,
    grossAmount: 3000,
    transactionDate: "2026-08-19",
    realizedPnl: null,
    recommendationEventId: null,
    recommendedAmount: null,
    createdAt: "2026-08-19T10:00:00.000Z",
    ...overrides,
  };
}

function buildTransition(overrides: Partial<DecisionTransition> = {}): DecisionTransition {
  return {
    userId: "user-1",
    symbol: "ETH",
    eventId: "user-1:ETH:t:1",
    from: "HOLD",
    to: "CONSIDER_SELLING",
    changed: true,
    material: true,
    severity: "MEDIUM",
    reasonCodes: [],
    explanation: "x",
    occurredAt: "2026-08-19T08:00:00.000Z",
    previousObservedAt: null,
    thesisHealthDelta: null,
    pnlContext: null,
    criticalOverride: false,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
    ...overrides,
  };
}

describe("attributeTransactionsForUser", () => {
  it("fetches transitions once per unique symbol and links a compatible transaction", async () => {
    listRecentEvents.mockReset();
    listRecentEvents.mockResolvedValue([buildTransition()]);

    const transactions = [buildTransaction({ id: "txn-1", symbol: "ETH" })];
    const result = await attributeTransactionsForUser("user-1", transactions);

    expect(listRecentEvents).toHaveBeenCalledTimes(1);
    expect(listRecentEvents).toHaveBeenCalledWith("user-1", { symbol: "ETH" });
    expect(result.get("txn-1")).toBe("CONSIDER_SELLING");
  });

  it("only calls listRecentEvents once per UNIQUE symbol, even with many transactions", async () => {
    listRecentEvents.mockReset();
    listRecentEvents.mockResolvedValue([]);

    const transactions = [
      buildTransaction({ id: "txn-1", symbol: "ETH" }),
      buildTransaction({ id: "txn-2", symbol: "ETH" }),
      buildTransaction({ id: "txn-3", symbol: "BTC" }),
    ];
    await attributeTransactionsForUser("user-1", transactions);

    expect(listRecentEvents).toHaveBeenCalledTimes(2);
  });

  it("degrades every transaction to unattributed when the repository read fails", async () => {
    listRecentEvents.mockReset();
    listRecentEvents.mockRejectedValue(new Error("boom"));

    const transactions = [buildTransaction({ id: "txn-1" })];
    const result = await attributeTransactionsForUser("user-1", transactions);

    expect(result.get("txn-1")).toBeNull();
  });

  it("returns an empty map with no transactions, without calling the repository", async () => {
    listRecentEvents.mockReset();

    const result = await attributeTransactionsForUser("user-1", []);

    expect(result.size).toBe(0);
    expect(listRecentEvents).not.toHaveBeenCalled();
  });
});
