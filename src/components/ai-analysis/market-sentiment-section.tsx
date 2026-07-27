import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AIInsightCard } from "@/components/dashboard/ai-insight-card";
import { cn } from "@/lib/utils";
import { computeMarketSentimentDistribution } from "@/lib/market-sentiment";
import type { MarketSentiment } from "@/lib/mock-dashboard-data";

const SENTIMENT_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

const SEGMENT_CLASS: Record<MarketSentiment, string> = {
  bullish: "bg-gain",
  neutral: "bg-muted-foreground/40",
  bearish: "bg-loss",
};

/**
 * A single bullish/neutral/bearish meter bar — same visual language as
 * `allocation-bar.tsx` — computed live from every tracked mock asset's own
 * sentiment. The AI summary below it reuses the existing `AIInsightCard`
 * rather than a third rebuild of the same summary+highlights pattern.
 */
export function MarketSentimentSection() {
  const distribution = computeMarketSentimentDistribution();

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
        <CardHeader>
          <CardTitle>Macro sentiment meter</CardTitle>
          <CardDescription>Bullish vs. bearish read across every tracked asset.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="border-border/30 flex h-3 w-full overflow-hidden rounded-full border">
            {distribution.map((bucket) => (
              <div
                key={bucket.sentiment}
                style={{ width: `${bucket.percent}%` }}
                className={cn(
                  "h-full first:rounded-l-full last:rounded-r-full",
                  SEGMENT_CLASS[bucket.sentiment],
                )}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {distribution.map((bucket) => (
              <div key={bucket.sentiment} className="flex items-center gap-2 text-sm">
                <span
                  aria-hidden="true"
                  className={cn("size-2.5 shrink-0 rounded-full", SEGMENT_CLASS[bucket.sentiment])}
                />
                <span className="text-muted-foreground">{SENTIMENT_LABEL[bucket.sentiment]}</span>
                <span className="font-semibold tabular-nums">{bucket.percent.toFixed(0)}%</span>
                <span className="text-muted-foreground text-xs">
                  · {bucket.avgConfidence}% avg. confidence
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <AIInsightCard />
    </div>
  );
}
