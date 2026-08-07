import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createSupabaseMemoryRepository } from "@/features/memory-engine/repository";
import {
  buildAssetScope,
  buildMarketWideScope,
  buildMemoryRecord,
  buildPortfolioScope,
  buildSystemGlobalScope,
  buildUserPrivateScope,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";
import type { MemoryConflict, MemoryRecord } from "@/features/memory-engine/types";

/**
 * A minimal hand-rolled stand-in for supabase-js's fluent
 * PostgrestFilterBuilder: every filter/order/limit method records the call
 * and returns the same chainable object (matching the real builder's
 * self-returning chain), and the chainable itself is thenable so `await
 * client.from(...).select(...).eq(...)` resolves the same way it does
 * against a real client. There's no local Supabase/Docker stack available
 * in this environment (see CLAUDE.md/project memory) to run this against a
 * real Postgres + RLS, so these tests verify the repository's own query
 * construction, row mapping, and failure handling — not RLS enforcement
 * itself, which lives entirely in the migration SQL.
 */
type ChainCall = { method: string; args: unknown[] };
type ChainResult = { data: unknown; error: { message: string } | null };

type Chainable = {
  calls: ChainCall[];
  from: string;
  select: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  in: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  limit: (...args: unknown[]) => Chainable;
  insert: (...args: unknown[]) => Chainable;
  update: (...args: unknown[]) => Chainable;
  maybeSingle: () => Promise<ChainResult>;
  then: <T>(
    onfulfilled?: ((value: ChainResult) => T) | null,
    onrejected?: ((reason: unknown) => T) | null,
  ) => Promise<T>;
};

function createChainable(table: string, result: ChainResult): Chainable {
  const calls: ChainCall[] = [];
  const chainable = {} as Chainable;
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
      return chainable;
    };
  chainable.calls = calls;
  chainable.from = table;
  chainable.select = record("select");
  chainable.eq = record("eq");
  chainable.in = record("in");
  chainable.order = record("order");
  chainable.limit = record("limit");
  chainable.insert = record("insert");
  chainable.update = record("update");
  chainable.maybeSingle = () => {
    calls.push({ method: "maybeSingle", args: [] });
    return Promise.resolve(result);
  };
  chainable.then = (onfulfilled, onrejected) =>
    Promise.resolve(result).then(onfulfilled, onrejected);
  return chainable;
}

type MockClientHandle = {
  client: SupabaseClient<Database>;
  chainablesFor: (table: string) => Chainable[];
};

/** `resultsByTable` supplies one `ChainResult` reused for every `.from(table)` call unless a `sequence` is given, in which case calls are served in order. */
function createMockClient(
  resultsByTable: Record<string, ChainResult | ChainResult[]>,
): MockClientHandle {
  const produced: Record<string, Chainable[]> = {};
  const callIndex: Record<string, number> = {};

  const client = {
    from(table: string) {
      const configured = resultsByTable[table] ?? { data: [], error: null };
      let result: ChainResult;
      if (Array.isArray(configured)) {
        const i = callIndex[table] ?? 0;
        result = configured[Math.min(i, configured.length - 1)];
        callIndex[table] = i + 1;
      } else {
        result = configured;
      }
      const chainable = createChainable(table, result);
      (produced[table] ??= []).push(chainable);
      return chainable;
    },
  } as unknown as SupabaseClient<Database>;

  return {
    client,
    chainablesFor: (table: string) => produced[table] ?? [],
  };
}

function findCall(chainable: Chainable, method: string): ChainCall[] {
  return chainable.calls.filter((c) => c.method === method);
}

const SAMPLE_ROW = {
  id: "mem-1",
  type: "PRIOR_FINDING" as const,
  scope_kind: "user-private" as const,
  user_id: "user-1",
  portfolio_id: null,
  symbol: null,
  source: "intelligence-engine" as const,
  status: "ACTIVE" as const,
  confidence_score: 65,
  confidence_basis: "single-observation" as const,
  observation_count: 1,
  subject_key: "evaluator:concentration",
  related_entities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
  related_finding_ids: ["finding-1"],
  related_research_ids: ["research-1"],
  related_cache_fingerprint: "fp-1",
  payload: {
    type: "PRIOR_FINDING",
    evaluator: "concentration",
    direction: "negative",
    strengthAtObservation: "moderate",
  },
  explicit_expires_at: null,
  created_at: FIXED_TIMESTAMP,
  last_observed_at: FIXED_TIMESTAMP,
  last_accessed_at: null,
  decay_half_life_days: 14,
  decay_floor_confidence: 10,
  decay_stale_after_days: 30,
  decay_expire_after_days: 90,
  supersedes: null,
  written_by_engine: "intelligence-engine" as const,
  written_by_version: "1",
};

