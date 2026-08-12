import "server-only";
import {
  computePortfolioMetrics,
  computeStressScenarios,
  convertHoldingValueToUsd,
  type PortfolioMetrics,
  type StressScenario,
} from "@/lib/portfolio-metrics";
import {
  getCachedCompanyFundamentals,
  getHistoricalPricesForIndex,
  getHistoricalPricesForSymbol,
  getMarketIndices,
  getQuotes,
  isKnownEtfSymbol,
  isUsMarketSessionOpen,
  resolveCategory,
  type AssetChartPoint,
  type CompanyFundamentals,
  type MarketQuote,
} from "@/lib/market-data";
import { buildEnvironmentSignals, type EnvironmentSignal } from "@/lib/environment-signals";
import {
  getPortfolioIntelligence,
  getWatchlistIntelligence,
} from "@/features/personal-intelligence/service";
import { buildMarketFacts } from "@/features/market-intelligence/builder";
import type { MarketFact } from "@/features/market-intelligence/types";
import { buildCompanyFacts } from "@/features/company-intelligence/builder";
import type { CompanyFact } from "@/features/company-intelligence/types";
import { buildFinancialEvents, type KnownAsset } from "@/features/event-intelligence/builder";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import { searchNews, type NewsItem } from "@/lib/news-data";
import { MARKET_PROXY_SERIES } from "@/features/macro-intelligence/catalog";
import { fetchAllFredSeries } from "@/features/macro-intelligence/fred-adapter";
import { buildMacroFacts } from "@/features/macro-intelligence/builder";
import type { MacroFact } from "@/features/macro-intelligence/types";
import {
  ALL_SECTOR_BENCHMARK_SYMBOLS,
  resolveSectorBenchmark,
} from "@/features/sector-intelligence/catalog";
import {
  buildSectorFacts,
  selectSectorsForBenchmarking,
  type SectorBenchmarkHistoryInput,
  type SectorHoldingInput,
} from "@/features/sector-intelligence/builder";
import type { SectorFact } from "@/features/sector-intelligence/types";
import { buildRelationshipGraph } from "@/features/relationship-graph/builder";
import type { RelationshipGraph } from "@/features/relationship-graph/types";
import type { PortfolioAssetType, PortfolioHolding } from "@/lib/mock-portfolio-data";
import type {
  PersonalSummaryInput,
  PortfolioIntelligence,
  TrustedUserAccess,
  WatchlistIntelligence,
} from "@/features/personal-intelligence/types";

/**
 * The Fact Builder (section 5). Builds `IntelligenceFacts` **once** per
 * request, reusing every existing production calculation named in section 3
 * — `computePortfolioMetrics`, `computeStressScenarios`,
 * `convertHoldingValueToUsd`, `getPortfolioIntelligence`,
 * `getWatchlistIntelligence`, `getMarketIndices`, `isUsMarketSessionOpen`,
 * plus `buildEnvironmentSignals` (added last session, already shared between
 * the Dashboard's "What Changed" strip and its Intelligence surface) — none
 * of it is recomputed. All 12 evaluators in `evaluators/` consume this same
 * object; nothing downstream re-fetches FMP/Supabase (section 32).
 */

/** Minimal, real fields an `alert_rules` row needs for novelty/eligibility — caller-supplied (not fetched here) so this module stays a pure function of its input, testable with plain fixtures, and never touches Supabase directly (only `service.ts`, which already resolves a session, fetches these rows). */
export type AlertRuleFact = {
  id: string;
  category: "price" | "portfolio-risk";
  targetLabel: string;
  symbol: string | null;
  enabled: boolean;
  triggeredToday: boolean;
  conditionMet: boolean;
};

export type IntelligenceFactsInput = PersonalSummaryInput & {
  activeAlertRules?: AlertRuleFact[];
  /**
   * Background User Pipeline Wiring — minimal sessionless adapter. The one
   * session-bound call in this builder is `getWatchlistIntelligence()`
   * (its `recent changes` read resolves the current session); a background
   * worker has no cookies/session, so a trusted caller passes the explicit
   * `{ userId, client }` pair through here instead. Absent (every web
   * caller) → behavior is byte-for-byte unchanged. This alters WHO the
   * watchlist rows are read as — never any computed fact.
   */
  trustedAccess?: TrustedUserAccess;
};

