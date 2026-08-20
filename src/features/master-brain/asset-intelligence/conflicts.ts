import type {
  AssetConflict,
  AssetConflictSeverity,
  AssetConflictType,
  FundamentalThesis,
  MomentumQuality,
  PriceStructure,
  SectorThemeAlignment,
  SetupArchetype,
  TrendDNA,
} from "@/features/master-brain/asset-intelligence/types";
import type { CanonicalReliability } from "@/features/master-brain/reliability/types";

/**
 * Master Brain Phase 5 §5.15 — the Conflict Model. Preserves genuine
 * disagreements between dimensions as first-class structured facts, never
 * averaged into one opaque score (§5.15's explicit requirement) — mirrors
 * `MarketState.anomalies`' own "detect against real current data, carry
 * real persistence" discipline rather than a static rule restated per run.
 */

// PROVISIONAL_CALIBRATION_DEFAULT
type ConflictCandidate = {
  type: AssetConflictType;
  severity: AssetConflictSeverity;
  evidence: string[];
};

function detectConflicts(input: {
  trendDNA: TrendDNA;
  priceStructure: PriceStructure;
  momentumQuality: MomentumQuality;
  fundamentalThesis: FundamentalThesis;
  sectorThemeAlignment: SectorThemeAlignment;
  setupArchetype: SetupArchetype;
  reliability: CanonicalReliability;
}): ConflictCandidate[] {
  const candidates: ConflictCandidate[] = [];

  if (input.fundamentalThesis.relationToSetup === "CONTRADICTORY") {
    const severity: AssetConflictSeverity =
      input.priceStructure.structuralEvent === "BREAKOUT_CONFIRMED" &&
      input.fundamentalThesis.health === "WEAK"
        ? "HIGH"
        : "MODERATE";
    candidates.push({
      type: "STRUCTURE_VS_FUNDAMENTALS",
      severity,
      evidence: [
        `structural-event:${input.priceStructure.structuralEvent.toLowerCase()}`,
        `fundamental-health:${input.fundamentalThesis.health.toLowerCase()}`,
      ],
    });
  }

  if (
    input.sectorThemeAlignment.fit === "STRONG_ASSET_WEAK_SECTOR" ||
    input.sectorThemeAlignment.fit === "WEAK_ASSET_STRONG_SECTOR"
  ) {
    candidates.push({
      type: "ASSET_VS_SECTOR",
      severity: "MODERATE",
      evidence: [`sector-fit:${input.sectorThemeAlignment.fit.toLowerCase()}`],
    });
  }

  // §5.1 real-data review (RCON/META/YYAI) — STRUCTURAL BUG FIX: this used
  // to fire on `alignment === FULL_AGREEMENT` regardless of the trend's own
  // direction, which meant a confirmed DOWNTREND with DETERIORATING
  // momentum (the momentum accelerating in the SAME bearish direction the
  // trend already agrees on — reinforcing evidence for a real breakdown,
  // not a disagreement) was wrongly flagged as a conflict. A genuine
  // momentum/trend tension is direction-relative: DETERIORATING momentum
  // only conflicts with an UP-aligned trend (weakening bullish momentum);
  // IMPROVING momentum only conflicts with a DOWN-aligned trend (weakening
  // bearish momentum, an early reversal signal). EXHAUSTED is a tension
  // regardless of direction — exhaustion signals the current move may be
  // ending no matter which way the confirmed trend points.
  const momentumTensionWithTrend =
    input.momentumQuality.state === "EXHAUSTED" ||
    (input.momentumQuality.direction === "UP" && input.momentumQuality.state === "DETERIORATING") ||
    (input.momentumQuality.direction === "DOWN" && input.momentumQuality.state === "IMPROVING");

  if (input.trendDNA.alignment === "FULL_AGREEMENT" && momentumTensionWithTrend) {
    candidates.push({
      type: "MOMENTUM_VS_TREND",
      severity: input.momentumQuality.state === "EXHAUSTED" ? "HIGH" : "MODERATE",
      evidence: [
        `trend-alignment:${input.trendDNA.alignment.toLowerCase()}`,
        `trend-direction:${input.momentumQuality.direction.toLowerCase()}`,
        `momentum-state:${input.momentumQuality.state.toLowerCase()}`,
      ],
    });
  }

  const archetypeConfident =
    input.setupArchetype.confidence === "HIGH" || input.setupArchetype.confidence === "MODERATE";
  const reliabilityWeak =
    input.reliability.band === "LOW" || input.reliability.band === "UNRELIABLE";
  if (archetypeConfident && reliabilityWeak) {
    candidates.push({
      type: "ARCHETYPE_VS_RELIABILITY",
      severity: input.reliability.band === "UNRELIABLE" ? "HIGH" : "MODERATE",
      evidence: [
        `archetype:${input.setupArchetype.label.toLowerCase()}`,
        `archetype-confidence:${input.setupArchetype.confidence.toLowerCase()}`,
        `state-reliability:${input.reliability.band.toLowerCase()}`,
      ],
    });
  }

  return candidates;
}

export function computeAssetConflicts(
  input: {
    trendDNA: TrendDNA;
    priceStructure: PriceStructure;
    momentumQuality: MomentumQuality;
    fundamentalThesis: FundamentalThesis;
    sectorThemeAlignment: SectorThemeAlignment;
    setupArchetype: SetupArchetype;
    reliability: CanonicalReliability;
  },
  previous: AssetConflict[],
  now: string,
): AssetConflict[] {
  const candidates = detectConflicts(input);
  const previousById = new Map(previous.map((c) => [c.id, c]));

  return candidates
    .map((candidate) => {
      const prior = previousById.get(candidate.type);
      return {
        id: candidate.type,
        type: candidate.type,
        severity: candidate.severity,
        evidence: candidate.evidence,
        firstSeenAt: prior?.firstSeenAt ?? now,
        latestSeenAt: now,
        persistenceTicks: prior ? prior.persistenceTicks + 1 : 1,
      };
    })
    .sort((a, b) => a.type.localeCompare(b.type));
}
