import { Bell } from "lucide-react";
import type { VariantProps } from "class-variance-authority";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sparkline } from "@/components/dashboard/sparkline";
import { CreateAlertModal } from "@/components/alerts/create-alert-modal";
import { cn, formatPercent } from "@/lib/utils";
import type { MarketSentiment, WatchlistItem } from "@/lib/mock-dashboard-data";
import { mockAssets } from "@/lib/mock-assets-data";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SENTIMENT_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

const SENTIMENT_VARIANT: Record<MarketSentiment, BadgeVariant> = {
  bullish: "profit",
  neutral: "outline",
  bearish: "loss",
};

function formatPrice(instrument: WatchlistItem) {
  if (instrument.assetClass === "crypto" || instrument.assetClass === "commodity") {
    return `$${instrument.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  return instrument.price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function MarketOverviewCard({
  instruments,
  title = "Market overview",
  description = "Demo data — live feeds connect in a later phase.",
  className,
}: {
  instruments: WatchlistItem[];
  title?: string;
  description?: string;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "bg-card/70 col-span-full shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg lg:col-span-3",
        className,
      )}
    >
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="divide-border/30 divide-y">
          {instruments.map((instrument, index) => {
            const isPositive = instrument.changePercent >= 0;
            const trendClass = isPositive ? "text-gain" : "text-loss";
            return (
              <div
                key={instrument.symbol}
                style={{ animationDelay: `${index * 60}ms` }}
                className="animate-in fade-in hover:bg-muted/40 -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors duration-500 first:pt-0 last:pb-0"
              >
                <div className="w-16 shrink-0 sm:w-20">
                  <p className="text-sm font-semibold">{instrument.symbol}</p>
                  <p className="text-muted-foreground truncate text-xs">{instrument.name}</p>
                </div>
                <Sparkline
                  data={instrument.sparkline}
                  strokeClassName={trendClass}
                  className="hidden h-8 w-16 shrink-0 sm:block"
                />
                <Badge
                  variant={SENTIMENT_VARIANT[instrument.sentiment]}
                  className="hidden shrink-0 md:inline-flex"
                >
                  {SENTIMENT_LABEL[instrument.sentiment]}
                </Badge>
                <div className="ml-auto min-w-0 text-right">
                  <p className="truncate text-sm font-medium tabular-nums">{formatPrice(instrument)}</p>
                  <p className={cn("truncate text-xs font-medium tabular-nums", trendClass)}>
                    {formatPercent(instrument.changePercent)}
                  </p>
                </div>
                {mockAssets.some((asset) => asset.symbol === instrument.symbol) && (
                  <CreateAlertModal
                    presetSymbol={instrument.symbol}
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Set an alert for ${instrument.symbol}`}
                        className="text-muted-foreground shrink-0"
                      >
                        <Bell className="size-3.5" aria-hidden="true" />
                      </Button>
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
