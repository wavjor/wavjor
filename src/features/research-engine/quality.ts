import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  EvidenceFamily,
  EvidenceItem,
  SourceClass,
  SourceQualityAssessment,
  SourceQualityDimensions,
} from "@/features/research-engine/types";

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

const AUTHORITY_TIER_SCORE: Record<1 | 2 | 3, number> = { 1: 95, 2: 65, 3: 35 };

/** Practical source-class hierarchy from the Architecture Review's own "Source Philosophy" — primary/official highest, weak signals lowest. A placeholder until Phase 2D's real per-source historical tracking exists; every value here is a declared, documented judgment, never fabricated per-item. */
const SOURCE_CLASS_REPUTATION: Record<SourceClass, number> = {
  "regulatory-filing": 95,
  "company-ir": 80,
  "official-earnings": 90,
  "earnings-call-transcript": 85,
  "government-macro": 90,
  "central-bank": 95,
  "high-quality-news": 70,
  "market-data": 85,
  "financial-publication": 60,
  "social-weak-signal": 20,
};

/** No real conflict-of-interest data source exists yet — every assessment carries this same neutral, documented placeholder (not 0, which would falsely claim "confirmed no conflict"; not high, which would falsely flag one). */
const UNKNOWN_CONFLICT_OF_INTEREST = 20;

const RECENCY_FULL_SCORE_DAYS = 1;
const RECENCY_ZERO_SCORE_DAYS = 30;
/** Recency score is unknowable (not zero) without a real `publishedAt` — a neutral-low default, distinct from "confirmed stale." */
const UNKNOWN_RECENCY_SCORE = 30;

function recencyScore(publishedAt: string | null, now: number): number {
  if (!publishedAt) return UNKNOWN_RECENCY_SCORE;
  const time = new Date(publishedAt).getTime();
  if (!Number.isFinite(time)) return UNKNOWN_RECENCY_SCORE;
  const ageDays = (now - time) / 86_400_000;
  if (ageDays <= RECENCY_FULL_SCORE_DAYS) return 100;
  if (ageDays >= RECENCY_ZERO_SCORE_DAYS) return 0;
  const fraction =
    1 - (ageDays - RECENCY_FULL_SCORE_DAYS) / (RECENCY_ZERO_SCORE_DAYS - RECENCY_FULL_SCORE_DAYS);
  return Math.round(clamp(fraction * 100));
}

/** A crude, deterministic proxy for how specific a claim is — more words generally means more concrete detail than a bare headline fragment. Not a real NLP specificity measure; documented as an approximation. */
function specificityScore(statement: string): number {
  const wordCount = statement.trim().split(/\s+/).filter(Boolean).length;
  if (wordCount === 0) return 0;
  return Math.round(clamp(20 + wordCount * 3, 0, 90));
}

function transparencyScore(item: EvidenceItem): number {
  if (!item.sourceUrl) return 20;
  return isEvidentiaryProvenance(item.provenanceStatus) ? 85 : 40;
}

function primaryAuthorityScore(item: EvidenceItem): number {
  const base = AUTHORITY_TIER_SCORE[item.sourceAuthorityTier];
  return Math.round(clamp(base + (item.sourceTier === "primary" ? 5 : 0)));
}

function directnessScore(item: EvidenceItem): number {
  return item.directness === "direct" ? 90 : 40;
}

function reputationScore(item: EvidenceItem): number {
  return SOURCE_CLASS_REPUTATION[item.sourceClass] ?? 50;
}

/** Whether this SPECIFIC item is the unique/original report or one of several near-identical copies (Dedup Engine's family, if supplied) — distinct from `corroboration` (independent OTHER support), this measures how much this one item's own contribution is diluted by duplication. */
function independenceScore(item: EvidenceItem, families: EvidenceFamily[] | undefined): number {
  if (!families) return 60;
  const family = families.find((candidate) =>
    candidate.memberEvidenceIds.includes(item.evidenceId),
  );
  if (!family) return 60;
  return family.canonicalEvidenceId === item.evidenceId ? 90 : 25;
}

