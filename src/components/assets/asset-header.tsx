import type { VariantProps } from "class-variance-authority";
import Link from "next/link";
import { Bell, Radar as RadarIcon } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { AddToPortfolioButton } from "@/components/assets/add-to-portfolio-button";
import { AssetPortfolioIndicator } from "@/components/assets/asset-portfolio-indicator";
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
  // Always-On Fix V1 Phase 15 — the audited bug: this badge used to read
  // `isUsMarketSessionOpen()` unconditionally, so a crypto asset page
  // showed "Markets closed" overnight/weekends purely because NYSE was
  // closed, even though crypto trades continuously. Crypto never uses US
  // equity-hours logic; every other category keeps the real session check.
  const isCrypto = detail.category === "crypto";
  const marketsOpen = isUsMarketSessionOpen();

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-bold">{detail.name}</h1>
          <Badge variant="outline">{detail.symbol}</Badge>
          <Badge variant="outline">{ASSET_CATEGORY_LABEL[detail.category]}</Badge>
          {detail.exchange && <Badge variant="outline">{detail.exchange}</Badge>}
          <AssetPortfolioIndicator symbol={detail.symbol} />
          {isCrypto ? (
            <Badge variant="profit">Trades 24/7</Badge>
          ) : (
            <Badge variant={marketsOpen ? "profit" : "outline"}>
              {marketsOpen ? "Markets open" : "Markets closed"}
            </Badge>
          )}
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
          <Link
            href={`/radar?symbol=${encodeURIComponent(detail.symbol)}`}
            className={buttonVariants({ variant: "outline" })}
          >
            <RadarIcon className="size-4" aria-hidden="true" />
            Examine in Radar
          </Link>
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
