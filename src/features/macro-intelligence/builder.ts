import {
  FRED_LEVEL_SERIES,
  FRED_SOURCE_FAMILY,
  FRED_YOY_INFLATION_SERIES,
  MARKET_PROXY_SERIES,
  MARKET_PROXY_SOURCE_FAMILY,
  type FredLevelSeriesDefinition,
  type FredYoySeriesDefinition,
  type MarketProxySeriesDefinition,
} from "@/features/macro-intelligence/catalog";
import type { FredObservation } from "@/features/macro-intelligence/fred-adapter";
import {
  classifyInflationTrend,
  classifyRateTrend,
  classifyYieldCurveRegime,
  computeYoyChange,
  latestAndPrevious,
  round2,
} from "@/features/macro-intelligence/metrics";
import type { MacroFact, MacroFactType } from "@/features/macro-intelligence/types";
import type { MarketQuote } from "@/lib/market-data";

/**
 * Phase 5E Macro Fact Builder — the ONE place `MacroFact`s are computed.
 * Pure and deterministic over already-fetched data (never calls FRED or
 * `lib/market-data.ts` itself — `fact-builder.ts` fetches once, this module
 * only normalizes/derives), mirroring `market-intelligence/builder.ts` /
 * `company-intelligence/builder.ts`'s exact "fetch once → build once → all
 * evaluators share" contract.
 *
 * NO PERSONALIZATION: this function takes no portfolio/watchlist input at
 * all — there is structurally no field it could read to change a value.
 * CPI, rates, unemployment, GDP, and the yield curve are the same facts for
 * every user; personal relevance is a downstream concern (`CLAUDE.md`'s
 * "personalization changes relevance, never truth", restated in this
 * phase's own spec).
 *
 * NO MARKET PREDICTIONS: nothing here ever states or implies that stocks,
 * crypto, or rates will move in any direction, or that a recession is
 * certain — every field is a fact about a real published number or a
 * conservative, threshold-based classification of one.
 */

const RATE_TREND_FACT_TYPES: ReadonlySet<MacroFactType> = new Set([
  "FED_FUNDS_RATE",
  "UNEMPLOYMENT_RATE",
]);

/** Level-valued series (not already a percentage/rate) where a percent change is a meaningful, non-misleading statistic. */
const PERCENT_CHANGE_ELIGIBLE_FACT_TYPES: ReadonlySet<MacroFactType> = new Set([
  "NONFARM_PAYROLLS",
  "REAL_GDP",
]);

function isoFromFredDate(date: string): string {
  return `${date}T00:00:00.000Z`;
}

function buildFactId(factType: MacroFactType, period: string): string {
  return ["macro", factType.toLowerCase(), period].join(":");
}

function buildLevelFact(
  definition: FredLevelSeriesDefinition,
  observations: FredObservation[],
  observedAt: string,
): MacroFact | null {
  const pair = latestAndPrevious(observations);
  if (!pair) return null;
  const { latest, previous } = pair;

  const rawChange = previous ? latest.value - previous.value : null;
  const change = rawChange !== null ? round2(rawChange) : null;
  const changePercent =
    rawChange !== null &&
    previous &&
    previous.value !== 0 &&
    PERCENT_CHANGE_ELIGIBLE_FACT_TYPES.has(definition.factType)
      ? round2((rawChange / previous.value) * 100)
      : null;
  const trend =
    change !== null && RATE_TREND_FACT_TYPES.has(definition.factType)
      ? classifyRateTrend(change)
      : null;

  return {
    id: buildFactId(definition.factType, latest.date),
    factType: definition.factType,
    seriesId: definition.seriesId,
    value: round2(latest.value),
    previousValue: previous ? round2(previous.value) : null,
    change,
    changePercent,
    period: latest.date,
    effectiveAt: isoFromFredDate(latest.date),
    observedAt,
    unit: definition.unit,
    frequency: definition.frequency,
    trend,
    regime: null,
    sourceFamily: FRED_SOURCE_FAMILY,
    provenance: "LIVE",
    isSimulated: false,
  };
}

function buildInflationFact(
  definition: FredYoySeriesDefinition,
  observations: FredObservation[],
  observedAt: string,
): MacroFact | null {
  if (observations.length === 0) return null;
  const latestDate = observations[observations.length - 1].date;
  const latestYoy = computeYoyChange(observations, latestDate);
  if (latestYoy === null) return null;

  const previousDate = observations.length >= 2 ? observations[observations.length - 2].date : null;
  const previousYoy = previousDate ? computeYoyChange(observations, previousDate) : null;
  const trend = previousYoy !== null ? classifyInflationTrend(latestYoy, previousYoy) : null;

  return {
    id: buildFactId(definition.factType, latestDate),
    factType: definition.factType,
    seriesId: definition.seriesId,
    value: round2(latestYoy),
    previousValue: previousYoy !== null ? round2(previousYoy) : null,
    change: previousYoy !== null ? round2(latestYoy - previousYoy) : null,
    changePercent: null,
    period: latestDate,
    effectiveAt: isoFromFredDate(latestDate),
    observedAt,
    unit: "PERCENT",
    frequency: definition.frequency,
    trend,
    regime: null,
    sourceFamily: FRED_SOURCE_FAMILY,
    provenance: "LIVE",
    isSimulated: false,
  };
}

