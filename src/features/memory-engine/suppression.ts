import type { MemoryTrend } from "@/features/memory-engine/types";

/**
 * A view-only prominence hint — never a visibility gate. `level` is how
 * much a caller (Dashboard/Brain ranking) *may* fade a repeated, unchanged
 * finding; `visible` is a structural guarantee it can never be told to
 * fully hide something ("never completely disappear"). Nothing in this
 * module deletes, filters, or drops a finding — it only ever produces a
 * number a caller's own display/ranking logic may choose to apply.
 */
export type SuppressionMetadata = {
  /** 0 = full prominence, up to (but never reaching) MAX_SUPPRESSION_LEVEL. */
  level: number;
  visible: true;
  reason: string;
};

/** Never 1.0 — a finding can fade, but always keeps at least this much prominence. */
export const MAX_SUPPRESSION_LEVEL = 0.85;
/** How much additional fade each extra unchanged occurrence adds. */
const SUPPRESSION_STEP = 0.15;

function clampLevel(value: number): number {
  return Math.min(MAX_SUPPRESSION_LEVEL, Math.max(0, value));
}

/**
 * Gradual fade for a repeated, unchanged (`"recurring"`/`"unchanged"`)
 * finding, keyed off the same `occurrenceCount`/`trend`
 * `recurrence.ts`/`RECURRENCE` payloads already track — never a second,
 * independently-invented counter. A `"worsening"`/`"improving"` trend (a
 * material change in direction) or `"new"` always resets to full
 * prominence immediately, matching "if materially changed, immediately
 * become visible again." `trend: null` (no recurrence history at all) is
 * also full prominence — there's nothing to suppress yet.
 */
export function computeSuppressionMetadata(
  trend: MemoryTrend | null,
  occurrenceCount: number,
): SuppressionMetadata {
  if (trend === null) {
    return { level: 0, visible: true, reason: "no recurrence history" };
  }
  if (trend === "new") {
    return { level: 0, visible: true, reason: "newly observed" };
  }
  if (trend === "worsening" || trend === "improving") {
    return {
      level: 0,
      visible: true,
      reason: `trend changed direction (${trend}) — suppression reset`,
    };
  }

  // trend is "recurring" or "unchanged": fade with repetition, floor at 0
  // occurrences-worth of extra fade (a first observation is never faded).
  const level = clampLevel(Math.max(0, occurrenceCount - 1) * SUPPRESSION_STEP);
  return {
    level,
    visible: true,
    reason: level === 0 ? "first observation" : `repeated ${occurrenceCount}x unchanged`,
  };
}
