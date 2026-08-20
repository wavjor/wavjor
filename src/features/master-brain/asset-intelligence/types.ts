import type { ReliabilityBand } from "@/features/master-brain/reliability/types";
import type { AssetCategory } from "@/lib/mock-assets-data";
import type {
  TrendAcceleration,
  TrendAlignment,
  TrendDirection,
  TrendMaturity,
} from "@/features/master-brain/market-intelligence/types";
import type { SectorRotationLabel } from "@/features/master-brain/market-intelligence/types";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";

/**
 * Master Brain Phase 5 — Asset Intelligence Core dimension contracts.
 *
 * None of these types may ever carry a personal/user-owned field (§5.2),
 * structurally enforced (no such field declared) and at runtime by
 * `global-guard.ts`'s `assertNoPersonalFields()`, called by `engine.ts` on
 * both its own input and output.
 *
 * Reuses Phase 0-1's canonical `ReliabilityBand` throughout (§5.13 of the
 * spec's own instruction not to invent a second taxonomy), and reuses
 * `TrendDirection`/`TrendAlignment`/`TrendMaturity`/`TrendAcceleration`/
 * `SectorRotationLabel` from Phase 4's `market-intelligence/types.ts`
 * VERBATIM — the concepts are identical at the type level (a trend is a
 * trend whether it's the index or one asset), so this module imports them
 * rather than declaring parallel near-duplicates.
 */

// ---------------------------------------------------------------------------
// §5.3 Asset identity
// ---------------------------------------------------------------------------

/** `assetClass` reuses `lib/market-data.ts`'s existing `AssetCategory` verbatim — the strongest asset-class identity concept this codebase has; not a new resolver. */
export type AssetIdentity = {
  symbol: string;
  assetClass: AssetCategory;
  /** The broad-market index this asset's context is measured against (e.g. `"SPX"`) — always present, never a per-asset invented benchmark. */
  marketContextIndexSymbol: string;
};

// ---------------------------------------------------------------------------
// §5.4 Trend DNA
// ---------------------------------------------------------------------------

export type AssetTimeframeTrend = {
  direction: TrendDirection;
  returnPercent: number | null;
  windowTradingDays: number;
};

