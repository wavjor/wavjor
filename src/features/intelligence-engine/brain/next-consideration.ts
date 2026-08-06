import { brainId } from "@/features/intelligence-engine/brain/shared";
import { clamp } from "@/features/intelligence-engine/scoring";
import type {
  CompoundFinding,
  ConflictFinding,
  NextConsiderationCandidate,
  NextConsiderationCategory,
  RankedFinding,
  ResearchRequest,
} from "@/features/intelligence-engine/brain/types";

const FORBIDDEN_ACTIONS: ["BUY", "SELL", "STRONG_BUY", "STRONG_SELL"] = [
  "BUY",
  "SELL",
  "STRONG_BUY",
  "STRONG_SELL",
];

/** How long each category's candidate stays valid — deterministic, derived from `Date.now()` at selection time, never a fabricated freshness claim. Short for time-sensitive categories, longer for structural ones. */
const CATEGORY_TTL_HOURS: Record<NextConsiderationCategory, number> = {
  REVIEW_RISK: 48,
  REVIEW_EXPOSURE: 72,
  INVESTIGATE: 12,
  WAIT_FOR_EVIDENCE: 6,
  COMPARE_SCENARIOS: 72,
  MONITOR: 24,
  NO_ACTION_NEEDED: 24,
};

/** Fixed, declared tie-break order (section 9 — "prefer REVIEW_RISK/REVIEW_EXPOSURE over MONITOR at equal score", a risk-reduction bias). */
const CATEGORY_TIE_BREAK_ORDER: Record<NextConsiderationCategory, number> = {
  REVIEW_RISK: 0,
  REVIEW_EXPOSURE: 1,
  INVESTIGATE: 2,
  WAIT_FOR_EVIDENCE: 3,
  COMPARE_SCENARIOS: 4,
  MONITOR: 5,
  NO_ACTION_NEEDED: 6,
};

function expiresAt(category: NextConsiderationCategory): string {
  return new Date(Date.now() + CATEGORY_TTL_HOURS[category] * 60 * 60 * 1000).toISOString();
}

function evidenceIdsFor(findingId: string, evidenceCount: number): string[] {
  return Array.from({ length: evidenceCount }, (_, index) => `${findingId}:evidence:${index}`);
}

function fromConflict(entry: RankedFinding, conflict: ConflictFinding): NextConsiderationCandidate {
  return {
    id: brainId("next-consideration", "investigate", conflict.id),
    sourceFindingIds: [conflict.id],
    category: "INVESTIGATE",
    headline: `Investigate: ${conflict.headline}`,
    rationale: conflict.summary,
    personalRelevance: Math.round(clamp(conflict.severity)),
    urgency: Math.round(clamp(entry.importance)),
    confidence: conflict.confidence,
    evidenceIds: evidenceIdsFor(conflict.id, conflict.evidence.length),
    forbiddenActions: FORBIDDEN_ACTIONS,
    expiresAt: expiresAt("INVESTIGATE"),
  };
}

function fromCompoundRisk(
  entry: RankedFinding,
  compound: CompoundFinding,
): NextConsiderationCandidate | null {
  if (
    compound.relationshipKind !== "same-category" &&
    compound.relationshipKind !== "compounding-portfolio-risk"
  ) {
    return null;
  }
  return {
    id: brainId("next-consideration", "review-exposure", compound.id),
    sourceFindingIds: [compound.id],
    category: "REVIEW_EXPOSURE",
    headline: `Review exposure: ${compound.headline}`,
    rationale: compound.summary,
    personalRelevance: Math.round(clamp(compound.priority)),
    urgency: Math.round(clamp(entry.importance)),
    confidence: compound.confidence,
    evidenceIds: evidenceIdsFor(compound.id, compound.evidence.length),
    forbiddenActions: FORBIDDEN_ACTIONS,
    expiresAt: expiresAt("REVIEW_EXPOSURE"),
  };
}

function fromEvidenceGap(
  entry: RankedFinding,
  researchRequest: ResearchRequest,
): NextConsiderationCandidate | null {
  if (!researchRequest.researchRequired) return null;
  return {
    id: brainId("next-consideration", "wait-for-evidence", entry.id),
    sourceFindingIds: [entry.id],
    category: "WAIT_FOR_EVIDENCE",
    headline: `Wait for evidence: ${entry.finding.headline}`,
    rationale: `This looks important, but Wavjor doesn't yet have enough real data (${researchRequest.missingEvidenceTypes.join(", ")}) to explain it fully.`,
    personalRelevance: Math.round(clamp(entry.importance)),
    urgency: Math.round(clamp(entry.importance)),
    confidence: entry.finding.confidence,
    evidenceIds: researchRequest.knownEvidenceIds,
    forbiddenActions: FORBIDDEN_ACTIONS,
    expiresAt: expiresAt("WAIT_FOR_EVIDENCE"),
  };
}

/** Section 9's scoring formula — distinct from Importance Engine's own, since "most useful to think about next" is a different question from "most important to know about". */
function score(candidate: NextConsiderationCandidate): number {
  return candidate.personalRelevance * 0.4 + candidate.urgency * 0.35 + candidate.confidence * 0.25;
}

export type NextConsiderationInput = {
  ranked: RankedFinding[];
  researchRequestsById: Map<string, ResearchRequest>;
};

/**
 * The Next Consideration Pipeline (accepted Phase 1.5 architecture, section
 * 18). Generates zero or more candidates from already-real Brain output,
 * then selects at most one primary result — `NO_ACTION_NEEDED` is an
 * explicit, honest candidate object when nothing qualifies, not a silent
 * absence (distinguished from a genuinely empty `ranked` input, which
 * returns `null` — there is nothing to consider at all, vs. "there is
 * something, and it's calm").
 */
export function selectNextConsideration(
  input: NextConsiderationInput,
): NextConsiderationCandidate | null {
  const primary = input.ranked.filter((entry) => !entry.suppressed);
  if (primary.length === 0) return null;

  const candidates: NextConsiderationCandidate[] = [];

  for (const entry of primary) {
    if (entry.kind === "conflict") {
      candidates.push(fromConflict(entry, entry.finding as ConflictFinding));
    }
    if (entry.kind === "compound") {
      const candidate = fromCompoundRisk(entry, entry.finding as CompoundFinding);
      if (candidate) candidates.push(candidate);
    }
    const researchRequest = input.researchRequestsById.get(entry.id);
    if (researchRequest) {
      const candidate = fromEvidenceGap(entry, researchRequest);
      if (candidate) candidates.push(candidate);
    }
  }

  if (candidates.length === 0) {
    return {
      id: brainId("next-consideration", "none"),
      sourceFindingIds: [],
      category: "NO_ACTION_NEEDED",
      headline: "Nothing needs your attention right now",
      rationale: "No meaningful risk, opportunity, or anomaly currently requires attention.",
      personalRelevance: 0,
      urgency: 0,
      confidence: 100,
      evidenceIds: [],
      forbiddenActions: FORBIDDEN_ACTIONS,
      expiresAt: expiresAt("NO_ACTION_NEEDED"),
    };
  }

  const sorted = candidates.sort((a, b) => {
    const scoreDiff = score(b) - score(a);
    if (Math.abs(scoreDiff) > 0.01) return scoreDiff;
    if (CATEGORY_TIE_BREAK_ORDER[a.category] !== CATEGORY_TIE_BREAK_ORDER[b.category]) {
      return CATEGORY_TIE_BREAK_ORDER[a.category] - CATEGORY_TIE_BREAK_ORDER[b.category];
    }
    return a.id.localeCompare(b.id);
  });

  return sorted[0];
}
