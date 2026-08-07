import type {
  MemoryConfidence,
  MemoryRecord,
  MemoryWriteCandidate,
  MemoryWriteDecision,
} from "@/features/memory-engine/types";
import { scopeEquals } from "@/features/memory-engine/types";
import { getDecayPolicy, getMinWriteConfidence } from "@/features/memory-engine/taxonomy";
import { findExactDuplicate, isReinforceable, payloadsEqual } from "@/features/memory-engine/dedup";
import { applyDecay } from "@/features/memory-engine/decay";
import { buildConflict, classifyConflict } from "@/features/memory-engine/conflict";

export type WriteContext = {
  now: string;
  generateId: () => string;
};

function clampConfidence(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function buildRecord(
  candidate: MemoryWriteCandidate,
  ctx: WriteContext,
  overrides: Partial<Pick<MemoryRecord, "status" | "supersedes" | "confidence">> = {},
): MemoryRecord {
  return {
    ...candidate,
    id: ctx.generateId(),
    status: overrides.status ?? "ACTIVE",
    createdAt: ctx.now,
    lastObservedAt: ctx.now,
    lastAccessedAt: null,
    decayPolicy: getDecayPolicy(candidate.type),
    supersedes: overrides.supersedes ?? null,
    confidence: overrides.confidence ?? candidate.confidence,
  };
}

/** Repeated observation always moves confidence toward (never past) 100, and always records the reinforcement in `observationCount`/`basis`. */
function reinforcedConfidence(existing: MemoryConfidence): MemoryConfidence {
  return {
    score: clampConfidence(existing.score + Math.round((100 - existing.score) * 0.25)),
    basis: "repeated-observation",
    observationCount: existing.observationCount + 1,
  };
}

/**
 * The single deterministic decision function: same `(candidate,
 * existingForScope, ctx)` always produces the same `MemoryWriteDecision`.
 * No I/O, no randomness beyond the injected `ctx.generateId`/`ctx.now` —
 * callers (tests, the orchestrator) fully control both for reproducible
 * runs.
 */
export function decideWrite(
  candidate: MemoryWriteCandidate,
  existingForScope: MemoryRecord[],
  ctx: WriteContext,
): MemoryWriteDecision {
  // Defense in depth: never consider a record from a different scope, even
  // if the caller's own lookup was mis-scoped upstream — the same
  // "leakage requires two independent failures" guarantee the scope model
  // is built around.
  const sameScope = existingForScope.filter((record) => scopeEquals(record.scope, candidate.scope));

  const minConfidence = getMinWriteConfidence(candidate.type);
  if (candidate.confidence.score < minConfidence) {
    return {
      action: "REJECT",
      reason: `confidence ${candidate.confidence.score} below minimum ${minConfidence} for type ${candidate.type}`,
    };
  }

  const reinforceable = sameScope.filter(
    (record) => record.subjectKey === candidate.subjectKey && isReinforceable(record),
  );

  // RECURRENCE is a counter, not a fact with a single fixed value — every
  // new observation for the same subject reinforces the existing counter
  // in place (bumping occurrenceCount, resetting the decay clock via
  // lastObservedAt) rather than superseding it, so repeated findings don't
  // pile up as one dead row per occurrence.
  if (candidate.type === "RECURRENCE" && reinforceable.length > 0) {
    const target = reinforceable[0];
    return {
      action: "REINFORCE",
      targetId: target.id,
      confidence: reinforcedConfidence(target.confidence),
      lastObservedAt: ctx.now,
      updatedPayload: candidate.payload,
    };
  }

  const exactDuplicate = findExactDuplicate(candidate, reinforceable);
  if (exactDuplicate) {
    return {
      action: "REINFORCE",
      targetId: exactDuplicate.id,
      confidence: reinforcedConfidence(exactDuplicate.confidence),
      lastObservedAt: ctx.now,
    };
  }

  const sameSubjectDiffering = reinforceable.filter(
    (record) => !payloadsEqual(record.payload, candidate.payload),
  );

  if (sameSubjectDiffering.length === 0) {
    return { action: "CREATE", record: buildRecord(candidate, ctx) };
  }

  const existing = sameSubjectDiffering[0];

  // An inferred candidate can never override an active explicit
  // preference — explicit always outranks inferred, and the only way an
  // explicit preference changes is another explicit write.
  if (candidate.type === "INFERRED_PREFERENCE" && existing.type === "EXPLICIT_PREFERENCE") {
    return {
      action: "REJECT",
      reason:
        "an active explicit preference already governs this subject; inferred candidate outranked",
    };
  }

  // A new explicit statement always wins and updates, whether it's
  // replacing a prior inferred guess or the user simply restating/
  // changing their own earlier explicit preference.
  if (candidate.type === "EXPLICIT_PREFERENCE") {
    return {
      action: "SUPERSEDE",
      targetId: existing.id,
      record: buildRecord(candidate, ctx, { supersedes: existing.id }),
    };
  }

  const decayedExisting = applyDecay(existing, ctx.now);
  const kind = classifyConflict(candidate, existing, decayedExisting.effectiveStatus);

  if (kind === "inferred-vs-inferred" || kind === "stale-vs-fresh-disagreement") {
    const record = buildRecord(candidate, ctx, { status: "CONFLICTED" });
    const conflict = buildConflict(record, existing, kind, ctx.generateId);
    return { action: "CONFLICT", targetId: existing.id, record, conflict };
  }

  // Ordinary evolving fact (e.g. a PRIOR_FINDING's observed strength
  // shifted, a DISMISSAL's severity floor changed) — the new observation
  // simply replaces the old one.
  return {
    action: "SUPERSEDE",
    targetId: existing.id,
    record: buildRecord(candidate, ctx, { supersedes: existing.id }),
  };
}
