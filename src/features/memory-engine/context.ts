import type {
  MemoryConflict,
  MemoryPayload,
  MemoryRecord,
  MemoryRetrievalResult,
  MemoryScope,
  MemoryStatus,
  MemoryType,
} from "@/features/memory-engine/types";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import { classifyRecurrence, type RecurrenceInfo } from "@/features/memory-engine/recurrence";
import {
  computeSuppressionMetadata,
  type SuppressionMetadata,
} from "@/features/memory-engine/suppression";
import { applyDecay } from "@/features/memory-engine/decay";

/**
 * The integration-layer view of "what Memory currently knows for this
 * scope" — grouped by `subjectKey`, decay-resolved, with recurrence/
 * suppression already computed. Consumers (Brain/Research/Dashboard/Ask
 * Wavjor) read `MemoryContext`, never a raw `MemoryRecord[]` or the
 * repository directly — this is the one shape `retrieveMemoryContext()`'s
 * result gets turned into before any other feature touches it.
 */
export type MemoryContextEntry = {
  subjectKey: string;
  type: MemoryType;
  status: MemoryStatus;
  effectiveConfidence: number;
  lastObservedAt: string;
  relatedEntities: SignalEntity[];
  relatedFindingIds: string[];
  payload: MemoryPayload;
  recurrence: RecurrenceInfo | null;
  suppression: SuppressionMetadata;
};

export type MemoryContext = {
  scope: MemoryScope;
  entries: MemoryContextEntry[];
  conflicts: MemoryConflict[];
  retrievedAt: string;
};

/**
 * Groups `retrieval.records` by `subjectKey`, keeping (per group) the most
 * recently observed non-terminal record as that subject's representative
 * entry — the same "one live claim per subject" invariant write-policy.ts
 * already enforces on write, just re-derived here for display rather than
 * assumed. `recurrence`/`suppression` are computed from the FULL group
 * (every record for that subject, not just the representative one), since
 * `classifyRecurrence` needs to see `RECURRENCE`-typed rows that may not be
 * the representative.
 */
export function buildMemoryContext(retrieval: MemoryRetrievalResult, now: string): MemoryContext {
  const bySubject = new Map<string, MemoryRecord[]>();
  for (const record of retrieval.records) {
    const group = bySubject.get(record.subjectKey);
    if (group) group.push(record);
    else bySubject.set(record.subjectKey, [record]);
  }

  const entries: MemoryContextEntry[] = [];
  for (const [subjectKey, group] of bySubject) {
    const representative = group.reduce((latest, record) =>
      record.lastObservedAt > latest.lastObservedAt ? record : latest,
    );
    const decayed = applyDecay(representative, now);
    const recurrence = classifyRecurrence(group, now);
    const suppression = computeSuppressionMetadata(
      recurrence?.trend ?? null,
      recurrence?.occurrenceCount ?? 0,
    );

    entries.push({
      subjectKey,
      type: representative.type,
      status: representative.status,
      effectiveConfidence: decayed.effectiveConfidence,
      lastObservedAt: representative.lastObservedAt,
      relatedEntities: representative.relatedEntities,
      relatedFindingIds: representative.relatedFindingIds,
      payload: representative.payload,
      recurrence,
      suppression,
    });
  }

  return {
    scope: retrieval.queryEchoedScope,
    entries,
    conflicts: retrieval.conflicts,
    retrievedAt: retrieval.retrievedAt,
  };
}

// ---------------------------------------------------------------------------
// Compressed context — the only shape ever safe to hand to an AI provider or
// render as UI copy. Deterministic template sentences only, never AI-
// generated, never a raw MemoryRecord/payload.
// ---------------------------------------------------------------------------

export type CompressedMemoryFact = {
  subjectKey: string;
  text: string;
};

export type CompressedMemoryContext = {
  facts: CompressedMemoryFact[];
  retrievedAt: string;
};

const DEFAULT_MAX_FACTS = 5;

function describeEntry(entry: MemoryContextEntry): string | null {
  switch (entry.payload.type) {
    case "RECURRENCE":
      if (entry.payload.occurrenceCount <= 1) return null;
      return `This has appeared ${entry.payload.occurrenceCount} times recently (${entry.payload.trend}).`;
    case "PRIOR_RESEARCH":
      return "Related research already exists.";
    case "EXPLICIT_PREFERENCE":
      return `User has explicitly set a preference: ${entry.payload.key}.`;
    case "INFERRED_PREFERENCE":
      return `User usually shows a preference for: ${entry.payload.key}.`;
    case "DISMISSAL":
      return "User has previously dismissed this.";
    case "EVENT_SUMMARY":
      return entry.payload.headline;
    case "PRIOR_FINDING":
    case "SOURCE_RELIABILITY":
    case "NEXT_CONSIDERATION_HISTORY":
      return null;
    default: {
      const exhaustive: never = entry.payload;
      throw new Error(`Unknown memory payload: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/**
 * Bounded, deterministic, AI-safe compression — at most `maxFacts` template
 * sentences, ranked by effective confidence (ties by most-recently-
 * observed). Every sentence is generated from already-computed fields only
 * (payload type + its own literal values); nothing here calls AI or
 * fabricates a claim not already present in the entry it's summarizing.
 */
export function compressMemoryContext(
  context: MemoryContext,
  maxFacts: number = DEFAULT_MAX_FACTS,
): CompressedMemoryContext {
  const facts = context.entries
    .filter((entry) => entry.status === "ACTIVE" || entry.status === "CONFLICTED")
    .slice()
    .sort(
      (a, b) =>
        b.effectiveConfidence - a.effectiveConfidence ||
        b.lastObservedAt.localeCompare(a.lastObservedAt),
    )
    .map((entry) => {
      const text = describeEntry(entry);
      return text ? { subjectKey: entry.subjectKey, text } : null;
    })
    .filter((fact): fact is CompressedMemoryFact => fact !== null)
    .slice(0, Math.max(0, maxFacts));

  return { facts, retrievedAt: context.retrievedAt };
}
