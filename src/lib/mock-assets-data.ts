/**
 * Mock data for the Asset Explorer (`/assets`) and Asset Detail
 * (`/assets/[symbol]`) pages. Kept separate from `mock-dashboard-data.ts` —
 * this is a distinctly richer, symbol-keyed dataset (financials, news,
 * per-asset alerts, multi-timeframe performance) that the dashboard's
 * lighter watchlist rows don't need.
 */
import type { MarketSentiment } from "@/lib/mock-dashboard-data";

export type AssetCategory = "us-stock" | "bist" | "crypto" | "etf" | "commodity";

export const ASSET_CATEGORY_LABEL: Record<AssetCategory, string> = {
  "us-stock": "US Stocks",
  bist: "BIST",
  crypto: "Crypto",
  etf: "ETFs",
  commodity: "Commodities",
};

export type AssetRecommendation = "Strong Buy" | "Buy" | "Hold" | "Sell" | "Strong Sell";

export type AssetFinancials = {
  peRatio: number | null;
  eps: number | null;
  week52High: number;
  week52Low: number;
  revenueGrowthPercent: number | null;
  profitMarginPercent: number | null;
};

export type AssetNewsItem = {
  id: string;
  headline: string;
  source: string;
  publishedAt: string;
};

export type AssetAlertSeverity = "opportunity" | "risk" | "info";

export type AssetAlert = {
  id: string;
  title: string;
  description: string;
  severity: AssetAlertSeverity;
  triggeredAt: string;
};

export type AssetTimeframe = "1D" | "1W" | "1M" | "1Y";

export type AssetPerformance = Record<AssetTimeframe, { changePercent: number; data: number[] }>;

export type AssetDetail = {
  symbol: string;
  name: string;
  category: AssetCategory;
  currency: "USD" | "TRY";
  price: number;
  changePercent: number;
  changeValue: number;
  marketCap: number;
  volume: number;
  aiSentimentScore: number;
  sentiment: MarketSentiment;
  recommendation: AssetRecommendation;
  recommendationConfidence: number;
  movementSummary: string;
  bullishFactors: string[];
  bearishFactors: string[];
  financials: AssetFinancials;
  performance: AssetPerformance;
  news: AssetNewsItem[];
  alerts: AssetAlert[];
};

