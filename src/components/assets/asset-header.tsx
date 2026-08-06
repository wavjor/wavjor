import type { VariantProps } from "class-variance-authority";
import { Bell } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AddToPortfolioButton } from "@/components/assets/add-to-portfolio-button";
import { WatchlistToggleButton } from "@/components/watchlist/watchlist-toggle-button";
import { CreateAlertModal } from "@/components/alerts/create-alert-modal";
import { ASSET_CATEGORY_LABEL } from "@/lib/mock-assets-data";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import {
  isUsMarketSessionOpen,
  type AssetDetailSummary,
  type MarketSentiment,
} from "@/lib/market-data";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SENTIMENT_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

const SENTIMENT_TONE: Record<MarketSentiment, BadgeVariant> = {
  bullish: "profit",
  neutral: "outline",
  bearish: "loss",
};

/**
 * Every action here reuses an existing, real system — no fake buttons:
 * `AddToPortfolioButton` opens the same `AddPositionModal` the Portfolio
 * page uses, `WatchlistToggleButton` reads/writes the same `useWatchlistStore`
 * + `addWatchlistSymbol`/`removeWatchlistSymbol` actions as `/watchlist`,
 * and `CreateAlertModal` (with `presetSymbol`) is the same modal `/alerts`
 * uses, just pre-filled with this asset's symbol.
 */
export function AssetHeader({ detail }: { detail: AssetDetailSummary }) {
  const isPositive = detail.changePercent >= 0;
  const trendClass = isPositive ? "text-gain" : "text-loss";
  const changeValue = (detail.price * detail.changePercent) / 100;
  const marketsOpen = isUsMarketSessionOpen();

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-bold">{detail.name}</h1>
          <Badge variant="outline">{detail.symbol}</Badge>
          <Badge variant="outline">{ASSET_CATEGORY_LABEL[detail.category]}</Badge>
          {detail.exchange && <Badge variant="outline">{detail.exchange}</Badge>}
          <Badge variant={marketsOpen ? "profit" : "outline"}>
            {marketsOpen ? "Markets open" : "Markets closed"}
          </Badge>
        </div>
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="text-3xl font-bold tabular-nums">
            {formatCurrency(detail.price, { currency: detail.currency })}
          </span>
          <span className={cn("text-sm font-semibold tabular-nums", trendClass)}>
            {isPositive ? "+" : ""}
            {formatCurrency(changeValue, { currency: detail.currency })} (
            {formatPercent(detail.changePercent)})
          </span>
        </div>
      </div>
      <div className="flex flex-col items-start gap-3 sm:items-end">
        <div className="flex flex-wrap items-center gap-2">
          <AddToPortfolioButton symbol={detail.symbol} />
          <WatchlistToggleButton symbol={detail.symbol} />
          <CreateAlertModal
            presetSymbol={detail.symbol}
            trigger={
              <Button variant="outline">
                <Bell className="size-4" aria-hidden="true" />
                Create alert
              </Button>
            }
          />
        </div>
        <div className="border-border/40 bg-card/70 flex flex-col items-start gap-1.5 rounded-xl border p-4 shadow-md backdrop-blur-xl sm:items-end">
          <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            Sentiment
          </span>
          <Badge variant={SENTIMENT_TONE[detail.sentiment]} className="text-sm">
            {SENTIMENT_LABEL[detail.sentiment]}
          </Badge>
        </div>
      </div>
    </div>
  );
}
