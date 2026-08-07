import type { ResearchResult } from "@/features/research-engine/types";
import type { ReasoningContext } from "@/features/reasoning-engine/context-builder";
import type {
  ReasoningConclusion,
  ReasoningConfidence,
  ReasoningFindingSummary,
  ReasoningHypothesis,
  ReasoningMemorySummary,
  ReasoningResult,
  ReasoningResultStatus,
  ReasoningScenario,
  ReasoningUncertainty,
  TimeHorizonBucket,
} from "@/features/reasoning-engine/types";

/**
 * Reasoning Result Builder (Phase 4A.2) — the single function that
 * assembles the final `ReasoningResult`, for every status. Every field is
 * either copied from an already-computed pipeline output or derived by a
 * small, deterministic, declared rule below — nothing here calls AI,
 * touches the network, or writes back to `ResearchResult`/
 * `ResearchHypothesis`/a `MemoryRecord`.
 */

export const DETERMINISTIC_VERSION = "reasoning-engine:4A.2";
const REASONING_MAX_TTL_MS = 6 * 60 * 60 * 1000;

let sequentialIdCounter = 0;

function defaultGenerateId(): string {
  sequentialIdCounter += 1;
  return `reasoning-${sequentialIdCounter}-${Date.now().toString(36)}`;
}

/**
 * A small, deterministic, dependency-free string hash (djb2 variant) — a
 * local copy, kept local rather than importing `research-engine/hash.ts`,
 * matching `memory-engine/dedup.ts`'s own documented reasoning for keeping
 * this feature at zero dependency on another feature's internals.
 */
function hashString(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 33) ^ value.charCodeAt(index);
  }
  return (hash >>> 0).toString(16);
}

function computeCacheFingerprint(input: {
  findingId: string;
  mode: string;
  requestedDepth: string;
  researchCacheFingerprint: string | null;
}): string {
  return `reasoning:${hashString(JSON.stringify(input))}`;
}

/** Never cached longer than the evidence it's built on remains valid, and never indefinitely even without a `ResearchResult`. */
function computeExpiresAt(researchResult: ResearchResult | null, now: string): string {
  const ceiling = Date.parse(now) + REASONING_MAX_TTL_MS;
  const researchExpiry = researchResult ? Date.parse(researchResult.expiresAt) : ceiling;
  return new Date(Math.min(ceiling, researchExpiry)).toISOString();
}

function collectHypotheses(
  primaryConclusion: ReasoningConclusion | null,
  alternativeConclusions: ReasoningConclusion[],
  hypothesesById: Map<string, ReasoningHypothesis>,
): ReasoningHypothesis[] {
  const ids = [
    ...(primaryConclusion ? [primaryConclusion.hypothesisId] : []),
    ...alternativeConclusions.map((conclusion) => conclusion.hypothesisId),
  ];
  return ids
    .map((id) => hypothesesById.get(id))
    .filter((hypothesis): hypothesis is ReasoningHypothesis => hypothesis !== undefined);
}

function summarizeEvidenceCoverage(hypotheses: ReasoningHypothesis[], hasPrimary: boolean): number {
  if (hypotheses.length === 0) return 0;
  return hasPrimary
    ? hypotheses[0].evidenceCoverage
    : Math.max(...hypotheses.map((h) => h.evidenceCoverage));
}

function unionSorted(lists: string[][]): string[] {
  return Array.from(new Set(lists.flat())).sort();
}

function dominantTimeHorizon(hypotheses: ReasoningHypothesis[]): TimeHorizonBucket {
  return hypotheses[0]?.timeHorizon ?? "IMMEDIATE";
}

function deriveNextConsideration(
  status: ReasoningResultStatus,
  finding: ReasoningFindingSummary,
  unresolvedQuestions: string[],
): { headline: string; rationale: string } | null {
  if (status === "NO_REASONING_NEEDED" || status === "COMPLETED") {
    return unresolvedQuestions.length === 0
      ? null
      : { headline: `Investigate further: ${finding.headline}`, rationale: unresolvedQuestions[0] };
  }
  if (status === "CONFLICTING_EVIDENCE" || status === "INSUFFICIENT_EVIDENCE") {
    return {
      headline: `Investigate further: ${finding.headline}`,
      rationale: unresolvedQuestions[0] ?? "Current evidence supports multiple explanations.",
    };
  }
  return null;
}

/**
 * Derives the RESULT-level status — a pure function of what the pipeline
 * actually produced, never chosen independently per finding. `mode` handles
 * `NO_REASONING_NEEDED`/`INSUFFICIENT_CONTEXT` (mapped to
 * `INSUFFICIENT_EVIDENCE`) up front; everything else depends only on
 * whether a primary conclusion exists and how many alternatives are
 * genuinely `COMPETING`.
 */
