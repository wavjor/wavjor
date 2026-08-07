import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  AdvancedConfidenceFactors,
  AdvancedResearchConfidence,
  EvidenceFamily,
  EvidenceItem,
  ResearchConfidenceTier,
  SourceQualityAssessment,
  VerificationResult,
} from "@/features/research-engine/types";
import type { MissingEvidenceType } from "@/features/intelligence-engine/brain/types";

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Mirrors `result-builder.ts`'s own `independentSourceCount` logic
 * (families supplied -> family count; no families -> raw evidentiary
 * count) — kept as a small, independent copy rather than importing a
 * private helper across module boundaries, so this Phase 2C.1 module has
 * no dependency on Phase 2B's Result Builder internals.
 */
function computeIndependentSourceCount(
  evidentiary: EvidenceItem[],
  families: EvidenceFamily[] | undefined,
): number {
  if (!families) return evidentiary.length;
  const evidentiaryIds = new Set(evidentiary.map((item) => item.evidenceId));
  return families.filter(
    (family) =>
      family.contributesIndependentSource &&
      family.memberEvidenceIds.some((id) => evidentiaryIds.has(id)),
  ).length;
}

function averageQualityScore(
  evidentiary: EvidenceItem[],
  qualityAssessments: SourceQualityAssessment[],
): number {
  if (evidentiary.length === 0) return 0;
  const byId = new Map(qualityAssessments.map((assessment) => [assessment.evidenceId, assessment]));
  const scores = evidentiary.map((item) => byId.get(item.evidenceId)?.compositeScore ?? 50);
  return Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
}

function countByVerificationStatus(
  evidentiary: EvidenceItem[],
  verificationResults: VerificationResult[] | undefined,
): { verified: number; unverified: number; failed: number } {
  const counts = { verified: 0, unverified: 0, failed: 0 };
  if (!verificationResults) return counts;
  const byId = new Map(verificationResults.map((result) => [result.evidenceId, result]));
  for (const item of evidentiary) {
    const status = byId.get(item.evidenceId)?.overallStatus;
    if (status === "verified") counts.verified += 1;
    else if (status === "failed") counts.failed += 1;
    else if (status === "unverified") counts.unverified += 1;
  }
  return counts;
}

function countMissingRequiredEvidence(
  evidentiary: EvidenceItem[],
  requiredEvidenceTypes: MissingEvidenceType[],
): number {
  const covered = new Set(evidentiary.map((item) => item.evidenceType));
  return requiredEvidenceTypes.filter((type) => !covered.has(type)).length;
}

/**
 * Deterministic 0-100 score from real, named factors — never an LLM's
 * self-reported confidence. Independent sources and primary-evidence
 * presence dominate (up to 40 + 15 points); quality and verification add up
 * to another 40; missing required evidence and failed verification are
 * hard penalties, not softened by unrelated strong factors.
 */
function computeScore(factors: AdvancedConfidenceFactors): number {
  let score = 0;
  score += Math.min(factors.independentSourceCount, 5) * 8; // up to 40
  score += factors.primaryEvidenceCount > 0 ? 15 : 0;
  score += (factors.averageQualityScore / 100) * 25; // up to 25
  const verifiableTotal =
    factors.verifiedCount + factors.unverifiedCount + factors.failedVerificationCount;
  const verifiedRatio = verifiableTotal > 0 ? factors.verifiedCount / verifiableTotal : 0;
  score += verifiedRatio * 15; // up to 15
  score -= factors.missingRequiredEvidenceCount * 10;
  score -= factors.failedVerificationCount * 5;
  return Math.round(clamp(score));
}

/** HIGH requires both a strong score AND genuine multi-source independence — a single, even very high-quality, source can never alone justify HIGH. */
function resolveTier(score: number, independentSourceCount: number): ResearchConfidenceTier {
  if (score >= 75 && independentSourceCount >= 2) return "HIGH";
  if (score >= 50) return "MODERATE";
  return "LOW";
}

/**
 * The Advanced Confidence Engine (Phase 2C.1) — a standalone, richer
 * alternative to `result-builder.ts`'s Phase 2A/2B count-only
 * `computeResearchConfidence()`. Deliberately a NEW function producing the
 * NEW `AdvancedResearchConfidence` type (see its own doc comment in
 * `types.ts`) rather than a modification of the existing one — Phase 2B's
 * `buildResearchResult()`/`ResearchResult.confidence` are untouched by this
 * module; wiring this in as the active confidence computation is a future
 * integration step, not part of this phase.
 *
 * Filters to evidentiary (`LIVE`/`CACHED_LIVE`) evidence internally, same
 * Critical Data Integrity Rule as every other module in this feature —
 * `INSUFFICIENT` with a `null` score whenever there is no real evidentiary
 * support at all, never a fabricated number for "nothing."
 */
export function computeAdvancedResearchConfidence(input: {
  evidence: EvidenceItem[];
  qualityAssessments: SourceQualityAssessment[];
  requiredEvidenceTypes: MissingEvidenceType[];
  verificationResults?: VerificationResult[];
  families?: EvidenceFamily[];
}): AdvancedResearchConfidence {
  const evidentiary = input.evidence.filter((item) =>
    isEvidentiaryProvenance(item.provenanceStatus),
  );

  if (evidentiary.length === 0) {
    return {
      tier: "INSUFFICIENT",
      score: null,
      factors: {
        evidenceCount: 0,
        primaryEvidenceCount: 0,
        independentSourceCount: 0,
        averageQualityScore: 0,
        verifiedCount: 0,
        unverifiedCount: 0,
        failedVerificationCount: 0,
        missingRequiredEvidenceCount: input.requiredEvidenceTypes.length,
      },
    };
  }

  const { verified, unverified, failed } = countByVerificationStatus(
    evidentiary,
    input.verificationResults,
  );

  const factors: AdvancedConfidenceFactors = {
    evidenceCount: evidentiary.length,
    primaryEvidenceCount: evidentiary.filter((item) => item.sourceTier === "primary").length,
    independentSourceCount: computeIndependentSourceCount(evidentiary, input.families),
    averageQualityScore: averageQualityScore(evidentiary, input.qualityAssessments),
    verifiedCount: verified,
    unverifiedCount: unverified,
    failedVerificationCount: failed,
    missingRequiredEvidenceCount: countMissingRequiredEvidence(
      evidentiary,
      input.requiredEvidenceTypes,
    ),
  };

  const score = computeScore(factors);
  const tier = resolveTier(score, factors.independentSourceCount);

  return { tier, score, factors };
}
