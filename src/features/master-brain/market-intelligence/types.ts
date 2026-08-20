import type { ReliabilityBand } from "@/features/master-brain/reliability/types";

/**
 * Master Brain Phase 4 — Market Intelligence Core dimension contracts.
 *
 * Every type here composes into `MarketState` (`global/types.ts`). None of
 * these types may ever carry a personal/user-owned field (§4.2 of the
 * phase spec) — enforced structurally (no such field is declared anywhere
 * below) and at runtime by `global-guard.ts`'s `assertNoPersonalFields()`,
 * which `engine.ts` calls on its own raw input before computing anything.
 *
 * Reuses Phase 0–1's canonical `ReliabilityBand` (`LOW`/`MODERATE`/`HIGH`/
 * `UNRELIABLE`) everywhere a reliability concept is needed, per §4.13 —
 * this module does not define a second reliability taxonomy.
 */

// ---------------------------------------------------------------------------
// §4.3 Trend structure
// ---------------------------------------------------------------------------

export type TrendDirection = "UP" | "DOWN" | "FLAT" | "UNKNOWN";

export type TimeframeTrend = {
  direction: TrendDirection;
  /** Real total return over the window, from real index closes — `null` only when there isn't enough history. */
  returnPercent: number | null;
  windowTradingDays: number;
};

/**
 * Hierarchical, not averaged (§4.3's explicit requirement): a short-term
 * rally inside a deteriorating long-term structure is `SHORT_TERM_COUNTERTREND`,
 * never blended into a false "uptrend" by averaging three directions.
 */
export type TrendAlignment =
  | "FULL_AGREEMENT" // short/medium/long all agree
  | "SHORT_TERM_COUNTERTREND" // long-term trend intact, short-term moving the other way
  | "SHORT_TERM_LEADING" // short/medium turned before long-term confirms — an early move, not yet a confirmed regime change
  | "DIVERGENT" // no consistent hierarchy (e.g. medium contradicts both short and long)
  | "INSUFFICIENT_DATA";

export type TrendMaturity = "EARLY" | "MID" | "LATE" | "UNKNOWN";
export type TrendAcceleration = "ACCELERATING" | "DECELERATING" | "STEADY" | "UNKNOWN";

