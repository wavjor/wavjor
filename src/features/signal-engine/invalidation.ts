import type { DirectionComputation } from "@/features/signal-engine/direction";
import { EVIDENCE_STALE_AFTER_HOURS } from "@/features/signal-engine/freshness";
import type {
  SignalEvidenceRef,
  SignalInvalidationCondition,
  SignalUserRelevance,
} from "@/features/signal-engine/types";

/**
 * Invalidation conditions — typed, deterministic, Radar-monitorable. Each
 * condition exists ONLY because a specific piece of supporting evidence (or
 * personal risk context) makes it meaningful, and carries the evidence
 * refIds + parameters needed to explain and later monitor it. Never AI
 * prose. A signal with no determined direction has nothing to invalidate —
 * it is already INSUFFICIENT_EVIDENCE.
 */

export function buildInvalidationConditions(
  computation: DirectionComputation,
  refs: SignalEvidenceRef[],
  relevance: SignalUserRelevance,
): SignalInvalidationCondition[] {
  if (computation.direction === "INSUFFICIENT_EVIDENCE") return [];

  const supporting = refs.filter((ref) => ref.supportStatus === "SUPPORTING");
  const supportingIds = supporting.map((ref) => ref.refId).sort();
  const conditions: SignalInvalidationCondition[] = [];

  const momentumRefs = supporting.filter((ref) => ref.window !== null);
  if (momentumRefs.length > 0) {
    const windows = Array.from(new Set(momentumRefs.map((ref) => ref.window as string))).sort();
    conditions.push({
      type: "MOMENTUM_SUPPORT_LOST",
      evidenceRefIds: momentumRefs.map((ref) => ref.refId).sort(),
      params: { windows: windows.join(",") },
      reasonCode: "invalidation:momentum-window-support",
    });
  }

  const sectorRefs = supporting.filter((ref) => ref.situationType === "SECTOR_MOVE");
  if (sectorRefs.length > 0) {
    conditions.push({
      type: "SECTOR_SUPPORT_LOST",
      evidenceRefIds: sectorRefs.map((ref) => ref.refId).sort(),
      params: {},
      reasonCode: "invalidation:sector-move-support",
    });
  }

  // A verified event in the OPPOSITE direction of the signal would
  // invalidate it — the condition Radar watches for. Only for directional
  // signals; a NEUTRAL read is re-assessed rather than invalidated by an
  // event.
  if (computation.direction === "POSITIVE") {
    conditions.push({
      type: "VERIFIED_NEGATIVE_EVENT",
      evidenceRefIds: supportingIds,
      params: {},
      reasonCode: "invalidation:opposite-direction-event",
    });
  } else if (computation.direction === "NEGATIVE") {
    conditions.push({
      type: "VERIFIED_POSITIVE_EVENT",
      evidenceRefIds: supportingIds,
      params: {},
      reasonCode: "invalidation:opposite-direction-event",
    });
  }

  const macroRefs = supporting.filter((ref) => ref.situationType === "MACRO_SHIFT");
  if (macroRefs.length > 0) {
    conditions.push({
      type: "MACRO_REGIME_CHANGED",
      evidenceRefIds: macroRefs.map((ref) => ref.refId).sort(),
      params: {},
      reasonCode: "invalidation:macro-shift-support",
    });
  }

  if (relevance.tier === "HOLDING" && relevance.assetConcentrationFlag) {
    conditions.push({
      type: "RISK_THRESHOLD_BREACHED",
      evidenceRefIds: [],
      params:
        relevance.positionWeightPercent === null
          ? {}
          : { positionWeightPercent: relevance.positionWeightPercent },
      reasonCode: "invalidation:oversized-held-position",
    });
  }

  const conflictCount = supporting.reduce((sum, ref) => sum + ref.conflictCount, 0);
  if (computation.opposingWeight > 0 || computation.mixedWeight > 0 || conflictCount > 0) {
    conditions.push({
      type: "EVIDENCE_CONFLICT_INCREASED",
      evidenceRefIds: supportingIds,
      params: {
        opposingWeight: computation.opposingWeight,
        mixedWeight: computation.mixedWeight,
        conflictCount,
      },
      reasonCode: "invalidation:existing-evidence-tension",
    });
  }

  // Every directional/neutral signal fails closed on staleness — the one
  // condition that always exists.
  conditions.push({
    type: "CRITICAL_EVIDENCE_STALE",
    evidenceRefIds: supportingIds,
    params: { maxAgeHours: EVIDENCE_STALE_AFTER_HOURS },
    reasonCode: "invalidation:evidence-currency-required",
  });

  return conditions.sort((a, b) => a.type.localeCompare(b.type));
}
