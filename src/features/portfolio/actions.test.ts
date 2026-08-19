import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `actions.ts` resolves its own session and talks to Supabase directly (no
 * intermediate service layer) — mocked here at the session boundary with a
 * small fluent Supabase stub, and at `triggerUserContextBootstrap` so these
 * tests verify ONLY the mutation → bootstrap-hook wiring, never the real
 * background pipeline (already covered by `background-orchestration`'s own
 * tests) and never a real Signal/Radar/Fusion call.
 */
vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/background-orchestration/service", () => ({
  triggerUserContextBootstrap: vi.fn(),
}));
vi.mock("@/features/signal-engine/service", () => ({
  runSignalEngine: vi.fn(() => {
    throw new Error("Signal Engine must never run synchronously from a mutation action");
  }),
}));
vi.mock("@/features/radar-engine/service", () => ({
  runRadarEngine: vi.fn(() => {
    throw new Error("Radar Engine must never run synchronously from a mutation action");
  }),
}));

import { resolveSession } from "@/lib/session";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";
import {
  addToPosition,
  closePosition,
  correctPosition,
  createPortfolio,
  openPosition,
  reducePosition,
  removePosition,
  savePosition,
  sellHolding,
  updateMoneySettings,
} from "@/features/portfolio/actions";

const mockedResolveSession = vi.mocked(resolveSession);
const mockedTrigger = vi.mocked(triggerUserContextBootstrap);

const USER = { id: "user-1", email: "u@example.com" } as never;

type ChainResult = { data: unknown; error: unknown };

/** A minimal fluent Supabase stub: every chain method returns itself; awaiting it resolves the NEXT queued response, in call order — matches each action's own known, fixed query sequence (verified by reading the production code). */
function createSequentialSupabaseMock(responses: ChainResult[]) {
  let index = 0;
  const from = vi.fn(() => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      order: () => builder,
      limit: () => builder,
      insert: () => builder,
      update: () => builder,
      upsert: () => builder,
      delete: () => builder,
      maybeSingle: () => builder,
      single: () => builder,
      then: (resolve: (value: ChainResult) => unknown, reject: (reason: unknown) => unknown) => {
        const result = responses[index] ?? { data: null, error: null };
        index += 1;
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  });
  return { from };
}

beforeEach(() => {
  mockedTrigger.mockReset();
  mockedResolveSession.mockReset();
});

