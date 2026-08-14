import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Always-On Fix V1 — the durable "when was this user last SUCCESSFULLY
 * evaluated" read. Deliberately reuses `orchestration_jobs` rather than
 * adding a new table (Phase 6 preference A): `completeJob()`
 * (`repository.ts:161-174`) always sets `updated_at: patch.now` on the
 * transition to `status = 'SUCCEEDED'`, and `SUCCEEDED` is a terminal
 * status a job never leaves — so a `USER_EVALUATION` row's `updated_at`,
 * once `SUCCEEDED`, IS its exact completion timestamp, permanently. No join
 * to `orchestration_runs` is needed.
 *
 * This is the SAME query regardless of `triggerReason`
 * (`CHANGE_DRIVEN`/`BOOTSTRAP`/`PERIODIC`) — the heartbeat means "Wavjor
 * evaluated you," not "a periodic tick specifically ran." A change-driven
 * fanout evaluation is just as real a "check" as a periodic one.
 *
 * Advances ONLY on genuine success (Phase 7): a `PENDING`/`RUNNING` job
 * contributes nothing (not yet `SUCCEEDED`), a `FAILED` job contributes
 * nothing (never `SUCCEEDED`), and mere claim/lease activity never touches
 * `status`. This file performs zero writes — read-only by construction.
 */

export type TrustedSupabaseClient = SupabaseClient<Database>;

/** Bounded read discipline, same convention as every other repository query in this feature. */
const MAX_BOUNDED_ROWS = 500;

/**
 * The single most recent successful `USER_EVALUATION` completion for one
 * user — `null` when the user has never had one (a brand-new user, or an
 * outage). Never throws: a query failure degrades to `null` (honestly
 * "unknown/unavailable"), never a fabricated recent timestamp.
 */
export async function getLastSuccessfulUserEvaluationAt(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<string | null> {
  try {
    const { data, error } = await client
      .from("orchestration_jobs")
      .select("updated_at")
      .eq("job_type", "USER_EVALUATION")
      .eq("user_id", userId)
      .eq("status", "SUCCEEDED")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.updated_at ?? null;
  } catch (error) {
    console.error(
      "[background-orchestration/heartbeat] reading last successful evaluation failed — degrading to unavailable",
      error,
    );
    return null;
  }
}

/**
 * Bulk recency check for the periodic scheduler's skip rule (Phase 3): of
 * the given candidate user ids, which ones ALREADY have a `SUCCEEDED`
 * `USER_EVALUATION` (any trigger reason) at or after `sinceIso`? One
 * bounded query for the whole batch, not N+1 — the periodic scheduler uses
 * this to avoid enqueueing a redundant tick for a user a change-driven/
 * bootstrap job just evaluated moments ago. Never throws: a query failure
 * degrades to an empty set (nobody is skipped — the idempotency key still
 * prevents a true duplicate within the same 10-minute bucket, so failing
 * open here only risks one extra real evaluation, never a missed one).
 */
export async function listRecentlySucceededUserIds(
  userIds: string[],
  sinceIso: string,
  client: TrustedSupabaseClient,
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  try {
    const { data, error } = await client
      .from("orchestration_jobs")
      .select("user_id")
      .eq("job_type", "USER_EVALUATION")
      .eq("status", "SUCCEEDED")
      .in("user_id", userIds)
      .gte("updated_at", sinceIso)
      .limit(MAX_BOUNDED_ROWS);
    if (error) throw new Error(error.message);
    return new Set((data ?? []).map((row) => row.user_id).filter((id): id is string => id !== null));
  } catch (error) {
    console.error(
      "[background-orchestration/heartbeat] recency check failed — degrading to nobody-recent (may enqueue an extra evaluation, never miss one)",
      error,
    );
    return new Set();
  }
}
