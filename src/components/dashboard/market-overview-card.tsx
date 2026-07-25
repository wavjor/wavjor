import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkline } from "@/components/dashboard/sparkline";
import { cn, formatPercent } from "@/lib/utils";
import type { MarketInstrument } from "@/lib/mock-dashboard-data";

function formatPrice(instrument: MarketInstrument) {
  if (instrument.assetClass === "crypto") {
    return `$${instrument.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  return instrument.price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function MarketOverviewCard({ instruments }: { instruments: MarketInstrument[] }) {
  return (
    <Card className="col-span-full lg:col-span-3">
      <CardHeader>
        <CardTitle>Market overview</CardTitle>
        <CardDescription>Demo data — live feeds connect in a later phase.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="divide-border divide-y">
          {instruments.map((instrument) => {
            const isPositive = instrument.changePercent >= 0;
            const trendClass = isPositive ? "text-gain" : "text-loss";
            return (
              <div
                key={instrument.symbol}
                className="flex items-center gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="w-20 shrink-0">
                  <p className="text-sm font-semibold">{instrument.symbol}</p>
                  <p className="text-muted-foreground truncate text-xs">{instrument.name}</p>
                </div>
                <Sparkline
                  data={instrument.sparkline}
                  strokeClassName={trendClass}
                  className="h-8 w-20 shrink-0"
                />
                <div className="ml-auto text-right">
                  <p className="text-sm font-medium tabular-nums">{formatPrice(instrument)}</p>
                  <p className={cn("text-xs font-medium tabular-nums", trendClass)}>
                    {formatPercent(instrument.changePercent)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
