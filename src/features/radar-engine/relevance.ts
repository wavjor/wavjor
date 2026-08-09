import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { RadarArea, RadarRelevance, RadarRelevanceTier } from "@/features/radar-engine/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";

/**
 * Personal relevance + area — the ONLY personalized computation in the
 * Radar Engine. It runs AFTER the situation's truth (identity, direction,
 * evidence, magnitude, freshness) is fully computed and can only produce
 * relevance/area/priority metadata — it structurally cannot rewrite truth
 * because it neither receives nor returns any truth field.
 *
 * Tier rules (deterministic, from existing user context only — no invented
 * preferences):
 * - primary asset owned → OWNED; watched → WATCHLIST.
 * - primary asset unowned/unwatched + POSITIVE direction → OPPORTUNITY
 *   ("worth watching/investigating" — NEVER a buy semantic; the vocabulary
 *   has no trade instruction anywhere).
 * - no primary asset (sector/market/macro): OWNED/WATCHLIST when affected
 *   assets intersect holdings/watchlist ("macro strongly affecting
 *   portfolio exposures → direct relevance"), else GENERAL.
 * - everything else → GENERAL (a market-wide fact still has ambient
 *   relevance to any user with a portfolio); NONE only for an unowned,
 *   unwatched, non-positive single-asset fact with no personal connection.
 */

/** Same threshold as the Signal Engine's overweight rule — an owned position at/above this weight raises personal impact. */
export const HIGH_EXPOSURE_POSITION_WEIGHT_PERCENT = 20;

const TIER_BASE_IMPACT: Record<RadarRelevanceTier, number> = {
  OWNED: 60,
  WATCHLIST: 40,
  OPPORTUNITY: 30,
  GENERAL: 15,
  NONE: 0,
};

export function deriveRadarRelevance(params: {
  primarySymbol: string | null;
  affectedAssets: string[];
  direction: FinancialEventDirection;
  holdings: { symbol: string; weightPercent: number }[];
  watchlistSymbols: string[];
  evaluatorSignals: IntelligenceSignal[];
}): RadarRelevance {
  const { primarySymbol, affectedAssets, direction, holdings, watchlistSymbols } = params;
  const held = new Map(holdings.map((entry) => [entry.symbol.toUpperCase(), entry.weightPercent]));
  const watched = new Set(watchlistSymbols.map((entry) => entry.toUpperCase()));

  const ownedAffected = affectedAssets.filter((symbol) => held.has(symbol)).sort();
  const watchedAffected = affectedAssets.filter((symbol) => watched.has(symbol)).sort();

  let tier: RadarRelevanceTier;
  const reasons: string[] = [];
  if (primarySymbol && held.has(primarySymbol)) {
    tier = "OWNED";
    reasons.push(`relevance:held-asset=${primarySymbol}`);
  } else if (primarySymbol && watched.has(primarySymbol)) {
    tier = "WATCHLIST";
    reasons.push(`relevance:watchlist-asset=${primarySymbol}`);
  } else if (primarySymbol && direction === "POSITIVE") {
    tier = "OPPORTUNITY";
    reasons.push(`relevance:opportunity-candidate=${primarySymbol}`);
  } else if (!primarySymbol && ownedAffected.length > 0) {
    tier = "OWNED";
    reasons.push(`relevance:affects-held-assets=${ownedAffected.join(",")}`);
  } else if (!primarySymbol && watchedAffected.length > 0) {
    tier = "WATCHLIST";
    reasons.push(`relevance:affects-watchlist-assets=${watchedAffected.join(",")}`);
  } else if (!primarySymbol) {
    tier = "GENERAL";
    reasons.push("relevance:market-wide-context");
  } else {
    tier = "NONE";
    reasons.push("relevance:no-personal-connection");
  }

  // Impact modifiers — existing portfolio facts only, never invented.
  let impact = TIER_BASE_IMPACT[tier];
  const primaryWeight = primarySymbol ? (held.get(primarySymbol) ?? null) : null;
  const maxOwnedWeight = ownedAffected.reduce(
    (max, symbol) => Math.max(max, held.get(symbol) ?? 0),
    primaryWeight ?? 0,
  );
  if (tier === "OWNED" && maxOwnedWeight >= HIGH_EXPOSURE_POSITION_WEIGHT_PERCENT) {
    impact += 15;
    reasons.push(`relevance:high-exposure-weight-percent=${maxOwnedWeight}`);
  }
  const concentrationActive = params.evaluatorSignals.some(
    (signal) =>
      signal.evaluator === "concentration" &&
      signal.status === "active" &&
      signal.direction === "negative",
  );
  if (tier === "OWNED" && concentrationActive) {
    impact += 10;
    reasons.push("relevance:portfolio-concentration-active");
  }

  return { tier, personalImpact: Math.max(0, Math.min(100, impact)), reasons };
}

/** Area is pure routing derived from relevance tier — it never feeds back into truth or identity. */
export function deriveRadarArea(tier: RadarRelevanceTier): RadarArea {
  if (tier === "OWNED" || tier === "WATCHLIST") return "PORTFOLIO_IMPACT";
  if (tier === "OPPORTUNITY") return "OPPORTUNITY";
  return "WORLD";
}
