import type { MarketTrendRegime, MarketVolatilityRegime } from "@/types/database.types";
import type { AssetChartPoint } from "@/lib/market-data";

export type { MarketTrendRegime, MarketVolatilityRegime, AssetChartPoint };

export type MarketRegimeClassification = {
  trend: MarketTrendRegime;
  volatility: MarketVolatilityRegime;
  /** The real index symbol + window this classification is grounded in — never presented without this provenance. */
  indexSymbol: string;
  windowTradingDays: number;
  /** `null` when fewer than 2 closes were available in the window — an honest "can't classify" case, never guessed. */
  totalReturnPercent: number | null;
  dailyVolatilityPercent: number | null;
};

/**
 * Market Regime Lab V1 (Pre-Phase-31 completion pass) — a REAL classification
 * computed from actual historical index closes, never a retroactively-
 * invented label. `RETROACTIVE_RESEARCH_ONLY` marks a classification
 * computed AFTER the fact for a past evaluation's `anchorAt` (using only
 * closes up to and including that date — genuinely point-in-time correct,
 * just not pre-persisted at the time) — kept structurally distinct from a
 * live, admin-triggered `market_regime_snapshots` row so the two are never
 * mixed up or presented as the same kind of fact.
 */
export type MarketRegimeSnapshot = {
  id: string;
  computedAt: string;
  indexSymbol: string;
  windowTradingDays: number;
  trend: MarketTrendRegime;
  volatility: MarketVolatilityRegime;
};
