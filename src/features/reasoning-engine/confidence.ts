import type {
  ContradictionSeverity,
  ReasoningConclusion,
  ReasoningConfidence,
  ReasoningHypothesis,
  ReasoningMemorySummary,
  ReasoningUncertainty,
  UncertaintyLevel,
} from "@/features/reasoning-engine/types";
import type { MissingEvidenceType } from "@/features/intelligence-engine/brain/types";

/**
 * Confidence + Uncertainty (Phase 4A.2) — Reasoning's OWN, deterministic
 * confidence scale, never blended with `ResearchConfidence`/
 * `AdvancedResearchConfidence`. `memory.recurrenceNoted`/`priorResearchNoted`
 * are read only to populate the display-only `memoryCorroboration` factor —
 * neither term ever appears in the `score` formula below, which is the
 * structural guarantee behind "memory may not numerically increase
 * confidence."
 */

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

const CONTRADICTION_PENALTY: Record<ContradictionSeverity, number> = {
  NONE: 0,
  MINOR: 10,
  MATERIAL: 25,
  SEVERE: 40,
};

const COMPETING_PENALTY_PER_HYPOTHESIS = 15;
const MAX_COMPETING_PENALTY = 30;

const HIGH_THRESHOLD = 70;
const MODERATE_THRESHOLD = 45;

/** A non-primary anchor's own confidence is discounted before scoring — it was never strong enough to become primary. */
const ALTERNATIVE_ANCHOR_DISCOUNT = 0.6;

type Anchor = { conclusion: ReasoningConclusion; hypothesis: ReasoningHypothesis };

function bestAlternative(
  alternativeConclusions: ReasoningConclusion[],
  hypothesesById: Map<string, ReasoningHypothesis>,
): Anchor | null {
  let best: Anchor | null = null;
  for (const conclusion of alternativeConclusions) {
    const hypothesis = hypothesesById.get(conclusion.hypothesisId);
    if (!hypothesis) continue;
    if (
      !best ||
      hypothesis.researchConfidence > best.hypothesis.researchConfidence ||
      (hypothesis.researchConfidence === best.hypothesis.researchConfidence &&
        hypothesis.hypothesisId < best.hypothesis.hypothesisId)
    ) {
      best = { conclusion, hypothesis };
    }
  }
  return best;
}

export type ComputeReasoningConfidenceInput = {
  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  hypothesesById: Map<string, ReasoningHypothesis>;
  memory: ReasoningMemorySummary;
};

/**
 * `tier: "INSUFFICIENT"` (and `score: null`) if and only if there is
 * neither a primary conclusion NOR any real alternative to anchor a score
 * to — every other tier always carries a real, factor-derived `score`.
 */
export function computeReasoningConfidence(
  input: ComputeReasoningConfidenceInput,
): ReasoningConfidence {
  const primaryHypothesis = input.primaryConclusion
    ? (input.hypothesesById.get(input.primaryConclusion.hypothesisId) ?? null)
    : null;
  const bestAlt = bestAlternative(input.alternativeConclusions, input.hypothesesById);

  const memoryCorroboration: "NONE" | "PRESENT" =
    input.memory.recurrenceNoted || input.memory.priorResearchNoted ? "PRESENT" : "NONE";

  if (!primaryHypothesis && !bestAlt) {
    return {
      tier: "INSUFFICIENT",
      score: null,
      factors: {
        primaryConclusionResearchConfidence: null,
        evidenceCoverage: 0,
        contradictionPenalty: 0,
        competingHypothesisPenalty: 0,
        memoryCorroboration,
      },
    };
  }

  const anchor = primaryHypothesis ?? bestAlt!.hypothesis;
  const baseConfidence = primaryHypothesis
    ? primaryHypothesis.researchConfidence
    : Math.round(bestAlt!.hypothesis.researchConfidence * ALTERNATIVE_ANCHOR_DISCOUNT);

  const contradictionPenalty = CONTRADICTION_PENALTY[anchor.contradictionSeverity];
  const competingCount = input.alternativeConclusions.filter(
    (c) => c.status === "COMPETING",
  ).length;
  const competingHypothesisPenalty = Math.min(
    MAX_COMPETING_PENALTY,
    competingCount * COMPETING_PENALTY_PER_HYPOTHESIS,
  );

  // Deliberately no `memoryCorroboration` term anywhere in this formula.
  const score = Math.round(
    clamp(baseConfidence - contradictionPenalty - competingHypothesisPenalty),
  );
  const tier = score >= HIGH_THRESHOLD ? "HIGH" : score >= MODERATE_THRESHOLD ? "MODERATE" : "LOW";

  return {
    tier,
    score,
    factors: {
      primaryConclusionResearchConfidence: primaryHypothesis
        ? primaryHypothesis.researchConfidence
        : null,
      evidenceCoverage: anchor.evidenceCoverage,
      contradictionPenalty,
      competingHypothesisPenalty,
      memoryCorroboration,
    },
  };
}

