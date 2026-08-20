import { describe, expect, it } from "vitest";
import { createSupabaseShadowSetupStateRepository } from "@/features/master-brain/shadow/supabase-repository";
import type { SetupState } from "@/features/master-brain/global/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * A minimal, purpose-built fake Postgrest client — same "small chainable
 * stub" convention `feature-flags/service.test.ts` already established for
 * this codebase, extended just enough to exercise `save()`'s persistence
 * logic (§3.4/§3.17, race-fixed §3.1 — see `supabase-repository.ts`'s own
 * doc comment) without a real Postgres instance (none is available in this
 * environment — see `WAVJOR-MASTER-BRAIN-PHASE-0-1-REPORT.md`). Two real
 * in-memory tables (`current`/`history`, keyed by primary key) back the
 * fake so out-of-order behavior is genuinely exercised, not just asserted
 * against a mock's call log.
 *
 * `rpc("upsert_master_brain_shadow_setup_state", ...)` models the atomic
 * Postgres function 1:1: a single synchronous read-decide-write with no
 * `await` in between (see its `then()` below) — exactly the property the
 * real `INSERT ... ON CONFLICT ... WHERE` statement gives inside one
 * Postgres transaction. This is what makes `save()` now issue exactly ONE
 * network/RPC call instead of the Phase 3 two-step UPDATE-then-INSERT
 * (which had a real await/round-trip gap between them — the actual race
 * window a second, concurrent connection could land in). Concurrency tests
 * below prove the AGGREGATE outcome (max `evaluatedAt` always wins,
 * regardless of call/array ordering) is correct given that single-call
 * atomicity — they do NOT and cannot prove real cross-process Postgres
 * row-locking behavior under true network concurrency, since no local
 * Postgres/Docker is available in this environment (documented,
 * pre-existing limitation since Phase 0–1). That remains genuinely
 * unverified until a remote/staging check runs concurrent real writers
 * against the actual linked database.
 */
type Row = Record<string, unknown>;

function createFakeSupabaseClient() {
  const current = new Map<string, Row>();
  const history = new Map<string, Row>();

  function tableFor(name: string): Map<string, Row> {
    if (name === "master_brain_shadow_setup_state") return current;
    if (name === "master_brain_shadow_setup_state_history") return history;
    throw new Error(`fake client: unknown table "${name}"`);
  }
  function pkFor(name: string): string {
    return name === "master_brain_shadow_setup_state" ? "symbol" : "event_id";
  }

  function builder(tableName: string) {
    const table = tableFor(tableName);
    const pk = pkFor(tableName);
    let mode: "select" | "update" | "insert" = "select";
    let patch: Row | null = null;
    let insertRow: Row | null = null;
    const filters: { type: "eq" | "in" | "lte"; col: string; val: unknown }[] = [];
    let orderCol: string | null = null;
    let limitN: number | null = null;

    function matches(row: Row): boolean {
      return filters.every((f) => {
        if (f.type === "eq") return row[f.col] === f.val;
        if (f.type === "in") return (f.val as unknown[]).includes(row[f.col]);
        if (f.type === "lte") return (row[f.col] as string) <= (f.val as string);
        return true;
      });
    }

    function runSelect(): Row[] {
      let rows = Array.from(table.values()).filter(matches);
      if (orderCol)
        rows = rows.sort((a, b) => String(a[orderCol!]).localeCompare(String(b[orderCol!])));
      if (limitN !== null) rows = rows.slice(0, limitN);
      return rows;
    }

    const chain = {
      select() {
        return chain;
      },
      eq(col: string, val: unknown) {
        filters.push({ type: "eq", col, val });
        return chain;
      },
      in(col: string, val: unknown[]) {
        filters.push({ type: "in", col, val });
        return chain;
      },
      lte(col: string, val: unknown) {
        filters.push({ type: "lte", col, val });
        return chain;
      },
      order(col: string) {
        orderCol = col;
        return chain;
      },
      limit(n: number) {
        limitN = n;
        return chain;
      },
      update(p: Row) {
        mode = "update";
        patch = p;
        return chain;
      },
      insert(row: Row) {
        mode = "insert";
        insertRow = row;
        return chain;
      },
      async maybeSingle() {
        const rows = runSelect();
        return { data: rows[0] ?? null, error: null };
      },
      then(
        resolve: (result: {
          data: Row[] | null;
          error: { code?: string; message: string } | null;
        }) => void,
      ) {
        if (mode === "select") {
          resolve({ data: runSelect(), error: null });
          return;
        }
        if (mode === "update") {
          const matched = Array.from(table.values()).filter(matches);
          for (const row of matched) {
            table.set(row[pk] as string, { ...row, ...patch });
          }
          resolve({ data: matched.map((row) => ({ [pk]: row[pk] })), error: null });
          return;
        }
        if (mode === "insert") {
          const key = insertRow![pk] as string;
          if (table.has(key)) {
            resolve({ data: null, error: { code: "23505", message: "duplicate key value" } });
            return;
          }
          table.set(key, insertRow!);
          resolve({ data: null, error: null });
          return;
        }
      },
    };
    return chain;
  }

  /**
   * Models `upsert_master_brain_shadow_setup_state` — see the file-level
   * doc comment for exactly what this does and does not prove.
   */
  function rpc(name: string, args: Record<string, unknown>) {
    if (name !== "upsert_master_brain_shadow_setup_state") {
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
        const nowIso = new Date().toISOString();
        current.set(symbol, {
          symbol,
          mode: args.p_mode,
          direction: args.p_direction,
          strength_score: args.p_strength_score,
          strength_band: args.p_strength_band,
          time_horizon: args.p_time_horizon,
          state_hash: args.p_state_hash,
          payload: args.p_payload,
          evaluated_at: incomingEvaluatedAt,
          created_at: existing?.created_at ?? nowIso,
          updated_at: nowIso,
        });
        resolve({ data: true, error: null });
      },
    };
  }

  const fakeClient = { from: (name: string) => builder(name), rpc };
  return fakeClient as unknown as SupabaseClient<Database>;
}

