import {
  buildReasoningContext,
  type ReasoningContextInput,
} from "@/features/reasoning-engine/context-builder";
import { buildReasoningMemorySummary } from "@/features/reasoning-engine/memory-adapter";
import { compareHypotheses } from "@/features/reasoning-engine/hypothesis-comparison";
import { interpretContradictions } from "@/features/reasoning-engine/contradiction-interpretation";
import { partitionHypotheses } from "@/features/reasoning-engine/alternative-explanations";
import { buildScenarios } from "@/features/reasoning-engine/scenario-builder";
import { assessMateriality, computeMateriality } from "@/features/reasoning-engine/materiality";
import {
  computeReasoningConfidence,
  computeUncertainty,
} from "@/features/reasoning-engine/confidence";
import {
  buildReasoningResult,
  deriveResultStatus,
} from "@/features/reasoning-engine/result-builder";
import {
  boundHypotheses,
  evaluateReasoningCostGate,
} from "@/features/reasoning-engine/cost-controller";
import type {
  ReasoningHypothesis,
  ReasoningResult,
  ReasoningUncertainty,
} from "@/features/reasoning-engine/types";

/**
 * Fixture Orchestrator (Phase 4A.2) — `runReasoning()` sequences
 * Context -> Compare -> Alternatives -> Scenarios -> Materiality ->
 * Confidence -> Result, exactly mirroring `research-engine/orchestrator.ts`'s
 * own "compose already-tested pure stages, never reimplement their logic"
 * shape. Every input here is caller-injected (`ReasoningContextInput`) —
 * no real request resolver, no real Research cache lookup, no real Memory
 * retrieval, no network, no AI. Never throws: every failure path resolves
 * to a valid `ReasoningResult` with `status: "PARTIAL"` or `"FAILED"` plus
 * `failureMetadata`, matching `buildWavjorIntelligenceContext()`'s own
 * degrade-never-break discipline.
 */

export type ReasoningOrchestratorOptions = {
  generateId?: () => string;
  /**
   * Test-only override hooks — default to the real pipeline stage
   * functions. Exist so a test can deterministically exercise the
   * `PARTIAL`/`FAILED` paths (by injecting a throwing stage) without
   * relying on fragile malformed-input tricks. Never used outside tests.
   */
  compareHypothesesFn?: typeof compareHypotheses;
  buildScenariosFn?: typeof buildScenarios;
};

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const EMPTY_HYPOTHESES_BY_ID = new Map<string, ReasoningHypothesis>();

