import { describe, expect, it, vi } from "vitest";
import {
  addToPositionAtomic,
  applyMoneySettingsUpdate,
  classifyExecutionRelation,
  closePositionAtomic,
  computeDeployableCash,
  computeRealizedPnl,
  computeWeightedAverageCost,
  correctPositionAtomic,
  getHoldingSnapshot,
  getPortfolioCashContext,
  normalizeOpenOrAddQuantity,
  normalizeReduceQuantity,
  openPositionAtomic,
  reducePositionAtomic,
} from "@/features/portfolio/position-service";

// ---------------------------------------------------------------------------
// Pure math
// ---------------------------------------------------------------------------

describe("normalizeOpenOrAddQuantity", () => {
  it("quantity mode passes the value through unchanged", () => {
    expect(normalizeOpenOrAddQuantity("quantity", 10, 150)).toBe(10);
  });

  it("amount mode converts a dollar amount to a quantity using execution price", () => {
    expect(normalizeOpenOrAddQuantity("amount", 1500, 150)).toBe(10);
  });

  it("amount mode with a zero execution price never divides by zero", () => {
    expect(normalizeOpenOrAddQuantity("amount", 1500, 0)).toBe(0);
  });
});

describe("normalizeReduceQuantity", () => {
  it("quantity mode passes the value through, clamped to held quantity", () => {
    expect(normalizeReduceQuantity("quantity", 5, 10, 150)).toBe(5);
    expect(normalizeReduceQuantity("quantity", 15, 10, 150)).toBe(10);
  });

  it("amount mode converts a dollar amount to a quantity", () => {
    expect(normalizeReduceQuantity("amount", 750, 10, 150)).toBe(5);
  });

  it("percentage mode converts a percentage of held quantity", () => {
    expect(normalizeReduceQuantity("percentage", 50, 10, 150)).toBe(5);
    expect(normalizeReduceQuantity("percentage", 100, 10, 150)).toBe(10);
  });

  it("never returns a negative quantity", () => {
    expect(normalizeReduceQuantity("amount", 0, 10, 150)).toBe(0);
  });

  it("overselling can never happen — every mode clamps to held quantity", () => {
    expect(normalizeReduceQuantity("percentage", 150, 10, 150)).toBe(10);
    expect(normalizeReduceQuantity("amount", 999_999, 10, 150)).toBe(10);
  });
});

describe("computeDeployableCash", () => {
  it("subtracts reserved cash from cash balance", () => {
    expect(computeDeployableCash(10_000, 4_000)).toBe(6_000);
  });

  it("treats null reserved cash as 0, never as unknown", () => {
    expect(computeDeployableCash(10_000, null)).toBe(10_000);
  });

  it("floors at 0 — deployable cash is never negative", () => {
    expect(computeDeployableCash(1_000, 5_000)).toBe(0);
  });
});

describe("computeWeightedAverageCost", () => {
  it("blends existing and added lots by weighted average", () => {
    // 10 @ $100 then 10 @ $120 -> 20 @ $110
    expect(computeWeightedAverageCost(10, 100, 10, 120)).toBe(110);
  });

  it("an add against a zero existing quantity resolves to the added price", () => {
    expect(computeWeightedAverageCost(0, 0, 10, 100)).toBe(100);
  });
});

describe("computeRealizedPnl", () => {
  it("computes a profit", () => {
    expect(computeRealizedPnl(120, 100, 10)).toBe(200);
  });

  it("computes a loss", () => {
    expect(computeRealizedPnl(80, 100, 10)).toBe(-200);
  });

  it("is zero at breakeven", () => {
    expect(computeRealizedPnl(100, 100, 10)).toBe(0);
  });
});

describe("classifyExecutionRelation", () => {
  it("no recommendation link is UNRELATED", () => {
    expect(classifyExecutionRelation(null, 1000)).toBe("UNRELATED");
  });

  it("executed amount meeting or exceeding the recommendation is FULL", () => {
    expect(classifyExecutionRelation(1000, 1000)).toBe("FULL");
    expect(classifyExecutionRelation(1000, 1200)).toBe("FULL");
  });

  it("executed amount under the recommendation is PARTIAL", () => {
    expect(classifyExecutionRelation(1000, 700)).toBe("PARTIAL");
  });
});

// ---------------------------------------------------------------------------
// RPC callers — supabase is mocked at the boundary; these tests verify
// request shaping and response mapping only, never real Postgres behavior
// (this environment has no local Supabase/Docker to run against).
// ---------------------------------------------------------------------------

function makeSupabaseWithRpc(response: { data: unknown; error: unknown }) {
  return { rpc: vi.fn().mockResolvedValue(response) } as never;
}