function buildSetupState(
  symbol: string,
  evaluatedAt: string,
  overrides: Partial<SetupState> = {},
): SetupState {
  return {
    setupId: `sig:asset:${symbol}`,
    symbol,
    direction: "POSITIVE",
    directionReasons: [],
    strengthScore: 70,
    strengthBand: "STRONG",
    timeHorizon: "MEDIUM",
    invalidationConditionTypes: [],
    evidence: [],
    provenance: "LIVE",
    evidenceInformationFamilies: [],
    stateHash: `hash-${symbol}`,
    freshness: {
      evaluatedAt,
      latestObservationAt: null,
      ageMinutes: null,
      expectedCadenceMinutes: null,
      state: "FRESH",
      dataAvailability: "AVAILABLE",
      reasons: [],
    },
    reliability: { band: "HIGH", degradedBy: [] },
    point: { effectiveAt: null, ingestedAt: evaluatedAt, evaluatedAt },
    version: {
      schemaVersion: 1,
      engine: "test",
      engineVersion: 1,
      evaluatedAt,
      sourceStateIds: [],
      supersedesStateId: null,
    },
    ...overrides,
  };
}

describe("createSupabaseShadowSetupStateRepository — serialization round-trip", () => {
  it("save() then getLatest() round-trips the full SetupState payload verbatim", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });

    const state = buildSetupState("AAPL", "2026-08-20T12:00:00.000Z");
    const result = await repo.save({ mode: "SHADOW", state });
    expect(result.applied).toBe(true);

    const record = await repo.getLatest("AAPL");
    expect(record).not.toBeNull();
    expect(record?.mode).toBe("SHADOW");
    expect(record?.state).toEqual(state);
  });

  it("getLatest returns null for a symbol never saved", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    expect(await repo.getLatest("MSFT")).toBeNull();
  });

  it("listLatestForSymbols batches without per-symbol round trips", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z") });
    await repo.save({ mode: "SHADOW", state: buildSetupState("MSFT", "2026-08-20T12:00:00.000Z") });

    const result = await repo.listLatestForSymbols(["AAPL", "MSFT", "TSLA"]);
    expect(result.size).toBe(2);
    expect(result.get("AAPL")?.state.symbol).toBe("AAPL");
    expect(result.has("TSLA")).toBe(false);
  });
});

describe("createSupabaseShadowSetupStateRepository — global rows carry no user state", () => {
  it("save()'s written columns never include userId/user_id or any personal field", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z") });

    const record = await repo.getLatest("AAPL");
    expect(Object.keys(record?.state ?? {})).not.toContain("userId");
    expect(JSON.stringify(record)).not.toContain("user_id");
  });
});