export type TrendDNA = {
  shortTerm: AssetTimeframeTrend;
  mediumTerm: AssetTimeframeTrend;
  longTerm: AssetTimeframeTrend;
  alignment: TrendAlignment;
  strength: number;
  maturity: TrendMaturity;
  acceleration: TrendAcceleration;
  /** How many consecutive evaluations the CURRENT `alignment` has held — memory-derived, `1` on first evaluation. */
  persistenceTicks: number;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.5 Structural price behavior
// ---------------------------------------------------------------------------

export type SwingStructure =
  "HIGHER_HIGH_HIGHER_LOW" | "LOWER_HIGH_LOWER_LOW" | "MIXED" | "INSUFFICIENT_DATA";
export type RangeBehavior =
  "TRENDING" | "RANGING" | "COMPRESSING" | "EXPANDING" | "INSUFFICIENT_DATA";
export type StructuralEvent =
  "BREAKOUT_ATTEMPT" | "BREAKOUT_CONFIRMED" | "BREAKDOWN" | "RECOVERY" | "NONE";

export type PriceStructure = {
  swingStructure: SwingStructure;
  rangeBehavior: RangeBehavior;
  structuralEvent: StructuralEvent;
  /** Percent distance from the most recent real swing reference (high or low, whichever this asset extended from) — a real, computed number, never an invented exact support/resistance price. `null` when insufficient swing data. */
  extensionFromReferencePercent: number | null;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.6 Momentum quality
// ---------------------------------------------------------------------------

export type MomentumQualityState =
  | "HEALTHY"
  | "IMPROVING"
  | "DETERIORATING"
  | "EXHAUSTED"
  | "CONFLICTED"
  | "NEUTRAL"
  | "INSUFFICIENT_DATA";

export type MomentumQuality = {
  state: MomentumQualityState;
  direction: TrendDirection;
  /** How many consecutive evaluations the current momentum `direction` has held. */
  persistenceTicks: number;
  acceleration: TrendAcceleration;
  /** A real, bounded RSI(14) reading — auxiliary/supporting only, never the definition of momentum (§5.6's explicit requirement). `null` when insufficient closes. */
  rsi14: number | null;
  /** `true` only when RSI is at a real extreme (>=70 or <=30) — a genuine, bounded exhaustion signal, not fabricated. */
  exhaustionSignal: boolean;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.7 Volume intelligence
// ---------------------------------------------------------------------------

/**
 * Always `INSUFFICIENT_DATA` in V1 — this app has no historical volume
 * series for any symbol (confirmed: `CompanyFundamentals.volume` is a
 * single, several-hours-old snapshot, and `lib/market-data.ts`'s own
 * historical-price fetch returns `{date, price}` only — no volume column
 * anywhere, the exact same constraint already documented for MarketState's
 * `liquidityParticipation`). The full state space is declared for a future
 * phase with a real historical-volume source.
 */
export type VolumeIntelligenceState =
  | "CONFIRMING_VOLUME"
  | "WEAK_PARTICIPATION"
  | "ACCUMULATION_LIKE"
  | "DISTRIBUTION_LIKE"
  | "ABNORMAL_SPIKE"
  | "INSUFFICIENT_DATA";

export type VolumeIntelligence = {
  state: VolumeIntelligenceState;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.8 Volatility profile
// ---------------------------------------------------------------------------

export type AssetVolatilityBand = "LOW" | "NORMAL" | "HIGH" | "STRESS";
export type AssetVolatilityDirection = "COMPRESSING" | "EXPANDING" | "STABLE" | "UNKNOWN";

export type VolatilityProfile = {
  band: AssetVolatilityBand;
  direction: AssetVolatilityDirection;
  shortWindowDailyVolPercent: number | null;
  longWindowDailyVolPercent: number | null;
  /** This asset's current annualized volatility's percentile within its OWN trailing history — real, computed, `null` when insufficient history (`computeVolatilityStats`'s own `minObservations` bar). Distinct from `band`, which is an absolute-level read; this is relative-to-self. */
  historicalPercentile: number | null;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.9 Relative strength
// ---------------------------------------------------------------------------

export type RelativeStrengthState =
  "LEADING" | "IMPROVING" | "NEUTRAL" | "WEAKENING" | "LAGGING" | "INSUFFICIENT_DATA";

export type RelativeStrengthReading = {
  state: RelativeStrengthState;
  relativeReturnPercent: number | null;
  previousState: RelativeStrengthState | null;
  persistenceTicks: number;
};

export type RelativeStrength = {
  vsMarket: RelativeStrengthReading;
  /** `null` when this asset's sector isn't known or has no catalog benchmark — never a fabricated comparison. */
  vsSector: RelativeStrengthReading | null;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.10 Sector / theme alignment
// ---------------------------------------------------------------------------

export type SectorEnvironmentFit =
  | "STRONG_ASSET_STRONG_SECTOR"
  | "STRONG_ASSET_WEAK_SECTOR"
  | "WEAK_ASSET_STRONG_SECTOR"
  | "WEAK_ASSET_WEAK_SECTOR"
  | "NEUTRAL"
  | "UNKNOWN";

export type SectorThemeAlignment = {
  sector: string | null;
  sectorRotationLabel: SectorRotationLabel | null;
  fit: SectorEnvironmentFit;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.11 Fundamental thesis
// ---------------------------------------------------------------------------

export type FundamentalDirection = "IMPROVING" | "STABLE" | "DETERIORATING" | "INSUFFICIENT_DATA";
export type FundamentalHealth = "STRONG" | "MODERATE" | "WEAK" | "INSUFFICIENT_DATA";
export type FundamentalRelationToSetup =
  "SUPPORTIVE" | "NEUTRAL" | "CONTRADICTORY" | "INSUFFICIENT_DATA";

export type FundamentalThesis = {
  direction: FundamentalDirection;
  health: FundamentalHealth;
  /** How this run's fundamentals relate to the CONCURRENT technical setup (trend/structure) — computed separately from, never blended into, `health`/`direction` themselves (§5.11's "keep factual observations separate from interpretation"). */
  relationToSetup: FundamentalRelationToSetup;
  /** Raw, real observed values this run actually had — never fabricated, `null` per-field when genuinely unavailable. */
  observations: {
    profitMargin: number | null;
    revenueGrowth: number | null;
    roe: number | null;
    debtToEquity: number | null;
  };
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.12 Catalyst engine
// ---------------------------------------------------------------------------

export type AssetCatalystDirection = "POSITIVE" | "NEGATIVE" | "MIXED" | "UNKNOWN";

export type AssetCatalyst = {
  /** Verbatim from the underlying `FinancialEvent.id` — traceable, never re-derived. */
  id: string;
  eventType: string;
  direction: AssetCatalystDirection;
  materiality: "HIGH" | "MODERATE" | "LOW";
  novelty: "NEW" | "UPDATE" | "UNKNOWN";
  /** `true` only for `LIVE`/`CACHED_LIVE` provenance events — mirrors `isEvidentiaryProvenance()`'s own gate, never promotes a simulated event into evidentiary status. */
  isEvidentiary: boolean;
  provenance: SourceProvenanceStatus;
  publishedAt: string | null;
  /** How many source articles this event deduplicated to — article COUNT is never treated as independent confirmation (§5.12's explicit requirement); this is informational only. */
  sourceCount: number;
};

export type CatalystState = {
  catalysts: AssetCatalyst[];
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.13 Setup archetype
// ---------------------------------------------------------------------------

export type SetupArchetypeLabel =
  | "ACCUMULATION"
  | "TREND_CONTINUATION"
  | "PULLBACK"
  | "BREAKOUT_ATTEMPT"
  | "BREAKOUT_CONFIRMED"
  | "DISTRIBUTION"
  | "EXHAUSTION"
  | "BREAKDOWN"
  | "RECOVERY"
  | "UNCLEAR";

export type SetupArchetype = {
  label: SetupArchetypeLabel;
  confidence: ReliabilityBand;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.15 Conflicts
// ---------------------------------------------------------------------------

export type AssetConflictType =
  | "STRUCTURE_VS_FUNDAMENTALS"
  | "ASSET_VS_SECTOR"
  | "MOMENTUM_VS_TREND"
  | "ARCHETYPE_VS_RELIABILITY";

export type AssetConflictSeverity = "LOW" | "MODERATE" | "HIGH";

export type AssetConflict = {
  id: AssetConflictType;
  type: AssetConflictType;
  severity: AssetConflictSeverity;
  evidence: string[];
  firstSeenAt: string;
  latestSeenAt: string;
  persistenceTicks: number;
};

// ---------------------------------------------------------------------------
// §5.14 Counterfactual
// ---------------------------------------------------------------------------

export type AssetStateDimensionKey =
  | "trendDNA"
  | "priceStructure"
  | "relativeStrength"
  | "sectorThemeAlignment"
  | "fundamentalThesis"
  | "catalysts";

export type AssetCounterfactualCondition = {
  description: string;
  dimension: AssetStateDimensionKey;
};

export type AssetCounterfactualStatus = "NONE_OBSERVED" | "PARTIAL_SIGNS" | "ACTIVELY_INVALIDATING";

export type AssetCounterfactual = {
  invalidatingConditions: AssetCounterfactualCondition[];
  status: AssetCounterfactualStatus;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// §5.16 Memory
// ---------------------------------------------------------------------------

export type AssetMemory = {
  previousArchetype: SetupArchetypeLabel | null;
  archetypeDurationTicks: number;
  archetypeTransitionCount: number;
  previousTrendAlignment: TrendAlignment | null;
  previousRelativeStrengthState: RelativeStrengthState | null;
  previousFundamentalHealth: FundamentalHealth | null;
  previousConflictTypes: AssetConflictType[];
};
