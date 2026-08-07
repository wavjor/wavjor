import "server-only";
import type {
  MemoryConfidence,
  MemoryPayload,
  MemoryRecord,
  MemoryScope,
  MemoryTrend,
  MemoryWriteCandidate,
} from "@/features/memory-engine/types";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import {
  recordMemoryEvents,
  retrieveMemoryContext,
  type MemoryWriteOutcome,
} from "@/features/memory-engine/orchestrator";
import {
  buildMemoryContext,
  compressMemoryContext,
  type CompressedMemoryContext,
} from "@/features/memory-engine/context";
import { classifyNovelty } from "@/features/memory-engine/novelty";
import { classifyRecurrence, type RecurrenceInfo } from "@/features/memory-engine/recurrence";
import {
  computeSuppressionMetadata,
  type SuppressionMetadata,
} from "@/features/memory-engine/suppression";
import { applyDecay } from "@/features/memory-engine/decay";
import { deriveMemoryBadges, type MemoryBadge } from "@/features/memory-engine/dashboard-badges";
import type { MemoryRepository } from "@/features/memory-engine/in-memory-repository";

/**
 * Sprint 2 (Phase 3C) — the ONE integration layer Dashboard/Ask Wavjor
 * server actions call into for memory reads/writes. Like every other caller
 * in this codebase, this module only ever goes through `orchestrator.ts`'s
 * two production entry points (`recordMemoryEvents`/`retrieveMemoryContext`)
 * plus the already-public `context.ts`/`novelty.ts`/`recurrence.ts`/
 * `suppression.ts`/`dashboard-badges.ts` helpers — never `write-policy.ts`/
 * `read-policy.ts`/`in-memory-repository.ts`/`dedup.ts`/`conflict.ts`
 * directly.
 *
 * Every write/read in this sprint is scoped `user-private` — this sprint
 * doesn't introduce per-portfolio memory scoping (no `portfolioId` plumbing
 * exists in the callers this integrates with yet); a future sprint can
 * narrow scope without changing this module's public shape.
 *
 * Subject-key namespacing: each `MemoryType` this module writes gets its own
 * prefix (`finding:`, `recurrence:`, `research:`) so same-`findingId`
 * observations of different types never collide in `write-policy.ts`'s
 * subjectKey-scoped dedup/conflict logic (which is NOT type-aware outside
 * its RECURRENCE-specific branch — see `decideWrite`'s `reinforceable`
 * filter). `EXPLICIT_PREFERENCE` keeps its own bare `key` as subjectKey,
 * matching `test-fixtures.ts`'s existing convention.
 */

export type PriorityBandLike = "HIGH" | "MEDIUM" | "LOW";

const BAND_RANK: Record<PriorityBandLike, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };

/** Generous bound — badge/recurrence correctness depends on seeing every prior record for a user's subjects, not just the top-ranked ones, so this stays far above any realistic per-user memory volume for this sprint's scope. */
const MAX_MEMORY_RECORDS = 500;

export type MemoryIntegrationOptions = {
  repository?: MemoryRepository;
  generateId?: () => string;
};

export function buildUserMemoryScope(userId: string): MemoryScope {
  return { kind: "user-private", userId };
}

function findingSubjectKey(findingId: string): string {
  return `finding:${findingId}`;
}
function recurrenceSubjectKey(findingId: string): string {
  return `recurrence:${findingId}`;
}
function researchSubjectKey(findingId: string): string {
  return `research:${findingId}`;
}
function nextConsiderationSubjectKey(candidateId: string): string {
  return `next-consideration:${candidateId}`;
}

function groupRecordsBySubject(records: MemoryRecord[]): Map<string, MemoryRecord[]> {
  const bySubject = new Map<string, MemoryRecord[]>();
  for (const record of records) {
    const group = bySubject.get(record.subjectKey);
    if (group) group.push(record);
    else bySubject.set(record.subjectKey, [record]);
  }
  return bySubject;
}

const NOT_LIVE_STATUSES: MemoryRecord["status"][] = ["SUPERSEDED", "ARCHIVED", "DELETED"];

function isLive(record: MemoryRecord, now: string): boolean {
  if (NOT_LIVE_STATUSES.includes(record.status)) return false;
  return applyDecay(record, now).effectiveStatus !== "EXPIRED";
}

function latestLive(records: MemoryRecord[], now: string): MemoryRecord | null {
  const live = records.filter((record) => isLive(record, now));
  if (live.length === 0) return null;
  return live.reduce((latest, record) =>
    record.lastObservedAt > latest.lastObservedAt ? record : latest,
  );
}

