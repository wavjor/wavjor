"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { VariantProps } from "class-variance-authority";
import { ArrowRight, Eye, Plus, X } from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import type { MarketQuote, MarketSentiment } from "@/lib/market-data";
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
 * The watchlist store only holds symbols, not price data — live quotes
 * (with `name`/`currency`/`sentiment`, see `MarketQuote`) come from
 * `/api/market-data`, the same proxy route `useLivePortfolio` uses, so no
 * duplicate route was needed for this. A symbol not yet resolved by the
 * fetch (first render, or one FMP has no data for) falls back to showing
 * the bare symbol with "—" stats rather than being dropped from the list.
 */
export function WatchlistTable() {
  const router = useRouter();
  const symbols = useWatchlistStore((state) => state.symbols);
  const removeSymbol = useWatchlistStore((state) => state.removeSymbol);
  const openAddModalForAsset = usePortfolioStore((state) => state.openAddModalForAsset);
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (symbols.length === 0) {
      setQuotes({});
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    fetch(`/api/market-data?symbols=${encodeURIComponent(symbols.join(","))}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled) {
          setQuotes(data?.quotes ?? {});
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [symbols]);

  async function handleRemove(symbol: string) {
    const result = await removeWatchlistSymbol({ symbol });
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    removeSymbol(symbol);
    toast.success(`${symbol} removed from watchlist`);
  }

  if (symbols.length === 0) {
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
            {isLoading
              ? symbols.map((symbol) => <SkeletonRow key={symbol} />)
              : symbols.map((symbol) => {
                  const quote = quotes[symbol];
                  const isPositive = (quote?.changePercent ?? 0) >= 0;
                  const trendClass = isPositive ? "text-gain" : "text-loss";
                  return (
                    <TableRow
                      key={symbol}
                      onClick={() => router.push(`/assets/${symbol}`)}
                      className="border-border/30 hover:bg-muted/30 cursor-pointer"
                    >
                      <TableCell className="max-w-32 sm:max-w-none">
                        <p className="truncate text-sm font-semibold">{symbol}</p>
                        <p className="text-muted-foreground truncate text-xs">
                          {quote?.name ?? "—"}
                        </p>
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {quote ? formatCurrency(quote.price, { currency: quote.currency }) : "—"}
                        {quote?.isSimulated && (
                          <span
                            className="text-muted-foreground/60 ml-1 align-top text-[9px] font-semibold tracking-wide uppercase"
                            title="Live price temporarily unavailable — showing a simulated estimate"
                          >
                            sim
                          </span>
                        )}
                      </TableCell>
                      <TableCell className={cn("text-right font-medium tabular-nums", trendClass)}>
                        {quote ? formatPercent(quote.changePercent) : "—"}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {quote ? (
                          <Badge variant={SENTIMENT_VARIANT[quote.sentiment]}>
                            {SENTIMENT_LABEL[quote.sentiment]}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openAddModalForAsset(symbol);
                            }}
                            aria-label={`Add ${symbol} to portfolio`}
                            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                          <Link
                            href={`/assets/${symbol}`}
                            aria-label={`View ${symbol} details`}
                            onClick={(event) => event.stopPropagation()}
                            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                          >
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleRemove(symbol);
                            }}
                            aria-label={`Remove ${symbol} from watchlist`}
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
