import type { MemoryRecord, MemoryStatus } from "@/features/memory-engine/types";

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

export type DecayResult = {
  effectiveConfidence: number;
  effectiveStatus: MemoryStatus;
};

const TERMINAL_STATUSES: MemoryStatus[] = [
  "SUPERSEDED",
  "CONFLICTED",
  "ARCHIVED",
  "EXPIRED",
  "DELETED",
];

/**
 * Pure, clock-injected decay computation — never reads `Date.now()` itself,
 * so the same `(record, now)` pair always produces the same result no
 * matter when it actually runs. Only ever computes a *view* of decay; it
 * never mutates or persists anything — a record's stored status/confidence
 * change only via an explicit write (REINFORCE/SUPERSEDE/CONFLICT), never
 * as a side effect of being read. No background sweep is required for
 * Phase 3A because stale/expired states are derived here, at read time,
 * every time.
 */
export function applyDecay(record: MemoryRecord, now: string): DecayResult {
  if (TERMINAL_STATUSES.includes(record.status)) {
    return { effectiveConfidence: record.confidence.score, effectiveStatus: record.status };
  }

  const ageDays = Math.max(0, (Date.parse(now) - Date.parse(record.lastObservedAt)) / MS_PER_DAY);
  const { halfLifeDays, floorConfidence, staleAfterDays, expireAfterDays } = record.decayPolicy;

  let effectiveConfidence = record.confidence.score;
  if (halfLifeDays !== null && halfLifeDays > 0) {
    const decayed = record.confidence.score * Math.pow(0.5, ageDays / halfLifeDays);
    effectiveConfidence = Math.max(floorConfidence, decayed);
  }
  effectiveConfidence = Math.round(clamp(effectiveConfidence));

  // PRIOR_RESEARCH (and any future type carrying an authoritative external
  // expiry) is governed by that explicit timestamp, never by the relative
  // day-count math above — this mirrors ResearchResult.expiresAt verbatim
  // rather than re-deriving a second, possibly-inconsistent clock.
  if (record.explicitExpiresAt !== null) {
    if (Date.parse(now) >= Date.parse(record.explicitExpiresAt)) {
      return { effectiveConfidence, effectiveStatus: "EXPIRED" };
    }
    return { effectiveConfidence, effectiveStatus: record.status };
  }

  if (expireAfterDays !== null && ageDays >= expireAfterDays) {
    return { effectiveConfidence, effectiveStatus: "EXPIRED" };
  }
  if (staleAfterDays !== null && ageDays >= staleAfterDays) {
    return { effectiveConfidence, effectiveStatus: "STALE" };
  }
  return { effectiveConfidence, effectiveStatus: "ACTIVE" };
}
