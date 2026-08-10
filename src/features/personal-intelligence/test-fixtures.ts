import type { TrustedSupabaseClient } from "@/features/personal-intelligence/sessionless";

/**
 * Test-only fixture builders — never imported by production code. The fake
 * trusted client implements exactly the fluent query surface the
 * sessionless loaders use (`select/eq/in/order/limit/maybeSingle`,
 * awaited as a thenable), backed by plain in-memory rows, so user-isolation
 * behavior can be asserted without any Supabase mocking framework.
 */

export const USER_A = "11111111-1111-4111-8111-111111111111";
export const USER_B = "22222222-2222-4222-8222-222222222222";
export const UNKNOWN_USER = "99999999-9999-4999-8999-999999999999";

type Row = Record<string, unknown>;

export type FakeTrustedClientOptions = {
  tables: Record<string, Row[]>;
  /** Tables whose every query returns an injected error (transient-outage simulation). */
  failTables?: string[];
};

type Filter = { kind: "eq" | "in"; column: string; value: unknown };

export function createFakeTrustedClient(options: FakeTrustedClientOptions): TrustedSupabaseClient {
  const failing = new Set(options.failTables ?? []);

  const from = (table: string) => {
    const filters: Filter[] = [];
    let orderBy: { column: string; ascending: boolean } | null = null;
    let limitCount: number | null = null;
    let single = false;

    const run = (): { data: unknown; error: { message: string } | null } => {
      if (failing.has(table)) {
        return { data: null, error: { message: `injected failure: ${table}` } };
      }
      let rows = (options.tables[table] ?? []).filter((row) =>
        filters.every((filter) =>
          filter.kind === "eq"
            ? row[filter.column] === filter.value
            : Array.isArray(filter.value) && filter.value.includes(row[filter.column]),
        ),
      );
      if (orderBy) {
        const { column, ascending } = orderBy;
        rows = rows
          .slice()
          .sort(
            (a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1),
          );
      }
      if (limitCount !== null) rows = rows.slice(0, limitCount);
      if (single) return { data: rows[0] ?? null, error: null };
      return { data: rows, error: null };
    };

    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        filters.push({ kind: "eq", column, value });
        return builder;
      },
      in: (column: string, value: unknown[]) => {
        filters.push({ kind: "in", column, value });
        return builder;
      },
      order: (column: string, opts?: { ascending?: boolean }) => {
        orderBy = { column, ascending: opts?.ascending ?? true };
        return builder;
      },
      limit: (count: number) => {
        limitCount = count;
        return builder;
      },
      maybeSingle: () => {
        single = true;
        return builder;
      },
      then: (
        onFulfilled?: (value: ReturnType<typeof run>) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => Promise.resolve(run()).then(onFulfilled, onRejected),
    };
    return builder;
  };

  return { from } as unknown as TrustedSupabaseClient;
}

export function buildHoldingRow(overrides: Row = {}): Row {
  return {
    portfolio_id: "portfolio-a",
    symbol: "AAPL",
    name: "Apple Inc.",
    quantity: 10,
    purchase_price: 150,
    current_price: 180,
    currency: "USD",
    asset_type: "stock",
    ...overrides,
  };
}

/** Two fully-populated, fully-disjoint users (A holds AAPL + watches NVDA; B holds TSLA + watches BTC) — the isolation fixture. */
export function buildTwoUserTables(): Record<string, Row[]> {
  return {
    profiles: [{ id: USER_A }, { id: USER_B }],
    portfolios: [
      { id: "portfolio-a", user_id: USER_A, cash_balance: 1000, created_at: "2026-01-01" },
      { id: "portfolio-b", user_id: USER_B, cash_balance: 5000, created_at: "2026-01-02" },
    ],
    portfolio_holdings: [
      buildHoldingRow(),
      buildHoldingRow({ portfolio_id: "portfolio-b", symbol: "TSLA", name: "Tesla, Inc." }),
    ],
    watchlist_items: [
      { user_id: USER_A, symbol: "NVDA", created_at: "2026-08-01T00:00:00.000Z" },
      { user_id: USER_B, symbol: "BTC", created_at: "2026-08-02T00:00:00.000Z" },
    ],
    alert_rules: [
      {
        id: "rule-a",
        user_id: USER_A,
        category: "price",
        target_label: "AAPL",
        symbol: "AAPL",
        enabled: true,
        triggered_today: false,
        condition_met: false,
      },
      {
        id: "rule-b",
        user_id: USER_B,
        category: "price",
        target_label: "TSLA",
        symbol: "TSLA",
        enabled: true,
        triggered_today: false,
        condition_met: false,
      },
    ],
  };
}
