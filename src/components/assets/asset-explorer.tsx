"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { Plus, Search, Sparkles } from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatCompactNumber, formatCurrency, formatPercent } from "@/lib/utils";
import {
  ASSET_CATEGORY_LABEL,
  mockAssets,
  type AssetCategory,
  type AssetDetail,
} from "@/lib/mock-assets-data";
import type { MarketSentiment } from "@/lib/mock-dashboard-data";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { WatchlistToggleButton } from "@/components/watchlist/watchlist-toggle-button";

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

const CATEGORY_FILTERS: Array<{ value: AssetCategory | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "us-stock", label: ASSET_CATEGORY_LABEL["us-stock"] },
  { value: "bist", label: ASSET_CATEGORY_LABEL.bist },
  { value: "crypto", label: ASSET_CATEGORY_LABEL.crypto },
  { value: "etf", label: ASSET_CATEGORY_LABEL.etf },
  { value: "commodity", label: ASSET_CATEGORY_LABEL.commodity },
];

const SENTIMENT_FILTERS: Array<{ value: MarketSentiment | "all"; label: string }> = [
  { value: "all", label: "All sentiment" },
  { value: "bullish", label: "Bullish" },
  { value: "neutral", label: "Neutral" },
  { value: "bearish", label: "Bearish" },
];

function formatPrice(asset: AssetDetail) {
  return formatCurrency(asset.price, { currency: asset.currency });
}

/**
 * Client leaf for the /assets page — search, category pills, sentiment
 * filter, and a dense Bloomberg/Koyfin-style table. Row click and the
 * "Analyze" quick action both lead to /assets/[symbol]; the quick action
 * exists mainly so the navigation stays keyboard-reachable (a bare
 * `<tr onClick>` isn't).
 */
export function AssetExplorer() {
  const router = useRouter();
  const openAddModalForAsset = usePortfolioStore((state) => state.openAddModalForAsset);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<AssetCategory | "all">("all");
  const [sentiment, setSentiment] = useState<MarketSentiment | "all">("all");

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return mockAssets.filter((asset) => {
      const matchesQuery =
        !normalizedQuery ||
        asset.symbol.toLowerCase().includes(normalizedQuery) ||
        asset.name.toLowerCase().includes(normalizedQuery);
      const matchesCategory = category === "all" || asset.category === category;
      const matchesSentiment = sentiment === "all" || asset.sentiment === sentiment;
      return matchesQuery && matchesCategory && matchesSentiment;
    });
  }, [query, category, sentiment]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by symbol or name..."
            className="pl-8"
            aria-label="Search assets"
          />
        </div>
        <Select
          value={sentiment}
          onValueChange={(value) => setSentiment(value as MarketSentiment | "all")}
        >
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SENTIMENT_FILTERS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {CATEGORY_FILTERS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setCategory(option.value)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              category === option.value
                ? "border-primary/30 bg-primary/15 text-primary"
                : "border-border/50 bg-card/30 text-muted-foreground hover:bg-muted/40",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="bg-card/70 shadow-md overflow-hidden rounded-xl backdrop-blur-xl">
        {filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No assets found"
            description="Try a different search term or filter combination."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="border-border/30 hover:bg-transparent">
                <TableHead>Asset</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">24h Change</TableHead>
                <TableHead className="hidden text-right md:table-cell">Market Cap</TableHead>
                <TableHead className="hidden text-right md:table-cell">Volume</TableHead>
                <TableHead className="hidden md:table-cell">AI Sentiment</TableHead>
                <TableHead className="text-right">Quick action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((asset) => {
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
                    <TableCell className="text-muted-foreground hidden text-right md:table-cell">
                      {formatCompactNumber(asset.marketCap)}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right md:table-cell">
                      {formatCompactNumber(asset.volume)}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      <div className="flex items-center gap-2">
                        <Badge variant={SENTIMENT_VARIANT[asset.sentiment]}>
                          {SENTIMENT_LABEL[asset.sentiment]}
                        </Badge>
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {asset.aiSentimentScore}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <WatchlistToggleButton symbol={asset.symbol} variant="icon" />
                        <button
                          type="button"
                          aria-label={`Add ${asset.symbol} to portfolio`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openAddModalForAsset(asset.symbol);
                          }}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                        </button>
                        <Link
                          href={`/assets/${asset.symbol}`}
                          aria-label={`Analyze ${asset.symbol}`}
                          onClick={(event) => event.stopPropagation()}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <Sparkles className="size-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