/**
 * Fetches every live memory record for a user (bounded by
 * `MAX_MEMORY_RECORDS`) and groups it by subjectKey — the shared read this
 * module's write path (needs prior state to classify novelty/trend) and
 * read path (Dashboard badges, Ask Wavjor compression) both build on.
 */
export async function getUserMemoryRecords(
  userId: string,
  purpose: "dashboard-badge" | "ask-wavjor-context",
  now: string,
  options: MemoryIntegrationOptions = {},
): Promise<{ records: MemoryRecord[]; bySubject: Map<string, MemoryRecord[]> }> {
  const scope = buildUserMemoryScope(userId);
  const retrieval = await retrieveMemoryContext(
    { scope, maxResults: MAX_MEMORY_RECORDS, purpose },
    { repository: options.repository, now },
  );
  return { records: retrieval.records, bySubject: groupRecordsBySubject(retrieval.records) };
}

// ---------------------------------------------------------------------------
// Dashboard — finding observations (PRIOR_FINDING + RECURRENCE)
// ---------------------------------------------------------------------------

export type FindingObservationInput = {
  findingId: string;
  /** Coarse bucket, not a real evaluator id for compound/conflict findings — see this module's own doc comment. */
  evaluator: string;
  direction: "positive" | "negative" | "neutral" | "mixed";
  priorityBand: PriorityBandLike;
  confidence: number;
  relatedEntities: SignalEntity[];
};

export type FindingMemorySnapshot = {
  findingId: string;
  badges: MemoryBadge[];
  suppression: SuppressionMetadata;
  occurrenceCount: number | null;
};

function priorFindingPayload(observation: FindingObservationInput): MemoryPayload {
  return {
    type: "PRIOR_FINDING",
    evaluator: observation.evaluator,
    direction: observation.direction,
    strengthAtObservation: observation.priorityBand,
  };
}

/**
 * Deterministic trend classification: a change in `priorityBand` (a real,
 * already-computed severity signal) since the last live observation is what
 * "materially changed" means for suppression-reset purposes — a repeat
 * observation at the same band is "recurring"/"unchanged", never worsening/
 * improving on its own. Never invents a trend for a subject with no prior
 * RECURRENCE history at all ("new").
 */
function determineTrend(
  hasPriorRecurrence: boolean,
  previousBand: PriorityBandLike | null,
  currentBand: PriorityBandLike,
  isRecurringPayload: boolean,
): MemoryTrend {
  if (!hasPriorRecurrence) return "new";
  if (previousBand && previousBand !== currentBand) {
    return BAND_RANK[currentBand] > BAND_RANK[previousBand] ? "worsening" : "improving";
  }
  return isRecurringPayload ? "recurring" : "unchanged";
}

function confidenceFor(score: number): MemoryConfidence {
  return {
    score: Math.round(Math.min(100, Math.max(0, score))),
    basis: "single-observation",
    observationCount: 1,
  };
}

/**
 * The single function both the Dashboard's badge computation AND its memory
 * write use — badges are always derived from the SAME classification that
 * gets persisted this run (never a stale pre-write view for suppression:
 * "materially changed findings should immediately return to the top" means
 * the trend just computed here, not last run's). Returns one snapshot per
 * observation plus the exact `MemoryWriteCandidate[]` to persist via
 * `recordMemoryEvents` — callers should persist synchronously in the same
 * request so next run sees this run's history, but a caller may also choose
 * to skip persisting (e.g. a dry read) by simply not passing the candidates
 * to `recordMemoryEvents`.
 */
