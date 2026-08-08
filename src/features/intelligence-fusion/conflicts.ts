import type { FinancialEvent, FinancialEventDirection } from "@/features/event-intelligence/types";
import type { FusionConflict, FusionConflictType } from "@/features/intelligence-fusion/types";

/**
 * Phase 5H — deterministic tension detection (Fusion Rule #3). A conflict
 * records that evidence does not ALIGN; it never claims a source is false,
 * and it never "corrects" one side with the other (Rule #5: a negative
 * event beside a positive price move keeps BOTH, with this tension on
 * record).
 */

/** True only for a genuine directional opposition — UNKNOWN/MIXED against anything is uncertainty, not tension. */
export function directionsOppose(a: FinancialEventDirection, b: FinancialEventDirection): boolean {
  return (a === "POSITIVE" && b === "NEGATIVE") || (a === "NEGATIVE" && b === "POSITIVE");
}

/** The tensions one associated event can raise against an observed move: direction opposition, and event timing that isn't established as current. */
export function detectEventTensions(
  event: FinancialEvent,
  moveDirection: FinancialEventDirection,
  moveEvidenceRefId: string | null,
): FusionConflict[] {
  const conflicts: FusionConflict[] = [];
  if (directionsOppose(event.direction, moveDirection)) {
    conflicts.push({
      type: "DIRECTION_MISMATCH",
      evidenceRefIds: moveEvidenceRefId ? [event.id, moveEvidenceRefId] : [event.id],
      reasonCode: "event-direction-vs-move-direction",
    });
  }
  if (event.novelty !== "NEW") {
    conflicts.push({
      type: "TIME_MISMATCH",
      evidenceRefIds: [event.id],
      reasonCode: "event-timing-not-established-as-current",
    });
  }
  return conflicts;
}

const CONFLICT_TYPE_PRIORITY: Record<FusionConflictType, number> = {
  DIRECTION_MISMATCH: 0,
  SCOPE_MISMATCH: 1,
  TIME_MISMATCH: 2,
  EVIDENCE_GAP: 3,
};

/** Deterministic ordering + cap: hardest tension first, reasonCode tie-break — never insertion order. */
export function sortAndCapConflicts(conflicts: FusionConflict[], cap: number): FusionConflict[] {
  return [...conflicts]
    .sort(
      (a, b) =>
        CONFLICT_TYPE_PRIORITY[a.type] - CONFLICT_TYPE_PRIORITY[b.type] ||
        a.reasonCode.localeCompare(b.reasonCode),
    )
    .slice(0, cap);
}
