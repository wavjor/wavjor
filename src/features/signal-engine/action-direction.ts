import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type {
  SignalActionDirection,
  SignalMarketDirection,
  SignalStrengthBand,
  SignalUserRelevance,
} from "@/features/signal-engine/types";

/**
 * User action direction — the ONLY personalized computation in this engine.
 *
 * The LOCKED product boundary: this module receives the already-computed
 * market direction as a READ-ONLY input and returns a separate action
 * consideration. It structurally cannot change direction, strength,
 * evidence, or any other market-truth field — it doesn't return them.
 *
 * Personalization inputs (all deterministic, all from the same engine run):
 * - whether the user holds/watches the asset and at what portfolio weight,
 * - the portfolio-level `concentration` evaluator signal,
 * - the per-asset `single-position-risk` evaluator signal.
 * Concentration is portfolio-level in V1 (the evaluator's category detail
 * isn't re-derived here) — a coarse, safe-side approximation: a user with
 * ANY active concentration warning gets WATCH instead of
 * CONSIDER_NEW_POSITION on positive signals.
 *
 * The vocabulary is closed and compliance-safe: no BUY/SELL exists, and
 * `compliance.ts` re-enforces eligibility after this runs.
 */

/** A held position at or above this portfolio weight is treated as oversized for action purposes. */
export const OVERWEIGHT_POSITION_WEIGHT_PERCENT = 20;
/** CONSIDER_NEW_POSITION requires at least this strength band — a WEAK positive read only ever earns WATCH. */
export const NEW_POSITION_MIN_BAND: SignalStrengthBand = "MODERATE";

export function deriveUserRelevance(
  symbol: string,
  holdings: { symbol: string; weightPercent: number }[],
  watchlistSymbols: string[],
  evaluatorSignals: IntelligenceSignal[],
): SignalUserRelevance {
  const holding = holdings.find((entry) => entry.symbol.toUpperCase() === symbol);
  const watched = watchlistSymbols.some((entry) => entry.toUpperCase() === symbol);

  const portfolioConcentrationFlag = evaluatorSignals.some(
    (signal) =>
      signal.evaluator === "concentration" &&
      signal.status === "active" &&
      signal.direction === "negative",
  );
  const positionRiskFlag = evaluatorSignals.some(
    (signal) =>
      signal.evaluator === "single-position-risk" &&
      signal.status === "active" &&
      signal.direction === "negative" &&
      signal.entity.symbol?.toUpperCase() === symbol,
  );
  const overweight =
    holding !== undefined && holding.weightPercent >= OVERWEIGHT_POSITION_WEIGHT_PERCENT;
  const assetConcentrationFlag = positionRiskFlag || overweight;

  const reasons: string[] = [];
  if (holding) reasons.push(`relevance:held-weight-percent=${holding.weightPercent}`);
  else if (watched) reasons.push("relevance:watchlisted");
  else reasons.push("relevance:no-personal-connection");
  if (portfolioConcentrationFlag) reasons.push("relevance:portfolio-concentration-active");
  if (positionRiskFlag) reasons.push("relevance:single-position-risk-active");
  if (overweight) reasons.push("relevance:position-overweight");

  return {
    tier: holding ? "HOLDING" : watched ? "WATCHLIST" : "NONE",
    positionWeightPercent: holding ? holding.weightPercent : null,
    portfolioConcentrationFlag,
    assetConcentrationFlag,
    reasons,
  };
}

const BAND_RANK: Record<SignalStrengthBand, number> = {
  NONE: 0,
  WEAK: 1,
  MODERATE: 2,
  STRONG: 3,
};

export function computeActionDirection(
  marketDirection: SignalMarketDirection,
  strengthBand: SignalStrengthBand,
  relevance: SignalUserRelevance,
): { actionDirection: SignalActionDirection; reasons: string[] } {
  if (marketDirection === "INSUFFICIENT_EVIDENCE") {
    return {
      actionDirection: "INSUFFICIENT_EVIDENCE",
      reasons: ["action:market-direction-insufficient"],
    };
  }

  const owned = relevance.tier === "HOLDING";

  if (owned) {
    if (marketDirection === "POSITIVE") {
      if (relevance.assetConcentrationFlag) {
        return {
          actionDirection: "WATCH",
          reasons: ["action:held-position-oversized-risk-aware"],
        };
      }
      return { actionDirection: "HOLD", reasons: ["action:healthy-held-position"] };
    }
    if (marketDirection === "NEUTRAL") {
      return { actionDirection: "HOLD", reasons: ["action:neutral-held-position"] };
    }
    // NEGATIVE + owned.
    if (strengthBand === "STRONG") {
      return {
        actionDirection: "CONSIDER_REDUCING_RISK",
        reasons: ["action:strong-negative-on-held-position"],
      };
    }
    return {
      actionDirection: "REEVALUATE_POSITION",
      reasons: ["action:negative-on-held-position"],
    };
  }

  // Not owned (watchlist or no connection).
  if (marketDirection === "POSITIVE") {
    if (BAND_RANK[strengthBand] < BAND_RANK[NEW_POSITION_MIN_BAND]) {
      return {
        actionDirection: "WATCH",
        reasons: ["action:strength-below-new-position-threshold"],
      };
    }
    if (relevance.portfolioConcentrationFlag) {
      return {
        actionDirection: "WATCH",
        reasons: ["action:portfolio-concentration-caution"],
      };
    }
    return {
      actionDirection: "CONSIDER_NEW_POSITION",
      reasons: ["action:positive-signal-capacity-available"],
    };
  }
  if (marketDirection === "NEUTRAL") {
    return { actionDirection: "WATCH", reasons: ["action:neutral-not-owned"] };
  }
  return { actionDirection: "WATCH", reasons: ["action:negative-not-owned"] };
}
