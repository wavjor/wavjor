import type {
  EvidenceFamily,
  EvidenceItem,
  RankedEvidenceFactors,
  RankedEvidenceItem,
  ResearchPlan,
  SourceQualityAssessment,
} from "@/features/research-engine/types";

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

/** Fixed weights (sum to 1.0), declared here in one place — never learned/tuned, never re-derived per call. */
const WEIGHTS = {
  relevance: 0.3,
  quality: 0.25,
  directness: 0.15,
  independence: 0.15,
  corroboration: 0.1,
  freshness: 0.05,
} as const;

/** Does this item actually bear on what the plan asked about — the right entity, the right kind of gap. Deliberately excludes anything about outlet popularity/traffic. */
function relevanceScore(item: EvidenceItem, plan: ResearchPlan): number {
  let score = 30;
  const requestSymbols = new Set(
    plan.targetEntities
      .map((entity) => entity.symbol)
      .filter((symbol): symbol is string => Boolean(symbol)),
  );
  if (item.entityRefs.some((ref) => ref.symbol && requestSymbols.has(ref.symbol))) {
    score += 40;
  }
  if (item.evidenceType !== "other" && plan.requiredEvidenceTypes.includes(item.evidenceType)) {
    score += 30;
  }
  return Math.round(clamp(score));
}

function familyFor(
  evidenceId: string,
  families: EvidenceFamily[] | undefined,
): EvidenceFamily | null {
  return families?.find((family) => family.memberEvidenceIds.includes(evidenceId)) ?? null;
}

/**
 * The Evidence Ranking Engine (Phase 2C.1) — orders evidence for ONE
 * research question, never a global evidence leaderboard. Reuses the
 * Source Quality Engine's own `dimensions` (quality/directness/recency)
 * rather than re-deriving them, and — when `families` is supplied — a
 * family-aware independence override: a non-canonical duplicate of an
 * already-represented story ranks low on its own, even if its underlying
 * source would otherwise score well, since it adds no new information over
 * its family's canonical member.
 *
 * Deterministic: identical input always produces identical output, ties
 * broken by `evidenceId`. Never confuses source popularity with evidence
 * strength — no factor here is derived from anything but real, already-
 * computed fields.
 */
export function rankEvidence(
  evidence: EvidenceItem[],
  plan: ResearchPlan,
  qualityAssessments: SourceQualityAssessment[],
  families?: EvidenceFamily[],
): RankedEvidenceItem[] {
  const qualityById = new Map(
    qualityAssessments.map((assessment) => [assessment.evidenceId, assessment]),
  );

  const scored = evidence.map((item) => {
    const quality = qualityById.get(item.evidenceId) ?? null;
    const relevance = relevanceScore(item, plan);
    const qualityScore = quality?.compositeScore ?? 50;
    const directness = quality?.dimensions.directness ?? (item.directness === "direct" ? 90 : 40);
    const freshness = quality?.dimensions.recency ?? 50;
    const corroboration = quality?.dimensions.corroboration ?? 30;

    const family = familyFor(item.evidenceId, families);
    const independence = family
      ? family.canonicalEvidenceId === item.evidenceId
        ? 90
        : 20
      : (quality?.dimensions.independence ?? 60);

    const factors: RankedEvidenceFactors = {
      relevance,
      quality: qualityScore,
      directness,
      independence,
      corroboration,
      freshness,
    };

    const score = Math.round(
      clamp(
        relevance * WEIGHTS.relevance +
          qualityScore * WEIGHTS.quality +
          directness * WEIGHTS.directness +
          independence * WEIGHTS.independence +
          corroboration * WEIGHTS.corroboration +
          freshness * WEIGHTS.freshness,
      ),
    );

    return { evidenceId: item.evidenceId, score, factors };
  });

  scored.sort((a, b) => b.score - a.score || a.evidenceId.localeCompare(b.evidenceId));

  return scored.map((entry, index) => ({ ...entry, rank: index + 1 }));
}
