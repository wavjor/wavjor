import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createSupabaseReasoningRepository } from "@/features/reasoning-engine/repository";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * A minimal hand-rolled stand-in for supabase-js's fluent
 * PostgrestFilterBuilder — same discipline as
 * `memory-engine/repository.test.ts`'s own mock (kept local, not imported,
 * matching this feature's "zero dependency on a sibling feature's test
 * internals" convention). No local Supabase/Docker stack exists in this
 * environment, so these tests verify the repository's own query
 * construction, row mapping, and failure handling — not RLS enforcement
 * itself, which lives entirely in the migration SQL.
 */
type ChainCall = { method: string; args: unknown[] };
type ChainResult = { data: unknown; error: { message: string } | null };

type Chainable = {
  calls: ChainCall[];
  select: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  gt: (...args: unknown[]) => Chainable;
  order: (...args: unknown[]) => Chainable;
  limit: (...args: unknown[]) => Chainable;
  insert: (...args: unknown[]) => Chainable;
  maybeSingle: () => Promise<ChainResult>;
  then: <T>(
    onfulfilled?: ((value: ChainResult) => T) | null,
    onrejected?: ((reason: unknown) => T) | null,
  ) => Promise<T>;
};

function createChainable(result: ChainResult): Chainable {
  const calls: ChainCall[] = [];
  const chainable = {} as Chainable;
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      calls.push({ method, args });
      return chainable;
    };
  chainable.calls = calls;
  chainable.select = record("select");
  chainable.eq = record("eq");
  chainable.gt = record("gt");
  chainable.order = record("order");
  chainable.limit = record("limit");
  chainable.insert = record("insert");
  chainable.maybeSingle = () => {
    calls.push({ method: "maybeSingle", args: [] });
    return Promise.resolve(result);
  };
  chainable.then = (onfulfilled, onrejected) =>
    Promise.resolve(result).then(onfulfilled, onrejected);
  return chainable;
}

function createMockClient(result: ChainResult): {
  client: SupabaseClient<Database>;
  chainable: Chainable;
} {
  const chainable = createChainable(result);
  const client = { from: () => chainable } as unknown as SupabaseClient<Database>;
  return { client, chainable };
}

function findCalls(chainable: Chainable, method: string): ChainCall[] {
  return chainable.calls.filter((c) => c.method === method);
}

function buildReasoningResult(overrides: Partial<ReasoningResult> = {}): ReasoningResult {
  return {
    reasoningId: "reasoning-1",
    requestId: "story:symbol:AAPL",
    findingId: "story:symbol:AAPL",
    mode: "STANDARD",
    status: "COMPLETED",
    primaryConclusion: null,
    alternativeConclusions: [],
    rejectedConclusions: [],
    unresolvedQuestions: [],
    scenarios: [],
    evidenceCoverage: 0,
    supportingEvidenceIds: [],
    conflictingEvidenceIds: [],
    memorySummary: {
      facts: [],
      recurrenceNoted: false,
      priorResearchNoted: false,
      priorDismissalNoted: false,
    },
    materiality: 50,
    timeHorizon: "SHORT_TERM",
    confidence: {
      tier: "HIGH",
      score: 70,
      factors: {
        primaryConclusionResearchConfidence: 70,
        evidenceCoverage: 100,
        contradictionPenalty: 0,
        competingHypothesisPenalty: 0,
        memoryCorroboration: "NONE",
      },
    },
    uncertainty: { level: "LOW", reasons: [], missingEvidence: [] },
    missingEvidence: [],
    nextConsideration: null,
    researchNeeded: null,
    generatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T06:00:00.000Z",
    cacheFingerprint: "reasoning:test-fingerprint",
    deterministicVersion: "reasoning-engine:4A.2",
    failureMetadata: null,
    ...overrides,
  };
}