describe("savePosition", () => {
  it("a failed write never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null }, // ownership check
        { data: null, error: null }, // no existing holding (mode: buy)
        { data: null, error: { message: "db write failed" } }, // upsert fails
      ]) as never,
    });

    const result = await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 180,
      currency: "USD",
      mode: "buy",
    });

    expect(result).toEqual({ error: "db write failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("a successful holding add schedules bootstrap after the write succeeds", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null },
        { data: null, error: null },
        { data: null, error: null },
      ]) as never,
    });

    const result = await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 180,
      currency: "USD",
      mode: "buy",
    });

    expect(result).toMatchObject({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "holding-saved" });
  });

  /**
   * Onboarding Finalization V1 — the exact bug the finalization audit was
   * asked to check for: an onboarding "existing position" import must never
   * behave like a real BUY happening today. `savePosition` is a plain
   * `portfolio_holdings` upsert with no ledger/cash write path at all (unlike
   * `openPosition`'s atomic RPC) — this proves that invariant directly by
   * tracking every table `.from()` targets and asserting `portfolios` (cash)
   * is only ever read for ownership, never written, and no `.rpc(...)`
   * (the atomic ledger operations) is ever reached.
   */
  it("never touches the portfolios table or any RPC — proves onboarding position import cannot double-debit cash", async () => {
    const fromCalls: string[] = [];
    const upsertCalls: Record<string, unknown>[] = [];
    const responses = [
      { data: { id: "portfolio-1" }, error: null }, // ownership check (select)
      { data: null, error: null }, // no existing holding (mode: buy)
      { data: null, error: null }, // upsert succeeds
    ];
    let index = 0;
    const supabase = {
      from: vi.fn((table: string) => {
        fromCalls.push(table);
        const builder = {
          select: () => builder,
          eq: () => builder,
          upsert: (payload: Record<string, unknown>) => {
            upsertCalls.push(payload);
            return builder;
          },
          maybeSingle: () => builder,
          then: (resolve: (value: ChainResult) => unknown) => {
            const result = responses[index] ?? { data: null, error: null };
            index += 1;
            return Promise.resolve(result).then(resolve);
          },
        };
        return builder;
      }),
    };

    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: supabase as never });

    const result = await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 150,
      currency: "USD",
      mode: "buy",
      openedAt: "2024-01-15",
    });

    expect(result).toMatchObject({ success: true });
    // Every table this call touched — "portfolios" appears only for the
    // read-only ownership check, never for a cash_balance write; there is
    // no "portfolio_transactions" row and no atomic RPC involved at all.
    expect(fromCalls).toEqual(["portfolios", "portfolio_holdings", "portfolio_holdings"]);
    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).toMatchObject({ opened_at: "2024-01-15" });
    expect(upsertCalls[0]).not.toHaveProperty("cash_balance");
  });

  it("omits opened_at from the upsert entirely when not provided — never nulls out an existing value", async () => {
    const upsertCalls: Record<string, unknown>[] = [];
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: {
        from: vi.fn(() => {
          const responses = [
            { data: { id: "portfolio-1" }, error: null },
            { data: null, error: null },
            { data: null, error: null },
          ];
          let index = 0;
          const builder = {
            select: () => builder,
            eq: () => builder,
            upsert: (payload: Record<string, unknown>) => {
              upsertCalls.push(payload);
              return builder;
            },
            maybeSingle: () => builder,
            then: (resolve: (value: ChainResult) => unknown) => {
              const result = responses[index] ?? { data: null, error: null };
              index += 1;
              return Promise.resolve(result).then(resolve);
            },
          };
          return builder;
        }),
      } as never,
    });

    await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 150,
      currency: "USD",
      mode: "buy",
    });

    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0]).not.toHaveProperty("opened_at");
  });
});

describe("createPortfolio", () => {
  it("schedules bootstrap on a successfully created portfolio", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-2", name: "Growth", description: null }, error: null },
      ]) as never,
    });

    const result = await createPortfolio({ name: "Growth" });

    expect(result).toMatchObject({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({
      userId: "user-1",
      reasonCode: "portfolio-created",
    });
  });

  it("a failed insert never schedules bootstrap", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: null, error: { message: "insert failed" } },
      ]) as never,
    });

    const result = await createPortfolio({ name: "Growth" });

    expect(result).toEqual({ error: "insert failed" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });
});

describe("removePosition", () => {
  it("still schedules bootstrap when removing the last holding leaves the portfolio empty", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null },
        { data: null, error: null },
      ]) as never,
    });

    const result = await removePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
    });

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "holding-removed" });
  });
});

describe("sellHolding", () => {
  it("schedules bootstrap on a full sell", async () => {
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: createSequentialSupabaseMock([
        { data: { id: "portfolio-1" }, error: null },
        { data: { quantity: 10 }, error: null },
        { data: null, error: null },
      ]) as never,
    });

    const result = await sellHolding({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      quantity: 10,
    });

    expect(result).toEqual({ success: true });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "holding-sold" });
  });
});

/**
 * Mocks both `.rpc()` (the five atomic position operations) and `.from()`
 * (reducePosition's own pre-fetch via getHoldingSnapshot) — the new
 * position actions never touch the old sequential `.from()`-chain style the
 * legacy actions above use.
 */
