import type { SignalEntity } from "@/features/intelligence-engine/types";

/**
 * Phase 3A — deterministic core only. Every type here describes a claim
 * ABOUT other engines' output (a signal recurred, a preference was stated,
 * a research result existed) — never a copy of the truth those engines
 * computed. Nothing in this module may be reassigned to mean "confidence,"
 * "financial metric," or "evidence" as those terms are used in
 * intelligence-engine/research-engine; Memory Engine's own confidence is a
 * distinct, parallel scale (`MemoryConfidence`), never merged with theirs.
 */

export type MemoryType =
  | "PRIOR_FINDING"
  | "PRIOR_RESEARCH"
  | "RECURRENCE"
  | "EXPLICIT_PREFERENCE"
  | "INFERRED_PREFERENCE"
  | "DISMISSAL"
  | "EVENT_SUMMARY"
  | "SOURCE_RELIABILITY"
  | "NEXT_CONSIDERATION_HISTORY";

/**
 * Deliberately five closed variants, no optional cross-fields. `asset-specific`/
 * `market-wide`/`system-global` carry no `userId` at the type level — there is
 * no field to leak, not just a filter that could be forgotten to apply.
 */
export type MemoryScope =
  | { kind: "user-private"; userId: string }
  | { kind: "portfolio-specific"; userId: string; portfolioId: string }
  | { kind: "asset-specific"; symbol: string }
  | { kind: "market-wide" }
  | { kind: "system-global" };

export type MemorySource =
  "intelligence-engine" | "intelligence-brain" | "research-engine" | "user-interaction" | "system";

export type MemoryConfidenceBasis =
  "single-observation" | "repeated-observation" | "explicit-user-statement" | "system-derived";

/** Memory Engine's own belief in its own historical claim — never Intelligence/Research confidence. */
export type MemoryConfidence = {
  score: number; // 0-100
  basis: MemoryConfidenceBasis;
  observationCount: number;
};

export type MemoryStatus =
  "ACTIVE" | "STALE" | "SUPERSEDED" | "CONFLICTED" | "ARCHIVED" | "EXPIRED" | "DELETED";

export type MemoryTrend = "new" | "recurring" | "worsening" | "improving" | "unchanged";

/** One variant per `MemoryType`, discriminated on `type` so a payload can never be read as the wrong shape. */
export type MemoryPayload =
  | { type: "PRIOR_FINDING"; evaluator: string; direction: string; strengthAtObservation: string }
  | {
      type: "PRIOR_RESEARCH";
      cacheFingerprint: string;
      questionFingerprint: string;
      lastStatus: string;
    }
  | { type: "RECURRENCE"; occurrenceCount: number; firstSeenAt: string; trend: MemoryTrend }
  | { type: "EXPLICIT_PREFERENCE"; key: string; value: string | number | boolean }
  | {
      type: "INFERRED_PREFERENCE";
      key: string;
      value: string | number | boolean;
      evidenceCount: number;
    }
  | { type: "DISMISSAL"; findingId: string; dismissedSeverityFloor: string | null }
  | { type: "EVENT_SUMMARY"; headline: string; periodFrom: string; periodTo: string }
  | { type: "SOURCE_RELIABILITY"; sourceId: string; verifiedRatio: number; sampleSize: number }
  | { type: "NEXT_CONSIDERATION_HISTORY"; findingId: string; shownAt: string };

export type MemoryDecayPolicy = {
  /** null = does not decay (e.g. EXPLICIT_PREFERENCE). */
  halfLifeDays: number | null;
  floorConfidence: number;
  /** null = never transitions to STALE from age alone. */
  staleAfterDays: number | null;
  /** null = never auto-expires from age alone (PRIOR_RESEARCH uses `explicitExpiresAt` instead). */
  expireAfterDays: number | null;
};

export type MemoryRecord = {
  id: string;
  type: MemoryType;
  scope: MemoryScope;
  source: MemorySource;
  status: MemoryStatus;
  confidence: MemoryConfidence;

  /** Stable dedup/conflict/reinforcement key, e.g. `evaluator:concentration|entity:AAPL`. */
  subjectKey: string;
  relatedEntities: SignalEntity[];
  relatedFindingIds: string[];
  relatedResearchIds: string[];
  relatedCacheFingerprint: string | null;

  payload: MemoryPayload;

  /**
   * PRIOR_RESEARCH mirrors `ResearchResult.expiresAt` here verbatim; `null`
   * for every other type. Kept as a top-level field (not nested in the
   * payload) so `decay.ts` can honor it without knowing about payload
   * variants at all.
   */
  explicitExpiresAt: string | null;

  createdAt: string;
  lastObservedAt: string;
  lastAccessedAt: string | null;
  decayPolicy: MemoryDecayPolicy;
  /** id of the MemoryRecord this one replaced, if any. */
  supersedes: string | null;

  writtenBy: { engine: MemorySource; version: string };
};

