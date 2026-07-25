/**
 * Placeholder content for the dashboard until Phase 2 (market data) and
 * Phase 3 (portfolios) ship real data. Shaped to match what those layers
 * will eventually return, so the components consuming it don't need to
 * change — only the data source does.
 */

export type AssetClass = "index" | "crypto" | "equity";

export type MarketInstrument = {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  price: number;
  changePercent: number;
  sparkline: number[];
};

export const mockMarketOverview: MarketInstrument[] = [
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
    name: "Nasdaq 100",
    assetClass: "index",
    price: 20734.11,
    changePercent: 0.68,
    sparkline: [97, 97.4, 98.1, 97.8, 98.6, 99.2, 99.0, 99.7, 100.2, 100.5, 100.9, 101.6],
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
    symbol: "ETH",
    name: "Ethereum",
    assetClass: "crypto",
    price: 3381.2,
    changePercent: 2.03,
    sparkline: [96, 96.8, 97.1, 97.9, 97.6, 98.4, 99.1, 99.6, 100.2, 100.8, 101.5, 102.0],
  },
  {
    symbol: "AAPL",
    name: "Apple Inc.",
    assetClass: "equity",
    price: 233.77,
    changePercent: 0.91,
    sparkline: [98.5, 98.9, 98.6, 99.2, 99.5, 99.3, 99.8, 100.1, 100.4, 100.7, 100.9, 100.91],
  },
  {
    symbol: "NVDA",
    name: "NVIDIA Corp.",
    assetClass: "equity",
    price: 142.18,
    changePercent: -0.34,
    sparkline: [100.5, 100.2, 100.6, 100.1, 99.8, 100.0, 99.7, 99.9, 99.6, 99.7, 99.65, 99.66],
  },
];

export type PortfolioSummary = {
  totalValue: number;
  dayChangeValue: number;
  dayChangePercent: number;
  sparkline: number[];
  allocation: { label: string; percent: number }[];
};

export const mockPortfolioSummary: PortfolioSummary = {
  totalValue: 128450.32,
  dayChangeValue: 1284.55,
  dayChangePercent: 1.01,
  sparkline: [96, 96.8, 96.4, 97.2, 97.6, 97.3, 98.1, 98.6, 98.4, 99.0, 99.5, 100.0, 100.6, 101.0],
  allocation: [
    { label: "Equities", percent: 58 },
    { label: "Crypto", percent: 27 },
    { label: "Cash", percent: 15 },
  ],
};

export const mockAiInsight = {
  generatedAt: "Today, 09:32",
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
