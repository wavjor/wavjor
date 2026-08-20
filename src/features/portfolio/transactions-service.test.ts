import { describe, expect, it, vi } from "vitest";
import {
  describeTransactionAction,
  describeTransactionSource,
  describeTransactionSourceWithAttribution,
  getRecentPortfolioTransactions,
} from "@/features/portfolio/transactions-service";

describe("describeTransactionAction", () => {
  it("describes each transaction kind with a real sentence and the actual amount", () => {
    expect(describeTransactionAction({ kind: "BUY", grossAmount: 1000 })).toContain("bought");
    expect(describeTransactionAction({ kind: "BUY", grossAmount: 1000 })).toContain("$1,000");
    expect(describeTransactionAction({ kind: "ADD", grossAmount: 500 })).toContain("added");
    expect(describeTransactionAction({ kind: "REDUCE", grossAmount: 250 })).toContain("reduced");
    expect(describeTransactionAction({ kind: "CLOSE", grossAmount: 3000 })).toContain("closed");
  });
});

describe("describeTransactionSource", () => {
  it("labels a transaction with no recommendation link as the user's own trade", () => {
    expect(describeTransactionSource({ recommendedAmount: null, grossAmount: 700 })).toBe(
      "Your own trade",
    );
  });

  it("labels a fully-executed recommendation", () => {
    expect(describeTransactionSource({ recommendedAmount: 1000, grossAmount: 1000 })).toBe(
      "Wavjor recommendation applied",
    );
  });

  it("labels a partially-executed recommendation", () => {
    expect(describeTransactionSource({ recommendedAmount: 1000, grossAmount: 700 })).toBe(
      "Wavjor recommendation partially applied",
    );
  });
});

describe("describeTransactionSourceWithAttribution", () => {
  it("labels an action-only safe match as applied, never partial (no real amount to compare)", () => {
    expect(
      describeTransactionSourceWithAttribution(
        { recommendedAmount: null, grossAmount: 700 },
        "CONSIDER_SELLING",
      ),
    ).toBe("Wavjor recommendation applied");
  });

  it("labels an unmatched transaction as the user's own trade", () => {
    expect(
      describeTransactionSourceWithAttribution({ recommendedAmount: null, grossAmount: 700 }, null),
    ).toBe("Your own trade");
  });

  it("prefers the explicit recommendedAmount/FULL-PARTIAL path over the action-only match when both are present", () => {
    expect(
      describeTransactionSourceWithAttribution(
        { recommendedAmount: 1000, grossAmount: 700 },
        "CONSIDER_SELLING",
      ),
    ).toBe("Wavjor recommendation partially applied");
  });
});

function makeSupabase(response: { data: unknown; error: unknown }) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    limit: () => Promise.resolve(response),
  };
  return { from: vi.fn(() => builder) } as never;
}

describe("getRecentPortfolioTransactions", () => {
  it("maps real ledger rows into the domain shape", async () => {
    const supabase = makeSupabase({
      data: [
        {
          id: "txn-1",
          portfolio_id: "p1",
          holding_id: "h1",
          symbol: "AAPL",
          kind: "BUY",
          quantity: 10,
          execution_price: 150,
          gross_amount: 1500,
          transaction_date: "2026-08-19",
          realized_pnl: null,
          recommendation_event_id: null,
          recommended_amount: null,
          created_at: "2026-08-19T10:00:00.000Z",
        },
      ],
      error: null,
    });

    const result = await getRecentPortfolioTransactions(supabase, "user-1");

    expect(result).toEqual([
      {
        id: "txn-1",
        portfolioId: "p1",
        holdingId: "h1",
        symbol: "AAPL",
        kind: "BUY",
        quantity: 10,
        executionPrice: 150,
        grossAmount: 1500,
        transactionDate: "2026-08-19",
        realizedPnl: null,
        recommendationEventId: null,
        recommendedAmount: null,
        createdAt: "2026-08-19T10:00:00.000Z",
      },
    ]);
  });

  it("degrades to an empty list on a query error, never throws", async () => {
    const supabase = makeSupabase({ data: null, error: { message: "relation does not exist" } });

    const result = await getRecentPortfolioTransactions(supabase, "user-1");

    expect(result).toEqual([]);
  });

  it("degrades to an empty list when the query itself throws", async () => {
    const supabase = {
      from: vi.fn(() => {
        throw new Error("boom");
      }),
    } as never;

    const result = await getRecentPortfolioTransactions(supabase, "user-1");

    expect(result).toEqual([]);
  });
});
