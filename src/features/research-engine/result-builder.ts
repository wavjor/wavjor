import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { summarizeHypotheses } from "@/features/intelligence-engine/brain/hypothesis-layer";
import type {
  AdvancedResearchConfidence,
  Contradiction,
  EvidenceFamily,
  EvidenceItem,
  RankedEvidenceItem,
  ResearchConfidence,
  ResearchHypothesis,
  ResearchPlan,
  ResearchResult,
  ResearchResultStatus,
  VerificationResult,
} from "@/features/research-engine/types";
import type { MissingEvidenceType } from "@/features/intelligence-engine/brain/types";

const MIN_EVIDENCE_FOR_HIGH = 3;
const MIN_EVIDENCE_FOR_MODERATE = 2;

/**
 * Phase 2A's confidence computation — evidence COUNT and TIER only. See
 * `ResearchConfidence`'s own doc comment in `types.ts` for exactly what's
 * deliberately absent (source quality, corroboration weighting, contradiction
 * penalties — Phase 2C's Ranking/fuller Confidence Engine) and why. Every
 * factor here is a literal count over real `EvidenceItem[]`, never
 * estimated. Filters to evidentiary (`LIVE`/`CACHED_LIVE`) items internally
 * — the Critical Data Integrity Rule — so a caller that (like Phase 2A's own
 * tests) never sets `provenanceStatus` explicitly still gets the exact same
 * numbers it always did, since `test-fixtures.ts`'s `buildEvidenceItem()`
 * defaults to `"LIVE"`.
 */
export function computeResearchConfidence(evidence: EvidenceItem[]): ResearchConfidence {
  const evidentiary = evidence.filter((item) => isEvidentiaryProvenance(item.provenanceStatus));
  const primaryEvidenceCount = evidentiary.filter((item) => item.sourceTier === "primary").length;
  const directEvidenceCount = evidentiary.filter((item) => item.directness === "direct").length;
  const factors = { evidenceCount: evidentiary.length, primaryEvidenceCount, directEvidenceCount };

  if (evidentiary.length === 0) return { tier: "INSUFFICIENT", factors };
  if (primaryEvidenceCount > 0 && evidentiary.length >= MIN_EVIDENCE_FOR_HIGH) {
    return { tier: "HIGH", factors };
  }
  if (evidentiary.length >= MIN_EVIDENCE_FOR_MODERATE) return { tier: "MODERATE", factors };
  return { tier: "LOW", factors };
}

/** `requiredEvidenceTypes` the plan asked for that nothing SUPPORTING actually covers. */
function findMissingEvidenceTypes(
  required: MissingEvidenceType[],
  supportingEvidence: EvidenceItem[],
): MissingEvidenceType[] {
  const covered = new Set(supportingEvidence.map((item) => item.evidenceType));
  return required.filter((type) => !covered.has(type));
}

/** Deterministic, template-built — never AI prose. This is what makes `ResearchResult` usable without any AI Presenter. Honest about exclusions: a non-evidentiary or verification-failed item that was collected but couldn't support the result is named as excluded, never silently dropped. */
function buildEvidenceSummary(
  supportingEvidence: EvidenceItem[],
  allEvidence: EvidenceItem[],
  plan: ResearchPlan,
): string {
  const excludedCount = allEvidence.length - supportingEvidence.length;

  if (supportingEvidence.length === 0) {
    if (excludedCount > 0) {
      return `No evidentiary support was found for: ${plan.question} (${excludedCount} non-evidentiary item${excludedCount === 1 ? "" : "s"} excluded).`;
    }
    return `No evidence was collected for: ${plan.question}`;
  }

  const primaryCount = supportingEvidence.filter((item) => item.sourceTier === "primary").length;
  const base = `Collected ${supportingEvidence.length} evidence item${supportingEvidence.length === 1 ? "" : "s"} (${primaryCount} primary) for: ${plan.question}`;
  return excludedCount > 0
    ? `${base} (${excludedCount} non-evidentiary item${excludedCount === 1 ? "" : "s"} excluded).`
    : base;
}

/** True only when a contradiction's BOTH sides are actually part of what this result is treating as support — a contradiction between two items that were themselves excluded (non-evidentiary, or failed verification) doesn't make the remaining support conflicting. */
function hasUnresolvedContradiction(
  supportingEvidence: EvidenceItem[],
  contradictions: Contradiction[],
): boolean {
  const supportingIds = new Set(supportingEvidence.map((item) => item.evidenceId));
  return contradictions.some(
    (contradiction) =>
      supportingIds.has(contradiction.evidenceIds[0]) &&
      supportingIds.has(contradiction.evidenceIds[1]),
  );
}

/**
 * Phase 2C.2: `CONFLICTING_EVIDENCE` is checked right after the
 * `INSUFFICIENT_EVIDENCE` case and before `PARTIAL`/`COMPLETED` — a real,
 * unresolved contradiction among the supporting evidence is a more specific
 * and more important signal than merely incomplete coverage. Every other
 * branch is unchanged from Phase 2A/2B.
 */