export function computeFindingMemory(
  observations: FindingObservationInput[],
  scope: MemoryScope,
  bySubject: Map<string, MemoryRecord[]>,
  now: string,
): { snapshots: Map<string, FindingMemorySnapshot>; candidates: MemoryWriteCandidate[] } {
  const snapshots = new Map<string, FindingMemorySnapshot>();
  const candidates: MemoryWriteCandidate[] = [];

  for (const observation of observations) {
    const findingKey = findingSubjectKey(observation.findingId);
    const recurrenceKey = recurrenceSubjectKey(observation.findingId);
    const researchKey = researchSubjectKey(observation.findingId);

    const priorFindingRecords = bySubject.get(findingKey) ?? [];
    const priorRecurrenceRecords = bySubject.get(recurrenceKey) ?? [];
    const priorResearchRecords = bySubject.get(researchKey) ?? [];

    const currentPayload = priorFindingPayload(observation);
    const novelty = classifyNovelty(
      { subjectKey: findingKey, payload: currentPayload },
      priorFindingRecords,
      now,
    );

    const priorRecurrence: RecurrenceInfo | null = classifyRecurrence(priorRecurrenceRecords, now);
    const previousLiveFinding = latestLive(priorFindingRecords, now);
    const previousBand: PriorityBandLike | null =
      previousLiveFinding && previousLiveFinding.payload.type === "PRIOR_FINDING"
        ? (previousLiveFinding.payload.strengthAtObservation as PriorityBandLike)
        : null;

    const trend = determineTrend(
      priorRecurrence !== null,
      previousBand,
      observation.priorityBand,
      novelty === "RECURRING",
    );
    const occurrenceCount = (priorRecurrence?.occurrenceCount ?? 0) + 1;
    const firstSeenAt = priorRecurrence?.firstSeenAt ?? now;

    const hasResearchMemory = priorResearchRecords.some((record) => isLive(record, now));

    const badges = deriveMemoryBadges({
      novelty,
      recurrence: { trend, occurrenceCount, firstSeenAt },
      hasResearchMemory,
    });
    const suppression = computeSuppressionMetadata(trend, occurrenceCount);

    snapshots.set(observation.findingId, {
      findingId: observation.findingId,
      badges,
      suppression,
      occurrenceCount,
    });

    candidates.push({
      type: "PRIOR_FINDING",
      scope,
      source: "intelligence-engine",
      subjectKey: findingKey,
      relatedEntities: observation.relatedEntities,
      relatedFindingIds: [observation.findingId],
      relatedResearchIds: [],
      relatedCacheFingerprint: null,
      payload: currentPayload,
      confidence: confidenceFor(observation.confidence),
      explicitExpiresAt: null,
      writtenBy: { engine: "intelligence-engine", version: "phase-3c-sprint2" },
    });

    candidates.push({
      type: "RECURRENCE",
      scope,
      source: "intelligence-engine",
      subjectKey: recurrenceKey,
      relatedEntities: observation.relatedEntities,
      relatedFindingIds: [observation.findingId],
      relatedResearchIds: [],
      relatedCacheFingerprint: null,
      payload: { type: "RECURRENCE", occurrenceCount, firstSeenAt, trend },
      confidence: confidenceFor(observation.confidence),
      explicitExpiresAt: null,
      writtenBy: { engine: "intelligence-engine", version: "phase-3c-sprint2" },
    });
  }

  return { snapshots, candidates };
}

/**
 * The Dashboard's one call: reads prior memory, classifies every currently-
 * surfaced finding against it, persists this run's observations, and
 * returns a badge/suppression snapshot per finding — all in one round trip.
 * Never throws: a memory failure degrades to an empty snapshot map (every
 * finding renders with no badges) rather than breaking the Dashboard load,
 * matching `retrieveMemoryContext`/`recordMemoryEvents`'s own
 * never-break-the-caller discipline.
 */
export async function recordAndSnapshotFindingMemory(
  userId: string,
  observations: FindingObservationInput[],
  now: string,
  options: MemoryIntegrationOptions = {},
): Promise<Map<string, FindingMemorySnapshot>> {
  if (observations.length === 0) return new Map();
  const scope = buildUserMemoryScope(userId);

  try {
    const { bySubject } = await getUserMemoryRecords(userId, "dashboard-badge", now, options);
    const { snapshots, candidates } = computeFindingMemory(observations, scope, bySubject, now);
    await recordMemoryEvents(candidates, {
      repository: options.repository,
      now,
      generateId: options.generateId,
    });
    return snapshots;
  } catch (error) {
    console.error(
      "[memory-engine/integration] recordAndSnapshotFindingMemory failed — degrading to no badges",
      error,
    );
    return new Map();
  }
}

// ---------------------------------------------------------------------------
// Dashboard — Next Consideration observation
// ---------------------------------------------------------------------------

export type NextConsiderationObservationInput = {
  id: string;
  headline: string;
};

