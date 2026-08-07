import { buildResearchPlan } from "@/features/research-engine/planner";
import { evaluatePlanCostGate } from "@/features/research-engine/cost-controller";
import { getCachedResult, setCachedResult } from "@/features/research-engine/cache";
import {
  buildFailedResearchResult,
  buildResearchResult,
} from "@/features/research-engine/result-builder";
import { buildEvidenceFamilies } from "@/features/research-engine/dedup";
import { verifyEvidence } from "@/features/research-engine/verification";
import { assessSourceQuality } from "@/features/research-engine/quality";
import { rankEvidence } from "@/features/research-engine/ranking";
import { detectContradictions } from "@/features/research-engine/contradiction";
import { buildHypotheses } from "@/features/research-engine/hypothesis-builder";
import { computeAdvancedResearchConfidence } from "@/features/research-engine/confidence";
import type {
  EvidenceCollector,
  EvidenceItem,
  ResearchRequest,
  ResearchResult,
} from "@/features/research-engine/types";

export type RunResearchOptions = {
  /**
   * Phase 2A has no real connector — no Source Registry, no Collector, no
   * Normalizer exist yet ("Do not implement connectors"). Every caller
   * (today: only tests, via `test-fixtures.ts`'s `buildFakeCollector()`)
   * must inject this function explicitly; there is no default. A real
   * Phase 2B implementation of this exact same shape, backed by real
   * connectors, plugs in here without the Orchestrator itself changing.
   */
  collectEvidence: EvidenceCollector;
};

/** Never caches a `ResearchResult` past the request's own expiry — a plan whose `expiresAt` has already elapsed by the time collection finishes is simply not cached (`ttlMs <= 0`), never stored with a nonsensical negative TTL. */
function cacheTtlMs(expiresAt: string): number {
  return Math.max(0, new Date(expiresAt).getTime() - Date.now());
}

/**
 * The Research Orchestrator — sequences Plan -> Cache check -> Cost Gate ->
 * Collect -> Dedup -> Verify -> Source Quality -> Rank -> Contradictions ->
 * Hypotheses -> Advanced Confidence -> Result -> Cache write, the full
 * pipeline's shape from the approved Phase 2 Architecture Review (Phase
 * 2C.3 wires in the last five steps, each already independently built and
 * tested in Phase 2C.1/2C.2 — this module composes them, it doesn't
 * reimplement any of their logic).
 *
 * `options.collectEvidence`'s contract is unchanged from Phase 2A — a plain
 * `(plan) => Promise<EvidenceItem[]>` function, with no default
 * implementation. In tests this is `test-fixtures.ts`'s
 * `buildFakeCollector()`; in production (`service.ts`) it's a real
 * Collector+Normalizer pair resolved through the Source Registry. Either
 * way, this function always runs Dedup and Verification uniformly on
 * whatever comes back — the Orchestrator itself never knows or cares
 * whether the evidence was real or fixture data.
 *
 * Never throws: every failure path (a cost-gate rejection, a collector that
 * throws) resolves to a valid `ResearchResult` with `status: "FAILED"`,
 * matching this codebase's established failure-isolation discipline
 * (`buildWavjorIntelligenceContext()`'s own try/catch around `runBrain()`).
 * Idempotent for the same logical request within a plan's TTL: a second
 * call with an equivalent `ResearchRequest` is served from cache and never
 * invokes `collectEvidence` again.
 */
export async function runResearch(
  request: ResearchRequest,
  options: RunResearchOptions,
): Promise<ResearchResult> {
  const plan = buildResearchPlan(request);

  const cached = getCachedResult(plan.cacheFingerprint);
  if (cached) return cached;

  const costGate = evaluatePlanCostGate(plan, request.maximumCostClass);
  if (!costGate.allowed) {
    return buildFailedResearchResult({ plan, reason: costGate.reason, durationMs: 0 });
  }

  const startedAt = Date.now();
  let evidence: EvidenceItem[];
  try {
    evidence = await options.collectEvidence(plan);
  } catch (error) {
    return buildFailedResearchResult({
      plan,
      reason: error instanceof Error ? error.message : "Evidence collection failed.",
      durationMs: Date.now() - startedAt,
    });
  }

  // Collecting exactly `maximumSourceCount` fully uses the budget without
  // exceeding it — not exhaustion. Exhaustion only means the collector
  // returned MORE than the plan allowed and evidence had to be truncated.
  // (`evaluateCollectionBudget` in `cost-controller.ts` answers a different
  // question — "is there room to fetch one more, right now" — meant for a
  // future per-source iterative collector, not this post-hoc total check.)
  const budgetExhausted = evidence.length > plan.maximumSourceCount;
  if (budgetExhausted) {
    evidence = evidence.slice(0, plan.maximumSourceCount);
  }

  // Phase 2B: Dedup + Verification run uniformly on whatever
  // `collectEvidence` returned — real connector output or a test's fake
  // fixture data alike. Neither can ever promote non-evidentiary content;
  // both only ever narrow/annotate what `buildResearchResult` is allowed to
  // treat as support (see that module's own doc comment).
  const families = buildEvidenceFamilies(evidence);
  const verificationResults = verifyEvidence(evidence, request);

  // Phase 2C.3: Source Quality -> Ranking -> Contradictions -> Hypotheses ->
  // Advanced Confidence, each a pure, already-tested function of the same
  // `evidence`/`families`/`verificationResults` computed above. None of
  // these can promote non-evidentiary content either — every one of them
  // independently re-applies the Critical Data Integrity Rule internally
  // (see their own doc comments), so composing them here adds no new way
  // for mock/fallback evidence to influence a result.
  const qualityAssessments = assessSourceQuality(evidence, { families });
  const rankedEvidence = rankEvidence(evidence, plan, qualityAssessments, families);
  const contradictions = detectContradictions(evidence, { families });
  const hypotheses = buildHypotheses({
    requestId: plan.requestId,
    evidence,
    requiredEvidenceTypes: plan.requiredEvidenceTypes,
    contradictions,
    verificationResults,
    rankedEvidence,
  });
  const advancedConfidence = computeAdvancedResearchConfidence({
    evidence,
    qualityAssessments,
    requiredEvidenceTypes: plan.requiredEvidenceTypes,
    verificationResults,
    families,
  });

  const result = buildResearchResult({
    plan,
    evidence,
    budgetExhausted,
    durationMs: Date.now() - startedAt,
    families,
    verificationResults,
    contradictions,
    hypotheses,
    rankedEvidence,
    advancedConfidence,
  });

  const ttl = cacheTtlMs(plan.expiresAt);
  if (ttl > 0) setCachedResult(plan.cacheFingerprint, result, ttl);

  return result;
}
