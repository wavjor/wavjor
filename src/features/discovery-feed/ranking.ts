import type { GlobalRankedEntry, PersonalRankedEntry } from "@/features/discovery-feed/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Market Intelligence V2 Phase 8 — pure, deterministic ranking. Ties break
 * on `radarSituationId` (alphabetical) so rank order never depends on
 * input array order or iteration order — same determinism discipline as
 * every other scoring pass in this app.
 */

function rankByScore<T extends { radarSituationId: string; score: number | null }>(
  entries: T[],
): Map<string, number> {
  const ranked = entries
    .filter((entry): entry is T & { score: number } => entry.score !== null)
    .sort((a, b) => b.score - a.score || a.radarSituationId.localeCompare(b.radarSituationId));

  const rankById = new Map<string, number>();
  ranked.forEach((entry, index) => rankById.set(entry.radarSituationId, index + 1));
  return rankById;
}

/**
 * GLOBAL TRUTH ONLY — reads `decisionGuidance.setupQuality.score` alone.
 * Never reads `personalRelevance`/`actionConfidence`; by construction this
 * ranking is identical for every user.
 */
export function computeGlobalRanking(records: RadarSituationRecord[]): GlobalRankedEntry[] {
  const scored = records.map((record) => ({
    radarSituationId: record.radarSituationId,
    score: record.decisionGuidance?.setupQuality.score ?? null,
  }));
  const rankById = rankByScore(scored);

  return scored.map((entry) => ({
    radarSituationId: entry.radarSituationId,
    globalRank: rankById.get(entry.radarSituationId) ?? null,
    globalScore: entry.score,
  }));
}

/**
 * PERSONAL LAYER — reads `decisionGuidance.actionConfidence.score`, which
 * Phase 6 already computed FROM Setup Quality + `personalRelevance`/risk/
 * horizon. Never re-derives that combination; the global score above stays
 * untouched by this ranking regardless of how differently it orders items.
 */
export function computePersonalRanking(records: RadarSituationRecord[]): PersonalRankedEntry[] {
  const scored = records.map((record) => ({
    radarSituationId: record.radarSituationId,
    score: record.decisionGuidance?.actionConfidence.score ?? null,
  }));
  const rankById = rankByScore(scored);

  return scored.map((entry) => ({
    radarSituationId: entry.radarSituationId,
    personalRank: rankById.get(entry.radarSituationId) ?? null,
    personalScore: entry.score,
  }));
}
