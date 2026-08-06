import { hashString } from "@/features/research-engine/hash";
import { MISSING_EVIDENCE_SOURCE_CLASSES } from "@/features/research-engine/types";
import type {
  ResearchPlan,
  ResearchRequest,
  SourceClass,
  StoppingCondition,
} from "@/features/research-engine/types";

/** Hard ceiling Phase 2A ever allows a single plan to target, independent of what the request asked for — never overridden upward. Deliberately small; a real per-user/per-plan-tier configurable ceiling is Phase 2B/2D scope. */
const MAX_PLAN_SOURCE_COUNT = 10;

/**
 * Deterministic — the exact same logical `ResearchRequest` content (not
 * object identity) always produces the exact same fingerprint, which is
 * what lets `cache.ts` recognize a repeat request. Deliberately excludes
 * volatile fields (`expiresAt`, `knownEvidenceIds`, `researchPriority`,
 * `stoppingCondition`) that don't change what's actually being asked.
 */
function buildCacheFingerprint(request: ResearchRequest): string {
  const payload = {
    findingId: request.findingId,
    researchQuestion: request.researchQuestion,
    targetEntities: [...request.targetEntities].sort((a, b) =>
      (a.symbol ?? a.label).localeCompare(b.symbol ?? b.label),
    ),
    missingEvidenceTypes: [...request.missingEvidenceTypes].sort(),
    sourceQualityMinimum: request.sourceQualityMinimum,
  };
  return `research:${hashString(JSON.stringify(payload))}`;
}

/**
 * Parses `ResearchRequest.stoppingCondition`'s free text into one of Phase
 * 2A's structured shapes. Never blocks planning: an unrecognized phrase
 * degrades to the safest bounded default (`exhaust-available-sources`),
 * itself still capped by `maximumSourceCount` regardless of this field's
 * value — this parse is an optimization hint, never a safety boundary.
 */
function parseStoppingCondition(text: string): StoppingCondition {
  const normalized = text.toLowerCase();
  if (normalized.includes("one credible source") || normalized.includes("first credible")) {
    return { kind: "first-credible-source" };
  }
  const independentMatch = /(\d+)\s+independent/.exec(normalized);
  if (independentMatch) {
    return { kind: "n-independent-sources", count: Number(independentMatch[1]) };
  }
  return { kind: "exhaust-available-sources" };
}

/** Deduplicated, order-stable union of source classes across every missing evidence type the request named. */
function sourceClassesFor(
  missingEvidenceTypes: ResearchRequest["missingEvidenceTypes"],
): SourceClass[] {
  const classes = new Set<SourceClass>();
  for (const type of missingEvidenceTypes) {
    for (const sourceClass of MISSING_EVIDENCE_SOURCE_CLASSES[type]) classes.add(sourceClass);
  }
  return Array.from(classes);
}

/**
 * The Research Planner (Phase 2A) — a pure function of a `ResearchRequest`.
 * Never performs I/O, never browses, never resolves an actual connector
 * (no Source Registry exists yet). Every bound on the returned
 * `ResearchPlan` is `<=` the corresponding bound on `request` — a plan can
 * only ever be MORE conservative than what the Brain asked for, never less.
 */
export function buildResearchPlan(request: ResearchRequest): ResearchPlan {
  return {
    planId: `plan:${request.findingId}`,
    requestId: request.findingId,
    question: request.researchQuestion,
    targetEntities: request.targetEntities,
    requiredEvidenceTypes: request.missingEvidenceTypes,
    sourceClasses: sourceClassesFor(request.missingEvidenceTypes),
    maximumSourceCount: Math.min(request.maximumSourceCount, MAX_PLAN_SOURCE_COUNT),
    costClass: request.maximumCostClass,
    expiresAt: request.expiresAt,
    stoppingCondition: parseStoppingCondition(request.stoppingCondition),
    cacheFingerprint: buildCacheFingerprint(request),
    createdAt: new Date().toISOString(),
  };
}