const UNCERTAINTY_RANK: Record<UncertaintyLevel, number> = {
  LOW: 0,
  MODERATE: 1,
  HIGH: 2,
  SEVERE: 3,
};

export type ComputeUncertaintyInput = {
  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  hypothesesById: Map<string, ReasoningHypothesis>;
};

function collectMissingEvidence(
  primaryConclusion: ReasoningConclusion | null,
  alternativeConclusions: ReasoningConclusion[],
  hypothesesById: Map<string, ReasoningHypothesis>,
): MissingEvidenceType[] {
  const ids = [
    ...(primaryConclusion ? [primaryConclusion.hypothesisId] : []),
    ...alternativeConclusions.map((c) => c.hypothesisId),
  ];
  const types = new Set<MissingEvidenceType>();
  for (const id of ids) {
    const hypothesis = hypothesesById.get(id);
    if (!hypothesis) continue;
    for (const type of hypothesis.missingEvidenceTypes) types.add(type);
  }
  return Array.from(types).sort();
}

/**
 * Every triggered condition contributes its own reason string AND its own
 * severity level; the reported `level` is the WORST (highest-rank) level
 * among everything that actually fired. This construction structurally
 * guarantees "reasons non-empty whenever level !== LOW": `level` can only
 * be non-`LOW` when at least one trigger fired, and every trigger that
 * fires always contributes a reason.
 */
export function computeUncertainty(input: ComputeUncertaintyInput): ReasoningUncertainty {
  const competingCount = input.alternativeConclusions.filter(
    (c) => c.status === "COMPETING",
  ).length;
  const anchorHypothesis = input.primaryConclusion
    ? input.hypothesesById.get(input.primaryConclusion.hypothesisId)
    : undefined;
  const missingEvidence = collectMissingEvidence(
    input.primaryConclusion,
    input.alternativeConclusions,
    input.hypothesesById,
  );

  const triggers: Array<{ reason: string; level: UncertaintyLevel }> = [];

  if (!input.primaryConclusion && input.alternativeConclusions.length === 0) {
    triggers.push({
      reason:
        "No supported, plausible, or competing explanation exists for this finding given current evidence.",
      level: "SEVERE",
    });
  } else if (!input.primaryConclusion) {
    triggers.push({
      reason: "No single explanation is strongly supported by current evidence.",
      level: "HIGH",
    });
  }

  if (competingCount >= 2) {
    triggers.push({ reason: "Multiple explanations remain genuinely competing.", level: "HIGH" });
  }

  if (anchorHypothesis?.contradictionSeverity === "SEVERE") {
    triggers.push({
      reason: "A severe, unresolved contradiction affects the leading explanation.",
      level: "HIGH",
    });
  } else if (anchorHypothesis?.contradictionSeverity === "MATERIAL") {
    triggers.push({
      reason: "A real contradiction affects the leading explanation.",
      level: "MODERATE",
    });
  }

  if (missingEvidence.length > 0) {
    triggers.push({
      reason: `Evidence gaps remain: ${missingEvidence.join(", ")}.`,
      level: "MODERATE",
    });
  }

  if (triggers.length === 0) {
    return { level: "LOW", reasons: [], missingEvidence };
  }

  const level = triggers.reduce<UncertaintyLevel>(
    (worst, trigger) =>
      UNCERTAINTY_RANK[trigger.level] > UNCERTAINTY_RANK[worst] ? trigger.level : worst,
    "LOW",
  );

  return { level, reasons: triggers.map((trigger) => trigger.reason), missingEvidence };
}
