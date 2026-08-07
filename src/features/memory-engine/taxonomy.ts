import type { MemoryDecayPolicy, MemoryScope, MemoryType } from "@/features/memory-engine/types";

/**
 * The single source of truth for per-type defaults. `decay.ts`, `write-policy.ts`,
 * and `ranking.ts` all read from here rather than hardcoding a number of
 * their own — changing a type's behavior means changing one row in this
 * table, never hunting through policy logic.
 */
type TypePolicy = {
  decay: MemoryDecayPolicy;
  /** A write with `candidate.confidence.score` below this is REJECTed outright, before dedup/conflict logic ever runs. */
  minWriteConfidence: number;
  /** Documentation-level guidance only — never enforced by write-policy, which trusts the caller-supplied scope. */
  defaultScopeHint: MemoryScope["kind"][];
};

const TAXONOMY: Record<MemoryType, TypePolicy> = {
  PRIOR_FINDING: {
    decay: { halfLifeDays: 14, floorConfidence: 10, staleAfterDays: 30, expireAfterDays: 90 },
    minWriteConfidence: 0,
    defaultScopeHint: ["portfolio-specific", "asset-specific"],
  },
  PRIOR_RESEARCH: {
    // Expiry is driven by `MemoryRecord.explicitExpiresAt` (mirroring
    // ResearchResult.expiresAt), never by relative day-count decay — see
    // decay.ts. halfLifeDays/staleAfterDays/expireAfterDays intentionally
    // inert here.
    decay: { halfLifeDays: null, floorConfidence: 0, staleAfterDays: null, expireAfterDays: null },
    minWriteConfidence: 0,
    defaultScopeHint: ["asset-specific", "market-wide"],
  },
  RECURRENCE: {
    decay: { halfLifeDays: 21, floorConfidence: 15, staleAfterDays: 45, expireAfterDays: 120 },
    minWriteConfidence: 0,
    defaultScopeHint: ["user-private", "portfolio-specific"],
  },
  EXPLICIT_PREFERENCE: {
    // Never decays: no half-life, never goes stale, never auto-expires.
    decay: { halfLifeDays: null, floorConfidence: 0, staleAfterDays: null, expireAfterDays: null },
    minWriteConfidence: 0,
    defaultScopeHint: ["user-private"],
  },
  INFERRED_PREFERENCE: {
    decay: { halfLifeDays: 30, floorConfidence: 10, staleAfterDays: 60, expireAfterDays: 180 },
    // The one type Phase 3A's "low-confidence inferred preference -> REJECT" rule targets by default.
    minWriteConfidence: 40,
    defaultScopeHint: ["user-private"],
  },
  DISMISSAL: {
    decay: { halfLifeDays: 21, floorConfidence: 10, staleAfterDays: 45, expireAfterDays: 120 },
    minWriteConfidence: 0,
    defaultScopeHint: ["user-private"],
  },
  EVENT_SUMMARY: {
    decay: { halfLifeDays: 60, floorConfidence: 10, staleAfterDays: 120, expireAfterDays: null },
    minWriteConfidence: 0,
    defaultScopeHint: ["asset-specific", "market-wide"],
  },
  SOURCE_RELIABILITY: {
    // A cumulative rollup, not a single decaying observation.
    decay: { halfLifeDays: null, floorConfidence: 0, staleAfterDays: null, expireAfterDays: null },
    minWriteConfidence: 0,
    defaultScopeHint: ["system-global"],
  },
  NEXT_CONSIDERATION_HISTORY: {
    decay: { halfLifeDays: 7, floorConfidence: 5, staleAfterDays: 14, expireAfterDays: 30 },
    minWriteConfidence: 0,
    defaultScopeHint: ["user-private"],
  },
};

export function getDecayPolicy(type: MemoryType): MemoryDecayPolicy {
  return TAXONOMY[type].decay;
}

export function getMinWriteConfidence(type: MemoryType): number {
  return TAXONOMY[type].minWriteConfidence;
}

export function getDefaultScopeHint(type: MemoryType): MemoryScope["kind"][] {
  return TAXONOMY[type].defaultScopeHint;
}

export function allMemoryTypes(): MemoryType[] {
  return Object.keys(TAXONOMY) as MemoryType[];
}
