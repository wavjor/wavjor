/**
 * Placeholder content for the dashboard until Phase 2 (market data) and
 * Phase 3 (portfolios) ship real data. Shaped to match what those layers
 * will eventually return, so the components consuming it don't need to
 * change — only the data source does.
 */

export type AssetClass = "index" | "crypto" | "equity" | "commodity";

export type MarketInstrument = {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  price: number;
  changePercent: number;
  sparkline: number[];
};

/** A personal watchlist row also carries the AI's read on the name — not just its price. */
export type WatchlistItem = MarketInstrument & { sentiment: MarketSentiment };

export const mockMarketOverview: WatchlistItem[] = [
  {
    symbol: "SPX",
    name: "S&P 500",
    assetClass: "index",
    price: 5921.34,
    changePercent: 0.42,
    sentiment: "neutral",
    sparkline: [98, 98.6, 98.3, 99.1, 99.4, 99.0, 99.8, 100.3, 100.1, 100.6, 100.9, 101.2],
  },
  {
    symbol: "NDX",
    name: "Nasdaq 100",
    assetClass: "index",
    price: 20734.11,
    changePercent: 0.68,
    sentiment: "bullish",
    sparkline: [97, 97.4, 98.1, 97.8, 98.6, 99.2, 99.0, 99.7, 100.2, 100.5, 100.9, 101.6],
  },
  {
    symbol: "BTC",
    name: "Bitcoin",
    assetClass: "crypto",
    price: 96482.5,
    changePercent: -1.15,
    sentiment: "neutral",
    sparkline: [103, 102.4, 102.8, 101.9, 101.2, 101.6, 100.7, 100.1, 99.6, 99.9, 99.2, 98.85],
  },
  {
    symbol: "ETH",
    name: "Ethereum",
    assetClass: "crypto",
    price: 3381.2,
    changePercent: 2.03,
    sentiment: "bullish",
    sparkline: [96, 96.8, 97.1, 97.9, 97.6, 98.4, 99.1, 99.6, 100.2, 100.8, 101.5, 102.0],
  },
  {
    symbol: "AAPL",
    name: "Apple Inc.",
    assetClass: "equity",
    price: 233.77,
    changePercent: 0.91,
    sentiment: "neutral",
    sparkline: [98.5, 98.9, 98.6, 99.2, 99.5, 99.3, 99.8, 100.1, 100.4, 100.7, 100.9, 100.91],
  },
  {
    symbol: "NVDA",
    name: "NVIDIA Corp.",
    assetClass: "equity",
    price: 142.18,
    changePercent: -0.34,
    sentiment: "bullish",
    sparkline: [100.5, 100.2, 100.6, 100.1, 99.8, 100.0, 99.7, 99.9, 99.6, 99.7, 99.65, 99.66],
  },
];

/** Global indices/commodities — a market "pulse" strip, distinct from the user's own tracked names above. */
export type MarketTicker = MarketInstrument;

export const mockGlobalMarkets: MarketTicker[] = [
  {
    symbol: "SPX",
    name: "S&P 500",
    assetClass: "index",
    price: 5921.34,
    changePercent: 0.42,
    sparkline: [98, 98.6, 98.3, 99.1, 99.4, 99.0, 99.8, 100.3, 100.1, 100.6, 100.9, 101.2],
  },
  {
    symbol: "NDX",
    name: "Nasdaq",
    assetClass: "index",
    price: 20734.11,
    changePercent: 0.68,
    sparkline: [97, 97.4, 98.1, 97.8, 98.6, 99.2, 99.0, 99.7, 100.2, 100.5, 100.9, 101.6],
  },
  {
    symbol: "XU100",
    name: "BIST 100",
    assetClass: "index",
    price: 9842.15,
    changePercent: 1.24,
    sparkline: [92, 93.1, 92.5, 94.0, 95.2, 94.5, 96.1, 97.0, 96.5, 98.0, 98.8, 99.5],
  },
  {
    symbol: "BTC",
    name: "Bitcoin",
    assetClass: "crypto",
    price: 96482.5,
    changePercent: -1.15,
    sparkline: [103, 102.4, 102.8, 101.9, 101.2, 101.6, 100.7, 100.1, 99.6, 99.9, 99.2, 98.85],
  },
  {
    symbol: "XAU",
    name: "Gold",
    assetClass: "commodity",
    price: 2634.8,
    changePercent: 0.18,
    sparkline: [99.2, 99.4, 99.1, 99.6, 99.8, 99.5, 99.9, 100.1, 99.9, 100.2, 100.3, 100.4],
  },
];

export type PortfolioSummary = {
  totalValue: number;
  dayChangeValue: number;
  dayChangePercent: number;
  totalReturnValue: number;
  totalReturnPercent: number;
  sparkline: number[];
  allocation: { label: string; percent: number }[];
};