export type TrendStructure = {
  shortTerm: TimeframeTrend;
  mediumTerm: TimeframeTrend;
  longTerm: TimeframeTrend;
  alignment: TrendAlignment;
  /** 0–100, magnitude of the long-term (structural) trend — never RSI/MACD (§4.3: those may only ever be supporting evidence, not the definition). */
  strength: number;
  maturity: TrendMaturity;
  acceleration: TrendAcceleration;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.4 Breadth
// ---------------------------------------------------------------------------

export type BreadthState =
  "BROAD_PARTICIPATION" | "IMPROVING" | "NARROW_LEADERSHIP" | "DETERIORATING" | "INSUFFICIENT_DATA";

export type MarketBreadth = {
  state: BreadthState;
  /** Count of the 11 sector benchmarks currently outperforming the broad-market benchmark — a real, honest, PARTIAL proxy for breadth (11 sectors, not the full stock universe), never a fabricated advance/decline count. */
  participatingSectors: number;
  totalSectorsCovered: number;
  /** True when the headline index trend and sector participation point in opposite directions (§4.4's explicit "divergence between headline index and underlying participation"). */
  divergesFromIndex: boolean;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.5 Volatility regime
// ---------------------------------------------------------------------------

export type VolatilityBand = "LOW" | "NORMAL" | "HIGH" | "STRESS";
export type VolatilityDirection = "COMPRESSING" | "EXPANDING" | "STABLE" | "UNKNOWN";

export type VolatilityRegimeState = {
  band: VolatilityBand;
  direction: VolatilityDirection;
  shortWindowDailyVolPercent: number | null;
  longWindowDailyVolPercent: number | null;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.6 Risk appetite
// ---------------------------------------------------------------------------

export type RiskAppetiteState = "RISK_ON" | "NEUTRAL" | "RISK_OFF" | "STRESS";

export type RiskAppetite = {
  state: RiskAppetiteState;
  /** Which independent dimensions actually contributed to this call (e.g. `"breadth:narrow"`, `"volatility:stress"`, `"sectorRotation:defensive-leadership"`) — never a single opaque score. */
  contributingFactors: string[];
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.7 Liquidity / participation quality
// ---------------------------------------------------------------------------

/**
 * `INSUFFICIENT_DATA` is the honest V1 default (§4.7's explicit
 * requirement: "missing liquidity evidence must not be silently
 * interpreted as healthy liquidity"). This app has exactly one
 * current-day volume reading per symbol and no historical volume series
 * anywhere (`market-intelligence/builder.ts`'s own `buildVolumeFact` doc
 * comment) — nowhere near enough to honestly classify participation
 * quality. The full state space is declared now so a future phase with a
 * real historical-volume source can populate it without a contract change.
 */
export type LiquidityParticipationState =
  | "HEALTHY_PARTICIPATION"
  | "WEAK_NARROW_PARTICIPATION"
  | "DETERIORATING_LIQUIDITY"
  | "ABNORMAL_PARTICIPATION"
  | "INSUFFICIENT_DATA";

export type LiquidityParticipation = {
  state: LiquidityParticipationState;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.8 Sector / theme rotation
// ---------------------------------------------------------------------------

export type SectorRotationLabel = "LEADING" | "IMPROVING" | "NEUTRAL" | "WEAKENING" | "LAGGING";

export type SectorRotationEntry = {
  sector: string;
  benchmarkSymbol: string;
  label: SectorRotationLabel;
  /** Sector-benchmark-vs-market-benchmark relative return over the rotation window — `null` when history was insufficient for this sector this run. */
  relativeReturnPercent: number | null;
  /** 1 = strongest relative return among covered sectors this run — `null` when `relativeReturnPercent` is `null`. */
  rank: number | null;
  previousLabel: SectorRotationLabel | null;
  rotated: boolean;
};

export type LeadershipConcentration = "BROAD" | "NARROW" | "UNKNOWN";

export type SectorRotation = {
  sectors: SectorRotationEntry[];
  /** BROAD when several sectors share LEADING/IMPROVING; NARROW when leadership concentrates in very few — feeds the anomaly engine's "strong index performance concentrated in very few names" proxy at the sector level. */
  leadershipConcentration: LeadershipConcentration;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.9 / §4.10 Regime + transitions
// ---------------------------------------------------------------------------

export type MarketRegimeLabel =
  | "RISK_ON_BROAD_UPTREND"
  | "RISK_ON_NARROW_UPTREND"
  | "NEUTRAL_CONSOLIDATION"
  | "RISK_OFF_DETERIORATION"
  | "STRESS"
  | "INSUFFICIENT_DATA";

/**
 * Deliberately NOT a single opaque number (§4.9's explicit requirement) —
 * `label` is derived from, but never replaces, the preserved component
 * states on `MarketState` itself. `persistenceTicks`/`labelSince` come
 * from `memory.ts`, computed against the caller-supplied `previous`
 * `MarketState`, never fabricated when no previous state exists.
 */
export type MarketRegime = {
  label: MarketRegimeLabel;
  confidence: ReliabilityBand;
  persistenceTicks: number;
  labelSince: string | null;
  previousLabel: MarketRegimeLabel | null;
  reasons: string[];
};

export type RegimeTransition = {
  occurred: boolean;
  from: MarketRegimeLabel | null;
  to: MarketRegimeLabel | null;
  detectedAt: string | null;
  supportingReasonCodes: string[];
};

// ---------------------------------------------------------------------------
// §4.11 Anomalies
// ---------------------------------------------------------------------------

export type MarketAnomalyType =
  | "PRICE_UP_BREADTH_DOWN"
  | "VOLATILITY_UP_INDEX_FLAT"
  | "NARROW_LEADERSHIP_CONCENTRATION"
  | "CROSS_SECTOR_DISPERSION_COLLAPSE"
  | "REGIME_INCONSISTENT_WITH_STRUCTURE";

export type MarketAnomalySeverity = "LOW" | "MODERATE" | "HIGH";

export type MarketAnomaly = {
  /** Stable per anomaly type (this state is a global singleton, so type IS the identity) — lets the memory layer track first/latest-seen across ticks. */
  id: MarketAnomalyType;
  type: MarketAnomalyType;
  severity: MarketAnomalySeverity;
  evidence: string[];
  reliability: ReliabilityBand;
  firstSeenAt: string;
  latestSeenAt: string;
  persistenceTicks: number;
};

// ---------------------------------------------------------------------------
// §4.12 Counterfactual
// ---------------------------------------------------------------------------

export type MarketStateDimensionKey =
  "trendStructure" | "breadth" | "volatilityRegime" | "riskAppetite" | "sectorRotation";

export type CounterfactualCondition = {
  /** A concrete, observable condition — never a restatement of the supporting evidence in negative wording (§4.12's explicit requirement). */
  description: string;
  dimension: MarketStateDimensionKey;
};

export type CounterfactualStatus = "NONE_OBSERVED" | "PARTIAL_SIGNS" | "ACTIVELY_INVALIDATING";

export type MarketCounterfactual = {
  invalidatingConditions: CounterfactualCondition[];
  status: CounterfactualStatus;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §4.14 Market memory
// ---------------------------------------------------------------------------

/**
 * State memory only (§4.14's explicit boundary) — no learning, no
 * adaptation of thresholds from this history. Populated by comparing the
 * caller-supplied `previous` `MarketState` against this run's freshly
 * computed dimensions; every field is `null`/`0` when `previous` is `null`
 * (first-ever evaluation), never backfilled or guessed.
 */
export type MarketMemory = {
  previousRegimeLabel: MarketRegimeLabel | null;
  regimeDurationTicks: number;
  transitionCount: number;
  previousBreadthState: BreadthState | null;
  previousVolatilityBand: VolatilityBand | null;
  previousRiskAppetiteState: RiskAppetiteState | null;
};
