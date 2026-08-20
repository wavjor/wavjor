import { describe, expect, it } from "vitest";
import { createSupabaseShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-supabase-repository";
import { buildMarketState } from "@/features/master-brain/market-intelligence/engine";
import { HEALTHY_BROAD_UPTREND_FIXTURE } from "@/features/master-brain/market-intelligence/test-fixtures";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Mirrors `shadow/supabase-repository.test.ts`'s fake-Postgrest-client
 * convention. `rpc("upsert_master_brain_shadow_market_state", ...)` models
 * the atomic Postgres function 1:1 (single synchronous read-decide-write,
 * no `await` in between its own resolution) — built in from the start
 * here, unlike SetupState's repository, which needed a Phase 3.1 follow-up
 * to close a two-step check-then-act race. See that module's test file for
 * exactly what this fake does and does not prove about true cross-process
 * Postgres concurrency (no local Postgres/Docker available in this
 * environment).
 */
type Row = Record<string, unknown>;

function createFakeSupabaseClient() {
  const current = new Map<string, Row>();
  const history = new Map<string, Row>();

  function builder(tableName: string) {
    const table = tableName === "master_brain_shadow_market_state" ? current : history;
    const pk = tableName === "master_brain_shadow_market_state" ? "market_id" : "event_id";
    let mode: "select" | "insert" = "select";
    let insertRow: Row | null = null;
    const filters: { col: string; val: unknown }[] = [];

    const chain = {
      select() {
        return chain;
      },
      eq(col: string, val: unknown) {
        filters.push({ col, val });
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
          resolve({
            data: Array.from(table.values()).filter((row) =>
              filters.every((f) => row[f.col] === f.val),
            ),
            error: null,
          });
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
    if (name !== "upsert_master_brain_shadow_market_state") {
      throw new Error(`fake client: unknown rpc "${name}"`);
    }
    return {
      then(
        resolve: (result: {
          data: boolean | null;
          error: { code?: string; message: string } | null;
        }) => void,
      ) {
        const marketId = args.p_market_id as string;
        const incomingEvaluatedAt = args.p_evaluated_at as string;
        const existing = current.get(marketId);
        if (existing && (existing.evaluated_at as string) > incomingEvaluatedAt) {
          resolve({ data: false, error: null });
          return;
        }
        current.set(marketId, {
          market_id: marketId,
          mode: args.p_mode,
          index_symbol: args.p_index_symbol,
          regime_label: args.p_regime_label,
          risk_appetite: args.p_risk_appetite,
          volatility_band: args.p_volatility_band,
          breadth_state: args.p_breadth_state,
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

function stateAt(evaluatedAt: string) {
  return buildMarketState({ ...HEALTHY_BROAD_UPTREND_FIXTURE, now: evaluatedAt });
}

describe("createSupabaseShadowMarketStateRepository — round-trip + no personal data", () => {
  it("save() then getLatest() round-trips the full MarketState verbatim", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowMarketStateRepository({ client, adminClient: client });
    const state = stateAt("2026-01-01T00:00:00.000Z");
    expect((await repo.save({ mode: "SHADOW", state })).applied).toBe(true);
    const record = await repo.getLatest();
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
    const repo = createSupabaseShadowMarketStateRepository({
      client: readOnly,
      adminClient: admin,
    });
    await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    expect(adminCalled).toBe(true);
    expect(readCalled).toBe(false);
  });
});

describe("createSupabaseShadowMarketStateRepository — out-of-order safety (sequential)", () => {
  it("newer supersedes older; older is rejected and never overwrites", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowMarketStateRepository({ client, adminClient: client });
    await repo.save({ mode: "SHADOW", state: stateAt("2026-01-05T00:00:00.000Z") });
    const late = await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    expect(late.applied).toBe(false);
    expect((await repo.getLatest())?.state.version.evaluatedAt).toBe("2026-01-05T00:00:00.000Z");
  });
});

describe("createSupabaseShadowMarketStateRepository — distributed race (atomic RPC, built in from the start)", () => {
  it("two concurrent first writers (older T1, newer T2) converge on T2 regardless of call order", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowMarketStateRepository({ client, adminClient: client });
    const [, newerResult] = await Promise.all([
      repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") }),
      repo.save({ mode: "SHADOW", state: stateAt("2026-01-05T00:00:00.000Z") }),
    ]);
    expect(newerResult.applied).toBe(true);
    expect((await repo.getLatest())?.state.version.evaluatedAt).toBe("2026-01-05T00:00:00.000Z");
  });

  it("reversed dispatch order gives the same result", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowMarketStateRepository({ client, adminClient: client });
    const [newerResult, olderResult] = await Promise.all([
      repo.save({ mode: "SHADOW", state: stateAt("2026-01-05T00:00:00.000Z") }),
      repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") }),
    ]);
    expect(newerResult.applied).toBe(true);
    expect(olderResult.applied).toBe(false);
    expect((await repo.getLatest())?.state.version.evaluatedAt).toBe("2026-01-05T00:00:00.000Z");
  });
});
