"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Eye } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import type { MarketQuote } from "@/lib/market-data";
import { useWatchlistStore } from "@/stores/watchlist-store";

const MAX_ROWS = 5;

function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 px-2 py-3">
      <div className="min-w-0 flex-1">
        <Skeleton className="h-4 w-14" />
        <Skeleton className="mt-1.5 h-3 w-24" />
      </div>
      <div className="shrink-0 text-right">
        <Skeleton className="ml-auto h-4 w-16" />
        <Skeleton className="mt-1.5 ml-auto h-3 w-10" />
      </div>
    </div>
  );
}

/**
 * Real watchlist symbols from `useWatchlistStore` (hydrated from Supabase by
 * `AppDataHydrator` in `(app)/layout.tsx`) — this component only adds a live
 * price fetch on top, same `/api/market-data` proxy `WatchlistTable`
 * (`/watchlist`) and `useLivePortfolio` use, just capped to the first
 * `MAX_ROWS` symbols for the dashboard's compact view.
 */
export function DashboardWatchlistCard() {
  const allSymbols = useWatchlistStore((state) => state.symbols);
  const symbols = useMemo(() => allSymbols.slice(0, MAX_ROWS), [allSymbols]);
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

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Watchlist</CardTitle>
          <CardDescription>Assets you&apos;re tracking.</CardDescription>
        </div>
        <Link
          href="/watchlist"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0")}
        >
          View all
        </Link>
      </CardHeader>
      <CardContent>
        {symbols.length === 0 ? (
          <EmptyState
            icon={Eye}
            title="Add assets to your watchlist"
            description="Track assets to see their price and change here."
            action={
              <Link href="/assets" className={buttonVariants({ variant: "default" })}>
                Explore assets
              </Link>
            }
          />
        ) : (
          <div className="divide-border/30 divide-y">
            {isLoading
              ? symbols.map((symbol) => <SkeletonRow key={symbol} />)
              : symbols.map((symbol) => {
                  const quote = quotes[symbol];
                  const isPositive = (quote?.changePercent ?? 0) >= 0;
                  const trendClass = isPositive ? "text-gain" : "text-loss";
                  return (
                    <Link
                      key={symbol}
                      href={`/assets/${symbol}`}
                      className="hover:bg-muted/40 focus-visible:ring-ring -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors first:pt-0 last:pb-0 focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{symbol}</p>
                        <p className="text-muted-foreground truncate text-xs">
                          {quote?.name ?? "—"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-medium tabular-nums">
                          {quote ? formatCurrency(quote.price, { currency: quote.currency }) : "—"}
                          {quote?.isSimulated && (
                            <span
                              className="text-muted-foreground/60 ml-1 align-top text-[9px] font-semibold tracking-wide uppercase"
                              title="Live price temporarily unavailable — showing a simulated estimate"
                            >
                              sim
                            </span>
                          )}
                        </p>
                        <p className={cn("text-xs font-medium tabular-nums", trendClass)}>
                          {quote ? formatPercent(quote.changePercent) : "—"}
                        </p>
                      </div>
                    </Link>
                  );
                })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
