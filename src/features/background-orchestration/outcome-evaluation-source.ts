import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { EvaluateSituationInput } from "@/features/outcome-evaluation/service";

/**
 * Final Production Wiring Phase — the daily `OUTCOME_EVALUATION` job's
 * cross-user situation source. `radar_situations` is per-user/RLS-scoped
 * (unlike `global_candidates`), and no existing `RadarRepository` method
 * reads across every user at once (that interface is deliberately
 * user-scoped for the request/per-user pipeline path — see
 * `radar-engine/in-memory-repository.ts`'s `listSituations(userId)`). This
 * is a small, additive, service-role-only sibling read, never a redesign
 * of that repository interface.
 *
 * Filters to exactly what `evaluateOutcome()` can honestly evaluate —
 * "skips unresolved situations lacking horizon data" (Phase 12):
 * - a situation with no `thesis` (or no thesis horizon) has nothing to
 *   anchor/measure against;
 * - a situation with no `primarySymbol` (a sector/market-wide read) has no
 *   single asset to fetch real closes for.
 * Never invents a horizon/symbol for either case — it simply isn't
 * evaluated this run, honestly.
 */
const MAX_BOUNDED_ROWS = 500;

export async function resolveOutcomeEvaluationInputsForProduction(
  adminClient: SupabaseClient<Database>,
): Promise<EvaluateSituationInput[]> {
  const { data, error } = await adminClient
    .from("radar_situations")
    .select("payload")
    .limit(MAX_BOUNDED_ROWS);
  if (error) {
    throw new Error(`radar_situations outcome-evaluation source read failed: ${error.message}`);
  }

  const situations = (data ?? []).map((row) => row.payload as RadarSituationRecord);
  const evaluable: EvaluateSituationInput[] = [];
  for (const situation of situations) {
    if (!situation.thesis || !situation.thesis.horizon) continue;
    if (!situation.primarySymbol) continue;
    evaluable.push({
      radarSituationId: situation.radarSituationId,
      symbol: situation.primarySymbol,
      expectedDirection: situation.direction,
      horizon: situation.thesis.horizon,
      anchorAt: situation.thesis.sinceAt,
      setupQualityBand: situation.decisionGuidance?.setupQuality.band ?? null,
      causeClassification: situation.cause?.classification ?? null,
      // The record's own `updatedAt` is the honest best-available proxy for
      // "when this situation became invalidated" — Radar evolves each
      // situation in place (upsert), so for a currently-INVALIDATED record
      // that IS the last write, which is the invalidation itself.
      invalidatedAt: situation.lifecycle === "INVALIDATED" ? situation.updatedAt : null,
    });
  }
  return evaluable;
}
