import type {
  ConflictFinding,
  CostBudgetClass,
  RankedFinding,
  ReasoningDepth,
  ReasoningRequest,
} from "@/features/intelligence-engine/brain/types";

/** A conflict below this confidence, at or above this importance, is DEEP — genuinely uncertain *and* consequential. */
const DEEP_CONFIDENCE_CEILING = 60;
const DEEP_IMPORTANCE_FLOOR = 80;

const TOKEN_BUDGET_BY_DEPTH: Record<ReasoningDepth, CostBudgetClass> = {
  NONE: "ZERO",
  LIGHT: "LOW",
  STANDARD: "STANDARD",
  DEEP: "HIGH",
};

const CONFIDENCE_FLOOR_BY_DEPTH: Record<ReasoningDepth, number> = {
  NONE: 0,
  LIGHT: 50,
  STANDARD: 60,
  DEEP: 70,
};

function depthFor(entry: RankedFinding): {
  depth: ReasoningDepth;
  reason: string;
  unresolvedQuestions: string[];
} {
  if (entry.kind === "story") {
    return {
      depth: "NONE",
      reason:
        "Plain single-evaluator story with sufficient deterministic evidence — the existing template explanation is already sufficient.",
      unresolvedQuestions: [],
    };
  }

  if (entry.kind === "compound") {
    const question =
      entry.finding.confidence < 75
        ? [
            `What is the underlying driver connecting the signals behind "${entry.finding.headline}"?`,
          ]
        : [];
    return {
      depth: "LIGHT",
      reason:
        "Two or more reinforcing signals form a compound finding that benefits from one short combined explanation.",
      unresolvedQuestions: question,
    };
  }

  // conflict
  const conflict = entry.finding as ConflictFinding;
  const isDeep =
    conflict.confidence < DEEP_CONFIDENCE_CEILING && entry.importance >= DEEP_IMPORTANCE_FLOOR;
  if (isDeep) {
    return {
      depth: "DEEP",
      reason:
        "High-importance conflict with low aggregate confidence — alternative interpretations are genuinely warranted.",
      unresolvedQuestions: [
        `What explains the disagreement in "${conflict.headline}"?`,
        `Which side of this conflict is more likely to persist?`,
        `Is there a real cause connecting both sides, or are they unrelated?`,
      ],
    };
  }
  return {
    depth: "STANDARD",
    reason:
      "A real contradiction between two signals requires one combined explanation of both sides.",
    unresolvedQuestions: [`What explains the disagreement in "${conflict.headline}"?`],
  };
}

/**
 * The Reasoning Hook (accepted Phase 1.5 architecture, section 13). Pure
 * classification — never reasons itself, never calls AI. Depth is decided
 * entirely from already-computed Brain properties (finding kind, confidence,
 * importance), never from evidence *content*.
 */
export function buildReasoningRequest(entry: RankedFinding): ReasoningRequest {
  const { depth, reason, unresolvedQuestions } = depthFor(entry);

  return {
    findingId: entry.id,
    reasoningRequired: depth !== "NONE",
    reasoningDepth: depth,
    reason,
    evidenceIds: entry.finding.evidence.map((_, index) => `${entry.id}:evidence:${index}`),
    unresolvedQuestions,
    confidenceFloor: CONFIDENCE_FLOOR_BY_DEPTH[depth],
    tokenBudgetClass: TOKEN_BUDGET_BY_DEPTH[depth],
  };
}