function createRpcSupabaseMock(options: {
  rpc?: { data: unknown; error: unknown };
  holding?: { id: string; quantity: number; purchase_price: number } | null;
}) {
  const rpc = vi
    .fn()
    .mockResolvedValue(options.rpc ?? { data: null, error: { message: "not mocked" } });
  const from = vi.fn(() => {
    const builder = {
      select: () => builder,
      eq: () => builder,
      delete: () => builder,
      // openPosition's success path also calls
      // clearCandidateTrackingOnPositionOpened (Radar Tracking Foundation
      // V1), which awaits the `.eq().eq()` chain directly rather than
      // `.maybeSingle()` — `builder` itself is a thenable-free plain object,
      // so `await builder` here just resolves to itself; the real assertion
      // is that this never throws.
      maybeSingle: () => Promise.resolve({ data: options.holding ?? null }),
    };
    return builder;
  });
  return { rpc, from };
}

describe("openPosition", () => {
  it("a successful open schedules bootstrap and normalizes amount-mode size", async () => {
    const supabase = createRpcSupabaseMock({
      rpc: {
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
      },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await openPosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      currency: "USD",
      sizeMode: "amount",
      sizeValue: 1500,
      executionPrice: 150,
      openedAt: "2026-08-19",
    });

    expect(result).toMatchObject({ success: true, quantity: 10, transactionId: "txn-1" });
    expect(supabase.rpc).toHaveBeenCalledWith(
      "open_position",
      expect.objectContaining({ p_quantity: 10 }),
    );
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "position-opened" });
    // Radar Tracking Foundation V1 — Global Position Transition Rule: a
    // successful open must clear any watchlist_items ("candidate") row for
    // the same symbol.
    expect(supabase.from).toHaveBeenCalledWith("watchlist_items");
  });

  it("a business-rule failure returns a clean error and never schedules bootstrap", async () => {
    const supabase = createRpcSupabaseMock({
      rpc: {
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
      },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await openPosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      currency: "USD",
      sizeMode: "quantity",
      sizeValue: 10,
      executionPrice: 150,
      openedAt: "2026-08-19",
    });

    expect(result).toEqual({ error: "This exceeds your deployable cash." });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("rejects invalid input before ever touching the session/db", async () => {
    const result = await openPosition({ portfolioId: "not-a-uuid" });
    expect(result).toEqual({ error: expect.any(String) });
    expect(mockedResolveSession).not.toHaveBeenCalled();
  });
});

describe("addToPosition", () => {
  it("a successful add schedules bootstrap", async () => {
    const supabase = createRpcSupabaseMock({
      rpc: {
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
      },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await addToPosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      sizeMode: "quantity",
      sizeValue: 10,
      executionPrice: 120,
      transactionDate: "2026-08-19",
    });

    expect(result).toMatchObject({ success: true, quantity: 20 });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "position-added" });
  });
});

describe("reducePosition", () => {
  it("normalizes a percentage reduce against the fetched held quantity", async () => {
    const supabase = createRpcSupabaseMock({
      holding: { id: "holding-1", quantity: 10, purchase_price: 100 },
      rpc: {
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
      },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await reducePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      sizeMode: "percentage",
      sizeValue: 50,
      executionPrice: 140,
      transactionDate: "2026-08-19",
    });

    expect(result).toMatchObject({ success: true, realizedPnl: 200 });
    expect(supabase.rpc).toHaveBeenCalledWith(
      "reduce_position",
      expect.objectContaining({ p_quantity: 5 }),
    );
    expect(mockedTrigger).toHaveBeenCalledWith({
      userId: "user-1",
      reasonCode: "position-reduced",
    });
  });

  it("returns a clean error when no holding exists, without calling the rpc", async () => {
    const supabase = createRpcSupabaseMock({ holding: null });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await reducePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      sizeMode: "quantity",
      sizeValue: 5,
      executionPrice: 140,
      transactionDate: "2026-08-19",
    });

    expect(result).toEqual({ error: "Position not found." });
    expect(supabase.rpc).not.toHaveBeenCalled();
  });
});