/**
 * A single holding enriched beyond what `PortfolioMover` carries (that type
 * is capped to the top 3 contributors/detractors — see `MAX_MOVERS` in
 * `personal-intelligence/service.ts`). `weightPercent` here covers *every*
 * holding, computed via the exported `convertHoldingValueToUsd()` against
 * `metrics.totalBalance` — the same numerator/denominator `buildMover()`
 * uses internally, just not capped to a top-N subset. `historicalPrices` is
 * real daily closes from `getHistoricalPricesForSymbol()` (empty array, not
 * fabricated, when FMP has no data for that symbol on this plan).
 */
export type HoldingFact = {
  symbol: string;
  name: string;
  currency: "USD" | "TRY";
  weightPercent: number;
  currentPrice: number;
  /** All-time (since purchase) — this app has no real intraday/daily-change data for a holding (see the prior DATA AUDIT, section D). Never relabel this "today's change". */
  totalReturnPercent: number;
  totalReturn: number;
  historicalPrices: AssetChartPoint[];
};

export type IntelligenceFacts = {
  hasPortfolio: boolean;
  hasWatchlist: boolean;
  metrics: PortfolioMetrics;
  portfolioIntelligence: PortfolioIntelligence;
  holdings: HoldingFact[];
  watchlistIntelligence: WatchlistIntelligence;
  watchlistSymbols: string[];
  stressScenarios: StressScenario[];
  marketIndices: MarketQuote[];
  environmentSignals: EnvironmentSignal[];
  marketSessionOpen: boolean;
  activeAlertRules: AlertRuleFact[];
  /**
   * Phase 5B — deterministic momentum/52-week-position/volatility/
   * benchmark-relative-return/correlation facts, one flat list shared by
   * every evaluator (`features/market-intelligence/builder.ts`'s
   * `buildMarketFacts()`), computed once here from the SAME
   * `historicalPrices`/`marketIndices` this function already fetches for
   * `holdings`/`environmentSignals` above — never a second per-evaluator
   * fetch. Empty for a symbol/window/metric this run couldn't honestly
   * support (insufficient history, no benchmark data) — never a fabricated
   * fact.
   */
  marketFacts: MarketFact[];
  /**
   * Phase 5C — real sector/industry/market-cap/income/margin/cash-flow/
   * valuation/growth facts (`features/company-intelligence/builder.ts`'s
   * `buildCompanyFacts()`), for only a small, weight-prioritized subset of
   * `holdings` (see `MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT` below) — company
   * fundamentals cost several FMP requests per symbol, unlike a single
   * quote/history call, so this is deliberately NOT fetched for every
   * holding the way `historicalPrices`/`marketFacts` are. Empty for any
   * holding this run didn't select, couldn't honestly support (crypto/ETF/
   * commodity, or a real fetch failure), or simply didn't enrich this
   * request — never a fabricated fact.
   */
  companyFacts: CompanyFact[];
  /**
   * Phase 5D — deterministic `FinancialEvent`s built ONCE per request from
   * one bounded news fetch (`features/event-intelligence/builder.ts`'s
   * `buildFinancialEvents()`): normalize → resolve entities → classify →
   * cluster → materiality, no AI anywhere. Evaluators/Brain consume this
   * list; none may fetch or classify news independently. Every event
   * carries explicit `isSimulated`/`provenance`, dynamically derived per
   * call from the real `NewsItem.isMock` flag `event-intelligence/
   * normalizer.ts`'s `isSimulatedNewsItem()` reads — not a hardcoded MOCK
   * label. STALE COMMENT CORRECTED (Market Intelligence V2 Phase 1
   * verification, 2026-08-12): this doc comment previously claimed FMP news
   * was blocked and every event here was therefore always MOCK-flagged —
   * live production data (`signal_states`/`radar_situations` payloads,
   * queried directly) showed the large majority of event evidence with
   * `provenance: "LIVE"`, `isSimulated: false`, confirming the FMP Starter
   * upgrade's live news is actually reaching this pipeline. Whether a given
   * event is LIVE or MOCK still genuinely depends on runtime provider
   * behavior (key configured, endpoint reachable, not rate-limited) — this
   * field is not a guarantee, just an honest, per-call reflection of
   * whatever `searchNews()` actually returned. Empty when the user has no
   * symbols or the news layer returned nothing.
   */
  financialEvents: FinancialEvent[];
  /**
   * Phase 5E — deterministic economy-wide `MacroFact`s built ONCE per
   * request (`features/macro-intelligence/builder.ts`'s `buildMacroFacts()`)
   * from one bounded, parallel FRED fetch (10 series, `fred-adapter.ts`'s
   * `fetchAllFredSeries()`) plus the existing market-data quote path for the
   * two ETF proxy facts (`GLD`/`USO`) — no evaluator fetches or classifies
   * macro data independently. Takes no portfolio/watchlist input at all:
   * these facts are identical for every user. Empty (not fabricated) when
   * `FRED_API_KEY` is unconfigured — see `fred-adapter.ts`'s
   * `isFredConfigured()`.
   */
  macroFacts: MacroFact[];
  /**
   * Phase 5F — deterministic `SectorFact`s built ONCE per request
   * (`features/sector-intelligence/builder.ts`'s `buildSectorFacts()`)
   * from the SAME company-enrichment `CompanyFact` `SECTOR` values (5C)
   * and the SAME broad-market benchmark series (5B) already fetched above
   * — never a second, independent company/market fetch. Real sector
   * identity ONLY — never `AssetCategory` (see `builder.ts`'s own doc
   * comment). Bounded to at most `MAX_SECTOR_BENCHMARKS_PER_REQUEST`
   * unique sector ETF benchmarks per request. Empty for any holding with
   * no real sector this run, or whose sector has no catalog benchmark —
   * never a fabricated fact.
   */
  sectorFacts: SectorFact[];
  /**
   * Phase 5G — the deterministic in-memory Relationship Graph
   * (`features/relationship-graph/builder.ts`'s `buildRelationshipGraph()`),
   * built ONCE per request as a pure structural restatement of the
   * already-built 5B–5F fact families above — ZERO additional provider
   * calls, no persistence, no AI. Every edge cites the fact/event ids that
   * established it (`sourceRefs`), so 5H Fusion can always answer "why
   * does this relationship exist?". Objective edges are identical for
   * every user; personalization lives only in ASSET nodes'
   * `personalContext` relevance metadata.
   */
  relationshipGraph: RelationshipGraph;
  generatedAt: string;
};