/** How many OTHER evidentiary items in the same collected set concern the same real entity — a simple, honest co-occurrence count, not a claim of independently-confirmed facts (that distinction requires the Contradiction/Hypothesis layers, not built yet). */
function corroborationScore(item: EvidenceItem, allEvidence: EvidenceItem[]): number {
  const symbols = new Set(item.entityRefs.map((entity) => entity.symbol).filter(Boolean));
  if (symbols.size === 0) return 20;
  const others = allEvidence.filter(
    (other) =>
      other.evidenceId !== item.evidenceId &&
      isEvidentiaryProvenance(other.provenanceStatus) &&
      other.entityRefs.some((entity) => entity.symbol && symbols.has(entity.symbol)),
  );
  return Math.round(clamp(20 + others.length * 20, 20, 90));
}

/** Fixed weights (sum to 1.0) plus a separate conflict-of-interest penalty — declared, never learned/tuned. `historicalReliability` is excluded entirely (always `null` in this phase); it will join this formula once Phase 2D's persistence makes it real. */
function computeCompositeScore(dimensions: SourceQualityDimensions): number {
  const weighted =
    dimensions.primaryAuthority * 0.25 +
    dimensions.reputation * 0.15 +
    dimensions.directness * 0.15 +
    dimensions.specificity * 0.1 +
    dimensions.transparency * 0.1 +
    dimensions.independence * 0.1 +
    dimensions.corroboration * 0.1 +
    dimensions.recency * 0.05;
  const penalty = dimensions.conflictOfInterest * 0.1;
  return Math.round(clamp(weighted - penalty));
}

function tierForScore(score: number): 1 | 2 | 3 {
  if (score >= 75) return 1;
  if (score >= 50) return 2;
  return 3;
}

/**
 * The Source Quality Engine (Phase 2C.1) — a structured, multi-dimension
 * assessment per `EvidenceItem`, never a single fixed trust score. A Tier 1
 * source (e.g. real market data) can still score low on `specificity`; a
 * Tier 3 source can still contribute real `corroboration`. `compositeScore`/
 * `compositeTier` are a derived convenience for ranking/display — the full
 * `dimensions` vector is what the Ranking/Confidence Engines actually
 * reason from.
 *
 * Every dimension is computed deterministically from fields Phase 2B
 * already produces (`provenanceStatus`, `sourceTier`, `sourceAuthorityTier`,
 * `sourceClass`, `publishedAt`, `statement`, `entityRefs`) — nothing here
 * calls an AI model, browses, or fabricates a judgment about a source it
 * has no real signal for (`historicalReliability`/`conflictOfInterest` stay
 * honest placeholders until real data exists, see their own field comments
 * in `types.ts`).
 */
export function assessSourceQuality(
  evidence: EvidenceItem[],
  context: { families?: EvidenceFamily[]; now?: number } = {},
): SourceQualityAssessment[] {
  const now = context.now ?? Date.now();

  return evidence.map((item) => {
    const dimensions: SourceQualityDimensions = {
      primaryAuthority: primaryAuthorityScore(item),
      directness: directnessScore(item),
      reputation: reputationScore(item),
      historicalReliability: null,
      recency: recencyScore(item.publishedAt, now),
      specificity: specificityScore(item.statement),
      independence: independenceScore(item, context.families),
      transparency: transparencyScore(item),
      corroboration: corroborationScore(item, evidence),
      conflictOfInterest: UNKNOWN_CONFLICT_OF_INTEREST,
    };
    const compositeScore = computeCompositeScore(dimensions);

    return {
      evidenceId: item.evidenceId,
      dimensions,
      compositeScore,
      compositeTier: tierForScore(compositeScore),
    };
  });
}
