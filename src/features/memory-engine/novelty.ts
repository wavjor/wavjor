import type { MemoryPayload, MemoryRecord } from "@/features/memory-engine/types";
import { payloadsEqual } from "@/features/memory-engine/dedup";
import { applyDecay } from "@/features/memory-engine/decay";

/**
 * How a live candidate (a finding Brain/Research is looking at right now)
 * compares to whatever Memory already knows about the same subject.
 * Read-only classification — never written back onto the candidate, never
 * changes `IntelligenceSignal`/`BrainFinding` confidence or evidence.
 */
export type NoveltyStatus = "NEW" | "RECURRING" | "CHANGED" | "RESOLVED" | "UNKNOWN";

export type NoveltyCandidate = {
  subjectKey: string;
  payload: MemoryPayload;
};

const NOT_LIVE_STATUSES: MemoryRecord["status"][] = ["SUPERSEDED", "ARCHIVED", "DELETED"];

/** The single record, if any, that still speaks for this subject "right now" — the most recently observed row that isn't superseded/archived/deleted and hasn't decayed to EXPIRED. */
function latestLiveRecord(priorRecords: MemoryRecord[], now: string): MemoryRecord | null {
  const live = priorRecords.filter((record) => {
    if (NOT_LIVE_STATUSES.includes(record.status)) return false;
    return applyDecay(record, now).effectiveStatus !== "EXPIRED";
  });
  if (live.length === 0) return null;
  return live.reduce((latest, record) =>
    record.lastObservedAt > latest.lastObservedAt ? record : latest,
  );
}

/**
 * Classifies a candidate finding against `priorRecords` — every
 * already-fetched `MemoryRecord` for the same scope + `subjectKey`, in any
 * status (the caller does the scope/subject narrowing; this function does
 * the "what changed" judgment).
 *
 * `candidate: null` means "this subjectKey was live before but is absent
 * from today's run" (e.g. a signal that no longer fires) — the only way to
 * get `RESOLVED`. `UNKNOWN` covers the honest "we can't tell" case: every
 * prior record for this subject has decayed past EXPIRED or was
 * superseded/archived/deleted, so there's no reliable prior claim left to
 * compare against, but the subject isn't brand new either (some record did
 * exist once).
 */
export function classifyNovelty(
  candidate: NoveltyCandidate | null,
  priorRecords: MemoryRecord[],
  now: string,
): NoveltyStatus {
  const live = latestLiveRecord(priorRecords, now);

  if (!live) {
    if (candidate) return priorRecords.length === 0 ? "NEW" : "UNKNOWN";
    return "UNKNOWN";
  }

  if (!candidate) return "RESOLVED";

  return payloadsEqual(candidate.payload, live.payload) ? "RECURRING" : "CHANGED";
}