/** Defensive cap on per-holding historical-price fetches — bounds worst-case FMP calls for a user with an unusually large number of positions; each call is still the app's existing 600s-cached endpoint (`FMP_REVALIDATE_SECONDS`), not a new cost center. */
const MAX_HOLDINGS_FOR_HISTORY = 15;

/** Phase 5B's one broad-market benchmark — "SPX" (S&P 500) already exists in `lib/market-data.ts`'s `MAJOR_INDICES` and `marketIndices` above; this is the same instrument, just also fetched as a real historical-close series via `getHistoricalPricesForIndex()` for benchmark-relative-return/correlation math. */
const MARKET_BENCHMARK_SYMBOL = "SPX";

/**
 * Market Intelligence V2 Phase 2 — the honest same-asset-class benchmark for
 * a BIST holding, additive to (never replacing) `MARKET_BENCHMARK_SYMBOL`
 * above. "XU100" already exists in `lib/market-data.ts`'s `MAJOR_INDICES`
 * exactly like "SPX" does, fetched through the identical
 * `getHistoricalPricesForIndex()` path — no new endpoint, no new provider.
 * Only fetched when at least one holding actually resolves to the "bist"
 * category (see `hasBistHolding` below), so a user with no BIST exposure
 * costs nothing extra. No equivalent exists for crypto/commodity today —
 * this app has no real crypto/commodity index, and inventing one would be
 * exactly the "nonsense benchmark" this phase was told not to build.
 */