/**
 * `previousValue`/`change` are deliberately `null`: `MarketQuote` (this
 * app's existing quote contract) carries only a day's `changePercent`, not
 * a raw prior-period level — this builder never algebraically re-derives
 * one, it only reshapes fields that are genuinely already there.
 */
function buildProxyFact(
  definition: MarketProxySeriesDefinition,
  quote: MarketQuote,
  observedAt: string,
): MacroFact {
  const period = observedAt.slice(0, 10);
  return {
    id: buildFactId(definition.factType, period),
    factType: definition.factType,
    seriesId: `market:${definition.symbol}`,
    value: round2(quote.price),
    previousValue: null,
    change: null,
    changePercent: round2(quote.changePercent),
    period,
    effectiveAt: observedAt,
    observedAt,
    unit: "USD_PER_SHARE",
    frequency: "DAILY",
    trend: null,
    regime: null,
    sourceFamily: MARKET_PROXY_SOURCE_FAMILY,
    provenance: quote.isSimulated === false ? "LIVE" : "FALLBACK",
    isSimulated: quote.isSimulated !== false,
  };
}

/** `null` unless both treasury-yield facts were built this run — never a spread computed against a missing leg. */
function buildYieldCurveSpreadFact(facts: MacroFact[], observedAt: string): MacroFact | null {
  const twoYear = facts.find((fact) => fact.factType === "TREASURY_YIELD_2Y");
  const tenYear = facts.find((fact) => fact.factType === "TREASURY_YIELD_10Y");
  if (!twoYear || !tenYear) return null;

  const spread = round2(tenYear.value - twoYear.value);
  const previousSpread =
    twoYear.previousValue !== null && tenYear.previousValue !== null
      ? round2(tenYear.previousValue - twoYear.previousValue)
      : null;

  return {
    id: buildFactId("YIELD_CURVE_SPREAD_10Y_2Y", tenYear.period),
    factType: "YIELD_CURVE_SPREAD_10Y_2Y",
    seriesId: "derived:DGS10-DGS2",
    value: spread,
    previousValue: previousSpread,
    change: previousSpread !== null ? round2(spread - previousSpread) : null,
    changePercent: null,
    period: tenYear.period,
    effectiveAt: tenYear.effectiveAt,
    observedAt,
    unit: "PERCENT",
    frequency: "DAILY",
    trend: null,
    regime: classifyYieldCurveRegime(spread),
    sourceFamily: FRED_SOURCE_FAMILY,
    provenance: "LIVE",
    isSimulated: false,
  };
}

export type BuildMacroFactsInput = {
  /** Keyed by FRED series id — `null`/absent means "no real data this run" (unconfigured, fetch failure, or a genuinely empty response), never a fabricated observation. */
  fredObservationsBySeriesId: Map<string, FredObservation[] | null>;
  /** Keyed by market-data symbol (`"GLD"`, `"USO"`) — `null`/absent degrades that one proxy fact honestly to "not built this run". */
  marketProxyQuotesBySymbol: Map<string, MarketQuote | null>;
  /** The batch's one shared clock (`IntelligenceFacts.generatedAt`). */
  observedAt: string;
};

export function buildMacroFacts(input: BuildMacroFactsInput): MacroFact[] {
  const facts: MacroFact[] = [];

  for (const definition of FRED_LEVEL_SERIES) {
    const observations = input.fredObservationsBySeriesId.get(definition.seriesId);
    if (!observations) continue;
    const fact = buildLevelFact(definition, observations, input.observedAt);
    if (fact) facts.push(fact);
  }

  for (const definition of FRED_YOY_INFLATION_SERIES) {
    const observations = input.fredObservationsBySeriesId.get(definition.seriesId);
    if (!observations) continue;
    const fact = buildInflationFact(definition, observations, input.observedAt);
    if (fact) facts.push(fact);
  }

  for (const definition of MARKET_PROXY_SERIES) {
    const quote = input.marketProxyQuotesBySymbol.get(definition.symbol);
    if (!quote) continue;
    facts.push(buildProxyFact(definition, quote, input.observedAt));
  }

  const spread = buildYieldCurveSpreadFact(facts, input.observedAt);
  if (spread) facts.push(spread);

  return facts;
}
