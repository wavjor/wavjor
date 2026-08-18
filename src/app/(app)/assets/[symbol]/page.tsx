import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AssetHeader } from "@/components/assets/asset-header";
import { AssetPriceChart } from "@/components/assets/asset-price-chart";
import { AssetFinancialsTable } from "@/components/assets/asset-financials-table";
import { AssetRatiosGrid } from "@/components/assets/asset-ratios-grid";
import { AssetCompanyInfo } from "@/components/assets/asset-company-info";
import { AssetAiAnalysis } from "@/components/assets/asset-ai-analysis";
import { AssetNotFound } from "@/components/assets/asset-not-found";
import { TrackRecentlyViewed } from "@/components/assets/track-recently-viewed";
import { NewsList } from "@/components/news/news-list";
import { formatCompactNumber, formatCurrency, formatPercent } from "@/lib/utils";
import { getAssetDetail } from "@/lib/market-data";
import { getNewsForSymbol } from "@/lib/news-data";
import { analyzeAsset } from "@/features/ai-analysis/service";
import type { AiAnalysisResult } from "@/features/ai-analysis/types";

type PageParams = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { symbol } = await params;
  const detail = await getAssetDetail(symbol);
  return { title: detail ? `${detail.symbol} · ${detail.name}` : "Asset not found" };
}

/**
 * One `getAssetDetail()` call (quote/profile + ratios + financials + chart,
 * all cached together for 120s) and one `getNewsForSymbol()` call feed
 * every tab below — no tab does its own fetch, so switching tabs is a
 * pure client-side visibility toggle (`Tabs`), never a new request. A
 * failure in any one enrichment (financials/ratios/company profile) only
 * ever shows as "—"/an empty state in that section — none of them can
 * take the Chart or the rest of the page down with them, since
 * `getAssetDetail()` resolves each independently and never throws.
 */
export default async function AssetDetailPage({ params }: PageParams) {
  const { symbol } = await params;
  const detail = await getAssetDetail(symbol);

  if (!detail) {
    return <AssetNotFound />;
  }

  const news = await getNewsForSymbol(detail.symbol, 6);
  const analysis = await getAssetAnalysis(detail);

  return (
    <div className="flex flex-col gap-6">
      <TrackRecentlyViewed symbol={detail.symbol} />
      <Link
        href="/assets"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1.5 text-sm transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back to Asset Explorer
      </Link>

      <AssetHeader detail={detail} />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="financials">Financials</TabsTrigger>
          <TabsTrigger value="ratios">Ratios</TabsTrigger>
          <TabsTrigger value="news">News</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-6">
          {/* Final Design Implementation Pass — decision-first: Wavjor's
              analysis leads the page, the price chart follows rather than
              opening with a giant chart. Same components, same data, just
              reordered. */}
          <AssetAiAnalysis analysis={analysis} />

          <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
            <CardHeader>
              <CardTitle>Price chart</CardTitle>
              <CardDescription>Live daily pricing from Financial Modeling Prep.</CardDescription>
            </CardHeader>
            <CardContent>
              <AssetPriceChart
                data={detail.chart}
                currentPrice={detail.price}
                currency={detail.currency}
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <StatCard
              label="P/E ratio"
              value={detail.peRatio !== null ? detail.peRatio.toFixed(1) : "—"}
            />
            <StatCard
              label="EPS"
              value={
                detail.eps !== null
                  ? formatCurrency(detail.eps, { currency: detail.currency })
                  : "—"
              }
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
              value={
                detail.revenueGrowth !== null ? formatPercent(detail.revenueGrowth * 100) : "—"
              }
            />
            <StatCard
              label="Profit margin"
              value={
                detail.profitMargin !== null ? `${(detail.profitMargin * 100).toFixed(1)}%` : "—"
              }
            />
          </div>

          <AssetCompanyInfo detail={detail} />

          <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
            <CardHeader>
              <CardTitle>Recent news</CardTitle>
              <CardDescription>Latest headlines for {detail.symbol}.</CardDescription>
            </CardHeader>
            <CardContent>
              <NewsList
                items={news.slice(0, 3)}
                emptyDescription="Headlines will appear here once available."
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="financials">
          <AssetFinancialsTable financials={detail.financials} currency={detail.currency} />
        </TabsContent>

        <TabsContent value="ratios">
          <AssetRatiosGrid detail={detail} />
        </TabsContent>

        <TabsContent value="news">
          <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
            <CardHeader>
              <CardTitle>Related news</CardTitle>
              <CardDescription>Headlines for {detail.symbol}.</CardDescription>
            </CardHeader>
            <CardContent>
              <NewsList items={news} emptyDescription="No headlines available right now." />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * `analyzeAsset()` (the deterministic provider today) has no realistic
 * failure mode — no I/O, no external call — but the interface is designed
 * so a future OpenAI provider *can* throw (rate limit, network, quota), so
 * this stays defensive: a failure renders the AI section's own "Analysis
 * unavailable" state instead of taking down the rest of the page.
 */
async function getAssetAnalysis(
  detail: NonNullable<Awaited<ReturnType<typeof getAssetDetail>>>,
): Promise<AiAnalysisResult | null> {
  try {
    return await analyzeAsset({
      symbol: detail.symbol,
      name: detail.name,
      price: detail.price,
      changePercent: detail.changePercent,
      currency: detail.currency,
      volume: detail.volume,
      peRatio: detail.peRatio,
      revenueGrowth: detail.revenueGrowth,
      profitMargin: detail.profitMargin,
      debtToEquity: detail.debtToEquity,
      currentRatio: detail.currentRatio,
      revenue: detail.financials?.revenue ?? null,
      netIncome: detail.financials?.netIncome ?? null,
    });
  } catch {
    return null;
  }
}