export function deriveResultStatus(input: {
  mode: ReasoningContext["mode"];
  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  rejectedConclusions: ReasoningConclusion[];
}): ReasoningResultStatus {
  if (input.mode === "NO_REASONING_NEEDED") return "NO_REASONING_NEEDED";
  if (input.mode === "INSUFFICIENT_CONTEXT") return "INSUFFICIENT_EVIDENCE";

  const hasAnyRealConclusion =
    input.primaryConclusion !== null ||
    input.alternativeConclusions.length > 0 ||
    input.rejectedConclusions.length > 0;
  if (!hasAnyRealConclusion) return "INSUFFICIENT_EVIDENCE";

  if (input.primaryConclusion) return "COMPLETED";

  const competingCount = input.alternativeConclusions.filter(
    (c) => c.status === "COMPETING",
  ).length;
  if (competingCount >= 2) return "CONFLICTING_EVIDENCE";
  return "INSUFFICIENT_EVIDENCE";
}

export type BuildReasoningResultInput = {
  context: ReasoningContext;
  status: ReasoningResultStatus;
  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  rejectedConclusions: ReasoningConclusion[];
  unresolvedQuestions: string[];
  scenarios: ReasoningScenario[];
  memorySummary: ReasoningMemorySummary;
  materiality: number;
  confidence: ReasoningConfidence;
  uncertainty: ReasoningUncertainty;
  hypothesesById: Map<string, ReasoningHypothesis>;
  /** Non-null only for `PARTIAL`/`FAILED` — populates `failureMetadata`. */
  failureReason?: string | null;
  generateId?: () => string;
};

/**
 * The one assembly function for every `ReasoningResultStatus` — never
 * throws, never mutates any input. Callers (the orchestrator) decide
 * `status` themselves (via `deriveResultStatus` for the normal path, or
 * `PARTIAL`/`FAILED` for an exception path) and supply whatever pipeline
 * output actually exists for that path; this function only assembles.
 */
export function buildReasoningResult(input: BuildReasoningResultInput): ReasoningResult {
  const generateId = input.generateId ?? defaultGenerateId;
  const now = input.context.now;

  const hasPrimary = input.primaryConclusion !== null;
  const relevantHypotheses = collectHypotheses(
    input.primaryConclusion,
    input.alternativeConclusions,
    input.hypothesesById,
  );

  const evidenceCoverage = summarizeEvidenceCoverage(relevantHypotheses, hasPrimary);
  const supportingEvidenceIds = unionSorted(relevantHypotheses.map((h) => h.supportingEvidenceIds));
  const conflictingEvidenceIds = unionSorted(
    relevantHypotheses.map((h) => h.conflictingEvidenceIds),
  );
  const timeHorizon = dominantTimeHorizon(relevantHypotheses);

  const nextConsideration = deriveNextConsideration(
    input.status,
    input.context.finding,
    input.unresolvedQuestions,
  );
  const researchNeeded =
    input.uncertainty.missingEvidence.length > 0
      ? {
          reason: "Additional evidence would help resolve remaining uncertainty.",
          missingEvidenceTypes: [...input.uncertainty.missingEvidence],
        }
      : null;

  return {
    reasoningId: generateId(),
    requestId: input.context.request.findingId,
    findingId: input.context.finding.findingId,
    mode: input.context.mode,
    status: input.status,

    primaryConclusion: input.primaryConclusion,
    alternativeConclusions: input.alternativeConclusions,
    rejectedConclusions: input.rejectedConclusions,
    unresolvedQuestions: input.unresolvedQuestions,

    scenarios: input.scenarios,

    evidenceCoverage,
    supportingEvidenceIds,
    conflictingEvidenceIds,

    memorySummary: input.memorySummary,

    materiality: input.materiality,
    timeHorizon,
    confidence: input.confidence,
    uncertainty: input.uncertainty,

    missingEvidence: input.uncertainty.missingEvidence,
    nextConsideration,
    researchNeeded,

    generatedAt: now,
    expiresAt: computeExpiresAt(input.context.researchResult, now),
    cacheFingerprint: computeCacheFingerprint({
      findingId: input.context.finding.findingId,
      mode: input.context.mode,
      requestedDepth: input.context.request.reasoningDepth,
      researchCacheFingerprint: input.context.researchResult?.cacheFingerprint ?? null,
    }),
    deterministicVersion: DETERMINISTIC_VERSION,
    failureMetadata: input.failureReason ? { reason: input.failureReason } : null,
  };
}