function resolveStatus(
  supportingEvidence: EvidenceItem[],
  missing: MissingEvidenceType[],
  budgetExhausted: boolean,
  contradictions: Contradiction[],
): ResearchResultStatus {
  if (supportingEvidence.length === 0) return "INSUFFICIENT_EVIDENCE";
  if (hasUnresolvedContradiction(supportingEvidence, contradictions)) return "CONFLICTING_EVIDENCE";
  if (missing.length > 0 || budgetExhausted) return "PARTIAL";
  return "COMPLETED";
}

/** Evidentiary AND not explicitly failed verification. "unverifiable"/"verified" both remain eligible — only an explicit verification FAILURE excludes an otherwise-real item, matching "failed verification... may be retained in diagnostics but not promoted as support." */
function selectSupportingEvidence(
  evidence: EvidenceItem[],
  verificationResults: VerificationResult[] | undefined,
): EvidenceItem[] {
  const failedIds = new Set(
    (verificationResults ?? [])
      .filter((result) => result.overallStatus === "failed")
      .map((r) => r.evidenceId),
  );
  return evidence.filter(
    (item) => isEvidentiaryProvenance(item.provenanceStatus) && !failedIds.has(item.evidenceId),
  );
}

/**
 * Phase 2C.3: when the Ranking Engine's output is supplied, supporting
 * evidence is presented best-first instead of raw collection order —
 * `evidenceSummary`/`supportingEvidenceIds` then reflect what the Ranking
 * Engine actually decided was strongest, not an accident of connector
 * fetch order. Items the ranking doesn't mention (shouldn't happen in
 * practice, since ranking always runs over the same evidence set) sort
 * last, then by `evidenceId`, so this never drops or reorders
 * unpredictably. Omitted entirely (`undefined`/`[]`), this is a no-op —
 * `supportingEvidence` keeps its original order, exactly Phase 2A-2C.2
 * behavior.
 */
function orderByRank(
  supportingEvidence: EvidenceItem[],
  rankedEvidence: RankedEvidenceItem[] | undefined,
): EvidenceItem[] {
  if (!rankedEvidence || rankedEvidence.length === 0) return supportingEvidence;
  const rankById = new Map(rankedEvidence.map((entry) => [entry.evidenceId, entry.rank]));
  return [...supportingEvidence].sort((a, b) => {
    const rankA = rankById.get(a.evidenceId) ?? Number.MAX_SAFE_INTEGER;
    const rankB = rankById.get(b.evidenceId) ?? Number.MAX_SAFE_INTEGER;
    return rankA !== rankB ? rankA - rankB : a.evidenceId.localeCompare(b.evidenceId);
  });
}

function computeIndependentSourceCount(
  supportingEvidence: EvidenceItem[],
  families: EvidenceFamily[] | undefined,
): number {
  if (!families) return supportingEvidence.length;
  const supportingIds = new Set(supportingEvidence.map((item) => item.evidenceId));
  return families.filter(
    (family) =>
      family.contributesIndependentSource &&
      family.memberEvidenceIds.some((id) => supportingIds.has(id)),
  ).length;
}

/**
 * The Research Result Builder — assembles a stable `ResearchResult` from
 * already-collected evidence. Contains no I/O, no AI call, no decision
 * about which source to trust; it only aggregates and summarizes what was
 * actually gathered (and, as of Phase 2B, deduplicated/verified).
 *
 * `families`/`verificationResults` are additive and optional — Phase 2A's
 * exact call shape (`{ plan, evidence, budgetExhausted, durationMs }`)
 * still compiles and behaves identically when they're omitted:
 * `independentSourceCount` falls back to the evidentiary item count (no
 * dedup ran) and no item is excluded for a verification failure (no
 * verification ran). Only `provenanceStatus` filtering (the Critical Data
 * Integrity Rule) always applies, evidentiary-by-default via the test
 * fixture, so Phase 2A's own tests are unaffected either way.
 *
 * Phase 2C.2 adds `contradictions`/`hypotheses`, same additive-optional
 * discipline: omitted, they default to `[]`, `status` can never become
 * `CONFLICTING_EVIDENCE`, and `hypothesisSummary` becomes the Intelligence
 * Brain's own `summarizeHypotheses([])` — `{ kind: "insufficient-evidence" }`
 * — so every Phase 2A/2B/2C.1 call site is unaffected.
 *
 * Phase 2C.3 adds `rankedEvidence`/`advancedConfidence`, same
 * additive-optional discipline: omitted, `rankedEvidence` defaults to `[]`
 * and supporting evidence keeps its original collection order (no reorder),
 * `advancedConfidence` defaults to `null` — every existing Phase
 * 2A/2B/2C.1/2C.2 call site is unaffected. The existing count-only
 * `confidence` field is never replaced by `advancedConfidence`; both are
 * always present so nothing downstream that already reads `confidence`
 * needs to change.
 *
 * Phase 4B.1 adds `evidence`/`evidenceFamilies` to the returned
 * `ResearchResult` — always derived from `supportingEvidence`/`families`
 * already computed above, never a new collection or verification pass. No
 * call site needs to change: these are pure additions to the return shape.
 */