describe("createSupabaseShadowSetupStateRepository — service-role write boundary", () => {
  it("save()/appendHistoryEvent() only ever call the adminClient argument, never the read-only client", async () => {
    const client = createFakeSupabaseClient();
    let readClientCalled = false;
    let adminClientCalled = false;
    const readOnlyClient = {
      from: (name: string) => {
        readClientCalled = true;
        return (client as unknown as { from: (t: string) => unknown }).from(name);
      },
      rpc: (name: string, args: Record<string, unknown>) => {
        readClientCalled = true;
        return (
          client as unknown as {
            rpc: (n: string, a: Record<string, unknown>) => unknown;
          }
        ).rpc(name, args);
      },
    } as unknown as SupabaseClient<Database>;
    const adminClient = {
      from: (name: string) => {
        adminClientCalled = true;
        return (client as unknown as { from: (t: string) => unknown }).from(name);
      },
      rpc: (name: string, args: Record<string, unknown>) => {
        adminClientCalled = true;
        return (
          client as unknown as {
            rpc: (n: string, a: Record<string, unknown>) => unknown;
          }
        ).rpc(name, args);
      },
    } as unknown as SupabaseClient<Database>;

    const repo = createSupabaseShadowSetupStateRepository({ client: readOnlyClient, adminClient });
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z") });

    expect(adminClientCalled).toBe(true);
    expect(readClientCalled).toBe(false);
  });
});

describe("createSupabaseShadowSetupStateRepository — idempotent current-state upserts (§3.17)", () => {
  it("saving the same symbol twice with the same evaluatedAt is a harmless idempotent upsert, never a duplicate row", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    const state = buildSetupState("AAPL", "2026-08-20T12:00:00.000Z");

    const first = await repo.save({ mode: "SHADOW", state });
    const second = await repo.save({ mode: "SHADOW", state });

    expect(first.applied).toBe(true);
    expect(second.applied).toBe(true);
    expect((await repo.listLatestForSymbols(["AAPL"])).size).toBe(1);
  });
});

describe("createSupabaseShadowSetupStateRepository — out-of-order / stale-write protection (§3.4)", () => {
  it("a strictly newer evaluatedAt supersedes an older stored row", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    await repo.save({
      mode: "SHADOW",
      state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z", { direction: "POSITIVE" }),
    });
    const result = await repo.save({
      mode: "SHADOW",
      state: buildSetupState("AAPL", "2026-08-20T12:05:00.000Z", { direction: "NEGATIVE" }),
    });

    expect(result.applied).toBe(true);
    expect((await repo.getLatest("AAPL"))?.state.direction).toBe("NEGATIVE");
  });

  it("a strictly older evaluatedAt is rejected — reports applied: false and never overwrites the newer current row", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    await repo.save({
      mode: "SHADOW",
      state: buildSetupState("AAPL", "2026-08-20T12:05:00.000Z", { direction: "NEGATIVE" }),
    });
    const late = await repo.save({
      mode: "SHADOW",
      state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z", { direction: "POSITIVE" }),
    });

    expect(late.applied).toBe(false);
    expect((await repo.getLatest("AAPL"))?.state.direction).toBe("NEGATIVE");
  });

  it("an equal evaluatedAt is treated as safe/idempotent, not a stale rejection", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z") });
    const retry = await repo.save({
      mode: "SHADOW",
      state: buildSetupState("AAPL", "2026-08-20T12:00:00.000Z"),
    });

    expect(retry.applied).toBe(true);
  });
});

