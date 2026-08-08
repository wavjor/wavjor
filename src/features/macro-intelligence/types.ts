import type { SourceProvenanceStatus } from "@/features/research-engine/types";

/**
 * Phase 5E — the minimum provider-neutral `MacroFact` contract, sibling to
 * `MarketFact` (5B), `CompanyFact` (5C), and `FinancialEvent` (5D): the same
 * provenance-envelope discipline, its own bounded family rather than one
 * giant object. Reuses the Research Engine's `SourceProvenanceStatus`
 * (`LIVE`/`FALLBACK`/...) and the `isSimulated` vocabulary every other fact
 * family already shares — no duplicate identity/provenance scheme.
 *
 * V1 is economy-wide only — nothing here is scoped to a symbol/holding
 * (contrast `MarketFact.assetSymbol`/`CompanyFact.assetSymbol`). Personal
 * relevance is deliberately NOT modeled on this type at all: CPI/rates/
 * unemployment/GDP/yield-spread/trend are the same fact regardless of what
 * any user holds or watches (see `builder.ts`'s own doc comment).
 */

/**
 * Bounded V1 set. `YIELD_CURVE_SPREAD_10Y_2Y` is DERIVED (never fetched
 * directly) from `TREASURY_YIELD_10Y`/`TREASURY_YIELD_2Y`. The four
 * `*_YOY` types are already year-over-year percent changes, not raw index
 * levels — a raw CPI/PCE index point number is not independently useful to
 * a consumer without that transformation, so V1 only ever emits the
 * YoY-derived fact, never the untransformed index level.
 */
export type MacroFactType =
  | "FED_FUNDS_RATE"
  | "CPI_YOY"
  | "CORE_CPI_YOY"
  | "PCE_YOY"
  | "CORE_PCE_YOY"
  | "UNEMPLOYMENT_RATE"
  | "NONFARM_PAYROLLS"
  | "REAL_GDP"
  | "TREASURY_YIELD_2Y"
  | "TREASURY_YIELD_10Y"
  | "YIELD_CURVE_SPREAD_10Y_2Y"
  | "GOLD_PROXY"
  | "OIL_PROXY";

export type MacroUnit = "PERCENT" | "THOUSANDS_OF_JOBS" | "BILLIONS_OF_DOLLARS" | "USD_PER_SHARE";

export type MacroFrequency = "DAILY" | "MONTHLY" | "QUARTERLY";

/** Level trend — for a rate/level series compared release-over-release. */
export type MacroLevelTrend = "RISING" | "FALLING" | "STABLE";

/** Inflation trend — is the YoY inflation RATE itself speeding up or slowing down, compared month-over-month. Deliberately a distinct vocabulary from `MacroLevelTrend`: "inflation is 3.1%, up from 2.9%" is an ACCELERATING trend, not a "RISING" level — the level here already IS a rate of change, so its own trend is a second derivative. */
export type MacroInflationTrend = "ACCELERATING" | "DECELERATING" | "STABLE";

export type MacroTrend = MacroLevelTrend | MacroInflationTrend;

/** A structural regime classification — deliberately separate from `trend`. Only ever populated on `YIELD_CURVE_SPREAD_10Y_2Y` facts. */
export type YieldCurveRegime = "INVERTED" | "FLAT" | "NORMAL";

export type MacroFact = {
  /** Deterministic and stable: same `(factType, period)` always produces the same id — the identity a future Unified Insight phase can dedupe on, same convention `market-intelligence/builder.ts`/`company-intelligence/builder.ts` already established. */
  id: string;
  factType: MacroFactType;
  /** The real FRED series id (e.g. `"FEDFUNDS"`) this fact traces back to, or `"derived:DGS10-DGS2"` for the computed spread, or `"market:GLD"`/`"market:USO"` for the two market-data-sourced proxy facts — always enough to answer "where did this number come from?" without a second lookup. */
  seriesId: string;
  value: number;
  /** The prior release's value, when this run had one available — never fabricated when unavailable. */
  previousValue: number | null;
  /** `value - previousValue`, same unit as `value` — `null` only when `previousValue` is `null`. */
  change: number | null;
  /**
   * `null` for every percentage-point series (rates, YoY inflation rates,
   * the yield-curve spread) — "percent change of a percent" is a known
   * statistical footgun this contract never produces. Populated only for
   * genuinely level-valued series where a percent change is meaningful
   * (`NONFARM_PAYROLLS`, `REAL_GDP`, and the two market-data proxy facts'
   * day change, which mirrors `MarketQuote.changePercent` directly).
   */
  changePercent: number | null;
  /** The real reporting period this value is for, FRED's own `YYYY-MM-DD` date convention (always the 1st of the month/quarter for FRED's macro series) — or the calendar date Wavjor observed a market-data proxy quote. */
  period: string;
  /** ISO-ified `period` — when this figure took/takes effect. Always derived from `period`, never a separately-guessed date. */
  effectiveAt: string;
  /** The batch's one shared clock (`IntelligenceFacts.generatedAt`) — when Wavjor computed this fact, not when it became true. */
  observedAt: string;
  unit: MacroUnit;
  frequency: MacroFrequency;
  /**
   * Set only where a real prior data point makes classification honest —
   * `null` for any fact type this contract doesn't define a trend rule for
   * at all (payrolls/GDP/treasury-yield levels/the two proxy facts), and
   * also `null` when a trend-eligible fact simply doesn't have enough real
   * history yet. See `metrics.ts` for the exact, tested thresholds.
   */
  trend: MacroTrend | null;
  /** Only ever non-null on the `YIELD_CURVE_SPREAD_10Y_2Y` fact — level/change/trend/regime are deliberately never collapsed into one field. */
  regime: YieldCurveRegime | null;
  /** Human-readable publisher family — `"FRED (Federal Reserve Bank of St. Louis)"` for every FRED-sourced fact, `"Wavjor Market Data (ETF proxy)"` for the two market-data-sourced facts. */
  sourceFamily: string;
  /** Reuses the Research Engine's provenance vocabulary. Every FRED-sourced fact is `LIVE` (FRED has no simulated-fallback path — either a real observation existed and this fact was built from it, or no fact exists at all). The two market-data proxy facts mirror `MarketQuote.isSimulated` exactly (`LIVE` or `FALLBACK`). */
  provenance: SourceProvenanceStatus;
  /** Reuses `MarketFact.isSimulated`'s exact vocabulary — `true` only for a proxy fact built from a simulated `MarketQuote`; always `false` for a FRED-sourced fact. No production mock macro data is ever emitted as if it were `false`. */
  isSimulated: boolean;
};