const BIST_BENCHMARK_SYMBOL = "XU100";

/**
 * Phase 5C — a SMALLER, explicit cap than `MAX_HOLDINGS_FOR_HISTORY`
 * (15), deliberately: `getCachedCompanyFundamentals()` costs up to 5 real
 * FMP requests per symbol on a cache miss (1 for `getAssetCore`'s profile
 * call — 2 if profile fails and it falls back to quote; 2 for
 * `getAssetRatios`'s `ratios-ttm` + `financial-growth`, in parallel; 2 for
 * `getAssetFinancials`'s `income-statement` + `cash-flow-statement`, in
 * parallel — see `getAssetCore`/`getAssetRatios`/`getAssetFinancials`'s own
 * doc comments), roughly 5x a single historical-price call. Bounding this
 * separately keeps worst-case company-enrichment cost to
 * `MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT * 5` = 25 real FMP requests per
 * cache-cold request, regardless of how many holdings a user actually has
 * — and `getCachedCompanyFundamentals()`'s own 6-hour cache means this
 * worst case is paid at most once per symbol per 6 hours, not per request.
 */
export const MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT = 5;

/** Crypto/commodity/cash never have real sector/income-statement/ratio data — excluded before any fetch happens (see `getCachedCompanyFundamentals()`'s own, second, zero-cost category check for the finer-grained ETF exclusion this coarser DB-level `assetType` can't express). */
export const COMPANY_ENRICHMENT_EXCLUDED_ASSET_TYPES: ReadonlySet<PortfolioAssetType> = new Set([
  "crypto",
  "commodity",
  "cash",
]);

/**
 * Phase 5 audit fix — real ETF exclusion. `PortfolioAssetType` has no ETF
 * value (an ETF holding is stored as `assetType: "equity"`, identical to a
 * real operating company — see `lib/market-data.ts`'s `KNOWN_ETF_SYMBOLS`
 * doc comment), so `COMPANY_ENRICHMENT_EXCLUDED_ASSET_TYPES` alone cannot
 * express this exclusion. `market-data.ts`'s own `getCompanyFundamentals()`
 * already refuses any symbol whose *resolved* category isn't
 * `"us-stock"`/`"bist"` — which already protects the app's curated/known
 * ETF tickers (SPY/QQQ/VOO/IWM/DIA, `isKnownEtfSymbol()`), since those
 * resolve to category `"etf"`. The real gap is a symbol `resolveCategory()`
 * doesn't recognize at all: it silently DEFAULTS to `"us-stock"` — exactly
 * what happens for the sector benchmark ETFs (`XLK`/`XLV`/...,
 * `ALL_SECTOR_BENCHMARK_SYMBOLS`), which are real ETF tickers never added
 * to the known-asset catalog. A user holding one of those (or any other
 * ETF this app doesn't already know about) would otherwise get a REAL FMP
 * fundamentals fetch treating it as an ordinary equity, and — if FMP
 * returns a non-null `sector` for it, as it sometimes does for ETFs — a
 * real `CompanyFact SECTOR`/`INDUSTRY` fact, which would then be eligible
 * for `SAME_SECTOR`/`SAME_INDUSTRY` peer clustering in the Relationship
 * Graph alongside genuine operating companies. Checking both sets here
 * closes that gap at the earliest correct boundary — before any fetch is
 * even selected — without touching `getCachedCompanyFundamentals()`,
 * `sector-intelligence`, or `relationship-graph` (none of those are
 * rewritten; the Relationship Graph itself stays fully data-agnostic by
 * design, unaffected because it now simply never receives an ETF
 * `CompanyFact` to cluster in the first place).
 */
const SECTOR_BENCHMARK_ETF_SYMBOLS: ReadonlySet<string> = new Set(ALL_SECTOR_BENCHMARK_SYMBOLS);

