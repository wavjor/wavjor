/**
 * Mock data for the Portfolio Tracker (`/portfolio`) page. Kept separate
 * from `mock-dashboard-data.ts` (whose `mockPortfolioSummary` only feeds
 * the dashboard's performance chart) and `mock-assets-data.ts` — this is
 * the user's actual holdings, a distinct concept from either.
 */

export type PortfolioTrackerSummary = {
  totalBalance: number;
  dayPnlValue: number;
  dayPnlPercent: number;
  totalPnlValue: number;
  totalPnlPercent: number;
  aiHealthScore: number;
};

export const mockPortfolioTrackerSummary: PortfolioTrackerSummary = {
  totalBalance: 124_850.0,
  dayPnlValue: 1240.5,
  dayPnlPercent: 1.01,
  totalPnlValue: 24_350.0,
  totalPnlPercent: 24.2,
  aiHealthScore: 84,
};

export type PortfolioAssetType = "equity" | "crypto" | "commodity" | "cash";

export type PortfolioHolding = {
  symbol: string;
  name: string;
  shares: number;
  avgPrice: number;
  currentPrice: number;
  /** The currency avgPrice/currentPrice/totalValue/totalReturn are denominated in — a BIST holding's numbers are TRY, not USD. Portfolio-wide totals convert non-USD holdings at aggregation time (see computePortfolioMetrics), never here. */
  currency: "USD" | "TRY";
  /** Matches `portfolio_holdings.asset_type` in the DB — carried on the holding (not re-derived from mockAssets/search on every edit) so editing an existing position can't accidentally reclassify it. */
  assetType: PortfolioAssetType;
  totalValue: number;
  totalReturn: number;
  totalReturnPercent: number;
  /** Holdings/Watchlist/Search V1 (10.3) — true when `avgPrice` is a neutral placeholder because the user said they don't know their real average cost, never a real cost basis. Mirrors `portfolio_holdings.cost_basis_estimated`. */
  costBasisEstimated: boolean;
};

/**
 * The single source of truth for deriving `totalValue`/`totalReturn`/
 * `totalReturnPercent` from the three real inputs — used both when a
 * position is added/edited in the modal and when holdings are mapped back
 * from `portfolio_holdings` rows on page load, so the formula can't drift
 * between the two call sites.
 */
export function buildHolding(params: {
  symbol: string;
  name: string;
  shares: number;
  avgPrice: number;
  currentPrice: number;
  currency: "USD" | "TRY";
  assetType: PortfolioAssetType;
  /** Optional, defaults to `false` — every pre-existing caller that doesn't pass it keeps today's behavior unchanged. */
  costBasisEstimated?: boolean;
}): PortfolioHolding {
  const { symbol, name, shares, avgPrice, currentPrice, currency, assetType } = params;
  return {
    symbol,
    name,
    shares,
    avgPrice,
    currentPrice,
    currency,
    assetType,
    totalValue: shares * currentPrice,
    totalReturn: (currentPrice - avgPrice) * shares,
    totalReturnPercent: avgPrice > 0 ? ((currentPrice - avgPrice) / avgPrice) * 100 : 0,
    costBasisEstimated: params.costBasisEstimated ?? false,
  };
}

export const mockHoldings: PortfolioHolding[] = [
  {
    symbol: "NVDA",
    name: "NVIDIA Corp.",
    shares: 307,
    avgPrice: 98.5,
    currentPrice: 142.18,
    currency: "USD",
    assetType: "equity",
    totalValue: 43_649.26,
    totalReturn: 13_413.76,
    totalReturnPercent: 44.35,
    costBasisEstimated: false,
  },
  {
    symbol: "AAPL",
    name: "Apple Inc.",
    shares: 107,
    avgPrice: 195.2,
    currentPrice: 233.77,
    currency: "USD",
    assetType: "equity",
    totalValue: 25_013.39,
    totalReturn: 4_126.99,
    totalReturnPercent: 19.76,
    costBasisEstimated: false,
  },
  {
    symbol: "BTC",
    name: "Bitcoin",
    shares: 0.2329,
    avgPrice: 71_000,
    currentPrice: 96_482.5,
    currency: "USD",
    assetType: "crypto",
    totalValue: 22_473.0,
    totalReturn: 5_936.5,
    totalReturnPercent: 35.89,
    costBasisEstimated: false,
  },
  {
    symbol: "ETH",
    name: "Ethereum",
    shares: 2.585,
    avgPrice: 2650,
    currentPrice: 3381.2,
    currency: "USD",
    assetType: "crypto",
    totalValue: 8_739.5,
    totalReturn: 1_889.5,
    totalReturnPercent: 27.59,
    costBasisEstimated: false,
  },
  {
    symbol: "THYAO",
    name: "Türk Hava Yolları A.O.",
    shares: 2121,
    avgPrice: 6.95,
    currentPrice: 8.83,
    currency: "TRY",
    assetType: "equity",
    totalValue: 18_728.63,
    totalReturn: 3_988.68,
    totalReturnPercent: 27.05,
    costBasisEstimated: false,
  },
];