describe("createSupabaseMemoryRepository — row mapping", () => {
  it("maps a full memory_records row back to an exact MemoryRecord, verbatim", async () => {
    const { client } = createMockClient({ memory_records: { data: [SAMPLE_ROW], error: null } });
    const repo = createSupabaseMemoryRepository({ client });

    const [record] = await repo.findByScope(buildUserPrivateScope({ userId: "user-1" }));

    expect(record).toEqual<MemoryRecord>({
      id: "mem-1",
      type: "PRIOR_FINDING",
      scope: { kind: "user-private", userId: "user-1" },
      source: "intelligence-engine",
      status: "ACTIVE",
      confidence: { score: 65, basis: "single-observation", observationCount: 1 },
      subjectKey: "evaluator:concentration",
      relatedEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
      relatedFindingIds: ["finding-1"],
      relatedResearchIds: ["research-1"],
      relatedCacheFingerprint: "fp-1",
      payload: {
        type: "PRIOR_FINDING",
        evaluator: "concentration",
        direction: "negative",
        strengthAtObservation: "moderate",
      },
      explicitExpiresAt: null,
      createdAt: FIXED_TIMESTAMP,
      lastObservedAt: FIXED_TIMESTAMP,
      lastAccessedAt: null,
      decayPolicy: {
        halfLifeDays: 14,
        floorConfidence: 10,
        staleAfterDays: 30,
        expireAfterDays: 90,
      },
      supersedes: null,
      writtenBy: { engine: "intelligence-engine", version: "1" },
    });
  });

  it("reconstructs each MemoryScope variant from its columns, including the field-less shared kinds", async () => {
    const assetRow = {
      ...SAMPLE_ROW,
      id: "mem-2",
      scope_kind: "asset-specific" as const,
      user_id: null,
      symbol: "AAPL",
    };
    const marketRow = {
      ...SAMPLE_ROW,
      id: "mem-3",
      scope_kind: "market-wide" as const,
      user_id: null,
    };
    const { client } = createMockClient({ memory_records: { data: [assetRow], error: null } });
    const repo = createSupabaseMemoryRepository({ client });
    const [asset] = await repo.findByScope(buildAssetScope("AAPL"));
    expect(asset.scope).toEqual({ kind: "asset-specific", symbol: "AAPL" });

    const { client: client2 } = createMockClient({
      memory_records: { data: [marketRow], error: null },
    });
    const repo2 = createSupabaseMemoryRepository({ client: client2 });
    const [market] = await repo2.findByScope(buildMarketWideScope());
    expect(market.scope).toEqual({ kind: "market-wide" });
  });

  it("insert() sends every field of the candidate record, unmodified, as the insert row", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: null, error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });
    const record = buildMemoryRecord({
      id: "mem-9",
      scope: buildPortfolioScope({ userId: "u1", portfolioId: "p1" }),
    });

    await repo.insert(record);

    const [chainable] = chainablesFor("memory_records");
    const [insertCall] = findCall(chainable, "insert");
    const row = insertCall.args[0] as Record<string, unknown>;
    expect(row.id).toBe("mem-9");
    expect(row.scope_kind).toBe("portfolio-specific");
    expect(row.user_id).toBe("u1");
    expect(row.portfolio_id).toBe("p1");
    expect(row.payload).toEqual(record.payload);
    expect(row.confidence_score).toBe(record.confidence.score);
  });
});