describe("closePosition", () => {
  it("a successful close schedules bootstrap", async () => {
    const supabase = createRpcSupabaseMock({
      rpc: {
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
      },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await closePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      executionPrice: 150,
      transactionDate: "2026-08-19",
    });

    expect(result).toMatchObject({ success: true, realizedPnl: 500 });
    expect(mockedTrigger).toHaveBeenCalledWith({ userId: "user-1", reasonCode: "position-closed" });
  });
});

describe("correctPosition", () => {
  it("a successful correction schedules bootstrap and never claims cash/realized-P&L effects", async () => {
    const supabase = createRpcSupabaseMock({
      rpc: {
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
      },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await correctPosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      quantity: 12,
      purchasePrice: 95,
    });

    expect(result).toEqual({
      success: true,
      quantity: 12,
      purchasePrice: 95,
      correctionId: "correction-1",
    });
    expect(mockedTrigger).toHaveBeenCalledWith({
      userId: "user-1",
      reasonCode: "position-corrected",
    });
  });
});

describe("updateMoneySettings", () => {
  function createMoneySettingsSupabaseMock(options: {
    portfolioUpdate: { data: unknown; error: unknown };
    settingsUpsert?: { error: unknown };
  }) {
    const from = vi.fn((table: string) => {
      if (table === "portfolios") {
        return {
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({ maybeSingle: () => Promise.resolve(options.portfolioUpdate) }),
              }),
            }),
          }),
        };
      }
      return { upsert: () => Promise.resolve(options.settingsUpsert ?? { error: null }) };
    });
    return { from };
  }

  it("a successful update returns the derived deployable cash", async () => {
    const supabase = createMoneySettingsSupabaseMock({
      portfolioUpdate: { data: { cash_balance: 10_000 }, error: null },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await updateMoneySettings({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      cashBalance: 10_000,
      reservedCash: 4_000,
    });

    expect(result).toEqual({
      success: true,
      cashBalance: 10_000,
      reservedCash: 4_000,
      deployableCash: 6_000,
    });
  });

  it("returns a clean error when the portfolio isn't found/owned", async () => {
    const supabase = createMoneySettingsSupabaseMock({
      portfolioUpdate: { data: null, error: null },
    });
    mockedResolveSession.mockResolvedValue({
      user: USER,
      isPreview: false,
      supabase: supabase as never,
    });

    const result = await updateMoneySettings({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      cashBalance: 10_000,
      reservedCash: 4_000,
    });

    expect(result).toEqual({ error: "Portfolio not found." });
  });

  it("preview mode returns a simulated result without touching the db", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });

    const result = await updateMoneySettings({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      cashBalance: 5_000,
      reservedCash: 1_000,
    });

    expect(result).toEqual({
      success: true,
      cashBalance: 5_000,
      reservedCash: 1_000,
      deployableCash: 4_000,
    });
  });
});

describe("preview mode", () => {
  it("never schedules bootstrap — dev-preview has no real user to schedule for", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });

    await savePosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      quantity: 10,
      purchasePrice: 150,
      currentPrice: 180,
      currency: "USD",
      mode: "buy",
    });

    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("openPosition never touches the db or schedules bootstrap in preview", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });

    const result = await openPosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      currency: "USD",
      sizeMode: "quantity",
      sizeValue: 10,
      executionPrice: 150,
      openedAt: "2026-08-19",
    });

    expect(result).toMatchObject({ success: true, quantity: 10, holdingId: "preview" });
    expect(mockedTrigger).not.toHaveBeenCalled();
  });

  it("openPosition (not authenticated, not preview) returns a clean error", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: false, supabase: {} as never });

    const result = await openPosition({
      portfolioId: "11111111-1111-4111-8111-111111111111",
      symbol: "AAPL",
      name: "Apple Inc.",
      assetType: "equity",
      currency: "USD",
      sizeMode: "quantity",
      sizeValue: 10,
      executionPrice: 150,
      openedAt: "2026-08-19",
    });

    expect(result).toEqual({ error: "Not authenticated." });
  });
});
