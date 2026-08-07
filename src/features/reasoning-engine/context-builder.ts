import type {
  Contradiction,
  EvidenceFamily,
  EvidenceItem,
  ResearchHypothesis,
  ResearchResult,
} from "@/features/research-engine/types";
import type { ReasoningRequest } from "@/features/intelligence-engine/brain/types";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";
import type { ReasoningFindingSummary, ReasoningMode } from "@/features/reasoning-engine/types";

/**
 * Reasoning Context Builder (Phase 4A.2). Assembles one bounded
 * `ReasoningContext` from already-computed inputs only — never fetches
 * `ResearchResult`/`CompressedMemoryContext` itself (that's a future
 * request-resolver/service concern, explicitly out of scope here). This
 * module's only real decision is `resolveMode`: the effective
 * `ReasoningMode` a caller should actually run with, which may only ever
 * DOWNGRADE `request.reasoningDepth`, never upgrade it.
 */

export type ReasoningContextInput = {
  request: ReasoningRequest;
  finding: ReasoningFindingSummary;
  researchResult: ResearchResult | null;
  /**
   * Phase 4B.1: in production this is `researchResult.evidence` verbatim
   * (see that field's own doc comment in `research-engine/types.ts`) —
   * passed as an explicit, separate field rather than read directly off
   * `researchResult` here so this module keeps its own documented
   * discipline ("assembles from already-computed inputs only," fully
   * testable without constructing a real `ResearchResult`). Empty when
   * `researchResult` is `null` or carries no real evidence.
   */
  evidence: EvidenceItem[];
  /** Same relationship to `researchResult.evidenceFamilies` as `evidence` above has to `researchResult.evidence`. */
  families: EvidenceFamily[];
  memory: CompressedMemoryContext;
  now: string;
};

export type ReasoningContext = {
  request: ReasoningRequest;
  finding: ReasoningFindingSummary;
  mode: ReasoningMode;
  researchResult: ResearchResult | null;
  evidence: EvidenceItem[];
  families: EvidenceFamily[];
  hypotheses: ResearchHypothesis[];
  contradictions: Contradiction[];
  memory: CompressedMemoryContext;
  now: string;
};

/** A `ResearchResult` this run can actually reason over — not `FAILED`, not expired against `now`, and carrying at least one real hypothesis. Never re-scores or re-validates the result itself; this is a pure availability check. */
function isResearchUsable(researchResult: ResearchResult | null, now: string): boolean {
  if (!researchResult) return false;
  if (researchResult.status === "FAILED") return false;
  if (researchResult.hypotheses.length === 0) return false;
  if (Date.parse(now) >= Date.parse(researchResult.expiresAt)) return false;
  return true;
}

function isMemoryUsable(memory: CompressedMemoryContext): boolean {
  return memory.facts.length > 0;
}

/**
 * Resolves the EFFECTIVE mode. `request.reasoningRequired: false` (depth
 * `NONE`) always wins outright — a Brain decision that reasoning isn't
 * warranted at all is a separate axis from "do we have enough to reason
 * with," and is never overridden by context availability. Otherwise: no
 * usable research AND no usable memory is the one hard floor
 * (`INSUFFICIENT_CONTEXT`); usable memory alone (no research) can only ever
 * support a `LIGHT` pass, regardless of what was requested; usable research
 * lets the requested depth through unchanged (`LIGHT`/`STANDARD`/`DEEP`) —
 * never upgraded beyond what was requested, and every path above already
 * only narrows it.
 */
export function resolveMode(
  request: ReasoningRequest,
  hasUsableResearch: boolean,
  hasUsableMemory: boolean,
): ReasoningMode {
  if (!request.reasoningRequired) return "NO_REASONING_NEEDED";
  if (!hasUsableResearch && !hasUsableMemory) return "INSUFFICIENT_CONTEXT";
  if (!hasUsableResearch) return "LIGHT";

  switch (request.reasoningDepth) {
    case "NONE":
      // Defensive only — `reasoning-hook.ts`'s own invariant is that
      // `reasoningRequired` is false whenever `reasoningDepth` is "NONE",
      // already handled above.
      return "NO_REASONING_NEEDED";
    case "LIGHT":
      return "LIGHT";
    case "STANDARD":
      return "STANDARD";
    case "DEEP":
      return "DEEP";
    default: {
      const exhaustive: never = request.reasoningDepth;
      throw new Error(`Unknown reasoning depth: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/**
 * Builds the bounded `ReasoningContext` every later pipeline stage reads
 * from. Never mutates `input` or anything inside it — every array field on
 * the returned context is either a fresh copy or a direct (never re-shaped)
 * reference to an already-immutable source (`researchResult.hypotheses`/
 * `.contradictions` are themselves never written to by anything in this
 * feature).
 */
export function buildReasoningContext(input: ReasoningContextInput): ReasoningContext {
  const hasUsableResearch = isResearchUsable(input.researchResult, input.now);
  const hasUsableMemory = isMemoryUsable(input.memory);
  const mode = resolveMode(input.request, hasUsableResearch, hasUsableMemory);

  return {
    request: input.request,
    finding: input.finding,
    mode,
    researchResult: input.researchResult,
    evidence: hasUsableResearch ? [...input.evidence] : [],
    families: hasUsableResearch ? [...input.families] : [],
    hypotheses: hasUsableResearch ? [...(input.researchResult?.hypotheses ?? [])] : [],
    contradictions: hasUsableResearch ? [...(input.researchResult?.contradictions ?? [])] : [],
    memory: input.memory,
    now: input.now,
  };
}
