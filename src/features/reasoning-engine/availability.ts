import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import { resolveResearchRequestForFinding } from "@/features/research-engine/request-resolver";
import { peekCachedResearchResult } from "@/features/research-engine/service";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";
import {
  resolveReasoningFindingSummary,
  resolveReasoningRequestForFinding,
} from "@/features/reasoning-engine/request-resolver";
import {
  computeReasoningCacheFingerprint,
  peekCachedReasoningResult,
} from "@/features/reasoning-engine/cache";
import type {
  ReasoningConfidenceTier,
  ReasoningMode,
  ReasoningResult,
} from "@/features/reasoning-engine/types";

/**
 * Phase 4C — cheap, cache-only reasoning lookups for a caller that already
 * built a `WavjorIntelligenceContext`/`CompressedMemoryContext` THIS request
 * (the Dashboard's `getWavjorIntelligenceAction`, Ask Wavjor's
 * `buildIntelligenceContextSummaries`). Deliberately does NOT import
 * `reasoning-engine/service.ts` or `actions.ts` — those re-derive their own
 * `WavjorIntelligenceContext` from scratch (a second Brain run plus a second
 * database round trip per finding), which is exactly what a caller iterating
 * over every finding on a single Dashboard load must never do (this
 * codebase's "only ever one Intelligence Engine/Brain run per request"
 * rule). Everything here is pure and synchronous — no I/O, never starts a
 * reasoning run.
 *
 * The fingerprint composition below intentionally mirrors `service.ts`'s own
 * `resolveReasoningInputs` (same four inputs: `findingId`, `reasoningDepth`,
 * the peeked Research cache fingerprint, and the caller's memory facts) so a
 * cache hit here is always the exact same cache entry
 * `getReasoningStatusForFindingAction`/`startReasoningForFindingAction` would
 * find or produce for the same finding — never a second, independently-keyed
 * cache.
 */

export type ReasoningAvailabilityStatus = "NOT_ELIGIBLE" | "NOT_STARTED" | "AVAILABLE";

export type ReasoningAvailability = {
  available: boolean;
  status: ReasoningAvailabilityStatus;
  mode: ReasoningMode | null;
  confidenceTier: ReasoningConfidenceTier | null;
};

export const NOT_ELIGIBLE_REASONING_AVAILABILITY: ReasoningAvailability = {
  available: false,
  status: "NOT_ELIGIBLE",
  mode: null,
  confidenceTier: null,
};

/**
 * Read-only cache peek for one finding, given an already-built context/memory
 * — returns `null` for "not eligible" or "eligible but nothing cached yet",
 * exactly like `service.ts`'s own `peekCachedReasoningResult` would for the
 * same real inputs. Never starts a reasoning run.
 */
export function peekReasoningResultFromContext(
  context: WavjorIntelligenceContext,
  findingId: string,
  memory: CompressedMemoryContext,
): ReasoningResult | null {
  const request = resolveReasoningRequestForFinding(context, findingId);
  if (!request) return null;

  const finding = resolveReasoningFindingSummary(context, findingId);
  if (!finding) return null;

  const researchRequest = resolveResearchRequestForFinding(context, findingId);
  const researchResult = researchRequest ? peekCachedResearchResult(researchRequest) : null;

  const fingerprint = computeReasoningCacheFingerprint({
    findingId,
    reasoningDepth: request.reasoningDepth,
    researchCacheFingerprint: researchResult?.cacheFingerprint ?? null,
    memoryFacts: memory.facts.map((fact) => fact.text),
  });

  return peekCachedReasoningResult(fingerprint);
}

/**
 * The Dashboard-facing availability summary — `NOT_ELIGIBLE` /
 * `NOT_STARTED` / `AVAILABLE`, plus `mode`/`confidenceTier` only once a real
 * cached `ReasoningResult` exists. Deliberately never includes the full
 * `ReasoningResult` itself — a caller wanting the full result for the
 * currently-open drawer should call `getReasoningStatusForFindingAction`
 * (the same action `ReasoningPanel` already uses), not read it off this
 * summary.
 */
export function peekReasoningAvailability(
  context: WavjorIntelligenceContext,
  findingId: string,
  memory: CompressedMemoryContext,
): ReasoningAvailability {
  const request = resolveReasoningRequestForFinding(context, findingId);
  if (!request) return NOT_ELIGIBLE_REASONING_AVAILABILITY;

  const cached = peekReasoningResultFromContext(context, findingId, memory);
  if (!cached) {
    return { available: true, status: "NOT_STARTED", mode: null, confidenceTier: null };
  }

  return {
    available: true,
    status: "AVAILABLE",
    mode: cached.mode,
    confidenceTier: cached.confidence.tier,
  };
}
