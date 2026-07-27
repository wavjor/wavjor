import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Info, Newspaper, TrendingDown, TrendingUp, Zap, type LucideIcon } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/empty-state";
import { AssetPriceChart } from "@/components/assets/asset-price-chart";
import { AddToPortfolioButton } from "@/components/assets/add-to-portfolio-button";
import { WatchlistToggleButton } from "@/components/watchlist/watchlist-toggle-button";
import { cn, formatCompactNumber, formatCurrency, formatPercent } from "@/lib/utils";
import {
  getAssetBySymbol,
  type AssetAlertSeverity,
  type AssetRecommendation,
} from "@/lib/mock-assets-data";
import type { VariantProps } from "class-variance-authority";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const RECOMMENDATION_TONE: Record<AssetRecommendation, BadgeVariant> = {
  "Strong Buy": "profit",
  Buy: "profit",
  Hold: "outline",
  Sell: "loss",
  "Strong Sell": "loss",
};

const ALERT_TONE: Record<AssetAlertSeverity, { icon: LucideIcon; className: string }> = {
  opportunity: { icon: TrendingUp, className: "bg-gain/10 text-gain" },
  risk: { icon: AlertTriangle, className: "bg-loss/10 text-loss" },
  info: { icon: Info, className: "bg-primary/10 text-primary" },
};

type PageParams = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { symbol } = await params;
  const asset = getAssetBySymbol(symbol);
  return { title: asset ? `${asset.symbol} · ${asset.name}` : "Asset not found" };
}

export default async function AssetDetailPage({ params }: PageParams) {
  const { symbol } = await params;
  const asset = getAssetBySymbol(symbol);

  if (!asset) notFound();

  const isPositive = asset.changePercent >= 0;
  const trendClass = isPositive ? "text-gain" : "text-loss";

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
            <h1 className="font-heading text-2xl font-bold">{asset.name}</h1>
            <Badge variant="outline">{asset.symbol}</Badge>
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums">
              {formatCurrency(asset.price, { currency: asset.currency })}
            </span>
            <span className={cn("text-sm font-semibold tabular-nums", trendClass)}>
              {formatCurrency(asset.changeValue, { currency: asset.currency })} (
              {formatPercent(asset.changePercent)})
            </span>
          </div>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <AddToPortfolioButton symbol={asset.symbol} />
            <WatchlistToggleButton symbol={asset.symbol} />
          </div>
          <div className="border-border/40 bg-card/70 flex flex-col items-start gap-1.5 rounded-xl border p-4 backdrop-blur-xl sm:items-end">
            <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              AI Recommendation
            </span>
            <div className="flex items-center gap-2">
              <Badge variant={RECOMMENDATION_TONE[asset.recommendation]} className="text-sm">
                {asset.recommendation}
              </Badge>
              <span className="text-gold text-glow-gold text-sm font-semibold tabular-nums">
                {asset.recommendationConfidence}% confidence
              </span>
            </div>
          </div>
        </div>
      </div>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle>Price chart</CardTitle>
          <CardDescription>Demo data — live pricing connects in a later phase.</CardDescription>
        </CardHeader>
        <CardContent>
          <AssetPriceChart
            performance={asset.performance}
            currentPrice={asset.price}
            currency={asset.currency}
          />
        </CardContent>
      </Card>

      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="text-gold size-4 shrink-0" aria-hidden="true" />
            Why is it moving?
          </CardTitle>
          <CardDescription>{asset.movementSummary}</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-gain text-xs font-semibold tracking-wide uppercase">Bullish factors</p>
            <ul className="flex flex-col gap-2">
              {asset.bullishFactors.map((factor) => (
                <li key={factor} className="text-muted-foreground flex items-start gap-2 text-sm">
                  <TrendingUp className="text-gain mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {factor}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-loss text-xs font-semibold tracking-wide uppercase">Bearish factors</p>
            <ul className="flex flex-col gap-2">
              {asset.bearishFactors.map((factor) => (
                <li key={factor} className="text-muted-foreground flex items-start gap-2 text-sm">
                  <TrendingDown className="text-loss mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {factor}
                </li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>

      <div>
        <h2 className="text-muted-foreground mb-3 text-xs font-semibold tracking-wide uppercase">
          Financials &amp; ratios
        </h2>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="P/E ratio" value={asset.financials.peRatio?.toFixed(1) ?? "—"} />
          <StatCard
            label="EPS"
            value={
              asset.financials.eps !== null
                ? formatCurrency(asset.financials.eps, { currency: asset.currency })
                : "—"
            }
          />
          <StatCard label="Market cap" value={formatCompactNumber(asset.marketCap)} />
          <StatCard
            label="52W range"
            value={`${asset.financials.week52Low.toFixed(0)}–${asset.financials.week52High.toFixed(0)}`}
          />
          <StatCard
            label="Revenue growth"
            value={
              asset.financials.revenueGrowthPercent !== null
                ? formatPercent(asset.financials.revenueGrowthPercent)
                : "—"
            }
          />
          <StatCard
            label="Profit margin"
            value={
              asset.financials.profitMarginPercent !== null
                ? `${asset.financials.profitMarginPercent.toFixed(1)}%`
                : "—"
            }
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="bg-card/70 shadow-md backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Related news</CardTitle>
            <CardDescription>AI-curated headlines for {asset.symbol}.</CardDescription>
          </CardHeader>
          <CardContent>
            {asset.news.length === 0 ? (
              <EmptyState
                icon={Newspaper}
                title="No news yet"
                description="Headlines will appear here once this is connected."
              />
            ) : (
              <div className="divide-border/30 divide-y">
                {asset.news.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <p className="text-sm leading-relaxed">{item.headline}</p>
                    <span className="text-muted-foreground shrink-0 text-[11px] whitespace-nowrap">
                      {item.publishedAt}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="bg-card/70 shadow-md backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Smart alerts</CardTitle>
            <CardDescription>AI-triggered alerts for {asset.symbol}.</CardDescription>
          </CardHeader>
          <CardContent>
            {asset.alerts.length === 0 ? (
              <EmptyState
                icon={Zap}
                title="No active alerts"
                description="AI-triggered alerts for this asset will appear here."
              />
            ) : (
              <div className="divide-border/30 divide-y">
                {asset.alerts.map((alert) => {
                  const tone = ALERT_TONE[alert.severity];
                  const Icon = tone.icon;
                  return (
                    <div key={alert.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full",
                          tone.className,
                        )}
                      >
                        <Icon className="size-3.5" aria-hidden="true" />
                      </span>
                      <div className="flex flex-col gap-0.5">
                        <p className="text-sm font-semibold">{alert.title}</p>
                        <p className="text-muted-foreground text-xs leading-relaxed">
                          {alert.description}
                        </p>
                      </div>
                      <span className="text-muted-foreground ml-auto shrink-0 text-[10px] whitespace-nowrap">
                        {alert.triggeredAt}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
