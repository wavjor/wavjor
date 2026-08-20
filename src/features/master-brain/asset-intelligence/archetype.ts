import type {
  MomentumQuality,
  PriceStructure,
  RelativeStrength,
  SetupArchetype,
  SetupArchetypeLabel,
  TrendDNA,
} from "@/features/master-brain/asset-intelligence/types";
import type { ReliabilityBand } from "@/features/master-brain/reliability/types";

/**
 * Master Brain Phase 5 §5.13 — Setup Archetype classifier.
 *
 * Deliberately priority-ordered, deterministic rules over already-computed
 * dimensions (Trend DNA, Structural Price Behavior, Momentum Quality,
 * Relative Strength) — never a second independent read of raw closes. A
 * real `structuralEvent` (breakout/breakdown/recovery) always wins first
 * since it's the most directly observable behavior; softer archetypes
 * (accumulation/distribution/exhaustion/pullback/continuation) are only
 * inferred when no sharper structural event fired. `UNCLEAR` is a first-
 * class, frequently-correct answer (§5.13's explicit requirement) — every
 * branch that can't cleanly justify a label falls through to it rather than
 * forcing a confident-sounding guess.
 */
export function classifySetupArchetype(
  trendDNA: TrendDNA,
  priceStructure: PriceStructure,
  momentumQuality: MomentumQuality,
  relativeStrength: RelativeStrength,
): SetupArchetype {
  const reasons: string[] = [
    `structural-event:${priceStructure.structuralEvent.toLowerCase()}`,
    `trend-alignment:${trendDNA.alignment.toLowerCase()}`,
    `momentum-state:${momentumQuality.state.toLowerCase()}`,
  ];

  const label = (candidate: SetupArchetypeLabel, confidence: ReliabilityBand): SetupArchetype => ({
    label: candidate,
    confidence,
    reasons,
  });

  if (priceStructure.structuralEvent === "BREAKOUT_CONFIRMED") {
    const strong = momentumQuality.state === "HEALTHY" || momentumQuality.state === "IMPROVING";
    return label("BREAKOUT_CONFIRMED", strong ? "HIGH" : "MODERATE");
  }
  if (priceStructure.structuralEvent === "BREAKOUT_ATTEMPT") {
    return label("BREAKOUT_ATTEMPT", "MODERATE");
  }
  if (priceStructure.structuralEvent === "BREAKDOWN") {
    const confirmed =
      momentumQuality.state === "DETERIORATING" || momentumQuality.state === "EXHAUSTED";
    return label("BREAKDOWN", confirmed ? "HIGH" : "MODERATE");
  }
  if (priceStructure.structuralEvent === "RECOVERY") {
    return label("RECOVERY", "MODERATE");
  }

  if (momentumQuality.state === "EXHAUSTED") {
    return label("EXHAUSTION", "MODERATE");
  }

  if (trendDNA.alignment === "SHORT_TERM_COUNTERTREND") {
    return label("PULLBACK", "MODERATE");
  }

  const relativelyStrong =
    relativeStrength.vsMarket.state === "LEADING" ||
    relativeStrength.vsMarket.state === "IMPROVING";
  const relativelyWeak =
    relativeStrength.vsMarket.state === "WEAKENING" ||
    relativeStrength.vsMarket.state === "LAGGING";

  if (
    trendDNA.alignment === "FULL_AGREEMENT" &&
    priceStructure.rangeBehavior === "COMPRESSING" &&
    relativelyStrong
  ) {
    return label("ACCUMULATION", "MODERATE");
  }

  if (
    trendDNA.longTerm.direction === "UP" &&
    (priceStructure.rangeBehavior === "RANGING" ||
      priceStructure.rangeBehavior === "COMPRESSING") &&
    relativelyWeak
  ) {
    return label("DISTRIBUTION", "LOW");
  }

  if (
    trendDNA.alignment === "FULL_AGREEMENT" &&
    (momentumQuality.state === "HEALTHY" || momentumQuality.state === "IMPROVING")
  ) {
    const confidence: ReliabilityBand = relativelyStrong ? "HIGH" : "MODERATE";
    return label("TREND_CONTINUATION", confidence);
  }

  return label("UNCLEAR", "LOW");
}
