import type {
  Contradiction,
  EvidenceFamily,
  EvidenceItem,
  ResearchHypothesis,
} from "@/features/research-engine/types";
import type {
  CausalLanguageTier,
  ContradictionSeverity,
  ReasoningHypothesis,
  ReasoningHypothesisStatus,
} from "@/features/reasoning-engine/types";
import {
  computeEvidenceCoverage,
  distinctFamilyCount,
} from "@/features/reasoning-engine/evidence-mapping";
import {
  contradictionSeverityForHypothesis,
  interpretContradictions,
} from "@/features/reasoning-engine/contradiction-interpretation";
import { assessTimeHorizon } from "@/features/reasoning-engine/time-horizon";
import { determineCausalLanguageTier } from "@/features/reasoning-engine/causal-boundaries";

export type CompareHypothesesInput = {
  hypotheses: ResearchHypothesis[];
  evidence: EvidenceItem[];
  families: EvidenceFamily[];
  contradictions: Contradiction[];
  now: string;
};

function deriveStatus(input: {
  supportingFamilyCount: number;
  conflictingFamilyCount: number;
  contradictionSeverity: ContradictionSeverity;
  causalTier: CausalLanguageTier;
  researchConfidence: number;
}): ReasoningHypothesisStatus {
  const {
    supportingFamilyCount,
    conflictingFamilyCount,
    contradictionSeverity,
    causalTier,
    researchConfidence,
  } = input;

  if (supportingFamilyCount === 0) return "UNRESOLVED";
  if (conflictingFamilyCount > supportingFamilyCount || contradictionSeverity === "SEVERE")
    return "REJECTED";
  if (causalTier === "INSUFFICIENT_EVIDENCE") return "UNRESOLVED";
  if (researchConfidence >= 60 && contradictionSeverity !== "MATERIAL") return "SUPPORTED";
  if (researchConfidence >= 40) return "PLAUSIBLE";
  return "WEAK";
}

/**
 * The Hypothesis Comparison Engine (Phase 4A.1) — wraps each already-built
 * `ResearchHypothesis` into a `ReasoningHypothesis`, never mutating the
 * input `hypotheses` array or any hypothesis inside it: every output object
 * is freshly constructed, with every array field copied via spread rather
 * than referenced, so a caller can safely freeze its input and this
 * function still succeeds.
 *
 * Preserves input order — the same order `research-engine/
 * hypothesis-builder.ts`'s own `EXPLANATORY_CATEGORY_ORDER` already
 * produced. Output order is a pure function of input order, never a
 * re-sort by "best first" (that judgment belongs to a future Result
 * Builder, out of scope here).
 *
 * The one cross-hypothesis step is COMPETING relabeling: once every
 * hypothesis's status is independently derived, any hypothesis that landed
 * on SUPPORTED or PLAUSIBLE is relabeled COMPETING whenever 2+ hypotheses
 * did. This never promotes/demotes a REJECTED/WEAK/UNRESOLVED hypothesis,
 * and never picks a winner among the competing set — multiple hypotheses
 * may remain genuinely competing, by design.
 */
export function compareHypotheses(input: CompareHypothesesInput): ReasoningHypothesis[] {
  const { hypotheses, evidence, families, contradictions, now } = input;
  if (hypotheses.length === 0) return [];

  const evidenceById = new Map(evidence.map((item) => [item.evidenceId, item]));
  const interpreted = interpretContradictions(contradictions, hypotheses);

  const results: ReasoningHypothesis[] = hypotheses.map((hypothesis) => {
    const evidenceCoverage = computeEvidenceCoverage(hypothesis, families);
    const contradictionSeverity = contradictionSeverityForHypothesis(
      hypothesis.hypothesisId,
      interpreted,
    );
    const timeHorizonAssessment = assessTimeHorizon({
      category: hypothesis.category,
      supportingEvidenceIds: hypothesis.supportingEvidenceIds,
      evidenceById,
      now,
    });
    const causal = determineCausalLanguageTier({
      hypothesis,
      allHypotheses: hypotheses,
      evidenceById,
      families,
      freshness: timeHorizonAssessment.freshness,
      contradictionSeverity,
    });
    const supportingFamilyCount = distinctFamilyCount(hypothesis.supportingEvidenceIds, families);
    const conflictingFamilyCount = distinctFamilyCount(hypothesis.conflictingEvidenceIds, families);
    const status = deriveStatus({
      supportingFamilyCount,
      conflictingFamilyCount,
      contradictionSeverity,
      causalTier: causal.tier,
      researchConfidence: hypothesis.confidence,
    });

    return {
      hypothesisId: hypothesis.hypothesisId,
      category: hypothesis.category,
      statement: hypothesis.statement,
      supportingEvidenceIds: [...hypothesis.supportingEvidenceIds],
      conflictingEvidenceIds: [...hypothesis.conflictingEvidenceIds],
      missingEvidenceTypes: [...hypothesis.missingEvidenceTypes],
      evidenceCoverage,
      contradictionSeverity,
      timeHorizon: timeHorizonAssessment.horizon,
      timeHorizonMismatch: timeHorizonAssessment.mismatch,
      freshness: timeHorizonAssessment.freshness,
      causalLanguageTier: causal.tier,
      causalReasons: causal.reasons,
      researchConfidence: hypothesis.confidence,
      status,
    };
  });

  const promotable = results.filter(
    (result) => result.status === "SUPPORTED" || result.status === "PLAUSIBLE",
  );
  if (promotable.length >= 2) {
    for (const result of promotable) result.status = "COMPETING";
  }

  return results;
}