describe("createSupabaseReasoningRepository — saveReasoningResult", () => {
  it("inserts via the admin client with every field mapped, and the full result as payload (save + read own result: the write half)", async () => {
    const { client: readClient } = createMockClient({ data: null, error: null });
    const { client: adminClient, chainable } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client: readClient, adminClient });
    const result = buildReasoningResult();

    await repo.saveReasoningResult("user-1", result);

    const insertCalls = findCalls(chainable, "insert");
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0].args[0]).toEqual({
      id: "reasoning-1",
      user_id: "user-1",
      finding_id: "story:symbol:AAPL",
      request_id: "story:symbol:AAPL",
      cache_fingerprint: "reasoning:test-fingerprint",
      mode: "STANDARD",
      status: "COMPLETED",
      confidence_tier: "HIGH",
      confidence_score: 70,
      deterministic_version: "reasoning-engine:4A.2",
      payload: result,
      created_at: "2026-01-01T00:00:00.000Z",
      expires_at: "2026-01-01T06:00:00.000Z",
    });
  });

  it("never mutates the ReasoningResult it was given while building the insert row", async () => {
    const { client: readClient } = createMockClient({ data: null, error: null });
    const { client: adminClient, chainable } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client: readClient, adminClient });
    const result = buildReasoningResult();
    const beforeSnapshot = JSON.parse(JSON.stringify(result));

    await repo.saveReasoningResult("user-1", result);

    const insertedRow = findCalls(chainable, "insert")[0].args[0] as { payload: ReasoningResult };
    expect(insertedRow.payload).toBe(result);
    expect(result).toEqual(beforeSnapshot);
  });

  it("throws a descriptive error when the insert fails, never swallowing it", async () => {
    const { client: readClient } = createMockClient({ data: null, error: null });
    const { client: adminClient } = createMockClient({
      data: null,
      error: { message: "insert denied" },
    });
    const repo = createSupabaseReasoningRepository({ client: readClient, adminClient });

    await expect(repo.saveReasoningResult("user-1", buildReasoningResult())).rejects.toThrow(
      /insert denied/,
    );
  });
});

describe("createSupabaseReasoningRepository — getLatestReasoningResult", () => {
  it("scopes the query to the exact user_id and finding_id passed in — never a different user's rows (cross-user isolation)", async () => {
    const result = buildReasoningResult();
    const { client, chainable } = createMockClient({ data: { payload: result }, error: null });
    const { client: adminClient } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client, adminClient });

    await repo.getLatestReasoningResult("user-1", "story:symbol:AAPL", "2026-01-01T03:00:00.000Z");

    expect(findCalls(chainable, "eq")).toEqual([
      { method: "eq", args: ["user_id", "user-1"] },
      { method: "eq", args: ["finding_id", "story:symbol:AAPL"] },
    ]);
  });

  it("filters expired rows at the query level — never fetches a row whose expires_at isn't strictly after `now`", async () => {
    const { client, chainable } = createMockClient({ data: null, error: null });
    const { client: adminClient } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client, adminClient });

    const read = await repo.getLatestReasoningResult(
      "user-1",
      "story:symbol:AAPL",
      "2026-01-01T03:00:00.000Z",
    );

    expect(read).toBeNull();
    expect(findCalls(chainable, "gt")).toEqual([
      { method: "gt", args: ["expires_at", "2026-01-01T03:00:00.000Z"] },
    ]);
  });

  it("is bounded (limit 1) and deterministically ordered (newest created_at first)", async () => {
    const { client, chainable } = createMockClient({ data: null, error: null });
    const { client: adminClient } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client, adminClient });

    await repo.getLatestReasoningResult("user-1", "story:symbol:AAPL", "2026-01-01T03:00:00.000Z");

    expect(findCalls(chainable, "order")).toEqual([
      { method: "order", args: ["created_at", { ascending: false }] },
    ]);
    expect(findCalls(chainable, "limit")).toEqual([{ method: "limit", args: [1] }]);
  });

  it("returns the stored payload verbatim, unmutated (save + read own result: the read half; payload round-trips)", async () => {
    const result = buildReasoningResult({ findingId: "story:symbol:NVDA" });
    const { client } = createMockClient({ data: { payload: result }, error: null });
    const { client: adminClient } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client, adminClient });

    const read = await repo.getLatestReasoningResult(
      "user-1",
      "story:symbol:NVDA",
      "2026-01-01T03:00:00.000Z",
    );

    expect(read).toEqual(result);
  });

  it("returns null (never a fabricated object) when no row matches", async () => {
    const { client } = createMockClient({ data: null, error: null });
    const { client: adminClient } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client, adminClient });

    const read = await repo.getLatestReasoningResult(
      "user-1",
      "story:symbol:AAPL",
      "2026-01-01T03:00:00.000Z",
    );
    expect(read).toBeNull();
  });

  it("throws a descriptive error when the read fails, never silently returning null on a real failure", async () => {
    const { client } = createMockClient({ data: null, error: { message: "read denied" } });
    const { client: adminClient } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningRepository({ client, adminClient });

    await expect(
      repo.getLatestReasoningResult("user-1", "story:symbol:AAPL", "2026-01-01T03:00:00.000Z"),
    ).rejects.toThrow(/read denied/);
  });
});
