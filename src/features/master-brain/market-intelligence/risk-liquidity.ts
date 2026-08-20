import type {
  LiquidityParticipation,
  RiskAppetite,
  SectorRotation,
  TrendStructure,
  VolatilityRegimeState,
} from "@/features/master-brain/market-intelligence/types";
import type { MarketBreadth } from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 §4.6/§4.7 — risk appetite and liquidity/participation
 * quality.
 *
 * Risk appetite (§4.6) is derived from FOUR independent already-computed
 * dimensions (breadth, volatility, sector leadership character, long-term
 * trend) — never a single blended score, and never a BUY/SELL instruction.
 * A `STRESS` volatility regime always wins outright (a stressed volatility
 * regime is definitionally risk-off/stress, regardless of what the other
 * three say); otherwise state is decided by which side (risk-on vs
 * risk-off) accumulates the documented point threshold. This is an
 * explicit, disclosed rule table, not a hidden weighting scheme.
 */

// PROVISIONAL_CALIBRATION_DEFAULT — the classic, well-known defensive-vs-
// cyclical sector split (not this app's invention), used only as a
// leadership-CHARACTER signal, never to imply a trade.
const DEFENSIVE_SECTORS = new Set(["Consumer Defensive", "Utilities", "Healthcare"]);
const CYCLICAL_SECTORS = new Set(["Consumer Cyclical", "Technology"]);

function sectorLeadershipCharacterScore(rotation: SectorRotation): number {
  let score = 0;
  for (const entry of rotation.sectors) {
    if (entry.label !== "LEADING" && entry.label !== "IMPROVING") continue;
    if (DEFENSIVE_SECTORS.has(entry.sector)) score += 1;
    if (CYCLICAL_SECTORS.has(entry.sector)) score -= 1;
  }
  return score; // positive = defensive-leaning leadership, negative = cyclical-leaning
}

// PROVISIONAL_CALIBRATION_DEFAULT — point bar for calling RISK_ON/RISK_OFF
// outright rather than NEUTRAL; deliberately requires a majority of the 4
// independent signals to agree, not just one.
const RISK_STATE_POINT_THRESHOLD = 3;

export function computeRiskAppetite(
  trendStructure: TrendStructure,
  volatilityRegime: VolatilityRegimeState,
  breadth: MarketBreadth,
  sectorRotation: SectorRotation,
): RiskAppetite {
  if (volatilityRegime.band === "STRESS") {
    return {
      state: "STRESS",
      contributingFactors: ["volatility:stress"],
      reasons: ["volatility-stress-band-overrides-all-other-signals"],
    };
  }

  const leadershipScore = sectorLeadershipCharacterScore(sectorRotation);
  const riskOffFactors: string[] = [];
  const riskOnFactors: string[] = [];

  if (breadth.state === "NARROW_LEADERSHIP" || breadth.state === "DETERIORATING") {
    riskOffFactors.push("breadth:narrow-or-deteriorating");
  }
  if (breadth.state === "BROAD_PARTICIPATION" || breadth.state === "IMPROVING") {
    riskOnFactors.push("breadth:broad-or-improving");
  }

  if (volatilityRegime.band === "HIGH") riskOffFactors.push("volatility:high");
  if (volatilityRegime.band === "LOW") riskOnFactors.push("volatility:low");

  if (leadershipScore > 0) riskOffFactors.push("sectorRotation:defensive-leadership");
  if (leadershipScore < 0) riskOnFactors.push("sectorRotation:cyclical-leadership");

  if (trendStructure.longTerm.direction === "DOWN")
    riskOffFactors.push("trendStructure:long-term-down");
  if (trendStructure.longTerm.direction === "UP") riskOnFactors.push("trendStructure:long-term-up");

  const state =
    riskOffFactors.length >= RISK_STATE_POINT_THRESHOLD
      ? "RISK_OFF"
      : riskOnFactors.length >= RISK_STATE_POINT_THRESHOLD
        ? "RISK_ON"
        : "NEUTRAL";

  const contributingFactors =
    state === "RISK_OFF"
      ? riskOffFactors
      : state === "RISK_ON"
        ? riskOnFactors
        : [...riskOffFactors, ...riskOnFactors];

  return {
    state,
    contributingFactors,
    reasons: [
      `risk-off-signals:${riskOffFactors.length}`,
      `risk-on-signals:${riskOnFactors.length}`,
    ],
  };
}

/**
 * §4.7 — honest V1: this app has exactly one current-day volume reading
 * per symbol and no historical volume series anywhere (`market-
 * intelligence/builder.ts`'s own `buildVolumeFact` doc comment documents
 * this as a real, pre-existing data constraint, not something this phase
 * introduces). There is no honest way to classify participation quality
 * from that alone — a single day's volume has no baseline to compare
 * against. Per §4.7's explicit instruction ("missing liquidity evidence
 * must not be silently interpreted as healthy liquidity"), this returns
 * `INSUFFICIENT_DATA` deterministically rather than guessing. The full
 * state space is still declared on the type (`types.ts`) so a future phase
 * with a real historical-volume source can populate this function without
 * a contract change — this is a genuine "not yet buildable honestly", not
 * an unfinished implementation of something that could be built today.
 */
export function computeLiquidityParticipation(): LiquidityParticipation {
  return {
    state: "INSUFFICIENT_DATA",
    reasons: ["no-historical-volume-series-available-in-this-app"],
  };
}