describe("openPositionAtomic", () => {
  it("maps a successful row to a success result", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: true,
          error_code: null,
          holding_id: "holding-1",
          quantity: 10,
          purchase_price: 150,
          cash_balance: 8500,
          transaction_id: "txn-1",
        },
      ],
      error: null,
    });

    const result = await openPositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      executionPrice: 150,
      openedAt: "2026-08-19",
      currency: "USD",
    });

    expect(result).toEqual({
      success: true,
      holdingId: "holding-1",
      quantity: 10,
      purchasePrice: 150,
      cashBalance: 8500,
      transactionId: "txn-1",
    });
  });

  it("maps a business-rule failure row to a typed error, not a thrown exception", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: false,
          error_code: "INSUFFICIENT_DEPLOYABLE_CASH",
          holding_id: null,
          quantity: null,
          purchase_price: null,
          cash_balance: null,
          transaction_id: null,
        },
      ],
      error: null,
    });

    const result = await openPositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      executionPrice: 150,
      openedAt: "2026-08-19",
      currency: "USD",
    });

    expect(result).toEqual({ success: false, errorCode: "INSUFFICIENT_DEPLOYABLE_CASH" });
  });

  it("a raw db/network error degrades to a typed error rather than throwing", async () => {
    const supabase = makeSupabaseWithRpc({
      data: null,
      error: { message: "function does not exist" },
    });

    const result = await openPositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      executionPrice: 150,
      openedAt: "2026-08-19",
      currency: "USD",
    });

    expect(result).toEqual({ success: false, errorCode: "PORTFOLIO_NOT_FOUND" });
  });
});

describe("addToPositionAtomic", () => {
  it("maps a successful row", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: true,
          error_code: null,
          holding_id: "holding-1",
          quantity: 20,
          purchase_price: 110,
          cash_balance: 7500,
          transaction_id: "txn-2",
        },
      ],
      error: null,
    });

    const result = await addToPositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      quantity: 10,
      executionPrice: 120,
      transactionDate: "2026-08-19",
    });

    expect(result).toEqual({
      success: true,
      holdingId: "holding-1",
      quantity: 20,
      purchasePrice: 110,
      cashBalance: 7500,
      transactionId: "txn-2",
    });
  });
});

describe("reducePositionAtomic", () => {
  it("maps a partial reduce (holding survives)", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: true,
          error_code: null,
          holding_id: "holding-1",
          quantity: 5,
          purchase_price: 100,
          cash_balance: 9200,
          realized_pnl: 200,
          transaction_id: "txn-3",
        },
      ],
      error: null,
    });

    const result = await reducePositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      quantity: 5,
      executionPrice: 140,
      transactionDate: "2026-08-19",
    });

    expect(result).toEqual({
      success: true,
      holdingId: "holding-1",
      quantity: 5,
      purchasePrice: 100,
      cashBalance: 9200,
      realizedPnl: 200,
      transactionId: "txn-3",
    });
  });

  it("maps a full-liquidation reduce (holding_id null — recorded as CLOSE by the db function)", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: true,
          error_code: null,
          holding_id: null,
          quantity: 0,
          purchase_price: 100,
          cash_balance: 10_400,
          realized_pnl: 400,
          transaction_id: "txn-4",
        },
      ],
      error: null,
    });

    const result = await reducePositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      quantity: 10,
      executionPrice: 140,
      transactionDate: "2026-08-19",
    });

    expect(result).toEqual({
      success: true,
      holdingId: null,
      quantity: 0,
      purchasePrice: 100,
      cashBalance: 10_400,
      realizedPnl: 400,
      transactionId: "txn-4",
    });
  });

  it("maps EXCEEDS_HELD_QUANTITY to a typed error", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: false,
          error_code: "EXCEEDS_HELD_QUANTITY",
          holding_id: null,
          quantity: null,
          purchase_price: null,
          cash_balance: null,
          realized_pnl: null,
          transaction_id: null,
        },
      ],
      error: null,
    });

    const result = await reducePositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      quantity: 999,
      executionPrice: 140,
      transactionDate: "2026-08-19",
    });

    expect(result).toEqual({ success: false, errorCode: "EXCEEDS_HELD_QUANTITY" });
  });
});

describe("closePositionAtomic", () => {
  it("maps a successful close", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: true,
          error_code: null,
          holding_id: null,
          quantity: 0,
          purchase_price: 100,
          cash_balance: 11_000,
          realized_pnl: 500,
          transaction_id: "txn-5",
        },
      ],
      error: null,
    });

    const result = await closePositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      executionPrice: 150,
      transactionDate: "2026-08-19",
    });

    expect(result).toEqual({
      success: true,
      holdingId: null,
      quantity: 0,
      purchasePrice: 100,
      cashBalance: 11_000,
      realizedPnl: 500,
      transactionId: "txn-5",
    });
  });
});

