import type {
  MemoryRecord,
  MemoryRetrievalQuery,
  MemoryScope,
} from "@/features/memory-engine/types";
import { applyDecay, MS_PER_DAY } from "@/features/memory-engine/decay";

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

/** No embeddings, no AI — a fixed lookup by how the confidence was established. */
function sourceTrust(record: MemoryRecord): number {
  switch (record.confidence.basis) {
    case "explicit-user-statement":
      return 100;
    case "repeated-observation":
      return 70;
    case "system-derived":
      return 60;
    case "single-observation":
      return 40;
    default: {
      const exhaustive: never = record.confidence.basis;
      throw new Error(`Unknown confidence basis: ${JSON.stringify(exhaustive)}`);
    }
  }
}

function scopeSpecificity(scope: MemoryScope): number {
  switch (scope.kind) {
    case "portfolio-specific":
      return 100;
    case "asset-specific":
      return 80;
    case "user-private":
      return 70;
    case "market-wide":
      return 40;
    case "system-global":
      return 20;
    default: {
      const exhaustive: never = scope;
      throw new Error(`Unknown memory scope: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Neutral (50) when the query doesn't ask about specific entities/findings at all — relevance only narrows the score when the caller supplied something to match against. */
function entityRelevance(record: MemoryRecord, query: MemoryRetrievalQuery): number {
  const hasFindingFilter = Boolean(query.relatedFindingIds?.length);
  const hasEntityFilter = Boolean(query.relatedEntities?.length);
  if (!hasFindingFilter && !hasEntityFilter) return 50;

  let score = 0;
  if (
    hasFindingFilter &&
    record.relatedFindingIds.some((id) => query.relatedFindingIds!.includes(id))
  ) {
    score += 50;
  }
  if (hasEntityFilter) {
    const symbols = new Set(
      query
        .relatedEntities!.map((entity) => entity.symbol)
        .filter((symbol): symbol is string => Boolean(symbol)),
    );
    if (record.relatedEntities.some((entity) => entity.symbol && symbols.has(entity.symbol))) {
      score += 50;
    }
  }
  return clamp(score);
}

function recencyScore(lastObservedAt: string, now: string): number {
  const ageDays = Math.max(0, (Date.parse(now) - Date.parse(lastObservedAt)) / MS_PER_DAY);
  return clamp(100 - ageDays * 2);
}

/** Fixed weights (sum to 1.0, plus a flat explicit-preference bonus) — never learned/tuned, mirrors research-engine/ranking.ts's own WEIGHTS discipline. */
const WEIGHTS = {
  confidence: 0.35,
  recency: 0.2,
  sourceTrust: 0.15,
  scopeSpecificity: 0.1,
  entityRelevance: 0.2,
} as const;

const EXPLICIT_PREFERENCE_BONUS = 20;

export type RankedMemoryRecord = {
  record: MemoryRecord;
  score: number;
  effectiveConfidence: number;
};

/**
 * Deterministic, weights-only ranking — no AI, no embeddings. Identical
 * input always produces identical output; ties broken by `record.id`, the
 * same discipline `research-engine/ranking.ts` uses for its own
 * `rankEvidence`.
 */
export function rankMemories(
  records: MemoryRecord[],
  query: MemoryRetrievalQuery,
  now: string,
): RankedMemoryRecord[] {
  const scored = records.map((record) => {
    const decayed = applyDecay(record, now);
    const explicitBonus = record.type === "EXPLICIT_PREFERENCE" ? EXPLICIT_PREFERENCE_BONUS : 0;
    const base =
      decayed.effectiveConfidence * WEIGHTS.confidence +
      recencyScore(record.lastObservedAt, now) * WEIGHTS.recency +
      sourceTrust(record) * WEIGHTS.sourceTrust +
      scopeSpecificity(record.scope) * WEIGHTS.scopeSpecificity +
      entityRelevance(record, query) * WEIGHTS.entityRelevance;
    const score = Math.round(clamp(base + explicitBonus));
    return { record, score, effectiveConfidence: decayed.effectiveConfidence };
  });

  scored.sort((a, b) => b.score - a.score || a.record.id.localeCompare(b.record.id));
  return scored;
}