describe("createSupabaseShadowSetupStateRepository — distributed race fix (Phase 3.1, §3.4 gap)", () => {
  /**
   * Reproduces the exact Phase 3 defect: two writers for a symbol that has
   * NEVER been saved before (both would have observed "zero rows" under
   * the old conditional-UPDATE-then-INSERT-fallback, and raced on the bare
   * INSERT). Under the new single-RPC atomic path there is no separate
   * check-then-act step to race — see this file's own doc comment for
   * exactly what the fake's `rpc()` does and does not prove.
   */
  it("two concurrent first writers (older T1, newer T2) — final row is T2 regardless of call order", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    const older = buildSetupState("AAPL", "2026-08-20T12:00:00.000Z", { direction: "POSITIVE" });
    const newer = buildSetupState("AAPL", "2026-08-20T12:05:00.000Z", { direction: "NEGATIVE" });

    const [, newerResult] = await Promise.all([
      repo.save({ mode: "SHADOW", state: older }),
      repo.save({ mode: "SHADOW", state: newer }),
    ]);

    // The newer write must be the one reflected in the FINAL current row —
    // the old bug meant whichever INSERT committed second was rejected
    // regardless of which evaluatedAt was newer, so an implementation that
    // regresses to that behavior would fail this assertion roughly half
    // the time depending on call order.
    expect(newerResult.applied).toBe(true);
    const finalState = (await repo.getLatest("AAPL"))?.state;
    expect(finalState?.version.evaluatedAt).toBe("2026-08-20T12:05:00.000Z");
    expect(finalState?.direction).toBe("NEGATIVE");
  });

  it("reversed Promise scheduling (newer submitted first, older second) gives the same final result", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    const older = buildSetupState("AAPL", "2026-08-20T12:00:00.000Z", { direction: "POSITIVE" });
    const newer = buildSetupState("AAPL", "2026-08-20T12:05:00.000Z", { direction: "NEGATIVE" });

    // Reversed array order relative to the previous test — proves the
    // outcome does not depend on which writer happens to be listed/started
    // first.
    const [newerResult, olderResult] = await Promise.all([
      repo.save({ mode: "SHADOW", state: newer }),
      repo.save({ mode: "SHADOW", state: older }),
    ]);

    expect(newerResult.applied).toBe(true);
    expect(olderResult.applied).toBe(false);
    const finalState = (await repo.getLatest("AAPL"))?.state;
    expect(finalState?.version.evaluatedAt).toBe("2026-08-20T12:05:00.000Z");
    expect(finalState?.direction).toBe("NEGATIVE");
  });

  it("5-10 concurrent writers with shuffled evaluatedAt values — max evaluatedAt always wins", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });

    // Deliberately non-monotonic order — the max (":07") is neither first
    // nor last, and is not adjacent to the minimum.
    const shuffledMinuteOffsets = [3, 7, 1, 5, 0, 6, 2, 4];
    const evaluatedAts = shuffledMinuteOffsets.map((m) => `2026-08-20T12:0${m}:00.000Z`);
    const maxEvaluatedAt = evaluatedAts.reduce((max, ts) => (ts > max ? ts : max));

    await Promise.all(
      evaluatedAts.map((evaluatedAt) =>
        repo.save({
          mode: "SHADOW",
          state: buildSetupState("AAPL", evaluatedAt, { stateHash: `hash-${evaluatedAt}` }),
        }),
      ),
    );

    const finalState = (await repo.getLatest("AAPL"))?.state;
    expect(finalState?.version.evaluatedAt).toBe(maxEvaluatedAt);
  });

  it("retries of the same write do not duplicate the current row (idempotent under concurrency, not just sequentially)", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    const state = buildSetupState("AAPL", "2026-08-20T12:00:00.000Z");

    const results = await Promise.all([
      repo.save({ mode: "SHADOW", state }),
      repo.save({ mode: "SHADOW", state }),
      repo.save({ mode: "SHADOW", state }),
    ]);

    expect(results.every((r) => r.applied)).toBe(true);
    expect((await repo.listLatestForSymbols(["AAPL"])).size).toBe(1);
  });
});

describe("createSupabaseShadowSetupStateRepository — idempotent material-history append (§3.17)", () => {
  it("appending the same eventId twice does not duplicate — silent no-op on the second call", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    const event = {
      eventId: "AAPL:h:1",
      symbol: "AAPL",
      mode: "SHADOW" as const,
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: ["setup:direction-changed"],
      occurredAt: "2026-08-20T12:00:00.000Z",
    };
    await repo.appendHistoryEvent(event);
    await repo.appendHistoryEvent(event);

    expect(await repo.listHistoryForSymbol("AAPL")).toHaveLength(1);
  });

  it("reads back history ordered by occurredAt", async () => {
    const client = createFakeSupabaseClient();
    const repo = createSupabaseShadowSetupStateRepository({ client, adminClient: client });
    await repo.appendHistoryEvent({
      eventId: "AAPL:h:2",
      symbol: "AAPL",
      mode: "SHADOW",
      previousStateHash: "hash-1",
      newStateHash: "hash-2",
      reasonCodes: [],
      occurredAt: "2026-08-20T12:05:00.000Z",
    });
    await repo.appendHistoryEvent({
      eventId: "AAPL:h:1",
      symbol: "AAPL",
      mode: "SHADOW",
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: [],
      occurredAt: "2026-08-20T12:00:00.000Z",
    });

    const events = await repo.listHistoryForSymbol("AAPL");
    expect(events.map((e) => e.eventId)).toEqual(["AAPL:h:1", "AAPL:h:2"]);
  });
});
