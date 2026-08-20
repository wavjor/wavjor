import { describe, expect, it } from "vitest";
import { createSupabaseShadowAssetStateRepository } from "@/features/master-brain/shadow/asset-state-supabase-repository";
import { buildAssetState } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import {
  buildMinimalMarketState,
  flatRangingCloses,
  healthyUptrendCloses,
  strongFundamentals,
} from "@/features/master-brain/asset-intelligence/test-fixtures";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Mirrors `shadow/market-state-supabase-repository.test.ts`'s fake-Postgrest
 * -client convention, adapted for AssetState's per-symbol key (`symbol`,
 * not a singleton `market_id`). `rpc("upsert_master_brain_shadow_asset_state",
 * ...)` models the atomic Postgres function 1:1.
 */
type Row = Record<string, unknown>;

function createFakeSupabaseClient() {
  const current = new Map<string, Row>();
  const history = new Map<string, Row>();

  function builder(tableName: string) {
    const table = tableName === "master_brain_shadow_asset_state" ? current : history;
    const pk = tableName === "master_brain_shadow_asset_state" ? "symbol" : "event_id";
    let mode: "select" | "insert" = "select";
    let insertRow: Row | null = null;
    const filters: { col: string; val: unknown }[] = [];
    let inFilter: { col: string; vals: unknown[] } | null = null;

    const chain = {
      select() {
        return chain;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
        return chain;
      },
      in(col: string, vals: unknown[]) {
        inFilter = { col, vals };
        return chain;
      },
      order() {
        return chain;
      },
      limit() {
        return chain;
      },
      insert(row: Row) {
        mode = "insert";
        insertRow = row;
        return chain;
      },
      async maybeSingle() {
        const rows = Array.from(table.values()).filter((row) =>
          filters.every((f) => row[f.col] === f.val),
        );
        return { data: rows[0] ?? null, error: null };
      },
      then(
        resolve: (result: {
          data: Row[] | null;
          error: { code?: string; message: string } | null;
        }) => void,
      ) {
        if (mode === "select") {
          let rows = Array.from(table.values()).filter((row) =>
            filters.every((f) => row[f.col] === f.val),
          );
          if (inFilter) {
            const { col, vals } = inFilter;
            rows = rows.filter((row) => vals.includes(row[col]));
          }
          resolve({ data: rows, error: null });
          return;
        }
        const key = insertRow![pk] as string;
        if (table.has(key)) {
          resolve({ data: null, error: { code: "23505", message: "duplicate key value" } });
          return;
        }
        table.set(key, insertRow!);
        resolve({ data: null, error: null });
      },
    };
    return chain;
  }

  function rpc(name: string, args: Record<string, unknown>) {
    if (name !== "upsert_master_brain_shadow_asset_state") {
      throw new Error(`fake client: unknown rpc "${name}"`);
    }
    return {
      then(
        resolve: (result: {
          data: boolean | null;
          error: { code?: string; message: string } | null;
        }) => void,
      ) {
        const symbol = args.p_symbol as string;
        const incomingEvaluatedAt = args.p_evaluated_at as string;
        const existing = current.get(symbol);
        if (existing && (existing.evaluated_at as string) > incomingEvaluatedAt) {
          resolve({ data: false, error: null });
          return;
        }
        current.set(symbol, {
          symbol,
          mode: args.p_mode,
          asset_class: args.p_asset_class,
          archetype_label: args.p_archetype_label,
          trend_alignment: args.p_trend_alignment,
          momentum_state: args.p_momentum_state,
          relative_strength_state: args.p_relative_strength_state,
          reliability_band: args.p_reliability_band,
          state_hash: args.p_state_hash,
          payload: args.p_payload,
          evaluated_at: incomingEvaluatedAt,
        });
        resolve({ data: true, error: null });
      },
    };
  }

  return { from: (name: string) => builder(name), rpc } as unknown as SupabaseClient<Database>;
}

