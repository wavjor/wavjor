import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkline } from "@/components/dashboard/sparkline";
import { cn, formatPercent } from "@/lib/utils";
import { mockGlobalMarkets, type MarketTicker } from "@/lib/mock-dashboard-data";

function formatTickerPrice(ticker: MarketTicker) {
  if (ticker.assetClass === "crypto" || ticker.assetClass === "commodity") {
    return `$${ticker.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  return ticker.price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * A compact global-market ticker grid — deliberately not another row-list
 * like `MarketOverviewCard` (the personal Watchlist); this is market
 * context, not something the user is tracking.
 */
export function MarketPulse({ className }: { className?: string }) {
  return (
    <Card
      className={cn(
        "bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg",
        className,
      )}
    >
      <CardHeader>
        <CardTitle>Market pulse</CardTitle>
        <CardDescription>
          Global indices, crypto and commodities — demo data for now.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
          {mockGlobalMarkets.map((ticker) => {
            const isPositive = ticker.changePercent >= 0;
            const toneClass = isPositive ? "text-gain" : "text-loss";
            return (
              <div key={ticker.symbol} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{ticker.symbol}</p>
                  <span className={cn("text-xs font-medium tabular-nums", toneClass)}>
                    {formatPercent(ticker.changePercent)}
                  </span>
                </div>
                <p className="text-muted-foreground truncate text-xs">{ticker.name}</p>
                <Sparkline data={ticker.sparkline} strokeClassName={toneClass} className="h-6" />
                <p className="text-sm font-medium tabular-nums">{formatTickerPrice(ticker)}</p>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