function isExcludedFromCompanyEnrichment(holding: PortfolioHolding): boolean {
  if (COMPANY_ENRICHMENT_EXCLUDED_ASSET_TYPES.has(holding.assetType)) return true;
  const symbol = holding.symbol.trim().toUpperCase();
  return isKnownEtfSymbol(symbol) || SECTOR_BENCHMARK_ETF_SYMBOLS.has(symbol);
}

/**
 * Deterministic selection: dedupes by symbol (keeping the larger position
 * if a symbol somehow appears more than once), excludes asset types/ETF
 * symbols that never have real company sector/industry data, then
 * prioritizes by real portfolio weight — the same "most relevant holdings
 * first" principle `single-position-risk.ts`/`concentration.ts` already
 * rank by. Never random, never fetch order. Exported (pure, no I/O) so this
 * selection logic can be unit tested directly without
 * `buildIntelligenceFacts()`'s own real Supabase/FMP I/O.
 */
export function selectHoldingsForCompanyEnrichment(
  holdings: PortfolioHolding[],
  weightPercentBySymbol: Map<string, number>,
): string[] {
  const bestBySymbol = new Map<string, PortfolioHolding>();
  for (const holding of holdings) {
    if (isExcludedFromCompanyEnrichment(holding)) continue;
    const existing = bestBySymbol.get(holding.symbol);
    if (!existing || holding.totalValue > existing.totalValue) {
      bestBySymbol.set(holding.symbol, holding);
    }
  }

  return Array.from(bestBySymbol.keys())
    .sort((a, b) => (weightPercentBySymbol.get(b) ?? 0) - (weightPercentBySymbol.get(a) ?? 0))
    .slice(0, MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT);
}

/**
 * Phase 5D — bounds the ONE news fetch that feeds `financialEvents`.
 * Each selected symbol costs at most 1 FMP news request on a cache miss
 * (`getNewsForSymbol`, 300s-cached per symbol via `searchNews`), so
 * worst-case news cost per cache-cold request is exactly this many calls —
 * regardless of portfolio/watchlist size.
 */
export const MAX_SYMBOLS_FOR_EVENT_NEWS = 10;

/**
 * Market Intelligence V2 Phase 2 — whether this request's benchmark fetch
 * should ALSO pull `BIST_BENCHMARK_SYMBOL` (XU100), gating a real extra FMP
 * call behind "does this user actually hold a BIST asset" rather than
 * fetching it unconditionally for every request. Pure, exported for direct
 * unit testing without mocking the surrounding async I/O.
 */
export function hasHoldingResolvingToBist(holdings: PortfolioHolding[]): boolean {
  return holdings.some((holding) => resolveCategory(holding.symbol) === "bist");
}

/** Per-symbol article depth for the event-news fetch — matches the Research news connector's own `NEWS_LIMIT` of 5. */
const EVENT_NEWS_PER_SYMBOL = 5;

/**
 * Deterministic selection for the event-news fetch: portfolio symbols by
 * real weight (largest first — same prioritization principle
 * `selectHoldingsForCompanyEnrichment` uses), then watchlist symbols not
 * already selected, capped at `MAX_SYMBOLS_FOR_EVENT_NEWS`. Pure, exported
 * for direct unit testing.
 */
export function selectSymbolsForEventNews(
  holdings: PortfolioHolding[],
  weightPercentBySymbol: Map<string, number>,
  watchlistSymbols: string[],
): string[] {
  const portfolioSymbols = Array.from(new Set(holdings.map((holding) => holding.symbol))).sort(
    (a, b) => (weightPercentBySymbol.get(b) ?? 0) - (weightPercentBySymbol.get(a) ?? 0),
  );
  const selected: string[] = [];
  for (const symbol of [...portfolioSymbols, ...watchlistSymbols]) {
    if (selected.length >= MAX_SYMBOLS_FOR_EVENT_NEWS) break;
    if (!selected.includes(symbol)) selected.push(symbol);
  }
  return selected;
}

