import { describe, expect, it } from "vitest";
import {
  getLastSuccessfulUserEvaluationAt,
  listRecentlySucceededUserIds,
  type TrustedSupabaseClient,
} from "@/features/background-orchestration/heartbeat";

function stubSingleClient(
  result: { data: unknown; error: { message: string } | null } | { throws: Error },
): { client: TrustedSupabaseClient; eqCalls: unknown[][] } {
  const eqCalls: unknown[][] = [];
  const query = {
    select: () => query,
    eq: (...args: unknown[]) => {
      eqCalls.push(args);
      return query;
    },
    order: () => query,
    limit: () => query,
    maybeSingle: async () => {
      if ("throws" in result) throw result.throws;
      return result;
    },
  };
  return { client: { from: () => query } as unknown as TrustedSupabaseClient, eqCalls };
}

function stubListClient(
  result: { data: unknown; error: { message: string } | null } | { throws: Error },
): { client: TrustedSupabaseClient; eqCalls: unknown[][]; inCalls: unknown[][]; gteCalls: unknown[][] } {
  const eqCalls: unknown[][] = [];
  const inCalls: unknown[][] = [];
  const gteCalls: unknown[][] = [];
  const query = {
    select: () => query,
    eq: (...args: unknown[]) => {
      eqCalls.push(args);
      return query;
    },
    in: (...args: unknown[]) => {
      inCalls.push(args);
      return query;
    },
    gte: (...args: unknown[]) => {
      gteCalls.push(args);
      return query;
    },
    limit: () => query,
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => {
      if ("throws" in result) throw result.throws;
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return { client: { from: () => query } as unknown as TrustedSupabaseClient, eqCalls, inCalls, gteCalls };
}

describe("getLastSuccessfulUserEvaluationAt", () => {
  it("returns the stored completion timestamp for a SUCCEEDED row", async () => {
    const { client } = stubSingleClient({ data: { updated_at: "2026-08-14T09:00:00.000Z" }, error: null });
    await expect(getLastSuccessfulUserEvaluationAt("user-1", client)).resolves.toBe(
      "2026-08-14T09:00:00.000Z",
    );
  });

  it("scopes the query to USER_EVALUATION, this exact user, and SUCCEEDED only", async () => {
    const { client, eqCalls } = stubSingleClient({ data: null, error: null });
    await getLastSuccessfulUserEvaluationAt("user-1", client);
    expect(eqCalls).toContainEqual(["job_type", "USER_EVALUATION"]);
    expect(eqCalls).toContainEqual(["user_id", "user-1"]);
    expect(eqCalls).toContainEqual(["status", "SUCCEEDED"]);
  });

  it("a user who has never had a successful evaluation returns null — never a fabricated timestamp", async () => {
    const { client } = stubSingleClient({ data: null, error: null });
    await expect(getLastSuccessfulUserEvaluationAt("user-1", client)).resolves.toBeNull();
  });

  it("a query error degrades to null, never throws", async () => {
    const { client } = stubSingleClient({ data: null, error: { message: "column does not exist" } });
    await expect(getLastSuccessfulUserEvaluationAt("user-1", client)).resolves.toBeNull();
  });

  it("a thrown connection failure degrades to null, never propagates", async () => {
    const { client } = stubSingleClient({ throws: new Error("connection reset") });
    await expect(getLastSuccessfulUserEvaluationAt("user-1", client)).resolves.toBeNull();
  });
});

describe("listRecentlySucceededUserIds", () => {
  it("returns the set of user ids with a recent SUCCEEDED USER_EVALUATION", async () => {
    const { client } = stubListClient({
      data: [{ user_id: "user-1" }, { user_id: "user-2" }],
      error: null,
    });
    const result = await listRecentlySucceededUserIds(
      ["user-1", "user-2", "user-3"],
      "2026-08-14T08:55:00.000Z",
      client,
    );
    expect(result).toEqual(new Set(["user-1", "user-2"]));
  });

  it("scopes to USER_EVALUATION/SUCCEEDED, the candidate ids, and the recency window", async () => {
    const { client, eqCalls, inCalls, gteCalls } = stubListClient({ data: [], error: null });
    await listRecentlySucceededUserIds(["user-1"], "2026-08-14T08:55:00.000Z", client);
    expect(eqCalls).toContainEqual(["job_type", "USER_EVALUATION"]);
    expect(eqCalls).toContainEqual(["status", "SUCCEEDED"]);
    expect(inCalls).toContainEqual(["user_id", ["user-1"]]);
    expect(gteCalls).toContainEqual(["updated_at", "2026-08-14T08:55:00.000Z"]);
  });

  it("an empty candidate list short-circuits to an empty set without querying", async () => {
    const { client } = stubListClient({ data: [], error: null });
    const result = await listRecentlySucceededUserIds([], "2026-08-14T08:55:00.000Z", client);
    expect(result).toEqual(new Set());
  });

  it("a query error degrades to an empty set (fails open — never skips a user incorrectly)", async () => {
    const { client } = stubListClient({ data: null, error: { message: "timeout" } });
    await expect(
      listRecentlySucceededUserIds(["user-1"], "2026-08-14T08:55:00.000Z", client),
    ).resolves.toEqual(new Set());
  });

  it("a thrown connection failure degrades to an empty set, never propagates", async () => {
    const { client } = stubListClient({ throws: new Error("network down") });
    await expect(
      listRecentlySucceededUserIds(["user-1"], "2026-08-14T08:55:00.000Z", client),
    ).resolves.toEqual(new Set());
  });
});
