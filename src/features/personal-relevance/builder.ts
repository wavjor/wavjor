import { assessPersonalRelevance } from "@/features/personal-relevance/classifier";
import type {
  PersonalRelevanceHolding,
  PersonalRelevanceProfile,
} from "@/features/personal-relevance/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Market Intelligence V2 Phase 5 — attaches `RadarSituationRecord.personalRelevance`
 * to each already-decided Radar record, following the exact layering pattern
 * `thesis-lifecycle/builder.ts`'s `applyThesisLifecycle` established for
 * Phase 4: a single pass over `evaluateRadarEngine()`'s output, called from
 * `radar-engine/service.ts` alongside (never inside) the frozen pure engine.
 *
 * Every input here is either an already-decided situation fact
 * (`primarySymbol`, `magnitude`, `evidenceQuality`, `isSimulated`,
 * `thesis?.horizon`) or a separate personal input (`holdings`,
 * `watchlistSymbols`, `profile`) — never a re-derivation of Radar/Cause/
 * Thesis's own truth.
 */
export function applyPersonalRelevance(
  records: RadarSituationRecord[],
  holdings: PersonalRelevanceHolding[],
  watchlistSymbols: string[],
  profile: PersonalRelevanceProfile,
): RadarSituationRecord[] {
  return records.map((record) => ({
    ...record,
    personalRelevance: assessPersonalRelevance({
      primarySymbol: record.primarySymbol,
      affectedAssets: record.affectedAssets,
      // A qualifying discovery candidate: real (non-simulated) evidence,
      // an objectively non-zero magnitude, and at least one live
      // supporting evidence item — all already-computed Radar fields, no
      // new threshold invented here.
      isQualifyingOpportunity:
        !record.isSimulated &&
        record.magnitude.band !== "NONE" &&
        record.evidenceQuality.liveSupportingCount >= 1,
      magnitudeBand: record.magnitude.band,
      situationHorizon: record.thesis?.horizon ?? null,
      holdings,
      watchlistSymbols,
      profile,
    }),
  }));
}