describe("correctPositionAtomic", () => {
  it("maps a successful correction — no cash/realized-P&L fields at all", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: true,
          error_code: null,
          holding_id: "holding-1",
          quantity: 12,
          purchase_price: 95,
          correction_id: "correction-1",
        },
      ],
      error: null,
    });

    const result = await correctPositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      quantity: 12,
      purchasePrice: 95,
    });

    expect(result).toEqual({
      success: true,
      holdingId: "holding-1",
      quantity: 12,
      purchasePrice: 95,
      correctionId: "correction-1",
    });
  });

  it("maps POSITION_NOT_FOUND to a typed error", async () => {
    const supabase = makeSupabaseWithRpc({
      data: [
        {
          success: false,
          error_code: "POSITION_NOT_FOUND",
          holding_id: null,
          quantity: null,
          purchase_price: null,
          correction_id: null,
        },
      ],
      error: null,
    });

    const result = await correctPositionAtomic(supabase, {
      portfolioId: "p1",
      symbol: "AAPL",
      quantity: 12,
      purchasePrice: 95,
    });

    expect(result).toEqual({ success: false, errorCode: "POSITION_NOT_FOUND" });
  });
});

// ---------------------------------------------------------------------------
// Read helpers
// ---------------------------------------------------------------------------

function makeSupabaseWithFrom(responses: Record<string, { data: unknown }>) {
  const from = vi.fn((table: string) => {
    const response = responses[table] ?? { data: null };
    const builder = {
      select: () => builder,
      eq: () => builder,
      maybeSingle: () => Promise.resolve(response),
    };
    return builder;
  });
  return { from } as never;
}

describe("getPortfolioCashContext", () => {
  it("derives deployable cash from cash_balance minus reserved cash", async () => {
    const supabase = makeSupabaseWithFrom({
      portfolios: { data: { cash_balance: 10_000 } },
      user_settings: { data: { portfolio_reserved_cash: 4_000 } },
    });

    const result = await getPortfolioCashContext(supabase, "user-1", "p1");

    expect(result).toEqual({ cashBalance: 10_000, reservedCash: 4_000, deployableCash: 6_000 });
  });

  it("treats a missing user_settings row as nothing reserved", async () => {
    const supabase = makeSupabaseWithFrom({
      portfolios: { data: { cash_balance: 10_000 } },
      user_settings: { data: null },
    });

    const result = await getPortfolioCashContext(supabase, "user-1", "p1");

    expect(result).toEqual({ cashBalance: 10_000, reservedCash: 0, deployableCash: 10_000 });
  });

  it("returns null when the portfolio doesn't exist or isn't owned", async () => {
    const supabase = makeSupabaseWithFrom({ portfolios: { data: null } });

    const result = await getPortfolioCashContext(supabase, "user-1", "p1");

    expect(result).toBeNull();
  });
});

describe("getHoldingSnapshot", () => {
  it("returns a numeric snapshot", async () => {
    const supabase = makeSupabaseWithFrom({
      portfolio_holdings: { data: { id: "holding-1", quantity: 10, purchase_price: 150 } },
    });

    const result = await getHoldingSnapshot(supabase, "p1", "AAPL");

    expect(result).toEqual({ id: "holding-1", quantity: 10, purchasePrice: 150 });
  });

  it("returns null when no holding exists for that symbol", async () => {
    const supabase = makeSupabaseWithFrom({ portfolio_holdings: { data: null } });

    const result = await getHoldingSnapshot(supabase, "p1", "AAPL");

    expect(result).toBeNull();
  });
});

describe("applyMoneySettingsUpdate", () => {
  function makeSupabaseForMoneySettings(options: {
    portfolioUpdate: { data: unknown; error: unknown };
    settingsUpsert?: { error: unknown };
  }) {
    const from = vi.fn((table: string) => {
      if (table === "portfolios") {
        return {
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: () => Promise.resolve(options.portfolioUpdate),
                }),
              }),
            }),
          }),
        };
      }
      return {
        upsert: () => Promise.resolve(options.settingsUpsert ?? { error: null }),
      };
    });
    return { from } as never;
  }

  it("updates cash_balance and upserts reserved cash, returning the derived context", async () => {
    const supabase = makeSupabaseForMoneySettings({
      portfolioUpdate: { data: { cash_balance: 10_000 }, error: null },
    });

    const result = await applyMoneySettingsUpdate(supabase, "user-1", {
      portfolioId: "p1",
      cashBalance: 10_000,
      reservedCash: 4_000,
    });

    expect(result).toEqual({ cashBalance: 10_000, reservedCash: 4_000, deployableCash: 6_000 });
  });

  it("returns null when the portfolio isn't found/owned", async () => {
    const supabase = makeSupabaseForMoneySettings({
      portfolioUpdate: { data: null, error: null },
    });

    const result = await applyMoneySettingsUpdate(supabase, "user-1", {
      portfolioId: "p1",
      cashBalance: 10_000,
      reservedCash: 4_000,
    });

    expect(result).toBeNull();
  });

  it("returns null when the reserved-cash upsert fails, without silently reporting success", async () => {
    const supabase = makeSupabaseForMoneySettings({
      portfolioUpdate: { data: { cash_balance: 10_000 }, error: null },
      settingsUpsert: { error: { message: "db error" } },
    });

    const result = await applyMoneySettingsUpdate(supabase, "user-1", {
      portfolioId: "p1",
      cashBalance: 10_000,
      reservedCash: 4_000,
    });

    expect(result).toBeNull();
  });
});
