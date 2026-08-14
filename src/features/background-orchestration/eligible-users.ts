import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Always-On Fix V1 Phase 4/5 — who gets the periodic evaluation heartbeat,
 * resolved with a deterministic, bounded, cursor-paginated query (never an
 * unbounded all-users scan). Eligibility criterion: `onboarding_complete =
 * true` on `profiles` — the same flag `middleware.ts` already uses as "this
 * is a real, fully-set-up account," not an invented billing/plan rule.
 * Personal Investment Profile V2 completeness is deliberately NOT a
 * criterion (Phase 26): background monitoring must work for every
 * onboarded user regardless of how much of their investment profile they
 * filled in.
 *
 * Keyset pagination on `id` (a uuid — comparison is only used for stable,
 * deterministic ordering, never semantic meaning) rather than
 * offset/limit: safe under concurrent inserts, and cheap to resume from a
 * cursor if a future phase needs to page across multiple ticks. At current
 * production scale (a handful of users) one bounded page comfortably
 * covers everyone in a single call; `PERIODIC_EVALUATION_BATCH_LIMIT` is
 * the one knob to raise as real user volume grows — same "operational
 * tuning, not a locked constant" convention as `MAX_SHARED_WATCH_SYMBOLS`/
 * `DEFAULT_DUE_JOB_LIMIT`.
 */

export type TrustedSupabaseClient = SupabaseClient<Database>;

/** Bounded batch per periodic-scheduling tick. Raise freely as real onboarded-user volume grows — nothing else in the architecture assumes this exact number. */
export const PERIODIC_EVALUATION_BATCH_LIMIT = 200;

export type EligibleUsersPage = {
  userIds: string[];
  /** The last id in this page — pass as `cursor` to fetch the next page. `null` when this page was empty (nothing left, or nothing to page from). */
  nextCursor: string | null;
};

/**
 * Never throws: a query failure degrades to an empty page (the scheduler
 * simply enqueues nothing this tick) rather than blocking the rest of
 * `runOrchestrationTrigger()`'s already-due work.
 */
export async function listEligibleUserIdsForPeriodicEvaluation(
  client: TrustedSupabaseClient,
  params: { cursor?: string | null; limit?: number } = {},
): Promise<EligibleUsersPage> {
  const limit = params.limit ?? PERIODIC_EVALUATION_BATCH_LIMIT;
  try {
    let query = client
      .from("profiles")
      .select("id")
      .eq("onboarding_complete", true)
      .order("id", { ascending: true })
      .limit(limit);
    if (params.cursor) query = query.gt("id", params.cursor);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const userIds = (data ?? []).map((row) => row.id);
    return { userIds, nextCursor: userIds.length > 0 ? userIds[userIds.length - 1] : null };
  } catch (error) {
    console.error(
      "[background-orchestration/eligible-users] listing eligible users failed — enqueueing nothing this tick",
      error,
    );
    return { userIds: [], nextCursor: null };
  }
}
