import type {
  MemoryPayload,
  MemoryRecord,
  MemoryStatus,
  MemoryWriteCandidate,
} from "@/features/memory-engine/types";
import { scopeKey } from "@/features/memory-engine/types";

/**
 * A small, deterministic, dependency-free string hash (djb2 variant) — a
 * local copy of the same idea `research-engine/hash.ts` uses, kept local
 * so `memory-engine` has zero dependency on another feature's internals in
 * Phase 3A. Not cryptographic; only needs to be stable and low-collision.
 */
function hash(value: string): string {
  let h = 5381;
  for (let index = 0; index < value.length; index += 1) {
    h = (h * 33) ^ value.charCodeAt(index);
  }
  return (h >>> 0).toString(16);
}

/** Structural equality on a payload, gated by its discriminant — two payloads of different `type` are never equal, no matter their other fields. */
export function payloadsEqual(a: MemoryPayload, b: MemoryPayload): boolean {
  if (a.type !== b.type) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Same fingerprint for the same (type, scope, subjectKey, payload) tuple, regardless of when it's computed. */
export function fingerprint(
  candidate: Pick<MemoryWriteCandidate, "type" | "scope" | "subjectKey" | "payload">,
): string {
  return hash(
    `${candidate.type}|${scopeKey(candidate.scope)}|${candidate.subjectKey}|${JSON.stringify(candidate.payload)}`,
  );
}

const REINFORCEABLE_STATUSES: MemoryStatus[] = ["ACTIVE", "STALE"];

/**
 * A record is still within its "reinforcement window" while it hasn't been
 * superseded, conflicted, or fully expired/archived/deleted — i.e. it's
 * still the one live claim for its subject that a new, identical
 * observation should reinforce rather than duplicate.
 */
export function isReinforceable(record: MemoryRecord): boolean {
  return REINFORCEABLE_STATUSES.includes(record.status);
}

/**
 * The exact-match target for a REINFORCE decision, or `null` if none
 * exists. Only ever searches records already narrowed to the same
 * scope/subject by the caller (`write-policy.ts`) — this function does not
 * re-derive scope/subject membership itself.
 */
export function findExactDuplicate(
  candidate: Pick<MemoryWriteCandidate, "type" | "scope" | "subjectKey" | "payload">,
  candidatesInWindow: MemoryRecord[],
): MemoryRecord | null {
  const target = fingerprint(candidate);
  return (
    candidatesInWindow.find(
      (record) => isReinforceable(record) && fingerprint(record) === target,
    ) ?? null
  );
}