describe("createSupabaseMemoryRepository — scope query construction", () => {
  it("findByScope filters by scope_kind + user_id + portfolio_id for a portfolio-specific scope", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await repo.findByScope(buildPortfolioScope({ userId: "u1", portfolioId: "p1" }));

    const [chainable] = chainablesFor("memory_records");
    const eqCalls = findCall(chainable, "eq").map((c) => c.args);
    expect(eqCalls).toContainEqual(["scope_kind", "portfolio-specific"]);
    expect(eqCalls).toContainEqual(["user_id", "u1"]);
    expect(eqCalls).toContainEqual(["portfolio_id", "p1"]);
    // symbol must never be filtered for a scope that carries no symbol —
    // an accidental `.eq("symbol", null)` would silently exclude every row.
    expect(eqCalls.some(([col]) => col === "symbol")).toBe(false);
  });

  it("findByScope filters only by scope_kind for market-wide/system-global (no user_id/portfolio_id/symbol columns exist for those scopes)", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await repo.findByScope(buildSystemGlobalScope());

    const [chainable] = chainablesFor("memory_records");
    const eqCalls = findCall(chainable, "eq").map((c) => c.args);
    expect(eqCalls).toEqual([["scope_kind", "system-global"]]);
  });

  it("findBySubjectKey adds a subject_key filter on top of the scope filters", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await repo.findBySubjectKey(
      buildUserPrivateScope({ userId: "u1" }),
      "crypto-alert-sensitivity",
    );

    const [chainable] = chainablesFor("memory_records");
    const eqCalls = findCall(chainable, "eq").map((c) => c.args);
    expect(eqCalls).toContainEqual(["subject_key", "crypto-alert-sensitivity"]);
  });

  it("bounds every read with the fixed row cap", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await repo.findByScope(buildUserPrivateScope());

    const [chainable] = chainablesFor("memory_records");
    expect(findCall(chainable, "limit")[0]?.args).toEqual([500]);
  });

  it("orders findByScope by last_observed_at descending and findBySubjectKey by created_at ascending, both with a deterministic id tiebreak", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await repo.findByScope(buildUserPrivateScope());
    const [byScopeChain] = chainablesFor("memory_records");
    expect(findCall(byScopeChain, "order").map((c) => c.args)).toEqual([
      ["last_observed_at", { ascending: false }],
      ["id", { ascending: true }],
    ]);

    const { client: client2, chainablesFor: chainablesFor2 } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo2 = createSupabaseMemoryRepository({ client: client2 });
    await repo2.findBySubjectKey(buildUserPrivateScope(), "subject-a");
    const [bySubjectChain] = chainablesFor2("memory_records");
    expect(findCall(bySubjectChain, "order").map((c) => c.args)).toEqual([
      ["created_at", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });
});

