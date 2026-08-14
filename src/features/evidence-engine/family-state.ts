import { EVIDENCE_FAMILIES } from "@/features/evidence-engine/types";
import type { EvidenceFamily, EvidenceItem, EvidenceReliabilityBand } from "@/features/evidence-engine/types";
import type { EvidenceFamilyState, FamilyDominance } from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 2/3 — deterministic per-family aggregation.
 * This is where the "5 momentum items are still 1 family" rule (Phase 21,
 * already enforced structurally by V2.1's adapters/coverage) becomes a
 * WEIGHTED read: `supportiveStrength`/`contradictoryStrength` take the MAX
 * effective strength within a direction, never a sum — so correlated items
 * inside one family can never inflate the family's own reported strength,
 * exactly as `computeEvidenceCoverage()` already refuses to inflate
 * INDEPENDENT FAMILY COUNT from raw item count.
 */

/** An EXPIRED item has already stopped contributing (Phase 22 — "it simply stops supporting," never becomes contradictory). An UNKNOWN freshness is heavily discounted, not zeroed — we simply couldn't establish its age. */
export const FRESHNESS_WEIGHT: Record<string, number> = {
  FRESH: 1,
  AGING: 0.7,
  STALE: 0.35,
  EXPIRED: 0,
  UNKNOWN: 0.25,
};

/** `UNKNOWN` reliability is discounted, not zeroed — we simply don't know the source quality, which is itself a reason for caution, not exclusion. */
export const RELIABILITY_WEIGHT: Record<EvidenceReliabilityBand, number> = {
  HIGH: 1,
  MEDIUM: 0.7,
  LOW: 0.4,
  UNKNOWN: 0.25,
};

/** `strength.score × reliability weight × freshness weight`, 0-100. The one place "how much does this single item actually count right now" is decided. */
export function effectiveStrength(item: EvidenceItem): number {
  const reliabilityWeight = RELIABILITY_WEIGHT[item.reliability];
  const freshnessWeight = FRESHNESS_WEIGHT[item.freshness] ?? 0;
  return item.strength.score * reliabilityWeight * freshnessWeight;
}

/** A family only counts as materially dominant one way when the gap is real — a near-tie is honest MIXED, never a coin-flip SUPPORTIVE/CONTRADICTORY call. */
const DOMINANCE_MARGIN = 20;

function dominanceFor(supportive: number, contradictory: number, neutral: number): FamilyDominance {
  if (supportive === 0 && contradictory === 0) {
    return neutral > 0 ? "NEUTRAL" : "UNAVAILABLE";
  }
  // Evidence on only one side is that side's dominance, however weak — MIXED
  // means genuine two-sided disagreement, never "weak evidence with nothing
  // to disagree with" (Phase 3: MIXED is "neither side clearly dominates,"
  // which presupposes both sides exist).
  if (supportive === 0) return "CONTRADICTORY";
  if (contradictory === 0) return "SUPPORTIVE";
  if (supportive >= contradictory + DOMINANCE_MARGIN) return "SUPPORTIVE";
  if (contradictory >= supportive + DOMINANCE_MARGIN) return "CONTRADICTORY";
  return "MIXED";
}

function familyConfidence(
  dominance: FamilyDominance,
  reliability: EvidenceReliabilityBand,
  freshness: string,
  activeEvidenceCount: number,
): number {
  if (dominance === "UNAVAILABLE" || activeEvidenceCount === 0) return 0;
  const base = 40;
  const reliabilityBonus = RELIABILITY_WEIGHT[reliability] * 35;
  const freshnessBonus = (FRESHNESS_WEIGHT[freshness] ?? 0) * 25;
  return Math.round(Math.min(100, base + reliabilityBonus + freshnessBonus));
}

function buildEmptyFamilyState(family: EvidenceFamily): EvidenceFamilyState {
  return {
    family,
    supportiveStrength: 0,
    contradictoryStrength: 0,
    neutralStrength: 0,
    dominantDirection: "UNAVAILABLE",
    reliability: "UNKNOWN",
    freshness: "UNKNOWN",
    evidenceCount: 0,
    activeEvidenceCount: 0,
    strongestSupportiveEvidence: null,
    strongestContradictoryEvidence: null,
    confidence: 0,
  };
}

function stateForFamily(family: EvidenceFamily, items: EvidenceItem[]): EvidenceFamilyState {
  if (items.length === 0) return buildEmptyFamilyState(family);

  let strongestSupportive: EvidenceItem | null = null;
  let strongestSupportiveScore = -1;
  let strongestContradictory: EvidenceItem | null = null;
  let strongestContradictoryScore = -1;
  let neutralStrength = 0;
  let activeEvidenceCount = 0;

  for (const item of items) {
    const score = effectiveStrength(item);
    if (score > 0) activeEvidenceCount += 1;

    if (item.direction === "SUPPORTIVE" && score > strongestSupportiveScore) {
      strongestSupportiveScore = score;
      strongestSupportive = item;
    } else if (item.direction === "CONTRADICTORY" && score > strongestContradictoryScore) {
      strongestContradictoryScore = score;
      strongestContradictory = item;
    } else if (item.direction === "NEUTRAL") {
      neutralStrength = Math.max(neutralStrength, score);
    }
  }

  const supportiveStrength = Math.max(0, strongestSupportiveScore);
  const contradictoryStrength = Math.max(0, strongestContradictoryScore);
  const dominance = dominanceFor(supportiveStrength, contradictoryStrength, neutralStrength);

  const representative =
    dominance === "CONTRADICTORY"
      ? strongestContradictory
      : dominance === "SUPPORTIVE"
        ? strongestSupportive
        : (strongestContradictory ?? strongestSupportive); // MIXED: bias toward the more safety-relevant (contradictory) read for reliability/freshness rollup

  const reliability: EvidenceReliabilityBand = representative?.reliability ?? "UNKNOWN";
  const freshness = representative?.freshness ?? "UNKNOWN";

  return {
    family,
    supportiveStrength,
    contradictoryStrength,
    neutralStrength,
    dominantDirection: dominance,
    reliability,
    freshness,
    evidenceCount: items.length,
    activeEvidenceCount,
    strongestSupportiveEvidence: strongestSupportive,
    strongestContradictoryEvidence: strongestContradictory,
    confidence: familyConfidence(dominance, reliability, freshness, activeEvidenceCount),
  };
}

/**
 * Groups an `EvidenceBundle.items` array into one `EvidenceFamilyState` per
 * `EvidenceFamily` — always all 11 families, `UNAVAILABLE` ones included
 * (Phase 35: missing data is a structural fact, never silently dropped).
 */
export function computeFamilyStates(items: EvidenceItem[]): EvidenceFamilyState[] {
  const byFamily = new Map<EvidenceFamily, EvidenceItem[]>();
  for (const family of EVIDENCE_FAMILIES) byFamily.set(family, []);
  for (const item of items) byFamily.get(item.family)?.push(item);

  return EVIDENCE_FAMILIES.map((family) => stateForFamily(family, byFamily.get(family) ?? []));
}
