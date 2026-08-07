import type {
  WavjorIntelligenceContext,
  IntelligenceSignal,
  IntelligenceStory,
} from "@/features/intelligence-engine/types";
import type {
  CompoundFinding,
  ConflictFinding,
  RankedFinding,
  ReasoningRequest,
} from "@/features/intelligence-engine/brain/types";
import type { ReasoningFindingSummary } from "@/features/reasoning-engine/types";

/**
 * Reasoning Request Resolver (Phase 4B) — mirrors
 * `research-engine/request-resolver.ts`'s own shape exactly: a pure lookup
 * into a `WavjorIntelligenceContext` the caller already built server-side,
 * never a parameter a client can shape. `findingId: string` is the only
 * client-suppliable value anywhere in this module — there is no code path
 * that accepts a `ReasoningRequest` object from a caller, so a forged one
 * is impossible by the function's own signature, not merely disallowed by
 * convention.
 */

/**
 * Returns `null` when the current Brain run doesn't recognize `findingId`
 * (stale/expired finding, a different user's context, or the Brain didn't
 * run at all), OR when the Brain decided reasoning isn't required for it
 * (`reasoningRequired: false`) — both honest "no request" outcomes for this
 * resolver's callers, which only ever want a request worth acting on.
 * Never mutates or re-derives a new `ReasoningRequest` — the exact object
 * `runBrain()` already produced is returned unchanged.
 */
export function resolveReasoningRequestForFinding(
  context: WavjorIntelligenceContext,
  findingId: string,
): ReasoningRequest | null {
  if (!context.brain) return null;
  const request = context.brain.reasoningRequests.find(
    (candidate) => candidate.findingId === findingId,
  );
  if (!request || !request.reasoningRequired) return null;
  return request;
}

/** Highest `personalImpact` among the finding's own real constituent signals — a real, already-computed value, never estimated. `0` when none of `signalIds` resolves to a real signal (defensive; should not happen for a genuine Brain-produced finding). */
function personalImpactForSignalIds(signalIds: string[], signals: IntelligenceSignal[]): number {
  const impacts = signals
    .filter((signal) => signalIds.includes(signal.id))
    .map((signal) => signal.personalImpact);
  return impacts.length > 0 ? Math.max(...impacts) : 0;
}

function storyToFindingSummary(
  story: IntelligenceStory,
  signals: IntelligenceSignal[],
): ReasoningFindingSummary {
  return {
    findingId: story.id,
    headline: story.headline,
    summary: story.summary,
    confidence: story.confidence,
    priorityBand: story.priorityBand as "HIGH" | "MEDIUM" | "LOW",
    personalImpact: personalImpactForSignalIds(story.signalIds, signals),
    direction: story.direction,
  };
}

/**
 * `CompoundFinding`/`ConflictFinding` carry no `direction` field the way a
 * plain story does — same honest coarse-label reasoning already documented
 * on `intelligence-engine/actions.ts`'s `observationFromRankedFinding`
 * (Phase 3C Sprint 2): a compound finding is always risk-reinforcing
 * (`"negative"`); a conflict finding is a genuine two-sided disagreement,
 * mapped to `"neutral"` since `ReasoningFindingSummary.direction` has no
 * "mixed" value to invent one for.
 */
function rankedEntryToFindingSummary(
  entry: RankedFinding,
  signals: IntelligenceSignal[],
): ReasoningFindingSummary {
  if (entry.kind === "story") {
    return storyToFindingSummary(entry.finding as IntelligenceStory, signals);
  }
  if (entry.kind === "compound") {
    const compound = entry.finding as CompoundFinding;
    return {
      findingId: compound.id,
      headline: compound.headline,
      summary: compound.summary,
      confidence: compound.confidence,
      priorityBand: compound.priorityBand as "HIGH" | "MEDIUM" | "LOW",
      personalImpact: personalImpactForSignalIds(compound.signalIds, signals),
      direction: "negative",
    };
  }
  const conflict = entry.finding as ConflictFinding;
  return {
    findingId: conflict.id,
    headline: conflict.headline,
    summary: conflict.summary,
    confidence: conflict.confidence,
    priorityBand: conflict.priorityBand as "HIGH" | "MEDIUM" | "LOW",
    personalImpact: personalImpactForSignalIds(conflict.signalIds, signals),
    direction: "neutral",
  };
}

/**
 * The finding-summary counterpart to `resolveReasoningRequestForFinding` —
 * same context, same `findingId`, same "real data only, never client-
 * shaped" discipline. Looks up the finding in the Brain's own already-
 * ranked output (`context.brain.ranked`), never re-runs or re-ranks
 * anything. Returns `null` under the same conditions
 * `resolveReasoningRequestForFinding` does (no Brain, or `findingId` not
 * found) — a caller should treat either resolver returning `null` as "not
 * eligible for reasoning right now."
 */
export function resolveReasoningFindingSummary(
  context: WavjorIntelligenceContext,
  findingId: string,
): ReasoningFindingSummary | null {
  if (!context.brain) return null;
  const entry = context.brain.ranked.find((candidate) => candidate.id === findingId);
  if (!entry) return null;
  return rankedEntryToFindingSummary(entry, context.signals);
}
