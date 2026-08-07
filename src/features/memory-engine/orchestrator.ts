import type {
  MemoryAccessLogEntry,
  MemoryRetrievalQuery,
  MemoryRetrievalResult,
  MemoryWriteCandidate,
  MemoryWriteDecision,
} from "@/features/memory-engine/types";
import { decideWrite } from "@/features/memory-engine/write-policy";
import { buildRetrievalResult } from "@/features/memory-engine/read-policy";
import {
  createInMemoryMemoryRepository,
  type MemoryRepository,
} from "@/features/memory-engine/in-memory-repository";

/**
 * The Memory Engine's only two production entry points. No other module in
 * this codebase may import `write-policy.ts`, `read-policy.ts`,
 * `in-memory-repository.ts`, `dedup.ts`, or `conflict.ts` directly — every
 * caller (a future Brain/Research/Dashboard/Ask Wavjor integration) goes
 * through `recordMemoryEvents`/`retrieveMemoryContext` only. Phase 3A wired
 * nothing to those future callers; Phase 3B adds a real (Supabase-backed)
 * `MemoryRepository` implementation in `repository.ts`, but still wires
 * nothing to those future callers either — this module's default stays the
 * in-memory repository, exactly as it was in Phase 3A, so this file still
 * imports nothing AI/network/Supabase-shaped (see
 * `orchestrator.test.ts`'s structural guarantee test).
 *
 * Both entry points are `async` — the only change from Phase 3A's sync
 * signatures, and an unavoidable one: `MemoryRepository`'s methods now
 * return `Promise`s (a real, network-backed repository cannot be
 * synchronous in JavaScript), so a caller awaiting them must itself be
 * async. Nothing about the decision logic changed; `decideWrite`/
 * `buildRetrievalResult` are still called exactly the same way, still pure
 * and synchronous.
 */

const defaultRepository: MemoryRepository = createInMemoryMemoryRepository();

let sequentialIdCounter = 0;

function defaultGenerateId(): string {
  sequentialIdCounter += 1;
  return `mem-${sequentialIdCounter}-${Date.now().toString(36)}`;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Never throws — a broken audit log must never break the memory operation it's describing. */
async function logAccessSafely(
  repository: MemoryRepository,
  entry: MemoryAccessLogEntry,
): Promise<void> {
  try {
    await repository.logAccess(entry);
  } catch {
    // Intentionally swallowed — see the doc comment above.
  }
}

export type MemoryWriteOutcome = {
  decision: MemoryWriteDecision;
  applied: boolean;
  error: string | null;
};

export type RecordMemoryEventsOptions = {
  repository?: MemoryRepository;
  now?: string;
  generateId?: () => string;
};

async function applyDecision(
  repository: MemoryRepository,
  decision: MemoryWriteDecision,
): Promise<void> {
  switch (decision.action) {
    case "CREATE":
      await repository.insert(decision.record);
      return;
    case "REINFORCE":
      await repository.reinforce(
        decision.targetId,
        decision.confidence,
        decision.lastObservedAt,
        decision.updatedPayload,
      );
      return;
    case "SUPERSEDE":
      await repository.updateStatus(decision.targetId, "SUPERSEDED");
      await repository.insert(decision.record);
      return;
    case "CONFLICT":
      await repository.updateStatus(decision.targetId, "CONFLICTED");
      await repository.insert(decision.record);
      await repository.insertConflict(decision.conflict);
      return;
    case "REJECT":
      return;
    default: {
      const exhaustive: never = decision;
      throw new Error(`Unknown memory write decision: ${JSON.stringify(exhaustive)}`);
    }
  }
}

function accessLogEntryForDecision(
  candidate: MemoryWriteCandidate,
  decision: MemoryWriteDecision,
  now: string,
): MemoryAccessLogEntry {
  const recordId =
    decision.action === "CREATE" ||
    decision.action === "SUPERSEDE" ||
    decision.action === "CONFLICT"
      ? decision.record.id
      : decision.action === "REINFORCE"
        ? decision.targetId
        : null;
  return {
    action: decision.action,
    scope: candidate.scope,
    subjectKey: candidate.subjectKey,
    recordId,
    occurredAt: now,
  };
}

/**
 * Applies write-policy's deterministic decision for each candidate and
 * persists it via the repository. Candidates are processed one at a time,
 * in order — never in parallel — so a later candidate in the same batch
 * always sees the writes of an earlier one (required for e.g. two
 * candidates sharing a subject key to CREATE then REINFORCE correctly
 * within a single call, not race each other). A repository failure on one
 * candidate never throws out of this function and never affects any other
 * candidate's outcome — a memory write must never break the request that
 * triggered it (matching `buildWavjorIntelligenceContext`'s own
 * degrade-never-break discipline for a failed Brain run). Never touches
 * AI, the network, or Supabase directly — a failing/misbehaving repository
 * is the only thing that can go wrong here.
 */
export async function recordMemoryEvents(
  candidates: MemoryWriteCandidate[],
  options: RecordMemoryEventsOptions = {},
): Promise<MemoryWriteOutcome[]> {
  const repository = options.repository ?? defaultRepository;
  const now = options.now ?? new Date().toISOString();
  const generateId = options.generateId ?? defaultGenerateId;

  const outcomes: MemoryWriteOutcome[] = [];

  for (const candidate of candidates) {
    let existing;
    try {
      existing = await repository.findBySubjectKey(candidate.scope, candidate.subjectKey);
    } catch (error) {
      outcomes.push({
        decision: { action: "REJECT", reason: "repository read failed" } as MemoryWriteDecision,
        applied: false,
        error: describeError(error),
      });
      continue;
    }

    const decision = decideWrite(candidate, existing, { now, generateId });

    try {
      await applyDecision(repository, decision);
      await logAccessSafely(repository, accessLogEntryForDecision(candidate, decision, now));
      outcomes.push({ decision, applied: true, error: null });
    } catch (error) {
      outcomes.push({ decision, applied: false, error: describeError(error) });
    }
  }

  return outcomes;
}

export type RetrieveMemoryContextOptions = {
  repository?: MemoryRepository;
  now?: string;
};

/**
 * Always returns a valid, well-formed `MemoryRetrievalResult` — never
 * throws. A repository failure degrades to an empty-but-valid result
 * (`records: []`), the same "no memory available" state a caller sees
 * when there's simply nothing to return, so a failing memory read can
 * never block or break a Dashboard/Ask Wavjor/Brain request. Never calls
 * AI, the network, or Supabase directly.
 */
export async function retrieveMemoryContext(
  query: MemoryRetrievalQuery,
  options: RetrieveMemoryContextOptions = {},
): Promise<MemoryRetrievalResult> {
  const repository = options.repository ?? defaultRepository;
  const now = options.now ?? new Date().toISOString();

  try {
    const candidateRecords = await repository.findByScope(query.scope);
    const candidateConflicts = await repository.findConflictsByScope(query.scope);
    const result = buildRetrievalResult(query, candidateRecords, candidateConflicts, now);
    await logAccessSafely(repository, {
      action: "READ",
      scope: query.scope,
      subjectKey: null,
      recordId: null,
      occurredAt: now,
    });
    return result;
  } catch {
    return {
      records: [],
      truncated: false,
      conflicts: [],
      retrievedAt: now,
      queryEchoedScope: query.scope,
    };
  }
}
