"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { VariantProps } from "class-variance-authority";
import { ArrowRight, Eye, Plus, X } from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatPercent } from "@/lib/utils";
import { mockAssets, type AssetDetail } from "@/lib/mock-assets-data";
import type { MarketSentiment } from "@/lib/mock-dashboard-data";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { removeWatchlistSymbol } from "@/features/watchlist/actions";

const SENTIMENT_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

const SENTIMENT_VARIANT: Record<MarketSentiment, VariantProps<typeof badgeVariants>["variant"]> = {
  bullish: "profit",
  neutral: "outline",
  bearish: "loss",
};

function formatPrice(asset: AssetDetail) {
  if (asset.category === "crypto" || asset.category === "commodity") {
    return `$${asset.price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  }
  return asset.price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Resolves each tracked symbol against `mockAssets` — the watchlist store
 * only holds symbols, not the underlying data, so this is where the two
 * meet. Every symbol here always resolves since add-symbol-popover only
 * offers real mock assets.
 */
export function WatchlistTable() {
  const router = useRouter();
  const symbols = useWatchlistStore((state) => state.symbols);
  const removeSymbol = useWatchlistStore((state) => state.removeSymbol);
  const openAddModalForAsset = usePortfolioStore((state) => state.openAddModalForAsset);

  const watched = symbols
    .map((symbol) => mockAssets.find((asset) => asset.symbol === symbol))
    .filter((asset): asset is AssetDetail => Boolean(asset));

  async function handleRemove(asset: AssetDetail) {
    const result = await removeWatchlistSymbol({ symbol: asset.symbol });
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    removeSymbol(asset.symbol);
    toast.success(`${asset.symbol} removed from watchlist`);
  }

  if (watched.length === 0) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardContent>
          <EmptyState
            icon={Eye}
            title="Your watchlist is empty"
            description="Track assets to see their price, change, and AI sentiment here."
            action={
              <Link href="/assets" className={buttonVariants({ variant: "default" })}>
                Explore assets
              </Link>
            }
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow className="border-border/30 hover:bg-transparent">
              <TableHead>Asset</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">24h Change</TableHead>
              <TableHead className="hidden md:table-cell">Sentiment</TableHead>
              <TableHead className="text-right">Quick action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {watched.map((asset) => {
              const isPositive = asset.changePercent >= 0;
              const trendClass = isPositive ? "text-gain" : "text-loss";
              return (
                <TableRow
                  key={asset.symbol}
                  onClick={() => router.push(`/assets/${asset.symbol}`)}
                  className="border-border/30 hover:bg-muted/30 cursor-pointer"
                >
                  <TableCell className="max-w-32 sm:max-w-none">
                    <p className="truncate text-sm font-semibold">{asset.symbol}</p>
                    <p className="text-muted-foreground truncate text-xs">{asset.name}</p>
                  </TableCell>
                  <TableCell className="text-right font-medium">{formatPrice(asset)}</TableCell>
                  <TableCell className={cn("text-right font-medium", trendClass)}>
                    {formatPercent(asset.changePercent)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Badge variant={SENTIMENT_VARIANT[asset.sentiment]}>
                      {SENTIMENT_LABEL[asset.sentiment]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          openAddModalForAsset(asset.symbol);
                        }}
                        aria-label={`Add ${asset.symbol} to portfolio`}
                        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                      </button>
                      <Link
                        href={`/assets/${asset.symbol}`}
                        aria-label={`View ${asset.symbol} details`}
                        onClick={(event) => event.stopPropagation()}
                        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                      >
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleRemove(asset);
                        }}
                        aria-label={`Remove ${asset.symbol} from watchlist`}
                        className={cn(
                          buttonVariants({ variant: "ghost", size: "icon-sm" }),
                          "hover:bg-loss/10 hover:text-loss",
                        )}
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
