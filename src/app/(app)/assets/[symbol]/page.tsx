import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Newspaper, Zap } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { AssetPriceChart } from "@/components/assets/asset-price-chart";
import { AssetNotFound } from "@/components/assets/asset-not-found";
import { AddToPortfolioButton } from "@/components/assets/add-to-portfolio-button";
import { WatchlistToggleButton } from "@/components/watchlist/watchlist-toggle-button";
import { cn, formatCompactNumber, formatCurrency, formatPercent } from "@/lib/utils";
import { getAssetDetail, type MarketSentiment } from "@/lib/market-data";
import type { VariantProps } from "class-variance-authority";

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

type PageParams = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { symbol } = await params;
  const detail = await getAssetDetail(symbol);
  return { title: detail ? `${detail.symbol} · ${detail.name}` : "Asset not found" };
}

export default async function AssetDetailPage({ params }: PageParams) {
  const { symbol } = await params;
  const detail = await getAssetDetail(symbol);

  if (!detail) {
    return <AssetNotFound />;
  }

  const isPositive = detail.changePercent >= 0;
  const trendClass = isPositive ? "text-gain" : "text-loss";
  const changeValue = (detail.price * detail.changePercent) / 100;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/assets"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to Asset Explorer
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-2xl font-bold">{detail.name}</h1>
            <Badge variant="outline">{detail.symbol}</Badge>
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums">
              {formatCurrency(detail.price, { currency: detail.currency })}
            </span>
            <span className={cn("text-sm font-semibold tabular-nums", trendClass)}>
              {formatCurrency(changeValue, { currency: detail.currency })} (
              {formatPercent(detail.changePercent)})
            </span>
          </div>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <AddToPortfolioButton symbol={detail.symbol} />
            <WatchlistToggleButton symbol={detail.symbol} />
          </div>
          <div className="border-border/40 bg-card/70 flex flex-col items-start gap-1.5 rounded-xl border p-4 backdrop-blur-xl sm:items-end">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Sentiment
            </span>
            <Badge variant={SENTIMENT_TONE[detail.sentiment]} className="text-sm">
              {SENTIMENT_LABEL[detail.sentiment]}
            </Badge>
          </div>
        </div>
      </div>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>Price chart</CardTitle>
          <CardDescription>Live daily pricing from Financial Modeling Prep.</CardDescription>
        </CardHeader>
        <CardContent>
          <AssetPriceChart data={detail.chart} currentPrice={detail.price} currency={detail.currency} />
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="text-gold size-4 shrink-0" aria-hidden="true" />
            Why is it moving?
          </CardTitle>
          <CardDescription>AI-generated movement analysis for {detail.symbol}.</CardDescription>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Zap}
            title="Not connected yet"
            description="AI-generated movement analysis will appear here once this feature is connected."
          />
        </CardContent>
      </Card>

      <div>
        <h2 className="text-muted-foreground mb-3 text-xs font-semibold tracking-wide uppercase">
          Financials &amp; ratios
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="P/E ratio" value={detail.peRatio !== null ? detail.peRatio.toFixed(1) : "—"} />
          <StatCard
            label="EPS"
            value={detail.eps !== null ? formatCurrency(detail.eps, { currency: detail.currency }) : "—"}
          />
          <StatCard label="Market cap" value={formatCompactNumber(detail.marketCap)} />
          <StatCard
            label="52W range"
            value={
              detail.yearLow !== null && detail.yearHigh !== null
                ? `${detail.yearLow.toFixed(0)}–${detail.yearHigh.toFixed(0)}`
                : "—"
            }
          />
          <StatCard
            label="Revenue growth"
            value={detail.revenueGrowth !== null ? formatPercent(detail.revenueGrowth * 100) : "—"}
          />
          <StatCard
            label="Profit margin"
            value={detail.profitMargin !== null ? `${(detail.profitMargin * 100).toFixed(1)}%` : "—"}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="bg-card/70 shadow-md backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Related news</CardTitle>
            <CardDescription>AI-curated headlines for {detail.symbol}.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={Newspaper}
              title="No news yet"
              description="Headlines will appear here once this is connected."
            />
          </CardContent>
        </Card>

        <Card className="bg-card/70 shadow-md backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Smart alerts</CardTitle>
            <CardDescription>AI-triggered alerts for {detail.symbol}.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={Zap}
              title="No active alerts"
              description="AI-triggered alerts for this asset will appear here."
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