/** Everything a caller supplies to propose a write; identity/lifecycle/decay fields are assigned by write-policy, never by the caller. */
export type MemoryWriteCandidate = Omit<
  MemoryRecord,
  "id" | "status" | "createdAt" | "lastObservedAt" | "lastAccessedAt" | "supersedes" | "decayPolicy"
>;

export type MemoryConflictKind =
  "explicit-vs-inferred" | "inferred-vs-inferred" | "stale-vs-fresh-disagreement";

export type MemoryConflictResolutionRule =
  "explicit-wins" | "most-recent-wins" | "manual-review-required";

/** Both sides of a disagreement, always preserved — never a record of which side was "correct." */
export type MemoryConflict = {
  id: string;
  subjectKey: string;
  recordIds: [string, string];
  kind: MemoryConflictKind;
  description: string;
  resolutionRule: MemoryConflictResolutionRule;
  resolvedAt: string | null;
};

export type MemoryWriteDecision =
  | { action: "CREATE"; record: MemoryRecord }
  | {
      action: "REINFORCE";
      targetId: string;
      confidence: MemoryConfidence;
      lastObservedAt: string;
      updatedPayload?: MemoryPayload;
    }
  | { action: "SUPERSEDE"; targetId: string; record: MemoryRecord }
  | { action: "CONFLICT"; targetId: string; record: MemoryRecord; conflict: MemoryConflict }
  | { action: "REJECT"; reason: string };

export type MemoryRetrievalPurpose =
  "brain-context" | "dashboard-badge" | "ask-wavjor-context" | "research-dedup";

export type MemoryRetrievalQuery = {
  scope: MemoryScope;
  types?: MemoryType[];
  relatedEntities?: SignalEntity[];
  relatedFindingIds?: string[];
  /** Required — every retrieval is bounded, no code path may omit it. */
  maxResults: number;
  minConfidence?: number;
  includeStale?: boolean;
  purpose: MemoryRetrievalPurpose;
};

export type MemoryRetrievalResult = {
  records: MemoryRecord[];
  truncated: boolean;
  conflicts: MemoryConflict[];
  retrievedAt: string;
  /** Proves no cross-scope leakage occurred — always identical to `query.scope`. */
  queryEchoedScope: MemoryScope;
};

export type MemorySummary = {
  id: string;
  scope: MemoryScope;
  summarizes: string[];
  text: string;
  /** AI summaries are always OF already-retrieved records, never a memory source themselves. Not produced anywhere in Phase 3A. */
  generatedBy: "deterministic" | "ai";
  supersededRecordCount: number;
  createdAt: string;
  expiresAt: string;
};

export type MemoryAccessAction =
  "CREATE" | "REINFORCE" | "SUPERSEDE" | "CONFLICT" | "REJECT" | "READ";

/**
 * One audit entry per write decision or read call — action + scope
 * identifiers only, never payload content. `subjectKey`/`recordId` are
 * null for READ (a single read call can span many subjects/records).
 * Logging this must never be able to break the memory operation it
 * describes — see `orchestrator.ts`'s `logAccessSafely`.
 */
export type MemoryAccessLogEntry = {
  action: MemoryAccessAction;
  scope: MemoryScope;
  subjectKey: string | null;
  recordId: string | null;
  occurredAt: string;
};

/** Stable string key for a scope — the single source of truth for scope equality/matching. */
export function scopeKey(scope: MemoryScope): string {
  switch (scope.kind) {
    case "user-private":
      return `user-private:${scope.userId}`;
    case "portfolio-specific":
      return `portfolio-specific:${scope.userId}:${scope.portfolioId}`;
    case "asset-specific":
      return `asset-specific:${scope.symbol}`;
    case "market-wide":
      return "market-wide";
    case "system-global":
      return "system-global";
    default: {
      const exhaustive: never = scope;
      throw new Error(`Unknown memory scope: ${JSON.stringify(exhaustive)}`);
    }
  }
}

export function scopeEquals(a: MemoryScope, b: MemoryScope): boolean {
  return scopeKey(a) === scopeKey(b);
}