export const mockPortfolioSummary: PortfolioSummary = {
  totalValue: 128450.32,
  dayChangeValue: 1284.55,
  dayChangePercent: 1.01,
  totalReturnValue: 28450.32,
  totalReturnPercent: 28.45,
  sparkline: [96, 96.8, 96.4, 97.2, 97.6, 97.3, 98.1, 98.6, 98.4, 99.0, 99.5, 100.0, 100.6, 101.0],
  allocation: [
    { label: "Equities", percent: 58 },
    { label: "Crypto", percent: 27 },
    { label: "Cash", percent: 15 },
  ],
};

export type MarketStatus = "open" | "closed";

export const mockMarketStatus: MarketStatus = "open";

export type MarketSentiment = "bullish" | "neutral" | "bearish";
export type RiskLevel = "low" | "moderate" | "elevated";

export const mockAiInsight = {
  status: "active" as const,
  generatedAt: "Today, 09:32",
  sentiment: "bullish" as MarketSentiment,
  riskLevel: "moderate" as RiskLevel,
  confidenceScore: 82,
  summary:
    "Markets opened firmer after softer inflation data eased rate-cut concerns. Tech and semiconductor names are leading gains, while crypto is consolidating after last week's rally. Your portfolio's tilt toward large-cap equities benefited from today's move.",
  highlights: [
    "Nasdaq 100 futures up 0.7% pre-market on cooling core CPI.",
    "Bitcoin trading in a tight range after a 12% weekly gain.",
    "Your equity sleeve outpaced the S&P 500 by 0.5pts today.",
  ],
};

export const AI_DISCLAIMER =
  "AI-generated insight for informational purposes only — not financial advice.";

/**
 * Data for the dashboard Hero's "AI Operating Center" — a living-status
 * composition, not a single insight card. Rotation arrays and the fragment
 * pool are content, not behavior: the consuming component owns timing.
 */
export const mockAiStatusRotation: string[] = [
  "Scanning Markets",
  "Processing Earnings",
  "Evaluating Portfolio",
  "Generating Signals",
  "Analyzing Macro Trends",
];

export const mockAiActivityTasks: string[] = [
  "Processing Global Markets",
  "Generating AI Signals",
  "Evaluating Portfolio",
  "Analyzing Macro Trends",
];

/** Ambient background fragments — never rendered as full sentences with UI chrome, just scattered low-opacity text. */
export const mockAiIntelligenceFragments: string[] = [
  "Bullish • 94%",
  "Confidence 91%",
  "Portfolio Health 92",
  "Signal Confirmed",
  "Macro Risk Low",
  "Revenue Revision ↑",
  "Institutional Buying",
  "Updated 12 sec ago",
  "Risk Medium",
  "AI Report Ready",
  "Momentum Positive",
  "News Summarized",
];

export type AIActivityMetrics = {
  marketsScanned: number;
  newsProcessed: number;
  signalsGenerated: number;
  portfolioEvaluated: number;
};

export const mockAiActivity: AIActivityMetrics = {
  marketsScanned: 3842,
  newsProcessed: 417,
  signalsGenerated: 28,
  portfolioEvaluated: 1,
};

export type AIOperatingCenterSummary = {
  outlook: MarketSentiment;
  confidenceScore: number;
  opportunitiesFound: number;
  risksDetected: number;
  newsSummarized: number;
  reportsReady: number;
};

/** Institutional-voice briefing lines — never marketing copy, max 3 short lines. */
export const mockAiBriefLines: string[] = [
  "Markets remain resilient following stronger-than-expected earnings across large-cap technology.",
  "Institutional buying continues while macro volatility stays below its recent average.",
  "Three high-confidence opportunities were identified in today's scan.",
];

export const mockAiOperatingCenter: AIOperatingCenterSummary = {
  outlook: "bullish",
  confidenceScore: 93,
  opportunitiesFound: 3,
  risksDetected: 2,
  newsSummarized: 17,
  reportsReady: 4,
};

/**
 * Data for the "Portfolio Intelligence" section — four interpreted AI
 * readings, not raw KPIs. Every block carries a confidence score, a last
 * scan time, and a plain-language explanation on purpose (see the
 * component's AI Details requirement: never just numbers).
 */
export type PortfolioHealth = {
  score: number;
  status: string;
  explanation: string;
  lastScan: string;
};

export type AIRecommendation = {
  action: string;
  outlook: string;
  outlookTrend: MarketSentiment;
  explanation: string;
  confidence: number;
  lastScan: string;
};

export type TopOpportunity = {
  symbol: string;
  name: string;
  confidence: number;
  expectedUpside: number;
  explanation: string;
  lastScan: string;
};

export type PrimaryRisk = {
  sector: string;
  riskLevel: RiskLevel;
  riskScore: number;
  trend: "weakening" | "strengthening" | "stable";
  monitoringStatus: string;
  explanation: string;
};

