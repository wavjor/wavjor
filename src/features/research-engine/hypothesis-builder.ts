import { hashString } from "@/features/research-engine/hash";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  Contradiction,
  EvidenceItem,
  RankedEvidenceItem,
  ResearchHypothesis,
  ResearchHypothesisCategory,
  VerificationResult,
} from "@/features/research-engine/types";
import type {
  HypothesisStatus,
  MissingEvidenceType,
} from "@/features/intelligence-engine/brain/types";

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

/** Fixed, declared iteration order for the five real explanatory categories — never Map insertion order (which would depend on evidence array order and break determinism). `unexplained-movement` is handled separately, as a fallback, not in this list. */
const EXPLANATORY_CATEGORY_ORDER: ResearchHypothesisCategory[] = [
  "earnings-related-event",
  "macro-event",
  "sector-movement",
  "broad-market-movement",
  "company-specific-event",
  "technical-liquidity-movement",
];

const CATEGORY_LABEL: Record<ResearchHypothesisCategory, string> = {
  "company-specific-event": "a company-specific event",
  "earnings-related-event": "an earnings-related event",
  "sector-movement": "a sector-wide movement",
  "broad-market-movement": "a broad market movement",
  "macro-event": "a macro event",
  "technical-liquidity-movement": "technical/liquidity price action",
  "unexplained-movement": "no identifiable cause",
};

/** Deterministic, deliberately simple classification from fields Phase 2B already computed — never AI, never a guess beyond what `evidenceType`/`entityRefs` already state. */
function categorizeEvidence(item: EvidenceItem): ResearchHypothesisCategory {
  if (item.evidenceType === "earnings-event") return "earnings-related-event";
  if (item.evidenceType === "macro") return "macro-event";
  if (item.evidenceType === "sector-breadth") return "sector-movement";
  if (item.evidenceType === "news") {
    const isBroadMarket = item.entityRefs.some(
      (ref) => ref.type === "market-index" || ref.type === "category",
    );
    return isBroadMarket ? "broad-market-movement" : "company-specific-event";
  }
  // "other" — e.g. the market-data connector's plain quote evidence. A raw
  // price/volume fact with no narrative behind it is technical/liquidity
  // data, not a real explanation.
  return "technical-liquidity-movement";
}

function computeMissingEvidenceTypes(
  evidentiary: EvidenceItem[],
  required: MissingEvidenceType[],
): MissingEvidenceType[] {
  const covered = new Set(evidentiary.map((item) => item.evidenceType));
  return required.filter((type) => !covered.has(type));
}

function conflictingIdsFor(groupIds: Set<string>, contradictions: Contradiction[]): string[] {
  const conflicting = new Set<string>();
  for (const contradiction of contradictions) {
    const [idA, idB] = contradiction.evidenceIds;
    if (groupIds.has(idA) && !groupIds.has(idB)) conflicting.add(idB);
    if (groupIds.has(idB) && !groupIds.has(idA)) conflicting.add(idA);
  }
  return Array.from(conflicting).sort();
}

function averageRankScoreFor(
  groupEvidence: EvidenceItem[],
  rankedEvidence: RankedEvidenceItem[] | undefined,
): number {
  if (!rankedEvidence) return 50;
  const byId = new Map(rankedEvidence.map((entry) => [entry.evidenceId, entry]));
  const scores = groupEvidence.map((item) => byId.get(item.evidenceId)?.score ?? 50);
  return scores.reduce((sum, value) => sum + value, 0) / scores.length;
}

function verifiedRatioFor(
  groupEvidence: EvidenceItem[],
  verificationResults: VerificationResult[] | undefined,
): number {
  if (!verificationResults || groupEvidence.length === 0) return 0.5; // unknown -> neutral
  const byId = new Map(verificationResults.map((result) => [result.evidenceId, result]));
  const verifiedCount = groupEvidence.filter(
    (item) => byId.get(item.evidenceId)?.overallStatus === "verified",
  ).length;
  return verifiedCount / groupEvidence.length;
}

/**
 * Real evidence count dominates (a hypothesis backed by 3 items should
 * never score below one backed by 1), verification and ranking refine it —
 * never an LLM's self-reported confidence.
 */
function computeHypothesisConfidence(
  groupEvidence: EvidenceItem[],
  verificationResults: VerificationResult[] | undefined,
  rankedEvidence: RankedEvidenceItem[] | undefined,
): number {
  const countScore = Math.min(groupEvidence.length, 3) * 20; // up to 60
  const verifiedBonus = verifiedRatioFor(groupEvidence, verificationResults) * 25; // up to 25
  const rankBonus = (averageRankScoreFor(groupEvidence, rankedEvidence) / 100) * 15; // up to 15
  return Math.round(clamp(countScore + verifiedBonus + rankBonus));
}

function resolveHypothesisStatus(
  confidence: number,
  supportingCount: number,
  conflictingCount: number,
): HypothesisStatus {
  if (conflictingCount > supportingCount) return "REJECTED";
  if (confidence >= 60) return "SUPPORTED";
  if (confidence >= 30) return "PROPOSED";
  return "WEAKENED";
}

