import type { MemoryRecord, MemoryTrend } from "@/features/memory-engine/types";
import { applyDecay } from "@/features/memory-engine/decay";

/** Read straight off a live `RECURRENCE` record's own payload — never recomputed from scratch here. write-policy.ts's REINFORCE path is the only thing that ever advances `occurrenceCount`/`trend`; this module only reads what it already decided. */
export type RecurrenceInfo = {
  trend: MemoryTrend;
  occurrenceCount: number;
  firstSeenAt: string;
};

/**
 * Finds the live `RECURRENCE` record (if any) for a subject and reports
 * its trend/occurrenceCount. Returns `null` when there's no recurrence
 * history yet — an honest "we don't know" rather than a fabricated
 * `occurrenceCount: 0`/`trend: "new"`, since a subject with zero
 * `RECURRENCE` writes may still be perfectly well-known via other memory
 * types (e.g. a single `PRIOR_FINDING`).
 */
export function classifyRecurrence(
  priorRecords: MemoryRecord[],
  now: string,
): RecurrenceInfo | null {
  const candidates = priorRecords.filter(
    (record) =>
      record.type === "RECURRENCE" &&
      record.status !== "SUPERSEDED" &&
      record.status !== "ARCHIVED" &&
      record.status !== "DELETED" &&
      applyDecay(record, now).effectiveStatus !== "EXPIRED",
  );
  if (candidates.length === 0) return null;

  const latest = candidates.reduce((newest, record) =>
    record.lastObservedAt > newest.lastObservedAt ? record : newest,
  );
  if (latest.payload.type !== "RECURRENCE") return null;

  return {
    trend: latest.payload.trend,
    occurrenceCount: latest.payload.occurrenceCount,
    firstSeenAt: latest.payload.firstSeenAt,
  };
}
