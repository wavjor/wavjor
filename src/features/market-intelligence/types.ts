/**
 * Phase 5B — the minimum provider-neutral `MarketFact` contract. Every
 * field here is deterministic, computed from data this app already fetches
 * (`lib/market-data.ts`'s `MarketQuote`/`AssetChartPoint`) — never a raw FMP
 * payload, and never a value an AI model produced. AI may explain a
 * `MarketFact`; it may never compute one.
 *
 * Deliberately small: not every field applies to every `factType` (e.g.
 * `window`/`benchmarkSymbol` are meaningless for a point-in-time `PRICE`
 * fact), so most are optional (`| null`) rather than forcing a single rigid
 * shape onto every kind of fact — same "don't force the same fields on
 * every contract" discipline the Phase 5A architecture audit called for.
 */

/**
 * V1 emits MOMENTUM, POSITION_52W, BENCHMARK_RELATIVE_RETURN, CORRELATION,
 * VOLATILITY, and VOLATILITY_PERCENTILE; Market Intelligence V2 Phase 2
 * additionally emits VOLUME (see `builder.ts`). PRICE/DAILY_RETURN/
 * PERIOD_RETURN are part of the contract for forward compatibility (a
 * future consumer may want them normalized this way) but are intentionally
 * NOT populated — that data is already available directly off `MarketQuote`,
 * so re-wrapping it here today would be pure duplication with no new
 * consumer.
 */
export type MarketFactType =
  | "PRICE"
  | "DAILY_RETURN"
  | "PERIOD_RETURN"
  | "MOMENTUM"
  | "VOLATILITY"
  | "VOLATILITY_PERCENTILE"
  | "POSITION_52W"
  | "BENCHMARK_RELATIVE_RETURN"
  | "CORRELATION"
  | "VOLUME";

/** Bounded trading-day windows V1 supports for window-scoped fact types (MOMENTUM, BENCHMARK_RELATIVE_RETURN). `null` on a fact means "not window-scoped" (e.g. POSITION_52W, CORRELATION, VOLUME use their own fixed methodology instead — VOLUME is a single current-day reading, not a windowed return). */
export type MarketFactWindow = "5D" | "20D" | "60D" | "120D";

export const MOMENTUM_WINDOWS: { window: MarketFactWindow; tradingDays: number }[] = [
  { window: "5D", tradingDays: 5 },
  { window: "20D", tradingDays: 20 },
  { window: "60D", tradingDays: 60 },
  { window: "120D", tradingDays: 120 },
];

/**
 * Market Intelligence V2 Phase 2 — the honest horizon label for each
 * `MOMENTUM`/`BENCHMARK_RELATIVE_RETURN` window, chosen from what this app's
 * data actually supports (daily EOD closes only — no intraday bars, see
 * `lib/market-data.ts`'s `getHistoricalPrices()` doc comment), never an
 * arbitrary label. There is deliberately NO `SHORT_TERM`/`INTRADAY` entry:
 * this app has no sub-daily price data to honestly support one, and a
 * consumer needing that horizon must fail closed rather than have `5D`
 * silently relabeled as "short term."
 */
export type MomentumHorizonLabel = "SWING" | "MEDIUM_TERM" | "LONG_TERM";

export const MOMENTUM_HORIZON_LABEL: Record<MarketFactWindow, MomentumHorizonLabel> = {
  "5D": "SWING",
  "20D": "SWING",
  "60D": "MEDIUM_TERM",
  "120D": "LONG_TERM",
};

export type MarketFact = {
  id: string;
  assetSymbol: string;
  factType: MarketFactType;
  value: number;
  /** Set only where a meaningful prior value exists (currently unused by any V1-emitted fact type — reserved for a future REINFORCE-style update, mirroring Memory's own `previousValue`-shaped fields). */
  previousValue: number | null;
  window: MarketFactWindow | null;
  /** Set only for BENCHMARK_RELATIVE_RETURN and the benchmark-anchored CORRELATION facts this phase emits — the symbol the value was computed against (e.g. "SPX"). */
  benchmarkSymbol: string | null;
  observedAt: string;
  /**
   * Provenance — reuses `MarketQuote.isSimulated`'s exact vocabulary (this
   * feature is directly downstream of `MarketQuote`/`AssetChartPoint`,
   * which already established this boolean rather than a richer enum).
   * Every fact this phase computes purely from historical closes is always
   * `false`: `lib/market-data.ts`'s historical-price path has no simulated
   * fallback at all (empty array on failure, never fabricated data) — a
   * fact simply doesn't exist when the underlying history doesn't.
   */
  isSimulated: boolean;
};
