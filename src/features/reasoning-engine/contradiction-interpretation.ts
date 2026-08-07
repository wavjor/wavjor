import type {
  Contradiction,
  ContradictionKind,
  ResearchHypothesis,
} from "@/features/research-engine/types";
import type {
  ContradictionSeverity,
  InterpretedContradiction,
} from "@/features/reasoning-engine/types";

/**
 * Contradiction Interpretation (Phase 4A.1). Consumes `Contradiction[]` as
 * Research already produced it — never re-detects a contradiction, never
 * resolves which side is "correct" (that invariant is structural:
 * `Contradiction`/`InterpretedContradiction` carry no field a "winner"
 * could be written into). This module only classifies severity and traces
 * which hypotheses each contradiction actually touches.
 */

const SEVERITY_BY_KIND: Record<ContradictionKind, Exclude<ContradictionSeverity, "NONE">> = {
  // Escalated to SEVERE below when both sides anchor two different,
  // independently-supported hypotheses — a genuine disagreement between
  // competing explanations, not just one noisy item inside one explanation.
  direct: "MATERIAL",
  "scope-mismatch": "MINOR",
  "timing-mismatch": "MINOR",
  "fact-vs-interpretation": "MINOR",
  "primary-vs-secondary": "MATERIAL",
  unresolved: "MATERIAL",
};

function hypothesesInvolving(
  evidenceId: string,
  hypotheses: ResearchHypothesis[],
): ResearchHypothesis[] {
  return hypotheses.filter(
    (hypothesis) =>
      hypothesis.supportingEvidenceIds.includes(evidenceId) ||
      hypothesis.conflictingEvidenceIds.includes(evidenceId),
  );
}

/**
 * Classifies every real `Contradiction` by severity and by which
 * `hypothesisId`s it touches. Never mutates `contradictions` or any
 * `ResearchHypothesis` in `hypotheses` — every output object is newly
 * constructed via spread, preserving the original `evidenceIds`/`description`
 * verbatim.
 */
export function interpretContradictions(
  contradictions: Contradiction[],
  hypotheses: ResearchHypothesis[],
): InterpretedContradiction[] {
  return contradictions.map((contradiction) => {
    const [idA, idB] = contradiction.evidenceIds;
    const hypothesesA = hypothesesInvolving(idA, hypotheses);
    const hypothesesB = hypothesesInvolving(idB, hypotheses);
    const involvedHypothesisIds = Array.from(
      new Set([...hypothesesA, ...hypothesesB].map((hypothesis) => hypothesis.hypothesisId)),
    ).sort();

    let severity: Exclude<ContradictionSeverity, "NONE"> = SEVERITY_BY_KIND[contradiction.kind];
    if (contradiction.kind === "direct") {
      const distinctHypothesisIds = new Set([
        ...hypothesesA.map((hypothesis) => hypothesis.hypothesisId),
        ...hypothesesB.map((hypothesis) => hypothesis.hypothesisId),
      ]);
      const bothSidesSupportDifferentHypotheses =
        hypothesesA.length > 0 && hypothesesB.length > 0 && distinctHypothesisIds.size >= 2;
      severity = bothSidesSupportDifferentHypotheses ? "SEVERE" : "MATERIAL";
    }

    return { ...contradiction, severity, involvedHypothesisIds };
  });
}

const SEVERITY_RANK: Record<ContradictionSeverity, number> = {
  NONE: 0,
  MINOR: 1,
  MATERIAL: 2,
  SEVERE: 3,
};

/**
 * The worst (highest-rank) severity among every interpreted contradiction
 * touching this hypothesis — `NONE` if it's untouched by any. Never
 * averages multiple contradictions into a lower combined severity.
 */
export function contradictionSeverityForHypothesis(
  hypothesisId: string,
  interpreted: InterpretedContradiction[],
): ContradictionSeverity {
  let worst: ContradictionSeverity = "NONE";
  for (const contradiction of interpreted) {
    if (!contradiction.involvedHypothesisIds.includes(hypothesisId)) continue;
    if (SEVERITY_RANK[contradiction.severity] > SEVERITY_RANK[worst])
      worst = contradiction.severity;
  }
  return worst;
}