/** Belt-and-suspenders: `searchNews` already degrades internally (mock fallback, per-call try/catch), but a news-layer failure must never break the whole Fact Builder — events simply come back empty for this request. */
async function fetchEventNewsSafely(symbols: string[]): Promise<NewsItem[]> {
  if (symbols.length === 0) return [];
  try {
    return await searchNews({ symbols, limit: symbols.length * EVENT_NEWS_PER_SYMBOL });
  } catch {
    return [];
  }
}

/**
 * Phase 5F — resolves each already-selected real sector to its catalog
 * benchmark symbol, then deduplicates by SYMBOL (not by sector name): two
 * different real sector labels can resolve to the same fund (e.g.
 * `"Financials"`/`"Financial Services"` both name `XLF` — see
 * `sector-intelligence/catalog.ts`'s own doc comment), and that fund should
 * only ever be fetched once per request regardless of how many selected
 * sectors point to it. Pure, exported so the dedup itself is directly unit
 * testable without `buildIntelligenceFacts()`'s own real FMP I/O.
 */
export function resolveUniqueSectorBenchmarkSymbols(selectedSectors: string[]): string[] {
  const symbols = selectedSectors
    .map((sector) => resolveSectorBenchmark(sector)?.benchmarkSymbol ?? null)
    .filter((symbol): symbol is string => symbol !== null);
  return Array.from(new Set(symbols));
}

