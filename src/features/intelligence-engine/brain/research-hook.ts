import { entityOf } from "@/features/intelligence-engine/brain/shared";
import type { SignalEvidence } from "@/features/intelligence-engine/types";
import type {
  MissingEvidenceType,
  RankedFinding,
  ResearchPriority,
  ResearchRequest,
} from "@/features/intelligence-engine/brain/types";

/** Gate 1/2 — "personal impact is meaningful" / "importance is HIGH" both read off the Brain's own already-computed `importance`, the closest real proxy this layer has (`IntelligenceStory`/`BrainFinding` don't carry a per-finding personalImpact field the way an `IntelligenceSignal` does). */
const MEANINGFUL_IMPORTANCE_FLOOR = 60;
const HIGH_IMPORTANCE_FLOOR = 80;
/** Gate 4 — "could the answer change the final assessment": a finding whose confidence is already high has little left to gain from external research. */
const MATERIALITY_CONFIDENCE_CEILING = 75;
/** Section 14 — research requests must expire. */
const RESEARCH_REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Deterministic, structural inference of which evidence *types* this app
 * genuinely has no source for — not a guess about this specific finding.
 * `earnings-event`/`sector-breadth` have no real data source anywhere in
 * this app (confirmed absent in the prior DATA AUDIT), so they are always
 * "missing"; `news`/`macro` are inferred from whether any evidence item's
 * own `source` field already covers that ground.
 */
function inferMissingEvidenceTypes(evidence: SignalEvidence[]): MissingEvidenceType[] {
  const sourceText = evidence.map((item) => item.source.toLowerCase()).join(" ");
  const missing: MissingEvidenceType[] = ["earnings-event", "sector-breadth"];
  if (!sourceText.includes("news")) missing.push("news");
  if (!sourceText.includes("marketindices") && !sourceText.includes("environmentsignal")) {
    missing.push("macro");
  }
  return missing;
}

function priorityFor(entry: RankedFinding, required: boolean): ResearchPriority {
  if (!required) return "NONE";
  if (entry.kind === "conflict") return "CRITICAL";
  if (entry.importance >= 90) return "HIGH";
  return "MEDIUM";
}

/**
 * The Research Hook (accepted Phase 1.5 architecture, section 14) — the
 * accepted five-gate AND rule. Never performs network access, never
 * browses, never calls AI, never fabricates a result. `alreadyKnown`
 * defaults to `false` since no research cache exists yet in Phase 1 — this
 * is the honest state, not a stub.
 */
export function buildResearchRequest(
  entry: RankedFinding,
  options: { alreadyKnown?: boolean } = {},
): ResearchRequest {
  const missingEvidenceTypes = inferMissingEvidenceTypes(entry.finding.evidence);

  const gateMeaningfulImpact = entry.importance >= MEANINGFUL_IMPORTANCE_FLOOR;
  const gateHighImportance = entry.importance >= HIGH_IMPORTANCE_FLOOR;
  const gateEvidenceGap = missingEvidenceTypes.length > 0;
  const gateMaterial = entry.finding.confidence < MATERIALITY_CONFIDENCE_CEILING;
  const gateNotCached = !options.alreadyKnown;

  const researchRequired =
    gateMeaningfulImpact && gateHighImportance && gateEvidenceGap && gateMaterial && gateNotCached;

  return {
    findingId: entry.id,
    researchRequired,
    researchPriority: priorityFor(entry, researchRequired),
    researchQuestion: `What real-world context explains: "${entry.finding.headline}"?`,
    knownEvidenceIds: entry.finding.evidence.map((_, index) => `${entry.id}:evidence:${index}`),
    missingEvidenceTypes,
    targetEntities: [entityOf(entry.finding)],
    sourceQualityMinimum: "MEDIUM",
    maximumSourceCount: 3,
    maximumCostClass: researchRequired ? "LOW" : "ZERO",
    stoppingCondition: "Stop once one credible source directly addresses the research question.",
    expiresAt: new Date(Date.now() + RESEARCH_REQUEST_TTL_MS).toISOString(),
  };
}
