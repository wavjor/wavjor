import { assessDecisionGuidance } from "@/features/decision-guidance/classifier";
import type { RiskProfile } from "@/features/personal-relevance/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Market Intelligence V2 Phase 6 — attaches
 * `RadarSituationRecord.decisionGuidance` to each already-decided Radar
 * record, following the exact layering pattern `personal-relevance/builder.ts`
 * (Phase 5) and `thesis-lifecycle/builder.ts` (Phase 4) established: a
 * single pass, called from `radar-engine/service.ts` AFTER Personal
 * Relevance (this module reads `record.personalRelevance` directly, never
 * recomputes it).
 */
export function applyDecisionGuidance(
  records: RadarSituationRecord[],
  riskProfile: RiskProfile,
): RadarSituationRecord[] {
  return records.map((record) => ({
    ...record,
    decisionGuidance: assessDecisionGuidance({
      isSimulated: record.isSimulated,
      provenance: record.provenance,
      direction: record.direction,
      freshness: record.freshness,
      evidenceQuality: record.evidenceQuality,
      signalLink: record.signalLink,
      cause: record.cause,
      thesis: record.thesis ?? null,
      personalRelevance: record.personalRelevance ?? null,
      riskProfile,
    }),
  }));
}