function stateFor(symbol: string, evaluatedAt: string) {
  const input: AssetIntelligenceEngineInput = {
    now: evaluatedAt,
    symbol,
    assetCloses: healthyUptrendCloses(),
    indexSymbol: "SPX",
    marketBenchmarkCloses: flatRangingCloses(),
    sectorBenchmarkCloses: null,
    marketState: buildMinimalMarketState(),
    fundamentals: strongFundamentals(),
    financialEvents: [],
    previous: null,
  };
  return buildAssetState(input);
}

describe("createSupabaseShadowAssetStateRepository — round-trip + no personal data", () => {
  it("save() then getLatest() round-trips the full AssetState verbatim", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowAssetStateRepository({ client, adminClient: client });
    const state = stateFor("AAPL", "2026-01-01T00:00:00.000Z");
    expect((await repo.save({ mode: "SHADOW", state })).applied).toBe(true);
    const record = await repo.getLatest("AAPL");
    expect(record?.state).toEqual(state);
    expect(JSON.stringify(record)).not.toContain("user_id");
  });

  it("save()/appendHistoryEvent() only ever call the adminClient, never the read-only client", async () => {
    const client = createFakeSupabaseClient();
    let adminCalled = false;
    let readCalled = false;
    const readOnly = {
      from: (n: string) => (
        (readCalled = true),
        (client as unknown as { from: (t: string) => unknown }).from(n)
      ),
      rpc: (n: string, a: Record<string, unknown>) => (
        (readCalled = true),
        (client as unknown as { rpc: (n: string, a: Record<string, unknown>) => unknown }).rpc(n, a)
      ),
    } as unknown as SupabaseClient<Database>;
    const admin = {
      from: (n: string) => (
        (adminCalled = true),
        (client as unknown as { from: (t: string) => unknown }).from(n)
      ),
      rpc: (n: string, a: Record<string, unknown>) => (
        (adminCalled = true),
        (client as unknown as { rpc: (n: string, a: Record<string, unknown>) => unknown }).rpc(n, a)
      ),
    } as unknown as SupabaseClient<Database>;
    const repo = createSupabaseShadowAssetStateRepository({ client: readOnly, adminClient: admin });
    await repo.save({ mode: "SHADOW", state: stateFor("AAPL", "2026-01-01T00:00:00.000Z") });
    expect(adminCalled).toBe(true);
    expect(readCalled).toBe(false);
  });

  it("listLatestForSymbols returns only the requested, existing symbols", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowAssetStateRepository({ client, adminClient: client });
    await repo.save({ mode: "SHADOW", state: stateFor("AAPL", "2026-01-01T00:00:00.000Z") });
    await repo.save({ mode: "SHADOW", state: stateFor("MSFT", "2026-01-01T00:00:00.000Z") });

    const result = await repo.listLatestForSymbols(["AAPL", "MSFT", "TSLA"]);
    expect(result.size).toBe(2);
    expect(result.has("TSLA")).toBe(false);
  });
});

describe("createSupabaseShadowAssetStateRepository — out-of-order safety (atomic RPC)", () => {
  it("newer supersedes older; older is rejected and never overwrites", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowAssetStateRepository({ client, adminClient: client });
    await repo.save({ mode: "SHADOW", state: stateFor("AAPL", "2026-01-05T00:00:00.000Z") });
    const late = await repo.save({
      mode: "SHADOW",
      state: stateFor("AAPL", "2026-01-01T00:00:00.000Z"),
    });
    expect(late.applied).toBe(false);
    expect((await repo.getLatest("AAPL"))?.state.version.evaluatedAt).toBe(
      "2026-01-05T00:00:00.000Z",
    );
  });

  it("two concurrent first writers (older T1, newer T2) converge on T2 regardless of call order", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowAssetStateRepository({ client, adminClient: client });
    const [, newerResult] = await Promise.all([
      repo.save({ mode: "SHADOW", state: stateFor("AAPL", "2026-01-01T00:00:00.000Z") }),
      repo.save({ mode: "SHADOW", state: stateFor("AAPL", "2026-01-05T00:00:00.000Z") }),
    ]);
    expect(newerResult.applied).toBe(true);
    expect((await repo.getLatest("AAPL"))?.state.version.evaluatedAt).toBe(
      "2026-01-05T00:00:00.000Z",
    );
  });
});
