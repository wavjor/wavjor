import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { detectRadarTransitions } from "@/features/radar-notifications/detector";
import type { RadarTransitionNotificationCandidate } from "@/features/radar-notifications/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import { createClient } from "@/lib/supabase/server";

/**
 * Market Intelligence V2 Phase 9 — writes notification-worthy Radar
 * transitions into the EXISTING `notifications` table (never a parallel
 * notification store) via `source_event_id` upsert-ignore — the same
 * dedup/relevance/freshness discipline `detector.ts` establishes, made
 * durable: a re-run over the same transition is a guaranteed no-op at the
 * database boundary, not just an in-memory check.
 *
 * `holdings`/`watchlistSymbols` never enter this module at all —
 * `personalRelevance`/`decisionGuidance` are already computed, personalized
 * fields on each `RadarSituationRecord`; this module only detects and
 * writes, it never re-derives relevance.
 */

export type NotificationWriteResult = { created: boolean };

/** Injectable for tests; production default performs the real upsert-ignore write below. */
export type WriteRadarNotification = (
  userId: string,
  candidate: RadarTransitionNotificationCandidate,
) => Promise<NotificationWriteResult>;

async function writeRadarNotification(
  userId: string,
  candidate: RadarTransitionNotificationCandidate,
): Promise<NotificationWriteResult> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .upsert(
      {
        user_id: userId,
        type: "system",
        title: candidate.title,
        message: candidate.message,
        symbol: candidate.symbol,
        source_event_id: candidate.sourceEventId,
      },
      { onConflict: "user_id,source_event_id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(`notifications upsert failed: ${error.message}`);
  // `ignoreDuplicates` returns no row for an already-existing key — an
  // empty result means the dedup gate did its job, not a write failure.
  return { created: (data?.length ?? 0) > 0 };
}

/**
 * Final Production Wiring Phase — the sessionless background pipeline has
 * no request-bound cookie/session, so the default `writeRadarNotification`
 * above (which calls `createClient()`) cannot authenticate as the target
 * user. This is the SAME upsert-ignore write, service-role client only —
 * same dedup guarantee (`source_event_id`), never a parallel write path.
 */
export function createServiceRoleWriteRadarNotification(
  adminClient: SupabaseClient<Database>,
): WriteRadarNotification {
  return async (userId, candidate) => {
    const { data, error } = await adminClient
      .from("notifications")
      .upsert(
        {
          user_id: userId,
          type: "system",
          title: candidate.title,
          message: candidate.message,
          symbol: candidate.symbol,
          source_event_id: candidate.sourceEventId,
        },
        { onConflict: "user_id,source_event_id", ignoreDuplicates: true },
      )
      .select("id");
    if (error) throw new Error(`notifications upsert failed: ${error.message}`);
    return { created: (data?.length ?? 0) > 0 };
  };
}

export type NotifyRadarTransitionsParams = {
  userId: string;
  /** Pairs of (previous, current) for every situation evaluated this run — `previous: null` for a brand-new situation. */
  transitions: { previous: RadarSituationRecord | null; current: RadarSituationRecord }[];
  writeNotification?: WriteRadarNotification;
};

export type NotifyRadarTransitionsResult = {
  candidateCount: number;
  createdCount: number;
  skippedCount: number;
};

export async function notifyRadarTransitions(
  params: NotifyRadarTransitionsParams,
): Promise<NotifyRadarTransitionsResult> {
  const write = params.writeNotification ?? writeRadarNotification;

  const candidates = params.transitions.flatMap(({ previous, current }) =>
    detectRadarTransitions(previous, current),
  );

  let createdCount = 0;
  for (const candidate of candidates) {
    // Radar Notifications Production Bugfix — each write is isolated so one
    // candidate's failure (e.g. a database-level conflict-target mismatch)
    // never silently skips every OTHER candidate this run detected; the
    // batch stays best-effort overall (a write failure here must never fail
    // the pipeline run — that contract is enforced one level up, in
    // `background-orchestration/persistence.ts`'s own try/catch), but is
    // now per-candidate resilient with a structured, attributable log line
    // on failure. Never logs `title`/`message` (free-text) or any secret —
    // only stable, structured identifiers.
    try {
      const result = await write(params.userId, candidate);
      if (result.created) createdCount += 1;
    } catch (error) {
      console.error("[radar-notifications/service] notification write failed", {
        stage: "write",
        errorClass: error instanceof Error ? error.name : typeof error,
        errorMessage: error instanceof Error ? error.message : String(error),
        userId: params.userId,
        radarSituationId: candidate.radarSituationId,
        sourceEventId: candidate.sourceEventId,
        kind: candidate.kind,
        symbol: candidate.symbol,
      });
    }
  }

  return {
    candidateCount: candidates.length,
    createdCount,
    skippedCount: candidates.length - createdCount,
  };
}
