import { describe, expect, it } from "vitest";
import {
  listEligibleUserIdsForPeriodicEvaluation,
  PERIODIC_EVALUATION_BATCH_LIMIT,
  type TrustedSupabaseClient,
} from "@/features/background-orchestration/eligible-users";

/**
 * Same "minimal fluent stub" convention as `investment-profile/service.test.ts`
 * — every chain method returns the query itself; the query is directly
 * awaitable (thenable) so a bare `await query` at the end of the real
 * function resolves to `{ data, error }`.
 */
function stubClient(
  result: { data: unknown; error: { message: string } | null } | { throws: Error },
): { client: TrustedSupabaseClient; calls: Record<string, unknown[]> } {
  const calls: Record<string, unknown[]> = { eq: [], gt: [], order: [], limit: [] };
  const query: PromiseLike<{ data: unknown; error: { message: string } | null }> & {
    select: (...args: unknown[]) => typeof query;
    eq: (...args: unknown[]) => typeof query;
    gt: (...args: unknown[]) => typeof query;
    order: (...args: unknown[]) => typeof query;
    limit: (...args: unknown[]) => typeof query;
    then: PromiseLike<unknown>["then"];
  } = {
    select: () => query,
    eq: (...args: unknown[]) => {
      calls.eq.push(args);
      return query;
    },
    gt: (...args: unknown[]) => {
      calls.gt.push(args);
      return query;
    },
    order: (...args: unknown[]) => {
      calls.order.push(args);
      return query;
    },
    limit: (...args: unknown[]) => {
      calls.limit.push(args);
      return query;
    },
    then: (resolve, reject) => {
      if ("throws" in result) throw result.throws;
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return { client: { from: () => query } as unknown as TrustedSupabaseClient, calls };
}

describe("listEligibleUserIdsForPeriodicEvaluation", () => {
  it("returns onboarded users and the cursor for the next page", async () => {
    const { client } = stubClient({
      data: [{ id: "user-1" }, { id: "user-2" }],
      error: null,
    });
    const page = await listEligibleUserIdsForPeriodicEvaluation(client);
    expect(page).toEqual({ userIds: ["user-1", "user-2"], nextCursor: "user-2" });
  });

  it("filters to onboarding_complete = true", async () => {
    const { client, calls } = stubClient({ data: [], error: null });
    await listEligibleUserIdsForPeriodicEvaluation(client);
    expect(calls.eq).toContainEqual(["onboarding_complete", true]);
  });

  it("passes a cursor as a keyset gt() filter", async () => {
    const { client, calls } = stubClient({ data: [], error: null });
    await listEligibleUserIdsForPeriodicEvaluation(client, { cursor: "user-5" });
    expect(calls.gt).toContainEqual(["id", "user-5"]);
  });

  it("omits the cursor filter entirely on the first page", async () => {
    const { client, calls } = stubClient({ data: [], error: null });
    await listEligibleUserIdsForPeriodicEvaluation(client);
    expect(calls.gt).toEqual([]);
  });

  it("is bounded — always passes a limit, defaulting to the documented constant", async () => {
    const { client, calls } = stubClient({ data: [], error: null });
    await listEligibleUserIdsForPeriodicEvaluation(client);
    expect(calls.limit).toContainEqual([PERIODIC_EVALUATION_BATCH_LIMIT]);
  });

  it("respects an explicit smaller limit override", async () => {
    const { client, calls } = stubClient({ data: [], error: null });
    await listEligibleUserIdsForPeriodicEvaluation(client, { limit: 5 });
    expect(calls.limit).toContainEqual([5]);
  });

  it("an empty page has a null nextCursor — never a fabricated one", async () => {
    const { client } = stubClient({ data: [], error: null });
    const page = await listEligibleUserIdsForPeriodicEvaluation(client);
    expect(page).toEqual({ userIds: [], nextCursor: null });
  });

  it("a query error degrades to an empty page, never throws", async () => {
    const { client } = stubClient({ data: null, error: { message: "connection reset" } });
    await expect(listEligibleUserIdsForPeriodicEvaluation(client)).resolves.toEqual({
      userIds: [],
      nextCursor: null,
    });
  });

  it("a thrown connection failure degrades to an empty page, never propagates", async () => {
    const { client } = stubClient({ throws: new Error("network down") });
    await expect(listEligibleUserIdsForPeriodicEvaluation(client)).resolves.toEqual({
      userIds: [],
      nextCursor: null,
    });
  });
});