/** Fire-and-record: one NEXT_CONSIDERATION_HISTORY write per distinct Next Consideration the Brain selects, keyed by its own stable `id` so repeats reinforce rather than pile up. Never blocks/throws into the caller. */
export async function recordNextConsiderationObservation(
  userId: string,
  candidate: NextConsiderationObservationInput | null,
  now: string,
  options: MemoryIntegrationOptions = {},
): Promise<MemoryWriteOutcome[]> {
  if (!candidate) return [];
  const scope = buildUserMemoryScope(userId);
  const write: MemoryWriteCandidate = {
    type: "NEXT_CONSIDERATION_HISTORY",
    scope,
    source: "intelligence-brain",
    subjectKey: nextConsiderationSubjectKey(candidate.id),
    relatedEntities: [],
    relatedFindingIds: [candidate.id],
    relatedResearchIds: [],
    relatedCacheFingerprint: null,
    payload: { type: "NEXT_CONSIDERATION_HISTORY", findingId: candidate.id, shownAt: now },
    confidence: confidenceFor(70),
    explicitExpiresAt: null,
    writtenBy: { engine: "intelligence-brain", version: "phase-3c-sprint2" },
  };
  try {
    return await recordMemoryEvents([write], {
      repository: options.repository,
      now,
      generateId: options.generateId,
    });
  } catch (error) {
    console.error("[memory-engine/integration] recordNextConsiderationObservation failed", error);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Research Engine — research completion
// ---------------------------------------------------------------------------

const RESEARCH_STATUS_CONFIDENCE: Record<string, number> = {
  HIGH: 85,
  MODERATE: 65,
  LOW: 40,
  INSUFFICIENT: 20,
};

export type ResearchCompletionInput = {
  findingId: string;
  cacheFingerprint: string;
  questionFingerprint: string;
  status: string;
  confidenceTier: "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";
  relatedEntities: SignalEntity[];
  expiresAt: string;
};

/** Writes a PRIOR_RESEARCH memory record scoped to the finding that triggered the research (not asset-scoped — see this module's own doc comment for why). Called once, right after `runRealResearch()` resolves. */
export async function recordResearchCompletion(
  userId: string,
  input: ResearchCompletionInput,
  now: string,
  options: MemoryIntegrationOptions = {},
): Promise<MemoryWriteOutcome[]> {
  const scope = buildUserMemoryScope(userId);
  const write: MemoryWriteCandidate = {
    type: "PRIOR_RESEARCH",
    scope,
    source: "research-engine",
    subjectKey: researchSubjectKey(input.findingId),
    relatedEntities: input.relatedEntities,
    relatedFindingIds: [input.findingId],
    relatedResearchIds: [],
    relatedCacheFingerprint: input.cacheFingerprint,
    payload: {
      type: "PRIOR_RESEARCH",
      cacheFingerprint: input.cacheFingerprint,
      questionFingerprint: input.questionFingerprint,
      lastStatus: input.status,
    },
    confidence: confidenceFor(RESEARCH_STATUS_CONFIDENCE[input.confidenceTier] ?? 50),
    explicitExpiresAt: input.expiresAt,
    writtenBy: { engine: "research-engine", version: "phase-3c-sprint2" },
  };
  try {
    return await recordMemoryEvents([write], {
      repository: options.repository,
      now,
      generateId: options.generateId,
    });
  } catch (error) {
    console.error("[memory-engine/integration] recordResearchCompletion failed", error);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Explicit preference writes (user-initiated only — never from an AI explanation)
// ---------------------------------------------------------------------------

export async function recordExplicitPreference(
  userId: string,
  key: string,
  value: string | number | boolean,
  now: string,
  options: MemoryIntegrationOptions = {},
): Promise<MemoryWriteOutcome[]> {
  const scope = buildUserMemoryScope(userId);
  const write: MemoryWriteCandidate = {
    type: "EXPLICIT_PREFERENCE",
    scope,
    source: "user-interaction",
    subjectKey: key,
    relatedEntities: [],
    relatedFindingIds: [],
    relatedResearchIds: [],
    relatedCacheFingerprint: null,
    payload: { type: "EXPLICIT_PREFERENCE", key, value },
    confidence: confidenceFor(100),
    explicitExpiresAt: null,
    writtenBy: { engine: "user-interaction", version: "phase-3c-sprint2" },
  };
  return recordMemoryEvents([write], {
    repository: options.repository,
    now,
    generateId: options.generateId,
  });
}

// ---------------------------------------------------------------------------
// Ask Wavjor — compressed context
// ---------------------------------------------------------------------------

/**
 * Ask Wavjor's one call: retrieves this user's memory and compresses it into
 * bounded, deterministic template sentences — never raw `MemoryRecord`s,
 * never an internal id, never AI-generated. Never throws — degrades to an
 * empty `CompressedMemoryContext` so a memory failure can never block a chat
 * turn.
 */
export async function getCompressedMemoryForUser(
  userId: string,
  now: string,
  options: MemoryIntegrationOptions = {},
): Promise<CompressedMemoryContext> {
  try {
    const scope = buildUserMemoryScope(userId);
    const retrieval = await retrieveMemoryContext(
      { scope, maxResults: MAX_MEMORY_RECORDS, purpose: "ask-wavjor-context" },
      { repository: options.repository, now },
    );
    const context = buildMemoryContext(retrieval, now);
    return compressMemoryContext(context);
  } catch (error) {
    console.error(
      "[memory-engine/integration] getCompressedMemoryForUser failed — degrading to empty context",
      error,
    );
    return { facts: [], retrievedAt: now };
  }
}