export type PortfolioInsightSeverity = "risk" | "opportunity" | "info";

export type PortfolioInsight = {
  id: string;
  title: string;
  description: string;
  severity: PortfolioInsightSeverity;
};

export const mockPortfolioInsights: PortfolioInsight[] = [
  {
    id: "insight-1",
    title: "High technology concentration",
    description:
      "NVDA and AAPL together make up 55% of your portfolio, well above typical single-sector diversification guidelines.",
    severity: "risk",
  },
  {
    id: "insight-2",
    title: "Rebalancing opportunity in crypto",
    description:
      "Bitcoin has grown past its original target weight after recent gains — consider trimming back toward your allocation plan.",
    severity: "opportunity",
  },
  {
    id: "insight-3",
    title: "BIST exposure adds currency risk",
    description:
      "Your Turkish equity position carries additional lira volatility on top of local market risk.",
    severity: "info",
  },
];

export const mockPortfolioHealthSummary =
  "Strong risk-adjusted performance with moderate concentration risk in technology names.";

/**
 * A richer, action-oriented shape than `PortfolioInsight` above — built for
 * the AI Analysis Engine's "Tactical Signals" section specifically.
 * `mockPortfolioInsights` stays exactly as-is; it's still what `/portfolio`'s
 * compact AI Optimizer panel renders.
 */
export type TacticalAction = "REBALANCE" | "HEDGE" | "HOLD";

export type TacticalSignal = {
  id: string;
  action: TacticalAction;
  confidence: number;
  title: string;
  reasoning: string;
  /** 2-3 bullet points for the detail modal's "AI Reasoning" section — more granular than the one-line `reasoning` above. */
  reasoningPoints: string[];
  /**
   * When set, the detail modal computes its first recommended step live
   * from the actual holding in the portfolio store ("Sell 10% of NVDA
   * (~$4,365)") instead of a static string — `steps` below only covers the
   * remaining steps in that case. Signals with no related holding (e.g. a
   * plain HOLD) just render `steps` as the full list.
   */
  relatedSymbol?: string;
  trimPercent?: number;
  steps: string[];
  /** Estimated points added to the AI Health Score if this signal is acted on — shown against the live current score in the detail modal. */
  projectedScoreDelta: number;
};

export const mockTacticalSignals: TacticalSignal[] = [
  {
    id: "signal-1",
    action: "REBALANCE",
    confidence: 89,
    title: "Trim technology concentration",
    reasoning:
      "NVDA and AAPL together occupy 55% of your portfolio — consider trimming roughly 10% into diversified ETFs to reduce single-sector risk.",
    reasoningPoints: [
      "Technology names make up 55% of your portfolio, well above typical single-sector guidelines.",
      "NVDA's valuation trades meaningfully above its sector average, raising drawdown risk.",
      "A broad-market ETF preserves upside exposure while reducing single-name concentration.",
    ],
    relatedSymbol: "NVDA",
    trimPercent: 10,
    steps: [
      "Allocate proceeds into a broad-market ETF (e.g. SPY)",
      "Re-check sector concentration next quarter",
    ],
    projectedScoreDelta: 8,
  },
  {
    id: "signal-2",
    action: "HEDGE",
    confidence: 76,
    title: "Hedge crypto downside exposure",
    reasoning:
      "Bitcoin and Ethereum make up a meaningful share of holdings after recent gains — a partial hedge would limit downside if momentum reverses.",
    reasoningPoints: [
      "Bitcoin and Ethereum combined make up a meaningful share of holdings after recent gains.",
      "Leverage in crypto futures markets remains elevated, a common precursor to sharp reversals.",
      "A partial hedge caps downside without fully exiting the position.",
    ],
    relatedSymbol: "BTC",
    trimPercent: 12,
    steps: [
      "Consider a stablecoin allocation for the freed capital",
      "Re-evaluate exposure after the next volatility event",
    ],
    projectedScoreDelta: 4,
  },
  {
    id: "signal-3",
    action: "HOLD",
    confidence: 82,
    title: "Maintain BIST position, monitor currency",
    reasoning:
      "Turkish Airlines remains fundamentally strong, but lira volatility warrants closer monitoring rather than a position change.",
    reasoningPoints: [
      "Turkish Airlines' underlying fundamentals remain strong, with record passenger and cargo growth.",
      "Currency volatility here is a macro risk, not a company-specific one.",
      "Holding avoids realizing gains prematurely while the real risk factor is monitored.",
    ],
    steps: [
      "No position change recommended at this time",
      "Set a price alert for USD/TRY volatility",
      "Re-assess if lira depreciation accelerates",
    ],
    projectedScoreDelta: 1,
  },
];
