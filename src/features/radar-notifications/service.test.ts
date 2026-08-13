import { describe, expect, it, vi } from "vitest";
import {
  notifyRadarTransitions,
  createServiceRoleWriteRadarNotification,
} from "@/features/radar-notifications/service";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

describe("radar-notifications/service — notifyRadarTransitions", () => {
  it("1. writes exactly one notification per detected candidate", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING", sinceAt: "2026-08-12T00:00:00.000Z" }),
    });
    const writeNotification = vi.fn(async () => ({ created: true }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [{ previous, current }],
      writeNotification,
    });

    expect(writeNotification).toHaveBeenCalledTimes(1);
    expect(result.candidateCount).toBe(1);
    expect(result.createdCount).toBe(1);
    expect(result.skippedCount).toBe(0);
  });

  it("2. a duplicate write (dedup gate already satisfied at the DB boundary) counts as skipped, not an error", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
    });
    const writeNotification = vi.fn(async () => ({ created: false }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [{ previous, current }],
      writeNotification,
    });

    expect(result.createdCount).toBe(0);
    expect(result.skippedCount).toBe(1);
  });

  it("3. no meaningful transitions -> no writes attempted at all", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const writeNotification = vi.fn(async () => ({ created: true }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [{ previous, current }],
      writeNotification,
    });

    expect(writeNotification).not.toHaveBeenCalled();
    expect(result.candidateCount).toBe(0);
  });

  it("4. multiple situations in one run are each detected independently", async () => {
    const a = {
      previous: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:AAA",
        thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
      current: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:AAA",
        thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
      }),
    };
    const b = {
      previous: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:BBB",
        thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      }),
      current: buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:BBB",
        thesis: buildThesisSnapshot({ state: "WEAKENING" }),
      }),
    };
    const writeNotification = vi.fn(async () => ({ created: true }));

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [a, b],
      writeNotification,
    });

    expect(result.candidateCount).toBe(2);
    expect(writeNotification).toHaveBeenCalledTimes(2);
  });
});

