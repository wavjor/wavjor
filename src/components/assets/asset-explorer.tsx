"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { Plus, Search, Sparkles } from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCompactNumber, formatCurrency, formatPercent } from "@/lib/utils";
import { ASSET_CATEGORY_LABEL, type AssetCategory } from "@/lib/mock-assets-data";
import type { MarketSentiment } from "@/lib/mock-dashboard-data";
import type { LiveAssetSummary } from "@/lib/market-data";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { useRecentlyViewedStore } from "@/stores/recently-viewed-store";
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

type ExplorerCategory = AssetCategory | "all" | "recently-viewed";

const CATEGORY_FILTERS: Array<{ value: ExplorerCategory; label: string }> = [
  { value: "all", label: "Popular" },
  { value: "us-stock", label: ASSET_CATEGORY_LABEL["us-stock"] },
  { value: "bist", label: ASSET_CATEGORY_LABEL.bist },
  { value: "crypto", label: ASSET_CATEGORY_LABEL.crypto },
  { value: "etf", label: ASSET_CATEGORY_LABEL.etf },
  { value: "commodity", label: ASSET_CATEGORY_LABEL.commodity },
  { value: "recently-viewed", label: "Recently viewed" },
];

const SENTIMENT_FILTERS: Array<{ value: MarketSentiment | "all"; label: string }> = [
  { value: "all", label: "All sentiment" },
  { value: "bullish", label: "Bullish" },
  { value: "neutral", label: "Neutral" },
  { value: "bearish", label: "Bearish" },
];

function formatPrice(asset: LiveAssetSummary) {
  return formatCurrency(asset.price, { currency: asset.currency });
}

function SkeletonRow() {
  return (
    <TableRow className="border-border/30 hover:bg-transparent">
      <TableCell>
        <Skeleton className="h-4 w-16" />
        <Skeleton className="mt-1.5 h-3 w-28" />
      </TableCell>
      <TableCell className="text-right">
        <Skeleton className="ml-auto h-4 w-14" />
      </TableCell>
      <TableCell className="text-right">
        <Skeleton className="ml-auto h-4 w-12" />
      </TableCell>
      <TableCell className="hidden text-right md:table-cell">
        <Skeleton className="ml-auto h-4 w-16" />
      </TableCell>
      <TableCell className="hidden text-right md:table-cell">
        <Skeleton className="ml-auto h-4 w-14" />
      </TableCell>
      <TableCell className="hidden md:table-cell">
        <Skeleton className="h-5 w-20 rounded-full" />
      </TableCell>
      <TableCell className="text-right">
        <Skeleton className="ml-auto h-6 w-16" />
      </TableCell>
    </TableRow>
  );
}

/**
 * Client leaf for the /assets page — search, category pills, sentiment
 * filter, and a dense Bloomberg/Koyfin-style table. Row click and the
 * "Analyze" quick action both lead to /assets/[symbol]; the quick action
 * exists mainly so the navigation stays keyboard-reachable (a bare
 * `<tr onClick>` isn't).
 *
 * Data is live from `/api/fmp/popular` (a proxy over the Market Data
 * Service). Two modes, both server-driven — no client-side text filtering
 * over a stale list: with no search text, refetches `getPopularAssets()`
 * whenever the category pill changes (browse mode); once the debounced
 * search box has text, refetches `searchLiveAssets()` instead (a live FMP
 * symbol search, not a filter over whatever category was already loaded),
 * so typing "SOL" finds Solana even while a different category pill is
 * selected. Category/sentiment then apply as a client-side filter over
 * whichever result set is currently loaded. `/assets/[symbol]` (the detail
 * page) reads live from `getAssetDetail`, so any symbol this list surfaces
 * resolves there too.
 */
const SEARCH_DEBOUNCE_MS = 300;

export function AssetExplorer() {
  const router = useRouter();
  const openAddModalForAsset = usePortfolioStore((state) => state.openAddModalForAsset);
  const recentlyViewedSymbols = useRecentlyViewedStore((state) => state.symbols);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [category, setCategory] = useState<ExplorerCategory>("all");
  const [sentiment, setSentiment] = useState<MarketSentiment | "all">("all");
  const [assets, setAssets] = useState<LiveAssetSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);

    // "Recently viewed" isn't a real server-side category — `/api/fmp/popular`
    // has no concept of it. Reuses the SAME `?query=` live-search endpoint
    // (searchLiveAssets) once per tracked symbol instead of a new backend
    // route: bounded to at most `MAX_RECENTLY_VIEWED` (10) requests, fired
    // only when a user explicitly picks this filter, each already covered by
    // that route's own 300s cache.
    if (!debouncedQuery && category === "recently-viewed") {
      if (recentlyViewedSymbols.length === 0) {
        setAssets([]);
        setIsLoading(false);
        return;
      }
      Promise.all(
        recentlyViewedSymbols.map((symbol) =>
          fetch(`/api/fmp/popular?query=${encodeURIComponent(symbol)}`)
            .then((response) => (response.ok ? response.json() : null))
            .then((data): LiveAssetSummary | null => data?.assets?.[0] ?? null)
            .catch(() => null),
        ),
      ).then((results) => {
        if (cancelled) return;
        setAssets(results.filter((asset): asset is LiveAssetSummary => asset !== null));
        setIsLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const url = debouncedQuery
      ? `/api/fmp/popular?query=${encodeURIComponent(debouncedQuery)}`
      : `/api/fmp/popular?category=${encodeURIComponent(category)}`;
    fetch(url)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled) {
          setAssets(data?.assets ?? []);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAssets([]);
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [category, debouncedQuery, recentlyViewedSymbols]);

  const filtered = useMemo(() => {
    return assets.filter((asset) => {
      const matchesCategory =
        category === "all" || category === "recently-viewed" || asset.category === category;
      const matchesSentiment = sentiment === "all" || asset.sentiment === sentiment;
      return matchesCategory && matchesSentiment;
    });
  }, [assets, category, sentiment]);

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
          <SelectTrigger className="w-full sm:w-44" aria-label="Filter by AI sentiment">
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

      <div className="bg-card/70 overflow-hidden rounded-xl shadow-md backdrop-blur-xl">
        {!isLoading && filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title={
              category === "recently-viewed"
                ? "You haven't viewed any assets yet."
                : "No assets found"
            }
            description={
              category === "recently-viewed"
                ? "Open an asset's detail page and it will show up here."
                : "Try a different search term or filter combination."
            }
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
              {isLoading
                ? Array.from({ length: 8 }, (_, index) => <SkeletonRow key={index} />)
                : filtered.map((asset) => {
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
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatPrice(asset)}
                        </TableCell>
                        <TableCell
                          className={cn("text-right font-medium tabular-nums", trendClass)}
                        >
                          {formatPercent(asset.changePercent)}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden text-right tabular-nums md:table-cell">
                          {asset.marketCap > 0 ? formatCompactNumber(asset.marketCap) : "—"}
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden text-right md:table-cell">
                          {asset.volume > 0 ? formatCompactNumber(asset.volume) : "—"}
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