export function runReasoning(
  input: ReasoningContextInput,
  options: ReasoningOrchestratorOptions = {},
): ReasoningResult {
  const compareHypothesesFn = options.compareHypothesesFn ?? compareHypotheses;
  const buildScenariosFn = options.buildScenariosFn ?? buildScenarios;

  const context = buildReasoningContext(input);
  const memorySummary = buildReasoningMemorySummary(context.memory);
  const materiality = computeMateriality(context.finding);

  // No-context short circuit — neither Compare nor anything downstream of
  // it ever runs for these two modes.
  if (context.mode === "NO_REASONING_NEEDED" || context.mode === "INSUFFICIENT_CONTEXT") {
    const status =
      context.mode === "NO_REASONING_NEEDED" ? "NO_REASONING_NEEDED" : "INSUFFICIENT_EVIDENCE";
    const confidence = computeReasoningConfidence({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
      memory: memorySummary,
    });
    // "Not needed" is a resolved non-issue (LOW uncertainty); "insufficient
    // context" is a genuine unknown (computed normally, which resolves to
    // SEVERE for the empty-input case).
    const uncertainty: ReasoningUncertainty =
      context.mode === "NO_REASONING_NEEDED"
        ? { level: "LOW", reasons: [], missingEvidence: [] }
        : computeUncertainty({
            primaryConclusion: null,
            alternativeConclusions: [],
            hypothesesById: EMPTY_HYPOTHESES_BY_ID,
          });

    return buildReasoningResult({
      context,
      status,
      primaryConclusion: null,
      alternativeConclusions: [],
      rejectedConclusions: [],
      unresolvedQuestions: [],
      scenarios: [],
      memorySummary,
      materiality,
      confidence,
      uncertainty,
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
      generateId: options.generateId,
    });
  }

  // Cost gate (Phase 4B) — mirrors research-engine/orchestrator.ts's own
  // Plan -> Cache -> Cost Gate -> Collect placement: evaluated once real
  // reasoning is otherwise warranted (mode already resolved past the
  // no-context short circuit above), before Compare ever runs. A ZERO
  // budget rejects outright; this never throws, it degrades to a valid
  // FAILED result like every other rejection path in this function.
  const costGate = evaluateReasoningCostGate(context.request.tokenBudgetClass);
  if (!costGate.allowed) {
    const confidence = computeReasoningConfidence({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
      memory: memorySummary,
    });
    const uncertainty = computeUncertainty({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
    });
    return buildReasoningResult({
      context,
      status: "FAILED",
      primaryConclusion: null,
      alternativeConclusions: [],
      rejectedConclusions: [],
      unresolvedQuestions: [],
      scenarios: [],
      memorySummary,
      materiality,
      confidence,
      uncertainty,
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
      failureReason: costGate.reason,
      generateId: options.generateId,
    });
  }

  let reasoningHypotheses: ReasoningHypothesis[] | null = null;
  let partition: ReturnType<typeof partitionHypotheses> | null = null;

  try {
    // Mandatory hypothesis ceiling (Phase 4B) — bounds what Compare ever
    // sees, never a re-sort: the same prefix `hypothesis-builder.ts`'s own
    // deterministic category order already produced, just capped.
    const boundedHypotheses = boundHypotheses(context.hypotheses);

    reasoningHypotheses = compareHypothesesFn({
      hypotheses: boundedHypotheses,
      evidence: context.evidence,
      families: context.families,
      contradictions: context.contradictions,
      now: context.now,
    });

    const interpreted = interpretContradictions(context.contradictions, boundedHypotheses);
    partition = partitionHypotheses(
      reasoningHypotheses,
      interpreted,
      context.request.unresolvedQuestions,
    );

    const hypothesesById = new Map(
      reasoningHypotheses.map((hypothesis) => [hypothesis.hypothesisId, hypothesis]),
    );

    const scenarios = buildScenariosFn({
      primaryConclusion: partition.primaryConclusion,
      alternativeConclusions: partition.alternativeConclusions,
      hypothesesById,
      unresolvedQuestions: partition.unresolvedQuestions,
      finding: context.finding,
      materiality,
    });

    const materialityAssessment = assessMateriality({
      finding: context.finding,
      alternativeConclusions: partition.alternativeConclusions,
      hypothesesById,
    });

    const confidence = computeReasoningConfidence({
      primaryConclusion: partition.primaryConclusion,
      alternativeConclusions: materialityAssessment.orderedAlternativeConclusions,
      hypothesesById,
      memory: memorySummary,
    });
    const uncertainty = computeUncertainty({
      primaryConclusion: partition.primaryConclusion,
      alternativeConclusions: materialityAssessment.orderedAlternativeConclusions,
      hypothesesById,
    });

    const status = deriveResultStatus({
      mode: context.mode,
      primaryConclusion: partition.primaryConclusion,
      alternativeConclusions: partition.alternativeConclusions,
      rejectedConclusions: partition.rejectedConclusions,
    });

    return buildReasoningResult({
      context,
      status,
      primaryConclusion: partition.primaryConclusion,
      alternativeConclusions: materialityAssessment.orderedAlternativeConclusions,
      rejectedConclusions: partition.rejectedConclusions,
      unresolvedQuestions: partition.unresolvedQuestions,
      scenarios,
      memorySummary,
      materiality: materialityAssessment.materiality,
      confidence,
      uncertainty,
      hypothesesById,
      generateId: options.generateId,
    });
  } catch (error) {
    const failureReason = describeError(error);

    if (partition) {
      // PARTIAL: Compare + Alternatives already produced real, traceable
      // output before something later in the pipeline failed — that real
      // output is preserved, never discarded in favor of an empty FAILED
      // result.
      const hypothesesById = new Map(
        (reasoningHypotheses ?? []).map((hypothesis) => [hypothesis.hypothesisId, hypothesis]),
      );
      const confidence = computeReasoningConfidence({
        primaryConclusion: partition.primaryConclusion,
        alternativeConclusions: partition.alternativeConclusions,
        hypothesesById,
        memory: memorySummary,
      });
      const uncertainty = computeUncertainty({
        primaryConclusion: partition.primaryConclusion,
        alternativeConclusions: partition.alternativeConclusions,
        hypothesesById,
      });

      return buildReasoningResult({
        context,
        status: "PARTIAL",
        primaryConclusion: partition.primaryConclusion,
        alternativeConclusions: partition.alternativeConclusions,
        rejectedConclusions: partition.rejectedConclusions,
        unresolvedQuestions: partition.unresolvedQuestions,
        scenarios: [],
        memorySummary,
        materiality,
        confidence,
        uncertainty,
        hypothesesById,
        failureReason,
        generateId: options.generateId,
      });
    }

    // FAILED: nothing usable was computed before the failure.
    const confidence = computeReasoningConfidence({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
      memory: memorySummary,
    });
    const uncertainty = computeUncertainty({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
    });

    return buildReasoningResult({
      context,
      status: "FAILED",
      primaryConclusion: null,
      alternativeConclusions: [],
      rejectedConclusions: [],
      unresolvedQuestions: [],
      scenarios: [],
      memorySummary,
      materiality,
      confidence,
      uncertainty,
      hypothesesById: EMPTY_HYPOTHESES_BY_ID,
      failureReason,
      generateId: options.generateId,
    });
  }
}
