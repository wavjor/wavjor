import type { ReasoningExplainInput } from "@/features/ai-analysis/types";
import type {
  CausalLanguageTier,
  ReasoningConclusion,
  ReasoningResult,
} from "@/features/reasoning-engine/types";

/**
 * Phase 4C — plain, pure presentation-mapping helpers for `ReasoningPanel`
 * (`reasoning-panel.tsx`), split into their own `.ts` module so they can be
 * unit tested directly (`reasoning-panel.test.ts`) — this codebase's
 * testing convention is Vitest with `environment: "node"` only (no jsdom/
 * RTL, no `*.test.tsx`), so a `.tsx` file's JSX can't be parsed by a test
 * importing it even for a plain function; keeping this logic here is what
 * makes it testable at all.
 */

export const CAUSAL_LANGUAGE_LABEL: Record<CausalLanguageTier, string> = {
  CAUSED_BY: "caused by",
  LIKELY_CONTRIBUTED_TO: "likely contributed to",
  CONSISTENT_WITH: "consistent with",
  MAY_BE_RELATED_TO: "may be related to",
  INSUFFICIENT_EVIDENCE: "insufficient evidence to link to",
};

/** Honest fallback when there is no single supported conclusion — never fabricates one. */
export function noPrimaryConclusionMessage(result: ReasoningResult): string {
  if (result.status === "CONFLICTING_EVIDENCE" || result.alternativeConclusions.length > 0) {
    return "Current evidence supports multiple explanations.";
  }
  return "Evidence is insufficient to determine a likely cause.";
}

export function conclusionLine(conclusion: ReasoningConclusion): string {
  return `${conclusion.statement} (${CAUSAL_LANGUAGE_LABEL[conclusion.causalLanguageTier]} the evidence).`;
}

/** Compresses a real `ReasoningResult` into the leaf-layer `ReasoningExplainInput` the AI presenter accepts — never a raw evidence id, memory summary, or cache fingerprint. */
export function buildReasoningExplainInput(
  headline: string,
  result: ReasoningResult,
): ReasoningExplainInput {
  return {
    headline,
    status: result.status,
    primaryConclusion: result.primaryConclusion
      ? {
          statement: result.primaryConclusion.statement,
          causalLanguageTier: result.primaryConclusion.causalLanguageTier,
          status: result.primaryConclusion.status,
        }
      : null,
    alternativeConclusions: result.alternativeConclusions.map((conclusion) => ({
      statement: conclusion.statement,
      causalLanguageTier: conclusion.causalLanguageTier,
      status: conclusion.status,
    })),
    unresolvedQuestions: result.unresolvedQuestions,
    scenarios: result.scenarios.map((scenario) => ({
      kind: scenario.kind,
      conditions: scenario.conditions,
      userImpact: scenario.userImpact,
    })),
    confidenceTier: result.confidence.tier,
    uncertaintyLevel: result.uncertainty.level,
    uncertaintyReasons: result.uncertainty.reasons,
    timeHorizon: result.timeHorizon,
    missingEvidenceTypes: result.missingEvidence,
    nextConsideration: result.nextConsideration,
    researchNeeded: result.researchNeeded ? { reason: result.researchNeeded.reason } : null,
  };
}
