import type { AssetChartPoint, CompanyFundamentals } from "@/lib/market-data";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import type { MarketState } from "@/features/master-brain/global/types";

/**
 * Master Brain Phase 5 §5.27 — deterministic test fixtures for the Asset
 * Intelligence Engine. Never a live provider call (pure synthetic series);
 * test-only, never imported by production code (mirrors `market-
 * intelligence/test-fixtures.ts`'s own discipline).
 */

const BASE_DATE = "2025-01-01T00:00:00.000Z";

function dateAt(dayIndex: number): string {
  const ms = Date.parse(BASE_DATE) + dayIndex * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** A deterministic close series: compounding `dailyDriftPercent` drift plus an optional small deterministic sine wiggle — never random, so tests are fully reproducible. */
export function buildCloses(params: {
  days: number;
  startPrice: number;
  dailyDriftPercent: number;
  wiggleAmplitude?: number;
  startDayIndex?: number;
}): AssetChartPoint[] {
  const { days, startPrice, dailyDriftPercent, wiggleAmplitude = 0, startDayIndex = 0 } = params;
  const points: AssetChartPoint[] = [];
  let price = startPrice;
  for (let i = 0; i < days; i += 1) {
    const wiggle = wiggleAmplitude * Math.sin(i / 3);
    points.push({ date: dateAt(startDayIndex + i), price: Math.max(0.01, price + wiggle) });
    price *= 1 + dailyDriftPercent / 100;
  }
  return points;
}

/** Concatenates two close series, re-indexing the second so its dates continue from the first (for two-phase scenarios like "uptrend then pullback"). */
export function concatCloses(
  first: AssetChartPoint[],
  second: AssetChartPoint[],
): AssetChartPoint[] {
  const lastDate =
    first.length > 0 ? Date.parse(first[first.length - 1].date) : Date.parse(BASE_DATE);
  return [
    ...first,
    ...second.map((point, i) => ({
      ...point,
      date: new Date(lastDate + (i + 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    })),
  ];
}

// ---------------------------------------------------------------------------
// Named close-series scenarios (§5.27)
// ---------------------------------------------------------------------------

// `computeTrendStructure()`'s long-term window is 180 trading days
// (`TREND_LONG_WINDOW_TRADING_DAYS`) — every scenario below carries at
// least 181 total observations so `trendDNA.alignment` never falls back to
// `INSUFFICIENT_DATA` purely for lack of history (a handful of scenarios
// deliberately stay short — `insufficientHistoryCloses` — to exercise that
// path on purpose).

export function healthyUptrendCloses(): AssetChartPoint[] {
  return buildCloses({ days: 220, startPrice: 100, dailyDriftPercent: 0.35, wiggleAmplitude: 0.4 });
}

export function healthyDowntrendCloses(): AssetChartPoint[] {
  return buildCloses({
    days: 220,
    startPrice: 200,
    dailyDriftPercent: -0.35,
    wiggleAmplitude: 0.4,
  });
}

export function flatRangingCloses(): AssetChartPoint[] {
  return buildCloses({ days: 220, startPrice: 100, dailyDriftPercent: 0, wiggleAmplitude: 1.5 });
}

export function earlyRecoveryCloses(): AssetChartPoint[] {
  const decline = buildCloses({ days: 190, startPrice: 150, dailyDriftPercent: -0.3 });
  const turn = buildCloses({
    days: 15,
    startPrice: decline[decline.length - 1].price,
    dailyDriftPercent: 1.2,
  });
  return concatCloses(decline, turn);
}

export function pullbackInsideHealthyTrendCloses(): AssetChartPoint[] {
  // Shallow enough that the last 10 days register short-term DOWN (crosses
  // the -2.5% threshold) without breaching `computePriceStructure()`'s own
  // ~20-day structural reference low — a genuine countertrend dip inside an
  // intact structure, not a structural breakdown.
  const up = buildCloses({ days: 190, startPrice: 100, dailyDriftPercent: 0.4 });
  const dip = buildCloses({
    days: 10,
    startPrice: up[up.length - 1].price,
    dailyDriftPercent: -0.35,
  });
  return concatCloses(up, dip);
}

export function breakoutAttemptCloses(): AssetChartPoint[] {
  const base = buildCloses({
    days: 190,
    startPrice: 100,
    dailyDriftPercent: 0.05,
    wiggleAmplitude: 1,
  });
  const spike = buildCloses({
    days: 4,
    startPrice: base[base.length - 1].price * 1.06,
    dailyDriftPercent: 0.1,
  });
  return concatCloses(base, spike);
}

export function breakoutConfirmedCloses(): AssetChartPoint[] {
  const base = buildCloses({
    days: 190,
    startPrice: 100,
    dailyDriftPercent: 0.05,
    wiggleAmplitude: 1,
  });
  const breakout = buildCloses({
    days: 6,
    startPrice: base[base.length - 1].price * 1.1,
    dailyDriftPercent: 0.5,
  });
  return concatCloses(base, breakout);
}

export function breakdownCloses(): AssetChartPoint[] {
  const base = buildCloses({
    days: 190,
    startPrice: 100,
    dailyDriftPercent: -0.05,
    wiggleAmplitude: 1,
  });
  const drop = buildCloses({
    days: 6,
    startPrice: base[base.length - 1].price * 0.88,
    dailyDriftPercent: -0.5,
  });
  return concatCloses(base, drop);
}

export function recoveryCloses(): AssetChartPoint[] {
  const decline = buildCloses({
    days: 190,
    startPrice: 150,
    dailyDriftPercent: -0.15,
    wiggleAmplitude: 1,
  });
  const drop = buildCloses({
    days: 6,
    startPrice: decline[decline.length - 1].price * 0.88,
    dailyDriftPercent: -0.4,
  });
  const withDrop = concatCloses(decline, drop);
  const recover = buildCloses({
    days: 4,
    startPrice: withDrop[withDrop.length - 1].price * 1.08,
    dailyDriftPercent: 0.3,
  });
  return concatCloses(withDrop, recover);
}

export function exhaustionCloses(): AssetChartPoint[] {
  const strongRun = buildCloses({ days: 190, startPrice: 100, dailyDriftPercent: 0.9 });
  const stall = buildCloses({
    days: 20,
    startPrice: strongRun[strongRun.length - 1].price,
    dailyDriftPercent: 0.02,
    wiggleAmplitude: 0.5,
  });
  return concatCloses(strongRun, stall);
}

export function insufficientHistoryCloses(): AssetChartPoint[] {
  return buildCloses({ days: 10, startPrice: 100, dailyDriftPercent: 0.2 });
}

export function simulatedDegradedCloses(): AssetChartPoint[] {
  return [];
}

// ---------------------------------------------------------------------------
// Fundamentals (§5.11)
// ---------------------------------------------------------------------------

export function strongFundamentals(): CompanyFundamentals {
  return {
    sector: "Technology",
    industry: "Software",
    marketCap: 500_000_000_000,
    volume: 10_000_000,
    peRatio: 28,
    eps: 6.2,
    profitMargin: 22,
    revenueGrowth: 18,
    pbRatio: 9,
    roe: 24,
    roa: 14,
    debtToEquity: 0.4,
    currentRatio: 1.8,
    grossMargin: 62,
    operatingMargin: 30,
    financials: null,
  };
}

export function weakFundamentals(): CompanyFundamentals {
  return {
    sector: "Technology",
    industry: "Software",
    marketCap: 2_000_000_000,
    volume: 500_000,
    peRatio: null,
    eps: -1.1,
    profitMargin: -8,
    revenueGrowth: -4,
    pbRatio: 1.2,
    roe: -6,
    roa: -3,
    debtToEquity: 3.4,
    currentRatio: 0.7,
    grossMargin: 30,
    operatingMargin: -5,
    financials: null,
  };
}

// ---------------------------------------------------------------------------
// Financial events / catalysts (§5.12)
// ---------------------------------------------------------------------------

export function buildFinancialEvent(overrides: Partial<FinancialEvent> = {}): FinancialEvent {
  return {
    id: "event-1",
    eventType: "EARNINGS",
    canonicalTitle: "Company reports quarterly earnings",
    primaryEntity: { symbol: "TEST", name: "Test Co" },
    affectedAssets: ["TEST"],
    sourceArticleIds: ["article-1"],
    sourceCount: 1,
    sourceFamilies: ["Reuters"],
    publishedAt: "2025-06-01T12:00:00.000Z",
    effectiveAt: "2025-06-01T12:00:00.000Z",
    detectedAt: "2025-06-01T12:05:00.000Z",
    direction: "POSITIVE",
    materiality: "HIGH",
    materialityReasons: ["earnings-beat"],
    timeHorizon: "UNKNOWN",
    confidence: "HIGH",
    classificationRuleIds: ["earnings-beat-rule"],
    novelty: "NEW",
    isSimulated: false,
    provenance: "LIVE",
    relevance: {
      affectsHolding: false,
      affectsWatchlist: false,
      heldAffectedSymbols: [],
      watchedAffectedSymbols: [],
    },
    contentLevel: "PROVIDER_SUMMARY",
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// MarketState fixtures (§5.26)
// ---------------------------------------------------------------------------

export function buildMinimalMarketState(overrides: Partial<MarketState> = {}): MarketState {
  const now = "2025-06-01T00:00:00.000Z";
  const base: MarketState = {
    marketId: "GLOBAL",
    indexSymbol: "SPX",
    trendStructure: {
      shortTerm: { direction: "UP", returnPercent: 2, windowTradingDays: 5 },
      mediumTerm: { direction: "UP", returnPercent: 5, windowTradingDays: 20 },
      longTerm: { direction: "UP", returnPercent: 12, windowTradingDays: 60 },
      alignment: "FULL_AGREEMENT",
      strength: 60,
      maturity: "MID",
      acceleration: "STEADY",
      reasons: [],
    },
    breadth: {
      state: "BROAD_PARTICIPATION",
      participatingSectors: 8,
      totalSectorsCovered: 11,
      divergesFromIndex: false,
      reasons: [],
    },
    volatilityRegime: {
      band: "NORMAL",
      direction: "STABLE",
      shortWindowDailyVolPercent: 1,
      longWindowDailyVolPercent: 1,
      reasons: [],
    },
    riskAppetite: { state: "RISK_ON", contributingFactors: [], reasons: [] },
    liquidityParticipation: { state: "INSUFFICIENT_DATA", reasons: [] },
    sectorRotation: {
      sectors: [
        {
          sector: "Technology",
          benchmarkSymbol: "XLK",
          label: "LEADING",
          relativeReturnPercent: 4,
          rank: 1,
          previousLabel: null,
          rotated: false,
        },
      ],
      leadershipConcentration: "BROAD",
      reasons: [],
    },
    regime: {
      label: "RISK_ON_BROAD_UPTREND",
      confidence: "HIGH",
      persistenceTicks: 3,
      labelSince: now,
      previousLabel: null,
      reasons: [],
    },
    regimeTransition: {
      occurred: false,
      from: null,
      to: null,
      detectedAt: null,
      supportingReasonCodes: [],
    },
    anomalies: [],
    counterfactual: { invalidatingConditions: [], status: "NONE_OBSERVED", reasons: [] },
    memory: {
      previousRegimeLabel: null,
      regimeDurationTicks: 3,
      transitionCount: 0,
      previousBreadthState: null,
      previousVolatilityBand: null,
      previousRiskAppetiteState: null,
    },
    evidence: [],
    provenance: "LIVE",
    stateHash: "test-market-state-hash",
    freshness: {
      evaluatedAt: now,
      latestObservationAt: now,
      ageMinutes: 5,
      expectedCadenceMinutes: null,
      state: "FRESH",
      dataAvailability: "AVAILABLE",
      reasons: [],
    },
    reliability: { band: "HIGH", degradedBy: [] },
    point: { effectiveAt: now, ingestedAt: now, evaluatedAt: now },
    version: {
      schemaVersion: 1,
      engine: "master-brain.market-intelligence.engine",
      engineVersion: 1,
      evaluatedAt: now,
      sourceStateIds: [],
      supersedesStateId: null,
    },
  };
  return { ...base, ...overrides };
}