describe("radar-notifications/service — createServiceRoleWriteRadarNotification", () => {
  function stubAdminClient(result: {
    data: { id: string }[] | null;
    error: { message: string } | null;
  }): SupabaseClient<Database> {
    const query = {
      upsert: () => query,
      select: async () => result,
    };
    return { from: () => query } as unknown as SupabaseClient<Database>;
  }

  it("1. a genuine new write reports created: true", async () => {
    const client = stubAdminClient({ data: [{ id: "n1" }], error: null });
    const write = createServiceRoleWriteRadarNotification(client);
    const result = await write("user-1", {
      sourceEventId: "radar-thesis:radar:1:CONFIRMING:2026-08-12T00:00:00.000Z",
      radarSituationId: "radar:1",
      symbol: "AAPL",
      kind: "THESIS_STATE",
      title: "AAPL setup update",
      message: "AAPL: Early setup -> Confirming",
    });
    expect(result).toEqual({ created: true });
  });

  it("2. a dedup-gated duplicate (ignoreDuplicates returns no row) reports created: false, not an error", async () => {
    const client = stubAdminClient({ data: [], error: null });
    const write = createServiceRoleWriteRadarNotification(client);
    const result = await write("user-1", {
      sourceEventId: "radar-thesis:radar:1:CONFIRMING:2026-08-12T00:00:00.000Z",
      radarSituationId: "radar:1",
      symbol: "AAPL",
      kind: "THESIS_STATE",
      title: "AAPL setup update",
      message: "AAPL: Early setup -> Confirming",
    });
    expect(result).toEqual({ created: false });
  });

  it("3. a genuine write error throws (never silently swallowed)", async () => {
    const client = stubAdminClient({ data: null, error: { message: "constraint violation" } });
    const write = createServiceRoleWriteRadarNotification(client);
    await expect(
      write("user-1", {
        sourceEventId: "radar-thesis:radar:1:CONFIRMING:2026-08-12T00:00:00.000Z",
        radarSituationId: "radar:1",
        symbol: "AAPL",
        kind: "THESIS_STATE",
        title: "AAPL setup update",
        message: "AAPL: Early setup -> Confirming",
      }),
    ).rejects.toThrow("constraint violation");
  });

  it("4. the exact write contract: user_id + a non-null source_event_id are always sent, and onConflict targets (user_id, source_event_id) with ignoreDuplicates", async () => {
    const upsertArgs: unknown[] = [];
    const conflictArgs: unknown[] = [];
    const query = {
      upsert: (payload: unknown, opts: unknown) => {
        upsertArgs.push(payload);
        conflictArgs.push(opts);
        return query;
      },
      select: async () => ({ data: [{ id: "n1" }], error: null }),
    };
    const client = { from: () => query } as unknown as Parameters<
      typeof createServiceRoleWriteRadarNotification
    >[0];
    const write = createServiceRoleWriteRadarNotification(client);
    await write("user-1", {
      sourceEventId: "radar-thesis:radar:1:CONFIRMING:2026-08-12T00:00:00.000Z",
      radarSituationId: "radar:1",
      symbol: "AAPL",
      kind: "THESIS_STATE",
      title: "AAPL setup update",
      message: "AAPL: Early setup -> Confirming",
    });
    expect(upsertArgs[0]).toMatchObject({
      user_id: "user-1",
      source_event_id: "radar-thesis:radar:1:CONFIRMING:2026-08-12T00:00:00.000Z",
    });
    expect(conflictArgs[0]).toEqual({
      onConflict: "user_id,source_event_id",
      ignoreDuplicates: true,
    });
  });

  it("5. Radar Notifications Production Bugfix — a second identical write (same source_event_id) against a correctly-behaving server dedupes to created:false, never a duplicate row", async () => {
    // Simulates the FIXED schema's real Postgres semantics — a full,
    // non-partial unique index means the second upsert with the same
    // (user_id, source_event_id) succeeds at the SQL level but returns no
    // row (ignoreDuplicates), never a 42P10 conflict-target error.
    const rows = new Map<string, { id: string }>();
    const query = {
      upsert(payload: { user_id: string; source_event_id: string }) {
        const key = `${payload.user_id}:${payload.source_event_id}`;
        if (rows.has(key)) {
          this._result = { data: [], error: null }; // ignoreDuplicates: no row returned
        } else {
          const row = { id: `n-${rows.size + 1}` };
          rows.set(key, row);
          this._result = { data: [row], error: null };
        }
        return this;
      },
      select: async function () {
        return this._result;
      },
      _result: null as { data: unknown[]; error: null } | null,
    };
    const client = { from: () => query } as unknown as Parameters<
      typeof createServiceRoleWriteRadarNotification
    >[0];
    const write = createServiceRoleWriteRadarNotification(client);
    const candidate = {
      sourceEventId: "radar-thesis:radar:1:CONFIRMING:2026-08-12T00:00:00.000Z",
      radarSituationId: "radar:1",
      symbol: "AAPL",
      kind: "THESIS_STATE" as const,
      title: "AAPL setup update",
      message: "AAPL: Early setup -> Confirming",
    };
    const first = await write("user-1", candidate);
    const second = await write("user-1", candidate);
    expect(first).toEqual({ created: true });
    expect(second).toEqual({ created: false });
  });
});

describe("radar-notifications/service — notifyRadarTransitions per-candidate write isolation (Radar Notifications Production Bugfix)", () => {
  it("6. one candidate's write throwing does not prevent the OTHER candidates in the same run from being attempted", async () => {
    const a = {
      previous: buildRadarSituationRecordFixture({
        radarSituationId: "radar:a",
        thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
      }),
      current: buildRadarSituationRecordFixture({
        radarSituationId: "radar:a",
        thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
      }),
    };
    const b = {
      previous: buildRadarSituationRecordFixture({
        radarSituationId: "radar:b",
        thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      }),
      current: buildRadarSituationRecordFixture({
        radarSituationId: "radar:b",
        thesis: buildThesisSnapshot({ state: "WEAKENING" }),
      }),
    };
    let calls = 0;
    const writeNotification = vi.fn(async (_userId: string, candidate: { radarSituationId: string }) => {
      calls += 1;
      if (candidate.radarSituationId === "radar:a") {
        throw new Error("database error: 42P10");
      }
      return { created: true };
    });

    const result = await notifyRadarTransitions({
      userId: "user-1",
      transitions: [a, b],
      writeNotification,
    });

    expect(calls).toBe(2); // both attempted — the throw on "a" never blocked "b"
    expect(result.candidateCount).toBe(2);
    expect(result.createdCount).toBe(1); // only "b" succeeded
    expect(result.skippedCount).toBe(1);
  });

  it("7. notifyRadarTransitions itself never throws even when every write fails", async () => {
    const previous = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
    });
    const writeNotification = vi.fn(async () => {
      throw new Error("database error: 42P10");
    });

    await expect(
      notifyRadarTransitions({
        userId: "user-1",
        transitions: [{ previous, current }],
        writeNotification,
      }),
    ).resolves.toEqual({ candidateCount: 1, createdCount: 0, skippedCount: 1 });
  });
});
