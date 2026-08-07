import type {
  MemoryConflict,
  MemoryConflictKind,
  MemoryConflictResolutionRule,
  MemoryRecord,
  MemoryStatus,
  MemoryWriteCandidate,
} from "@/features/memory-engine/types";
import { payloadsEqual } from "@/features/memory-engine/dedup";

/**
 * Pure classifier — decides WHICH of the three recognized disagreement
 * shapes a (candidate, existing) pair is, or `null` if it isn't a
 * recognized conflict shape at all (in which case the caller,
 * `write-policy.ts`, treats it as an ordinary SUPERSEDE). Never decides
 * what to DO about a conflict, never picks a winner, never resolves
 * anything — that judgment stays entirely with `write-policy.ts`'s
 * deterministic resolution table below.
 */
export function classifyConflict(
  candidate: Pick<MemoryWriteCandidate, "type" | "payload">,
  existing: MemoryRecord,
  existingEffectiveStatus: MemoryStatus,
): MemoryConflictKind | null {
  if (payloadsEqual(candidate.payload, existing.payload)) return null;

  const candidateIsExplicit = candidate.type === "EXPLICIT_PREFERENCE";
  const candidateIsInferred = candidate.type === "INFERRED_PREFERENCE";
  const existingIsExplicit = existing.type === "EXPLICIT_PREFERENCE";
  const existingIsInferred = existing.type === "INFERRED_PREFERENCE";

  if ((candidateIsExplicit && existingIsInferred) || (candidateIsInferred && existingIsExplicit)) {
    return "explicit-vs-inferred";
  }
  if (candidateIsInferred && existingIsInferred) {
    return "inferred-vs-inferred";
  }
  if (existingEffectiveStatus === "STALE") {
    return "stale-vs-fresh-disagreement";
  }
  return null;
}

const RESOLUTION_RULES: Record<MemoryConflictKind, MemoryConflictResolutionRule> = {
  "explicit-vs-inferred": "explicit-wins",
  "inferred-vs-inferred": "most-recent-wins",
  "stale-vs-fresh-disagreement": "manual-review-required",
};

function describe(kind: MemoryConflictKind, subjectKey: string): string {
  switch (kind) {
    case "explicit-vs-inferred":
      return `Explicit preference for "${subjectKey}" disagrees with a prior inferred preference.`;
    case "inferred-vs-inferred":
      return `Two inferred-preference observations disagree for "${subjectKey}".`;
    case "stale-vs-fresh-disagreement":
      return `A fresh observation for "${subjectKey}" disagrees with a now-stale prior record.`;
    default: {
      const exhaustive: never = kind;
      throw new Error(`Unknown conflict kind: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/**
 * Builds the audit record for a disagreement — both `recordIds` are always
 * populated (never a single "winner"), sorted so the pair is order-
 * independent for equality/tests. `resolvedAt` is always `null` here:
 * classification/construction never resolves anything; only an explicit
 * later action (out of scope for Phase 3A) sets it.
 */
export function buildConflict(
  newRecord: MemoryRecord,
  existing: MemoryRecord,
  kind: MemoryConflictKind,
  generateId: () => string,
): MemoryConflict {
  const recordIds = [existing.id, newRecord.id].sort() as [string, string];
  return {
    id: generateId(),
    subjectKey: newRecord.subjectKey,
    recordIds,
    kind,
    description: describe(kind, newRecord.subjectKey),
    resolutionRule: RESOLUTION_RULES[kind],
    resolvedAt: null,
  };
}
