import type { MemoryRecord } from "@/features/memory-engine/types";
import { applyDecay } from "@/features/memory-engine/decay";

/**
 * The Research Engine's own reuse gate, consuming Memory Engine data —
 * mirrors `orchestrator.ts`'s existing process-local `getCachedResult()`
 * check (same `cacheFingerprint` key), but backed by Memory's persisted
 * `PRIOR_RESEARCH` records instead of the in-process cache, so a prior
 * research result can be recognized across process restarts/sessions, not
 * just within one. Standalone and not yet wired into `runResearch()` —
 * plugging in is a follow-up sprint (see the Sprint 1 report); this module
 * only decides "is memory's own record of a prior result still trustworthy
 * enough to reuse," never performs the reuse itself and never fabricates a
 * `ResearchResult`.
 *
 * "Never trust stale memory without freshness validation": a match is only
 * ever reusable when its own record status is live (not
 * SUPERSEDED/ARCHIVED/DELETED — a superseded PRIOR_RESEARCH means a NEWER
 * observation already exists and should be preferred, which this module
 * has no way to fetch, so it declines rather than guess) AND its decayed
 * status is neither STALE nor EXPIRED.
 */
export type MemoryResearchReuseDecision =
  | {
      reuse: true;
      recordId: string;
      cacheFingerprint: string;
      questionFingerprint: string;
      lastStatus: string;
    }
  | { reuse: false; reason: string };

const NOT_LIVE_STATUSES: MemoryRecord["status"][] = ["SUPERSEDED", "ARCHIVED", "DELETED"];

export function checkMemoryForReusableResearch(
  cacheFingerprint: string,
  priorResearchRecords: MemoryRecord[],
  now: string,
): MemoryResearchReuseDecision {
  const matches = priorResearchRecords.filter(
    (record) =>
      record.type === "PRIOR_RESEARCH" &&
      record.payload.type === "PRIOR_RESEARCH" &&
      record.payload.cacheFingerprint === cacheFingerprint &&
      !NOT_LIVE_STATUSES.includes(record.status),
  );
  if (matches.length === 0) {
    return { reuse: false, reason: "no live prior-research memory for this fingerprint" };
  }

  const freshest = matches.reduce((latest, record) =>
    record.lastObservedAt > latest.lastObservedAt ? record : latest,
  );

  const decay = applyDecay(freshest, now);
  if (decay.effectiveStatus === "EXPIRED") {
    return {
      reuse: false,
      reason: "prior-research memory has expired — freshness validation failed",
    };
  }
  if (decay.effectiveStatus === "STALE") {
    return {
      reuse: false,
      reason: "prior-research memory has decayed to stale — freshness validation failed",
    };
  }
  if (freshest.payload.type !== "PRIOR_RESEARCH") {
    return { reuse: false, reason: "matched record is not a well-formed PRIOR_RESEARCH payload" };
  }

  return {
    reuse: true,
    recordId: freshest.id,
    cacheFingerprint: freshest.payload.cacheFingerprint,
    questionFingerprint: freshest.payload.questionFingerprint,
    lastStatus: freshest.payload.lastStatus,
  };
}
