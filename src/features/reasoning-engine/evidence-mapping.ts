import type {
  EvidenceFamily,
  RankedEvidenceItem,
  ResearchHypothesis,
} from "@/features/research-engine/types";
import type { EvidenceMapping } from "@/features/reasoning-engine/types";

/**
 * Evidence-to-Hypothesis Mapping (Phase 4A.1). Purely bookkeeping over
 * fields Research already computed — never a new evidence classification,
 * never reads evidence content/statements. `distinctFamilyCount` is the
 * single mechanism behind "duplicate-family reports count once" everywhere
 * else in the Reasoning Engine (`causal-boundaries.ts`,
 * `hypothesis-comparison.ts`) — nothing else in this feature counts raw
 * evidence ids when it means to count independent support.
 */

/** The real `EvidenceFamily` an evidence id belongs to, or `null` if untracked (no family record exists for it). */
export function familyIdForEvidence(evidenceId: string, families: EvidenceFamily[]): string | null {
  const family = families.find((candidate) => candidate.memberEvidenceIds.includes(evidenceId));
  return family ? family.familyId : null;
}

/**
 * Distinct family count for a set of evidence ids. An id with no matching
 * `EvidenceFamily` record falls back to a synthetic per-id key
 * (`unfamilied:<id>`) rather than being silently dropped — untracked
 * evidence still counts as its own independent unit, it just can't be
 * deduplicated against anything else.
 */
export function distinctFamilyCount(evidenceIds: string[], families: EvidenceFamily[]): number {
  const keys = new Set(
    evidenceIds.map(
      (evidenceId) => familyIdForEvidence(evidenceId, families) ?? `unfamilied:${evidenceId}`,
    ),
  );
  return keys.size;
}

/**
 * 0-100 — `supportingFamilies / (supportingFamilies + missingEvidenceTypes.length)`,
 * always computed on family-deduplicated counts, never raw evidence-id
 * counts. `0` when there is no real support at all (nothing to cover, no
 * matter how few evidence types are "missing"); `100` when support exists
 * and nothing is missing.
 */
export function computeEvidenceCoverage(
  hypothesis: ResearchHypothesis,
  families: EvidenceFamily[],
): number {
  const supportingFamilies = distinctFamilyCount(hypothesis.supportingEvidenceIds, families);
  if (supportingFamilies === 0) return 0;
  const denominator = supportingFamilies + hypothesis.missingEvidenceTypes.length;
  if (denominator === 0) return 100;
  return Math.round((supportingFamilies / denominator) * 100);
}

/**
 * One `EvidenceMapping` per evidence id referenced by at least one
 * hypothesis (as support or conflict) — deterministically sorted by
 * `evidenceId` so output order never depends on hypothesis array order or
 * `Set`/`Map` iteration order.
 */
export function buildEvidenceMappings(
  hypotheses: ResearchHypothesis[],
  rankedEvidence: RankedEvidenceItem[],
  families: EvidenceFamily[],
): EvidenceMapping[] {
  const rankedById = new Map(rankedEvidence.map((item) => [item.evidenceId, item]));
  const evidenceIds = new Set<string>();
  for (const hypothesis of hypotheses) {
    for (const id of hypothesis.supportingEvidenceIds) evidenceIds.add(id);
    for (const id of hypothesis.conflictingEvidenceIds) evidenceIds.add(id);
  }

  return Array.from(evidenceIds)
    .sort()
    .map((evidenceId) => {
      const ranked = rankedById.get(evidenceId) ?? null;
      return {
        evidenceId,
        familyId: familyIdForEvidence(evidenceId, families),
        supportsHypotheses: hypotheses
          .filter((hypothesis) => hypothesis.supportingEvidenceIds.includes(evidenceId))
          .map((hypothesis) => hypothesis.hypothesisId)
          .sort(),
        conflictsWithHypotheses: hypotheses
          .filter((hypothesis) => hypothesis.conflictingEvidenceIds.includes(evidenceId))
          .map((hypothesis) => hypothesis.hypothesisId)
          .sort(),
        rank: ranked?.rank ?? null,
        qualityScore: ranked?.factors.quality ?? null,
      };
    });
}