export const mockPortfolioIntelligence: {
  health: PortfolioHealth;
  recommendation: AIRecommendation;
  topOpportunity: TopOpportunity;
  primaryRisk: PrimaryRisk;
} = {
  health: {
    score: 92,
    status: "Excellent",
    explanation: "Your portfolio remains diversified with low overall risk.",
    lastScan: "2 min ago",
  },
  recommendation: {
    action: "Hold",
    outlook: "Medium-term bullish",
    outlookTrend: "bullish",
    explanation: "Technology leadership continues while macro risk remains controlled.",
    confidence: 88,
    lastScan: "2 min ago",
  },
  topOpportunity: {
    symbol: "NVDA",
    name: "NVIDIA",
    confidence: 94,
    expectedUpside: 12,
    explanation: "Momentum accelerating on continued AI infrastructure demand.",
    lastScan: "4 min ago",
  },
  primaryRisk: {
    sector: "Energy",
    riskLevel: "moderate",
    riskScore: 58,
    trend: "weakening",
    monitoringStatus: "Actively monitored",
    explanation: "Sector momentum weakened after recent commodity volatility.",
  },
};

/** AI-triggered alerts — distinct from News: these are the AI acting on the user's own watchlist/portfolio, not headlines. */
export type SmartAlertSeverity = "opportunity" | "risk" | "info";

export type SmartAlert = {
  id: string;
  title: string;
  description: string;
  severity: SmartAlertSeverity;
  relatedSymbol?: string;
  triggeredAt: string;
};

export const mockSmartAlerts: SmartAlert[] = [
  {
    id: "alert-1",
    title: "NVIDIA: Volume breakout detected",
    description:
      "Trading volume surged 3.2x above the 30-day average alongside a break above key resistance.",
    severity: "opportunity",
    relatedSymbol: "NVDA",
    triggeredAt: "12 min ago",
  },
  {
    id: "alert-2",
    title: "Energy sector: Macro risk elevated",
    description:
      "Commodity volatility pushed the sector's AI risk score from moderate to elevated overnight.",
    severity: "risk",
    relatedSymbol: "XLE",
    triggeredAt: "38 min ago",
  },
  {
    id: "alert-3",
    title: "Bitcoin: Momentum consolidating",
    description:
      "Price action has tightened into a narrow range after last week's rally — AI flags reduced volatility.",
    severity: "info",
    relatedSymbol: "BTC",
    triggeredAt: "1 hr ago",
  },
];

/** Per-timeframe series for the interactive Portfolio Performance chart — same portfolio, different lookback windows. */
export type PortfolioTimeframe = "1D" | "1W" | "1M" | "3M" | "YTD" | "1Y" | "ALL";

export type PortfolioPerformanceSeries = {
  timeframe: PortfolioTimeframe;
  changePercent: number;
  data: number[];
};

export const mockPortfolioPerformance: PortfolioPerformanceSeries[] = [
  {
    timeframe: "1D",
    changePercent: 1.01,
    data: [100, 100.2, 100.1, 100.4, 100.3, 100.6, 100.8, 100.7, 100.9, 101.0, 100.95, 101.01],
  },
  {
    timeframe: "1W",
    changePercent: 2.8,
    data: [97, 97.8, 97.2, 98.4, 99.1, 100.2, 101.0, 100.6, 101.4, 102.0, 101.8, 102.8],
  },
  {
    timeframe: "1M",
    changePercent: 5.4,
    data: [
      96, 96.8, 96.4, 97.2, 97.6, 97.3, 98.1, 98.6, 98.4, 99.0, 99.5, 100.0, 100.6, 101.0, 101.8,
      102.4, 103.0, 103.6, 104.2, 105.4,
    ],
  },
  {
    timeframe: "3M",
    changePercent: 9.7,
    data: [
      92, 93.5, 91.8, 94.2, 95.6, 94.9, 97.1, 98.6, 97.4, 100.0, 101.5, 103.0, 102.6, 104.0, 105.6,
      106.4, 107.0, 108.6, 109.2, 109.7,
    ],
  },
  {
    timeframe: "YTD",
    changePercent: 18.45,
    data: [
      82, 84, 83, 86, 88, 90, 89, 92, 95, 97, 99, 101, 103, 105, 108, 110, 112, 115, 117, 118.45,
    ],
  },
  {
    timeframe: "1Y",
    changePercent: 28.45,
    data: [
      78, 80, 82, 79, 84, 88, 90, 93, 96, 99, 102, 105, 108, 110, 113, 116, 119, 122, 125, 128.45,
    ],
  },
  {
    timeframe: "ALL",
    changePercent: 42.3,
    data: [
      70, 74, 72, 78, 82, 85, 88, 92, 95, 99, 103, 108, 112, 116, 120, 125, 130, 135, 140, 142.3,
    ],
  },
];
