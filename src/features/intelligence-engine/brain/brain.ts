import { runRelationshipEngine } from "@/features/intelligence-engine/brain/relationship-engine";
import { runConflictEngine } from "@/features/intelligence-engine/brain/conflict-engine";
import { runImportanceEngine } from "@/features/intelligence-engine/brain/importance-engine";
import { buildEvidenceGraph } from "@/features/intelligence-engine/brain/evidence-graph";
import { applyUserModelRelevance } from "@/features/intelligence-engine/brain/relevance-adjustment";
import { buildReasoningRequest } from "@/features/intelligence-engine/brain/reasoning-hook";
import { buildResearchRequest } from "@/features/intelligence-engine/brain/research-hook";
import { buildDecisions } from "@/features/intelligence-engine/brain/decision-engine";
import { summarizeHypotheses } from "@/features/intelligence-engine/brain/hypothesis-layer";
import { selectNextConsideration } from "@/features/intelligence-engine/brain/next-consideration";
import type { IntelligenceSignal, IntelligenceStory } from "@/features/intelligence-engine/types";
import type {
  BrainOutput,
  HypothesisSetSummary,
  ReasoningRequest,
  ResearchRequest,
  UserModel,
} from "@/features/intelligence-engine/brain/types";

export type RunBrainInput = {
  signals: IntelligenceSignal[];
  stories: IntelligenceStory[];
  userModel?: UserModel | null;
};

/**
 * The Brain Orchestrator (accepted Phase 1 + Phase 1.5 architecture,
 * section 19). Pure, synchronous, in-memory — no Supabase/FMP/AI call
 * anywhere in this function or anything it calls. Executes the accepted
 * 12-step order and returns a `BrainOutput` that is valid (never throws,
 * never returns `null`) even when every input is empty.
 */
export function runBrain(input: RunBrainInput): BrainOutput {
  // 1-2. Compound findings (Relationship Engine).
  const compoundFindings = runRelationshipEngine(input.signals);

  // 3. Conflict findings (Conflict Engine).
  const conflictFindings = runConflictEngine(input.signals);

  // Fill each compound finding's `storyIds` — which existing stories it
  // overlaps with — now that both compound findings and stories exist.
  for (const compound of compoundFindings) {
    compound.storyIds = input.stories
      .filter((story) => story.signalIds.some((signalId) => compound.signalIds.includes(signalId)))
      .map((story) => story.id);
  }

  // 4. Evidence Graph is built after ranking (needs `ranked` for absorbedInto
  // edges) — see below.

  // 5. Rank stories + Brain findings (Importance Engine).
  const ranked = runImportanceEngine({
    stories: input.stories,
    compoundFindings,
    conflictFindings,
    signals: input.signals,
  });

  // 6. Optional User Model relevance adjustment — identity when absent.
  const { adjusted, adjustments } = applyUserModelRelevance(ranked, input.userModel ?? null);

  // 7. Reasoning Requests (classification only, no AI call).
  const reasoningRequestsById = new Map<string, ReasoningRequest>(
    adjusted.map((entry) => [entry.id, buildReasoningRequest(entry)]),
  );

  // 8. Research Requests (classification only, no network call).
  const researchRequestsById = new Map<string, ResearchRequest>(
    adjusted.map((entry) => [entry.id, buildResearchRequest(entry)]),
  );

  // 9. Decisions.
  const decisions = buildDecisions(adjusted, reasoningRequestsById, researchRequestsById);

  // 10. Hypothesis summaries — Phase 1 never generates a real `Hypothesis`,
  // so every finding's summary is deterministically `insufficient-evidence`.
  const hypothesesByFinding: Record<string, HypothesisSetSummary> = {};
  for (const entry of adjusted) {
    hypothesesByFinding[entry.id] = summarizeHypotheses([]);
  }

  // 11. Next Consideration selection (at most one primary result).
  const nextConsideration = selectNextConsideration({ ranked: adjusted, researchRequestsById });

  // 4 (cont'd). Evidence Graph, now that `ranked` (with suppression flags)
  // is available for absorbedInto edges.
  const evidenceGraph = buildEvidenceGraph({
    signals: input.signals,
    stories: input.stories,
    compoundFindings,
    conflictFindings,
    ranked: adjusted,
  });

  // 12. Final BrainOutput.
  return {
    compoundFindings,
    conflictFindings,
    ranked: adjusted,
    evidenceGraph,
    reasoningRequests: Array.from(reasoningRequestsById.values()),
    researchRequests: Array.from(researchRequestsById.values()),
    decisions,
    hypothesesByFinding,
    nextConsideration,
    relevanceAdjustments: adjustments,
  };
}
