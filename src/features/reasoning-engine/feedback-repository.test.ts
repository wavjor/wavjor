import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createSupabaseReasoningFeedbackRepository } from "@/features/reasoning-engine/feedback-repository";
import type { ReasoningFeedback } from "@/features/reasoning-engine/types";

/**
 * Same minimal hand-rolled `PostgrestFilterBuilder` stand-in as
 * `repository.test.ts`/`memory-engine/repository.test.ts` — kept local. No
 * local Supabase/Docker stack exists here, so these tests verify the
 * repository's own query construction and row mapping — ownership
 * enforcement (a user can never insert/update feedback against another
 * user's `reasoning_results` row) lives entirely in the migration's RLS
 * policies (`20260808010000_reasoning_feedback.sql`), not here.
 */
type ChainCall = { method: string; args: unknown[] };
type ChainResult = { data: unknown; error: { message: string } | null };

type Chainable = {
  calls: ChainCall[];
  select: (...args: unknown[]) => Chainable;
  eq: (...args: unknown[]) => Chainable;
  upsert: (...args: unknown[]) => Chainable;
  single: () => Promise<ChainResult>;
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
  chainable.upsert = record("upsert");
  chainable.single = () => {
    calls.push({ method: "single", args: [] });
    return Promise.resolve(result);
  };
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

const SAMPLE_ROW = {
  id: "fb-1",
  user_id: "user-1",
  reasoning_result_id: "reasoning-1",
  feedback_type: "HELPFUL" as const,
  note: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

describe("createSupabaseReasoningFeedbackRepository — setReasoningFeedback", () => {
  it("upserts on (user_id, reasoning_result_id) — own feedback create", async () => {
    const { client, chainable } = createMockClient({ data: SAMPLE_ROW, error: null });
    const repo = createSupabaseReasoningFeedbackRepository(client);

    const feedback = await repo.setReasoningFeedback(
      "user-1",
      "reasoning-1",
      "HELPFUL",
      "2026-01-01T00:00:00.000Z",
    );

    const upsertCalls = findCalls(chainable, "upsert");
    expect(upsertCalls).toHaveLength(1);
    expect(upsertCalls[0].args[0]).toEqual({
      user_id: "user-1",
      reasoning_result_id: "reasoning-1",
      feedback_type: "HELPFUL",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    expect(upsertCalls[0].args[1]).toEqual({ onConflict: "user_id,reasoning_result_id" });
    expect(feedback).toEqual<ReasoningFeedback>({
      id: "fb-1",
      userId: "user-1",
      reasoningResultId: "reasoning-1",
      feedbackType: "HELPFUL",
      note: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("a repeat call for the same result changes the feedback_type in the upsert payload — own feedback update", async () => {
    const updatedRow = { ...SAMPLE_ROW, feedback_type: "NOT_HELPFUL" as const };
    const { client, chainable } = createMockClient({ data: updatedRow, error: null });
    const repo = createSupabaseReasoningFeedbackRepository(client);

    const feedback = await repo.setReasoningFeedback(
      "user-1",
      "reasoning-1",
      "NOT_HELPFUL",
      "2026-01-02T00:00:00.000Z",
    );

    const upsertCalls = findCalls(chainable, "upsert");
    expect((upsertCalls[0].args[0] as { feedback_type: string }).feedback_type).toBe(
      "NOT_HELPFUL",
    );
    expect(feedback.feedbackType).toBe("NOT_HELPFUL");
  });

  it("never issues a query against reasoning_results — feedback does not mutate ReasoningResult", async () => {
    const calledTables: string[] = [];
    const chainable = createChainable({ data: SAMPLE_ROW, error: null });
    const client = {
      from: (table: string) => {
        calledTables.push(table);
        return chainable;
      },
    } as unknown as SupabaseClient<Database>;
    const repo = createSupabaseReasoningFeedbackRepository(client);

    await repo.setReasoningFeedback("user-1", "reasoning-1", "HELPFUL", "2026-01-01T00:00:00.000Z");

    expect(calledTables).toEqual(["reasoning_feedback"]);
  });

  it("throws a descriptive error when the upsert fails, never swallowing it", async () => {
    const { client } = createMockClient({ data: null, error: { message: "upsert denied" } });
    const repo = createSupabaseReasoningFeedbackRepository(client);

    await expect(
      repo.setReasoningFeedback("user-1", "reasoning-1", "HELPFUL", "2026-01-01T00:00:00.000Z"),
    ).rejects.toThrow(/upsert denied/);
  });
});

describe("createSupabaseReasoningFeedbackRepository — getReasoningFeedback", () => {
  it("scopes the read to the exact user_id and reasoning_result_id — never a different user's row", async () => {
    const { client, chainable } = createMockClient({ data: SAMPLE_ROW, error: null });
    const repo = createSupabaseReasoningFeedbackRepository(client);

    await repo.getReasoningFeedback("user-1", "reasoning-1");

    expect(findCalls(chainable, "eq")).toEqual([
      { method: "eq", args: ["user_id", "user-1"] },
      { method: "eq", args: ["reasoning_result_id", "reasoning-1"] },
    ]);
  });

  it("returns null (never a fabricated object) when no feedback row exists yet", async () => {
    const { client } = createMockClient({ data: null, error: null });
    const repo = createSupabaseReasoningFeedbackRepository(client);

    const feedback = await repo.getReasoningFeedback("user-1", "reasoning-1");
    expect(feedback).toBeNull();
  });

  it("throws a descriptive error when the read fails", async () => {
    const { client } = createMockClient({ data: null, error: { message: "read denied" } });
    const repo = createSupabaseReasoningFeedbackRepository(client);

    await expect(repo.getReasoningFeedback("user-1", "reasoning-1")).rejects.toThrow(
      /read denied/,
    );
  });
});