export async function buildIntelligenceFacts(
  input: IntelligenceFactsInput,
): Promise<IntelligenceFacts> {
  const {
    holdings,
    cashBalance,
    exchangeRates = {},
    watchlistSymbols,
    activeAlertRules = [],
  } = input;

  const metrics = computePortfolioMetrics(holdings, cashBalance, exchangeRates);
  const portfolioIntelligence = getPortfolioIntelligence({ holdings, cashBalance, exchangeRates });
  const stressScenarios = computeStressScenarios(holdings, metrics.totalBalance);

  // Real USD-normalized weight per symbol, computed once here (same
  // `convertHoldingValueToUsd`/`metrics.totalBalance` math `holdingFacts`
  // below also uses) so company-enrichment SELECTION can happen before the
  // fetch stage below, letting its fetches run in the SAME Promise.all as
  // every other real I/O this function does — no extra request round trip.
  const weightPercentBySymbol = new Map(
    holdings.map((holding) => {
      const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
      const weightPercent = metrics.totalBalance > 0 ? (usdValue / metrics.totalBalance) * 100 : 0;
      return [holding.symbol, weightPercent] as const;
    }),
  );
  const companyEnrichmentSymbols = selectHoldingsForCompanyEnrichment(
    holdings,
    weightPercentBySymbol,
  );

  const eventNewsSymbols = selectSymbolsForEventNews(
    holdings,
    weightPercentBySymbol,
    watchlistSymbols,
  );

  const holdingsForHistory = holdings.slice(0, MAX_HOLDINGS_FOR_HISTORY);
  const hasBistHolding = hasHoldingResolvingToBist(holdings);
  const [
    watchlistIntelligence,
    marketIndices,
    historicalBySymbol,
    benchmarkHistoricalPrices,
    bistBenchmarkHistoricalPrices,
    companyFundamentalsResults,
    eventNewsItems,
    fredObservationsBySeriesId,
    macroProxyQuotes,
  ] = await Promise.all([
    getWatchlistIntelligence({ symbols: watchlistSymbols, trusted: input.trustedAccess }),
    getMarketIndices(),
    Promise.all(holdingsForHistory.map((holding) => getHistoricalPricesForSymbol(holding.symbol))),
    getHistoricalPricesForIndex(MARKET_BENCHMARK_SYMBOL),
    hasBistHolding ? getHistoricalPricesForIndex(BIST_BENCHMARK_SYMBOL) : Promise.resolve([]),
    Promise.all(companyEnrichmentSymbols.map((symbol) => getCachedCompanyFundamentals(symbol))),
    fetchEventNewsSafely(eventNewsSymbols),
    fetchAllFredSeries(),
    getQuotes(MARKET_PROXY_SERIES.map((definition) => definition.symbol)),
  ]);

  const historicalBySymbolMap = new Map(
    holdingsForHistory.map((holding, index) => [holding.symbol, historicalBySymbol[index]]),
  );

  const companyFundamentalsBySymbol = new Map<string, CompanyFundamentals>();
  companyEnrichmentSymbols.forEach((symbol, index) => {
    const fundamentals = companyFundamentalsResults[index];
    if (fundamentals) companyFundamentalsBySymbol.set(symbol, fundamentals);
  });

  const holdingFacts: HoldingFact[] = holdings.map((holding) => ({
    symbol: holding.symbol,
    name: holding.name,
    currency: holding.currency,
    weightPercent: weightPercentBySymbol.get(holding.symbol) ?? 0,
    currentPrice: holding.currentPrice,
    totalReturnPercent: holding.totalReturnPercent,
    totalReturn: holding.totalReturn,
    historicalPrices: historicalBySymbolMap.get(holding.symbol) ?? [],
  }));

  const generatedAt = new Date().toISOString();

  // Phase 5B — built once, from the exact `historicalPrices`/benchmark
  // series just fetched above, never a second fetch per evaluator. Only
  // real holdings within `MAX_HOLDINGS_FOR_HISTORY` carry real
  // `historicalPrices` at all (see `holdingFacts` above), so this stays
  // linear in the same already-bounded set — no new cost center.
  const marketFacts = buildMarketFacts({
    holdings: holdingFacts.map((holding) => ({
      symbol: holding.symbol,
      currentPrice: holding.currentPrice,
      historicalPrices: holding.historicalPrices,
      // Only ever set for the small, already-fetched company-enrichment set
      // (see `CompanyFundamentals.volume`'s own doc comment) — every other
      // holding honestly has no volume evidence this run, never a guess.
      currentVolume: companyFundamentalsBySymbol.get(holding.symbol)?.volume ?? null,
      assetClassBenchmark:
        resolveCategory(holding.symbol) === "bist" && bistBenchmarkHistoricalPrices.length > 0
          ? { symbol: BIST_BENCHMARK_SYMBOL, closes: bistBenchmarkHistoricalPrices }
          : null,
    })),
    benchmark:
      benchmarkHistoricalPrices.length > 0
        ? { symbol: MARKET_BENCHMARK_SYMBOL, closes: benchmarkHistoricalPrices }
        : null,
    observedAt: generatedAt,
  });

  // Phase 5C — built once, from the already-fetched (and already-bounded)
  // `companyFundamentalsBySymbol` above, never a second fetch per
  // evaluator.
  const companyFacts = buildCompanyFacts({
    holdings: Array.from(companyFundamentalsBySymbol.entries()).map(([symbol, fundamentals]) => ({
      symbol,
      fundamentals,
    })),
    observedAt: generatedAt,
  });

  // Phase 5F — round 2: which sectors are worth benchmarking depends on
  // the real CompanyFact SECTOR values just resolved above, so this can't
  // join the first Promise.all (which is what produces those values in
  // the first place). Selection itself (`selectSectorsForBenchmarking`) is
  // pure/instant; only the benchmark ETF history fetch below is real I/O —
  // bounded to `MAX_SECTOR_BENCHMARKS_PER_REQUEST` unique sectors and
  // deduplicated by benchmark symbol (two sector labels, e.g. "Financials"/
  // "Financial Services", can resolve to the same ETF).
  const sectorHoldingCandidates = holdings
    .map((holding) => {
      const fundamentals = companyFundamentalsBySymbol.get(holding.symbol);
      return fundamentals?.sector
        ? { symbol: holding.symbol, sector: fundamentals.sector, industry: fundamentals.industry }
        : null;
    })
    .filter(
      (candidate): candidate is { symbol: string; sector: string; industry: string | null } =>
        candidate !== null,
    );

  const selectedSectors = selectSectorsForBenchmarking(sectorHoldingCandidates);
  const sectorBenchmarkSymbolBySector = new Map(
    selectedSectors
      .map((sector) => [sector, resolveSectorBenchmark(sector)?.benchmarkSymbol ?? null] as const)
      .filter((entry): entry is [string, string] => entry[1] !== null),
  );
  const uniqueSectorBenchmarkSymbols = resolveUniqueSectorBenchmarkSymbols(selectedSectors);

  const sectorBenchmarkHistoricalPrices = await Promise.all(
    uniqueSectorBenchmarkSymbols.map((symbol) => getHistoricalPricesForSymbol(symbol)),
  );
  const historicalBySectorBenchmarkSymbol = new Map(
    uniqueSectorBenchmarkSymbols.map((symbol, index) => [
      symbol,
      sectorBenchmarkHistoricalPrices[index],
    ]),
  );

  const sectorBenchmarks: SectorBenchmarkHistoryInput[] = selectedSectors
    .map((sector): SectorBenchmarkHistoryInput | null => {
      const benchmarkSymbol = sectorBenchmarkSymbolBySector.get(sector);
      if (!benchmarkSymbol) return null;
      return {
        sector,
        benchmarkSymbol,
        historicalPrices: historicalBySectorBenchmarkSymbol.get(benchmarkSymbol) ?? [],
      };
    })
    .filter((entry): entry is SectorBenchmarkHistoryInput => entry !== null);

  const sectorHoldings: SectorHoldingInput[] = sectorHoldingCandidates.map((candidate) => ({
    symbol: candidate.symbol,
    sector: candidate.sector,
    industry: candidate.industry,
    historicalPrices: historicalBySymbolMap.get(candidate.symbol) ?? [],
  }));

  const sectorFacts = buildSectorFacts({
    holdings: sectorHoldings,
    sectorBenchmarks,
    marketBenchmark:
      benchmarkHistoricalPrices.length > 0
        ? { symbol: MARKET_BENCHMARK_SYMBOL, closes: benchmarkHistoricalPrices }
        : null,
    observedAt: generatedAt,
  });

  // Phase 5D — built once, from the single bounded news fetch above; the
  // known-asset universe for entity resolution is exactly the user's real
  // holdings (with real names) plus watchlist symbols — no external lookup.
  const knownAssets: KnownAsset[] = [
    ...holdings.map((holding): KnownAsset => ({ symbol: holding.symbol, name: holding.name })),
    ...watchlistSymbols.map((symbol): KnownAsset => ({ symbol, name: null })),
  ];
  const financialEvents = buildFinancialEvents({
    newsItems: eventNewsItems,
    knownAssets,
    portfolioSymbols: holdings.map((holding) => holding.symbol),
    watchlistSymbols,
    observedAt: generatedAt,
  });

  // Phase 5E — built once, from the single parallel FRED fetch + the two
  // proxy quotes fetched above; takes no portfolio/watchlist input (macro
  // truth is identical for every user — see `builder.ts`'s own doc
  // comment). Empty when FRED is unconfigured, never fabricated.
  const macroFacts = buildMacroFacts({
    fredObservationsBySeriesId,
    marketProxyQuotesBySymbol: macroProxyQuotes,
    observedAt: generatedAt,
  });

  // Phase 5G — built LAST, after every prerequisite fact family above has
  // resolved, from those exact arrays — pure local CPU work, zero
  // additional provider calls, nothing recomputed.
  const relationshipGraph = buildRelationshipGraph({
    marketFacts,
    companyFacts,
    financialEvents,
    macroFacts,
    sectorFacts,
    portfolioSymbols: holdings.map((holding) => holding.symbol),
    watchlistSymbols,
    observedAt: generatedAt,
  });

  return {
    hasPortfolio: holdings.length > 0,
    hasWatchlist: watchlistSymbols.length > 0,
    metrics,
    portfolioIntelligence,
    holdings: holdingFacts,
    watchlistIntelligence,
    watchlistSymbols,
    stressScenarios,
    marketIndices,
    environmentSignals: buildEnvironmentSignals(marketIndices),
    marketSessionOpen: isUsMarketSessionOpen(),
    activeAlertRules,
    marketFacts,
    companyFacts,
    financialEvents,
    macroFacts,
    sectorFacts,
    relationshipGraph,
    generatedAt,
  };
}