export function buildResearchResult(input: {
  plan: ResearchPlan;
  evidence: EvidenceItem[];
  budgetExhausted: boolean;
  durationMs: number;
  families?: EvidenceFamily[];
  verificationResults?: VerificationResult[];
  contradictions?: Contradiction[];
  hypotheses?: ResearchHypothesis[];
  rankedEvidence?: RankedEvidenceItem[];
  advancedConfidence?: AdvancedResearchConfidence;
}): ResearchResult {
  const { plan, evidence, budgetExhausted, durationMs, families, verificationResults } = input;
  const contradictions = input.contradictions ?? [];
  const hypotheses = input.hypotheses ?? [];
  const rankedEvidence = input.rankedEvidence ?? [];
  const advancedConfidence = input.advancedConfidence ?? null;

  const supportingEvidence = orderByRank(
    selectSupportingEvidence(evidence, verificationResults),
    input.rankedEvidence,
  );
  const missing = findMissingEvidenceTypes(plan.requiredEvidenceTypes, supportingEvidence);
  const confidence = computeResearchConfidence(supportingEvidence);
  const status = resolveStatus(supportingEvidence, missing, budgetExhausted, contradictions);
  const independentSourceCount = computeIndependentSourceCount(supportingEvidence, families);

  return {
    researchId: `research:${plan.planId}`,
    requestId: plan.requestId,
    question: plan.question,
    status,
    evidenceSummary: buildEvidenceSummary(supportingEvidence, evidence, plan),
    supportingEvidenceIds: supportingEvidence.map((item) => item.evidenceId),
    missingEvidenceTypes: missing,
    confidence,
    sourceCount: supportingEvidence.length,
    independentSourceCount,
    // Phase 4B.1: the same real, already-verified evidence/family data this
    // function used internally above — never recollected, never
    // reverified, and never the excluded non-evidentiary items. Empty
    // exactly when `supportingEvidence` is (status `INSUFFICIENT_EVIDENCE`),
    // so a consumer never has to separately check status before trusting
    // these arrays are honest.
    evidence: supportingEvidence,
    evidenceFamilies: supportingEvidence.length > 0 ? (families ?? []) : [],
    contradictions,
    hypotheses,
    hypothesisSummary: summarizeHypotheses(hypotheses),
    rankedEvidence,
    advancedConfidence,
    generatedAt: new Date().toISOString(),
    expiresAt: plan.expiresAt,
    cacheFingerprint: plan.cacheFingerprint,
    // Deliberately the RAW collected count (operational/cost truth: "how
    // many sources did we actually fetch"), not the evidentiary-filtered
    // `sourceCount` (research truth: "how many sources support this") —
    // the two coincide whenever nothing non-evidentiary was collected,
    // which is every Phase 2A test's fixture data, but they're allowed to
    // diverge and both are honest about what they mean.
    costMetadata: { costClass: plan.costClass, sourcesCollected: evidence.length, durationMs },
    failureMetadata: null,
  };
}

/**
 * Used by the Orchestrator whenever a `ResearchResult` must be produced
 * without ever having collected evidence — a cost-gate rejection, or a
 * collector that threw. Always a valid, complete `ResearchResult`, never a
 * thrown error reaching the caller — matches this codebase's established
 * failure-isolation discipline (`buildWavjorIntelligenceContext()`'s own
 * try/catch around `runBrain()`).
 */
export function buildFailedResearchResult(input: {
  plan: Pick<
    ResearchPlan,
    "planId" | "requestId" | "question" | "costClass" | "expiresAt" | "cacheFingerprint"
  >;
  reason: string;
  durationMs: number;
}): ResearchResult {
  const { plan, reason, durationMs } = input;
  return {
    researchId: `research:${plan.planId}`,
    requestId: plan.requestId,
    question: plan.question,
    status: "FAILED",
    evidenceSummary: reason,
    supportingEvidenceIds: [],
    missingEvidenceTypes: [],
    confidence: {
      tier: "INSUFFICIENT",
      factors: { evidenceCount: 0, primaryEvidenceCount: 0, directEvidenceCount: 0 },
    },
    sourceCount: 0,
    independentSourceCount: 0,
    evidence: [],
    evidenceFamilies: [],
    contradictions: [],
    hypotheses: [],
    hypothesisSummary: { kind: "insufficient-evidence" },
    rankedEvidence: [],
    advancedConfidence: null,
    generatedAt: new Date().toISOString(),
    expiresAt: plan.expiresAt,
    cacheFingerprint: plan.cacheFingerprint,
    costMetadata: { costClass: plan.costClass, sourcesCollected: 0, durationMs },
    failureMetadata: { reason },
  };
}