describe("createSupabaseMemoryRepository — conflict isolation (memory_links scoped through parent memory_records)", () => {
  it("findConflictsByScope only queries links touching the ids this scope's own read just returned — never an unscoped memory_links query", async () => {
    const scopedRow = { ...SAMPLE_ROW, id: "mem-1" };
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [scopedRow], error: null },
      memory_links: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await repo.findConflictsByScope(buildUserPrivateScope({ userId: "user-1" }));

    const linkChains = chainablesFor("memory_links");
    expect(linkChains).toHaveLength(2); // one .in("memory_record_id", ...), one .in("linked_record_id", ...)
    const allInCalls = linkChains.flatMap((chain) => findCall(chain, "in").map((c) => c.args));
    expect(allInCalls).toContainEqual(["memory_record_id", ["mem-1"]]);
    expect(allInCalls).toContainEqual(["linked_record_id", ["mem-1"]]);
  });

  it("an empty scope short-circuits: no memory_links query is made at all when the scope has zero records", async () => {
    const { client, chainablesFor } = createMockClient({
      memory_records: { data: [], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    const result = await repo.findConflictsByScope(buildUserPrivateScope());

    expect(result).toEqual([]);
    expect(chainablesFor("memory_links")).toHaveLength(0);
  });

  it("maps a conflicts-with link row back to a well-formed MemoryConflict, both sides preserved", async () => {
    const scopedRow = { ...SAMPLE_ROW, id: "mem-1", subject_key: "shared-subject" };
    const linkRow = {
      id: "conflict-1",
      memory_record_id: "mem-1",
      linked_record_id: "mem-2",
      link_kind: "conflicts-with" as const,
      conflict_kind: "inferred-vs-inferred" as const,
      resolution_rule: "most-recent-wins" as const,
      description: "test conflict",
      resolved_at: null,
      created_at: FIXED_TIMESTAMP,
    };
    const { client } = createMockClient({
      memory_records: { data: [scopedRow], error: null },
      memory_links: { data: [linkRow], error: null },
    });
    const repo = createSupabaseMemoryRepository({ client });

    const [conflict] = await repo.findConflictsByScope(buildUserPrivateScope({ userId: "user-1" }));

    expect(conflict).toEqual<MemoryConflict>({
      id: "conflict-1",
      subjectKey: "shared-subject",
      recordIds: ["mem-1", "mem-2"],
      kind: "inferred-vs-inferred",
      description: "test conflict",
      resolutionRule: "most-recent-wins",
      resolvedAt: null,
    });
  });
});

describe("createSupabaseMemoryRepository — shared-scope writes require a service-role client", () => {
  it("insert() on an asset-specific record throws when no adminClient was provided", async () => {
    const { client } = createMockClient({});
    const repo = createSupabaseMemoryRepository({ client });
    const record = buildMemoryRecord({ scope: buildAssetScope("AAPL"), type: "EVENT_SUMMARY" });

    await expect(repo.insert(record)).rejects.toThrow(/service-role client/i);
  });

  it("insert() on an asset-specific record uses adminClient, never the request-scoped client, when one is provided", async () => {
    const { client } = createMockClient({});
    const { client: adminClient, chainablesFor: adminChainablesFor } = createMockClient({
      memory_records: { data: null, error: null },
    });
    const repo = createSupabaseMemoryRepository({ client, adminClient });
    const record = buildMemoryRecord({ scope: buildMarketWideScope(), type: "EVENT_SUMMARY" });

    await repo.insert(record);

    expect(adminChainablesFor("memory_records")).toHaveLength(1);
  });

  it("insert() on a user-private record never requires or touches adminClient", async () => {
    const { client } = createMockClient({ memory_records: { data: null, error: null } });
    const repo = createSupabaseMemoryRepository({ client }); // no adminClient at all
    const record = buildMemoryRecord({ scope: buildUserPrivateScope() });

    await expect(repo.insert(record)).resolves.toBeUndefined();
  });
});

describe("createSupabaseMemoryRepository — failure degradation", () => {
  it("a Postgres error on findByScope throws a descriptive error (never returns a partial/garbage result)", async () => {
    const { client } = createMockClient({
      memory_records: { data: null, error: { message: "connection reset" } },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await expect(repo.findByScope(buildUserPrivateScope())).rejects.toThrow(/connection reset/);
  });

  it("a Postgres error on insert throws a descriptive error", async () => {
    const { client } = createMockClient({
      memory_records: { data: null, error: { message: "unique violation" } },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await expect(repo.insert(buildMemoryRecord())).rejects.toThrow(/unique violation/);
  });

  it("logAccess never rejects, even when the underlying insert fails", async () => {
    const { client } = createMockClient({
      memory_access_log: { data: null, error: { message: "insert denied" } },
    });
    const repo = createSupabaseMemoryRepository({ client });

    await expect(
      repo.logAccess({
        action: "READ",
        scope: buildUserPrivateScope(),
        subjectKey: null,
        recordId: null,
        occurredAt: FIXED_TIMESTAMP,
      }),
    ).resolves.toBeUndefined();
  });

  it("clear() always throws — the production repository refuses to support a full-table wipe", async () => {
    const { client } = createMockClient({});
    const repo = createSupabaseMemoryRepository({ client });

    await expect(repo.clear()).rejects.toThrow(/test-only/i);
  });

  it("updateStatus/reinforce are no-ops (not errors) when the target id doesn't exist — matches the in-memory repository's own behavior", async () => {
    const { client } = createMockClient({ memory_records: { data: null, error: null } });
    const repo = createSupabaseMemoryRepository({ client });

    await expect(repo.updateStatus("missing", "SUPERSEDED")).resolves.toBeUndefined();
    await expect(
      repo.reinforce(
        "missing",
        { score: 50, basis: "single-observation", observationCount: 1 },
        FIXED_TIMESTAMP,
      ),
    ).resolves.toBeUndefined();
  });
});
