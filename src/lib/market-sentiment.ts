import { mockAssets } from "@/lib/mock-assets-data";
import type { MarketSentiment } from "@/lib/mock-dashboard-data";

export type SentimentDistribution = {
  sentiment: MarketSentiment;
  count: number;
  percent: number;
  avgConfidence: number;
};

/**
 * Derives Bullish/Neutral/Bearish distribution from the real per-asset
 * sentiment + AI score already on every entry in mockAssets — not arbitrary
 * numbers invented for this page.
 */
export function computeMarketSentimentDistribution(): SentimentDistribution[] {
  const buckets: Record<MarketSentiment, { count: number; totalConfidence: number }> = {
    bullish: { count: 0, totalConfidence: 0 },
    neutral: { count: 0, totalConfidence: 0 },
    bearish: { count: 0, totalConfidence: 0 },
  };

  for (const asset of mockAssets) {
    buckets[asset.sentiment].count += 1;
    buckets[asset.sentiment].totalConfidence += asset.aiSentimentScore;
  }

  const total = mockAssets.length;

  return (["bullish", "neutral", "bearish"] as const).map((sentiment) => {
    const bucket = buckets[sentiment];
    return {
      sentiment,
      count: bucket.count,
      percent: total > 0 ? (bucket.count / total) * 100 : 0,
      avgConfidence: bucket.count > 0 ? Math.round(bucket.totalConfidence / bucket.count) : 0,
    };
  });
}