function buildStatement(
  category: ResearchHypothesisCategory,
  groupEvidence: EvidenceItem[],
): string {
  return `${groupEvidence.length} real evidence item${groupEvidence.length === 1 ? "" : "s"} point to ${CATEGORY_LABEL[category]}.`;
}

/**
 * The Hypothesis Builder (Phase 2C.2) — groups verified, evidentiary
 * evidence by a deterministic category classification and emits one
 * `ResearchHypothesis` per non-empty group, reusing the Intelligence
 * Brain's own `Hypothesis` shape (see `ResearchHypothesis`'s own doc
 * comment in `types.ts`). No AI: category assignment, confidence, and
 * status are all plain, declared rules over already-real fields
 * (`evidenceType`, `entityRefs`, verification/ranking results if supplied).
 *
 * Never creates a causal claim without support: a hypothesis is only ever
 * emitted for a category with `>=1` real evidentiary item, and
 * `supportingEvidenceIds` always traces back to those exact items — there
 * is no code path that produces a hypothesis with empty support (the
 * `unexplained-movement` fallback below is the deliberate exception, and it
 * is explicitly `UNRESOLVED`, never a disguised causal claim).
 *
 * Multiple categories with real evidence naturally produce multiple,
 * genuinely competing hypotheses — this function never collapses them into
 * one. Zero evidentiary evidence at all returns `[]` (an honest empty set);
 * evidentiary evidence exists but nothing beyond bare technical/price data
 * explains it emits a single `UNRESOLVED` "unexplained-movement" hypothesis
 * instead of silently omitting the question.
 */
export function buildHypotheses(input: {
  requestId: string;
  evidence: EvidenceItem[];
  requiredEvidenceTypes: MissingEvidenceType[];
  contradictions?: Contradiction[];
  verificationResults?: VerificationResult[];
  rankedEvidence?: RankedEvidenceItem[];
  now?: number;
}): ResearchHypothesis[] {
  const now = input.now ?? Date.now();
  const evidentiary = input.evidence.filter((item) =>
    isEvidentiaryProvenance(item.provenanceStatus),
  );
  if (evidentiary.length === 0) return [];

  const groups = new Map<ResearchHypothesisCategory, EvidenceItem[]>();
  for (const item of evidentiary) {
    const category = categorizeEvidence(item);
    const list = groups.get(category) ?? [];
    list.push(item);
    groups.set(category, list);
  }

  const missingEvidenceTypes = computeMissingEvidenceTypes(
    evidentiary,
    input.requiredEvidenceTypes,
  );
  const contradictions = input.contradictions ?? [];
  const generatedAt = new Date(now).toISOString();

  const hypotheses: ResearchHypothesis[] = [];

  for (const category of EXPLANATORY_CATEGORY_ORDER) {
    const groupEvidence = groups.get(category);
    if (!groupEvidence || groupEvidence.length === 0) continue;

    const supportingEvidenceIds = groupEvidence.map((item) => item.evidenceId).sort();
    const groupIds = new Set(supportingEvidenceIds);
    const conflictingEvidenceIds = conflictingIdsFor(groupIds, contradictions);
    const confidence = computeHypothesisConfidence(
      groupEvidence,
      input.verificationResults,
      input.rankedEvidence,
    );
    const status = resolveHypothesisStatus(
      confidence,
      supportingEvidenceIds.length,
      conflictingEvidenceIds.length,
    );

    hypotheses.push({
      hypothesisId: `hypothesis:${category}:${hashString(supportingEvidenceIds.join(","))}`,
      findingId: input.requestId,
      statement: buildStatement(category, groupEvidence),
      supportingEvidenceIds,
      conflictingEvidenceIds,
      missingEvidenceTypes,
      confidence,
      status,
      requiresResearch: missingEvidenceTypes.length > 0,
      category,
      provenance: { ruleId: `category-grouping:${category}`, generatedAt },
    });
  }

  // No real explanatory evidence (news/earnings/macro/sector/company/broad
  // market) exists — only bare technical/price data, or nothing at all
  // beyond the evidentiary check above. Emit an explicit, honest
  // UNRESOLVED hypothesis rather than silently reporting nothing.
  const hasExplanatoryEvidence = EXPLANATORY_CATEGORY_ORDER.filter(
    (category) => category !== "technical-liquidity-movement",
  ).some((category) => groups.has(category));

  if (!hasExplanatoryEvidence) {
    const technicalGroup = groups.get("technical-liquidity-movement") ?? [];
    const supportingEvidenceIds = technicalGroup.map((item) => item.evidenceId).sort();
    hypotheses.push({
      hypothesisId: `hypothesis:unexplained-movement:${hashString(supportingEvidenceIds.join(","))}`,
      findingId: input.requestId,
      statement:
        "No explanatory evidence (news, earnings, sector, or macro) was found for this movement.",
      supportingEvidenceIds,
      conflictingEvidenceIds: [],
      missingEvidenceTypes,
      confidence: technicalGroup.length > 0 ? 20 : 0,
      status: "UNRESOLVED",
      requiresResearch: true,
      category: "unexplained-movement",
      provenance: { ruleId: "no-explanatory-evidence-fallback", generatedAt },
    });
  }

  return hypotheses;
}