export const mockAssets: AssetDetail[] = [
  {
    symbol: "NVDA",
    name: "NVIDIA Corporation",
    category: "us-stock",
    currency: "USD",
    price: 142.18,
    changePercent: 2.34,
    changeValue: 3.25,
    marketCap: 3_500_000_000_000,
    volume: 48_500_000,
    aiSentimentScore: 94,
    sentiment: "bullish",
    recommendation: "Strong Buy",
    recommendationConfidence: 89,
    movementSummary:
      "NVIDIA is climbing on continued AI infrastructure demand and a broker upgrade citing accelerating data-center GPU orders.",
    bullishFactors: [
      "Data-center revenue up 94% YoY",
      "New AI chip architecture beat efficiency targets",
      "Hyperscaler capex guidance raised",
    ],
    bearishFactors: [
      "Valuation trades well above sector average",
      "Export restrictions remain a geopolitical risk",
    ],
    financials: {
      peRatio: 68.4,
      eps: 2.08,
      week52High: 152.89,
      week52Low: 86.62,
      revenueGrowthPercent: 94.1,
      profitMarginPercent: 55.7,
    },
    performance: {
      "1D": { changePercent: 2.34, data: [98, 98.6, 99.4, 99.1, 100.2, 100.9, 101.6, 102.34] },
      "1W": { changePercent: 5.1, data: [96, 97.2, 96.8, 98.5, 99.9, 101.4, 103.0, 105.1] },
      "1M": { changePercent: 12.8, data: [90, 92.5, 91.8, 95.2, 97.6, 101.0, 105.4, 112.8] },
      "1Y": { changePercent: 178.4, data: [36, 52, 61, 78, 95, 118, 142, 165, 178.4] },
    },
    news: [
      {
        id: "nvda-news-1",
        headline: "NVIDIA unveils next-gen AI accelerator with 2x inference throughput",
        source: "Reuters",
        publishedAt: "3 hr ago",
      },
      {
        id: "nvda-news-2",
        headline: "Hyperscalers reportedly increasing 2026 GPU orders",
        source: "Bloomberg",
        publishedAt: "1 day ago",
      },
    ],
    alerts: [
      {
        id: "nvda-alert-1",
        title: "Volume breakout detected",
        description:
          "Trading volume surged 3.2x above the 30-day average alongside a break above key resistance.",
        severity: "opportunity",
        triggeredAt: "12 min ago",
      },
    ],
  },
  {
    symbol: "AAPL",
    name: "Apple Inc.",
    category: "us-stock",
    currency: "USD",
    price: 233.77,
    changePercent: 0.91,
    changeValue: 2.11,
    marketCap: 3_550_000_000_000,
    volume: 52_100_000,
    aiSentimentScore: 58,
    sentiment: "neutral",
    recommendation: "Hold",
    recommendationConfidence: 62,
    movementSummary:
      "Apple is trading in a tight range as investors weigh steady iPhone demand against slower services growth in China.",
    bullishFactors: [
      "Services revenue at an all-time high margin",
      "Buyback program continues to support EPS",
    ],
    bearishFactors: ["China iPhone shipments softened", "AI feature rollout lagging competitors"],
    financials: {
      peRatio: 31.2,
      eps: 7.49,
      week52High: 237.23,
      week52Low: 164.08,
      revenueGrowthPercent: 4.9,
      profitMarginPercent: 26.3,
    },
    performance: {
      "1D": { changePercent: 0.91, data: [99, 99.3, 99.1, 99.6, 99.8, 100.2, 100.5, 100.91] },
      "1W": { changePercent: 1.6, data: [98, 98.4, 98.1, 98.9, 99.2, 99.6, 100.0, 101.6] },
      "1M": { changePercent: 3.4, data: [96, 97.1, 96.6, 97.8, 98.4, 99.0, 100.1, 103.4] },
      "1Y": { changePercent: 22.6, data: [78, 85, 90, 88, 96, 104, 112, 118, 122.6] },
    },
    news: [
      {
        id: "aapl-news-1",
        headline: "Apple services segment posts record quarterly margin",
        source: "CNBC",
        publishedAt: "5 hr ago",
      },
      {
        id: "aapl-news-2",
        headline: "Analysts flag softer China iPhone sell-through",
        source: "The Information",
        publishedAt: "2 days ago",
      },
    ],
    alerts: [
      {
        id: "aapl-alert-1",
        title: "Sentiment shift to neutral",
        description: "AI sentiment score eased from 64 to 58 following mixed regional sales data.",
        severity: "info",
        triggeredAt: "6 hr ago",
      },
    ],
  },
  {
    symbol: "MSFT",
    name: "Microsoft Corporation",
    category: "us-stock",
    currency: "USD",
    price: 421.3,
    changePercent: 1.12,
    changeValue: 4.67,
    marketCap: 3_130_000_000_000,
    volume: 21_800_000,
    aiSentimentScore: 81,
    sentiment: "bullish",
    recommendation: "Buy",
    recommendationConfidence: 84,
    movementSummary:
      "Microsoft extends gains as Azure growth accelerates and enterprise Copilot adoption broadens across its customer base.",
    bullishFactors: [
      "Azure growth reaccelerated to 33% YoY",
      "Copilot seat adoption ahead of guidance",
    ],
    bearishFactors: ["Capex spend on AI infrastructure is pressuring near-term margins"],
    financials: {
      peRatio: 35.6,
      eps: 11.86,
      week52High: 468.35,
      week52Low: 366.5,
      revenueGrowthPercent: 15.7,
      profitMarginPercent: 36.1,
    },
    performance: {
      "1D": { changePercent: 1.12, data: [99, 99.2, 99.6, 99.4, 100.0, 100.4, 100.8, 101.12] },
      "1W": { changePercent: 2.4, data: [97, 97.6, 98.1, 97.9, 98.8, 99.5, 100.2, 102.4] },
      "1M": { changePercent: 6.8, data: [94, 95.5, 95.0, 96.8, 98.1, 99.6, 102.0, 106.8] },
      "1Y": { changePercent: 34.2, data: [76, 84, 89, 92, 98, 106, 115, 124, 134.2] },
    },
    news: [
      {
        id: "msft-news-1",
        headline: "Azure AI services revenue run-rate tops $20B",
        source: "Reuters",
        publishedAt: "4 hr ago",
      },
      {
        id: "msft-news-2",
        headline: "Microsoft expands Copilot into new enterprise tiers",
        source: "TechCrunch",
        publishedAt: "1 day ago",
      },
    ],
    alerts: [],
  },
  {
    symbol: "TSLA",
    name: "Tesla, Inc.",
    category: "us-stock",
    currency: "USD",
    price: 248.5,
    changePercent: -3.21,
    changeValue: -8.24,
    marketCap: 790_000_000_000,
    volume: 98_400_000,
    aiSentimentScore: 41,
    sentiment: "bearish",
    recommendation: "Sell",
    recommendationConfidence: 57,
    movementSummary:
      "Tesla is under pressure after delivery numbers missed estimates and management flagged softer demand in key markets.",
    bullishFactors: ["Energy storage deployments hit a new record", "FSD v13 rollout expanding"],
    bearishFactors: [
      "Q3 deliveries missed consensus by 4%",
      "Price cuts continue to compress automotive margin",
    ],
    financials: {
      peRatio: 72.1,
      eps: 3.45,
      week52High: 299.29,
      week52Low: 138.8,
      revenueGrowthPercent: 2.3,
      profitMarginPercent: 7.9,
    },
    performance: {
      "1D": { changePercent: -3.21, data: [103, 102.4, 102.8, 101.6, 100.9, 100.2, 99.6, 96.79] },
      "1W": { changePercent: -6.4, data: [106, 104.8, 105.2, 102.9, 101.4, 99.8, 97.6, 93.6] },
      "1M": { changePercent: -11.2, data: [110, 107.5, 108.2, 104.6, 101.9, 98.4, 94.8, 88.8] },
      "1Y": { changePercent: 8.6, data: [92, 98, 104, 96, 101, 108, 100, 94, 108.6] },
    },
    news: [
      {
        id: "tsla-news-1",
        headline: "Tesla Q3 deliveries fall short of Street estimates",
        source: "Bloomberg",
        publishedAt: "2 hr ago",
      },
      {
        id: "tsla-news-2",
        headline: "Energy storage division posts record deployment quarter",
        source: "Electrek",
        publishedAt: "3 days ago",
      },
    ],
    alerts: [
      {
        id: "tsla-alert-1",
        title: "Macro risk elevated",
        description: "AI risk score moved from moderate to elevated after the delivery miss.",
        severity: "risk",
        triggeredAt: "2 hr ago",
      },
    ],
  },
  {
    symbol: "THYAO",
    name: "Türk Hava Yolları A.O.",
    category: "bist",
    currency: "TRY",
    price: 291.5,
    changePercent: 1.85,
    changeValue: 5.3,
    marketCap: 756_000_000_000,
    volume: 34_200_000,
    aiSentimentScore: 72,
    sentiment: "bullish",
    recommendation: "Buy",
    recommendationConfidence: 75,
    movementSummary:
      "Turkish Airlines rallies as passenger traffic sets a new monthly record and cargo revenue continues to outperform guidance.",
    bullishFactors: [
      "Passenger load factor at a record high",
      "Cargo division revenue up double digits",
    ],
    bearishFactors: [
      "Fuel costs remain a persistent margin risk",
      "Lira volatility complicates dollar-cost forecasting",
    ],
    financials: {
      peRatio: 4.8,
      eps: 60.7,
      week52High: 327.75,
      week52Low: 191.25,
      revenueGrowthPercent: 21.4,
      profitMarginPercent: 14.2,
    },
    performance: {
      "1D": { changePercent: 1.85, data: [99, 99.4, 99.1, 99.8, 100.2, 100.6, 101.1, 101.85] },
      "1W": { changePercent: 4.2, data: [97, 97.8, 97.3, 98.6, 99.4, 100.5, 101.8, 104.2] },
      "1M": { changePercent: 9.6, data: [93, 94.6, 94.0, 96.2, 97.8, 99.9, 103.1, 109.6] },
      "1Y": { changePercent: 41.8, data: [72, 80, 88, 84, 92, 101, 112, 124, 141.8] },
    },
    news: [
      {
        id: "thyao-news-1",
        headline: "Turkish Airlines posts record October passenger numbers",
        source: "Anadolu Agency",
        publishedAt: "6 hr ago",
      },
      {
        id: "thyao-news-2",
        headline: "THY cargo unit expands freighter fleet",
        source: "Airline Weekly",
        publishedAt: "4 days ago",
      },
    ],
    alerts: [],
  },
  {
    symbol: "BTC",
    name: "Bitcoin",
    category: "crypto",
    currency: "USD",
    price: 96_482.5,
    changePercent: -1.15,
    changeValue: -1123.4,
    marketCap: 1_900_000_000_000,
    volume: 38_500_000_000,
    aiSentimentScore: 55,
    sentiment: "neutral",
    recommendation: "Hold",
    recommendationConfidence: 60,
    movementSummary:
      "Bitcoin is consolidating in a narrow range as traders await macro catalysts following last week's rally.",
    bullishFactors: [
      "ETF inflows remain net positive for a ninth straight week",
      "On-chain data shows accumulation by long-term holders",
    ],
    bearishFactors: [
      "Leverage in futures markets remains elevated",
      "Short-term momentum indicators are flattening",
    ],
    financials: {
      peRatio: null,
      eps: null,
      week52High: 108_135.0,
      week52Low: 38_505.0,
      revenueGrowthPercent: null,
      profitMarginPercent: null,
    },
    performance: {
      "1D": { changePercent: -1.15, data: [103, 102.4, 102.8, 101.9, 101.2, 101.6, 100.7, 98.85] },
      "1W": { changePercent: -3.4, data: [106, 104.2, 105.0, 102.6, 101.4, 100.8, 98.9, 96.6] },
      "1M": { changePercent: 4.8, data: [92, 94.6, 93.1, 96.4, 98.2, 97.0, 100.5, 104.8] },
      "1Y": { changePercent: 92.6, data: [50, 62, 58, 71, 84, 96, 108, 122, 142] },
    },
    news: [
      {
        id: "btc-news-1",
        headline: "Bitcoin ETF inflows extend to a ninth consecutive week",
        source: "CoinDesk",
        publishedAt: "5 hr ago",
      },
      {
        id: "btc-news-2",
        headline: "On-chain data shows long-term holder supply at a new high",
        source: "Glassnode",
        publishedAt: "1 day ago",
      },
    ],
    alerts: [
      {
        id: "btc-alert-1",
        title: "Momentum consolidating",
        description:
          "Price action has tightened into a narrow range — AI flags reduced volatility.",
        severity: "info",
        triggeredAt: "1 hr ago",
      },
    ],
  },
  {
    symbol: "ETH",
    name: "Ethereum",
    category: "crypto",
    currency: "USD",
    price: 3381.2,
    changePercent: 2.03,
    changeValue: 67.2,
    marketCap: 407_000_000_000,
    volume: 15_200_000_000,
    aiSentimentScore: 68,
    sentiment: "bullish",
    recommendation: "Buy",
    recommendationConfidence: 70,
    movementSummary:
      "Ethereum extends its weekly gain as staking yields and Layer-2 activity both trend higher into the network upgrade.",
    bullishFactors: [
      "L2 transaction volume up 40% month-over-month",
      "Staking participation rate at a new high",
    ],
    bearishFactors: [
      "Gas fees spiked during peak congestion",
      "Regulatory clarity on staking is still pending in some jurisdictions",
    ],
    financials: {
      peRatio: null,
      eps: null,
      week52High: 4092.0,
      week52Low: 2111.0,
      revenueGrowthPercent: null,
      profitMarginPercent: null,
    },
    performance: {
      "1D": { changePercent: 2.03, data: [96, 96.8, 97.1, 97.9, 97.6, 98.4, 99.1, 102.03] },
      "1W": { changePercent: 5.8, data: [94, 95.2, 94.8, 96.5, 97.9, 99.0, 101.6, 105.8] },
      "1M": { changePercent: 13.4, data: [88, 90.5, 89.6, 93.2, 95.8, 98.4, 104.0, 113.4] },
      "1Y": { changePercent: 46.2, data: [68, 76, 72, 84, 92, 101, 112, 128, 146.2] },
    },
    news: [
      {
        id: "eth-news-1",
        headline: "Ethereum Layer-2 activity hits new all-time high",
        source: "The Block",
        publishedAt: "3 hr ago",
      },
      {
        id: "eth-news-2",
        headline: "Staking participation rate crosses key milestone",
        source: "CoinDesk",
        publishedAt: "2 days ago",
      },
    ],
    alerts: [],
  },
  {
    symbol: "SPY",
    name: "SPDR S&P 500 ETF Trust",
    category: "etf",
    currency: "USD",
    price: 592.13,
    changePercent: 0.42,
    changeValue: 2.48,
    marketCap: 545_000_000_000,
    volume: 61_300_000,
    aiSentimentScore: 60,
    sentiment: "neutral",
    recommendation: "Hold",
    recommendationConfidence: 65,
    movementSummary:
      "The S&P 500 ETF is tracking broad market gains as megacap technology names offset softer performance in defensive sectors.",
    bullishFactors: [
      "Breadth improving as more sectors participate in the rally",
      "Forward earnings estimates revised higher",
    ],
    bearishFactors: [
      "Valuation remains stretched versus historical average",
      "Concentration risk in top 10 holdings persists",
    ],
    financials: {
      peRatio: 24.8,
      eps: null,
      week52High: 601.34,
      week52Low: 481.8,
      revenueGrowthPercent: null,
      profitMarginPercent: null,
    },
    performance: {
      "1D": { changePercent: 0.42, data: [99, 99.3, 99.1, 99.6, 99.7, 99.9, 100.1, 100.42] },
      "1W": { changePercent: 1.1, data: [98, 98.4, 98.2, 98.7, 99.0, 99.4, 99.9, 101.1] },
      "1M": { changePercent: 2.6, data: [96, 97.0, 96.6, 97.8, 98.4, 99.1, 100.2, 102.6] },
      "1Y": { changePercent: 21.4, data: [80, 86, 90, 88, 94, 100, 108, 115, 121.4] },
    },
    news: [
      {
        id: "spy-news-1",
        headline: "S&P 500 breadth improves as rally widens beyond megacaps",
        source: "MarketWatch",
        publishedAt: "4 hr ago",
      },
      {
        id: "spy-news-2",
        headline: "Forward earnings estimates revised higher for Q1",
        source: "FactSet",
        publishedAt: "2 days ago",
      },
    ],
    alerts: [],
  },
  {
    symbol: "GLD",
    name: "SPDR Gold Shares",
    category: "commodity",
    currency: "USD",
    price: 243.1,
    changePercent: 0.18,
    changeValue: 0.44,
    marketCap: 78_000_000_000,
    volume: 8_100_000,
    aiSentimentScore: 63,
    sentiment: "bullish",
    recommendation: "Buy",
    recommendationConfidence: 66,
    movementSummary:
      "Gold edges higher as safe-haven demand persists alongside expectations for a slower pace of rate cuts.",
    bullishFactors: [
      "Central bank gold purchases remain near record levels",
      "Softening real yields support non-yielding assets",
    ],
    bearishFactors: [
      "A stronger dollar could cap further upside",
      "ETF outflows ticked up in the prior week",
    ],
    financials: {
      peRatio: null,
      eps: null,
      week52High: 267.45,
      week52Low: 187.62,
      revenueGrowthPercent: null,
      profitMarginPercent: null,
    },
    performance: {
      "1D": { changePercent: 0.18, data: [99.5, 99.6, 99.4, 99.7, 99.8, 99.9, 100.0, 100.18] },
      "1W": { changePercent: 0.9, data: [99, 99.2, 99.0, 99.4, 99.6, 99.8, 100.1, 100.9] },
      "1M": { changePercent: 2.1, data: [97, 97.6, 97.2, 98.1, 98.6, 99.2, 99.9, 102.1] },
      "1Y": { changePercent: 29.6, data: [82, 87, 91, 89, 95, 102, 110, 118, 129.6] },
    },
    news: [
      {
        id: "gld-news-1",
        headline: "Central banks add to gold reserves for a third straight quarter",
        source: "Reuters",
        publishedAt: "1 day ago",
      },
      {
        id: "gld-news-2",
        headline: "Real yields soften as rate-cut expectations shift",
        source: "Kitco",
        publishedAt: "3 days ago",
      },
    ],
    alerts: [],
  },
];

export function getAssetBySymbol(symbol: string) {
  return mockAssets.find((asset) => asset.symbol.toLowerCase() === symbol.toLowerCase());
}
