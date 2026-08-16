"use client";

import { useEffect, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { Activity, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { getWatchlistIntelligenceAction } from "@/features/personal-intelligence/actions";
import type {
  PersonalIntelligenceSeverity,
  WatchlistIntelligence,
  WatchlistMover,
} from "@/features/personal-intelligence/types";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SEVERITY_VARIANT: Record<PersonalIntelligenceSeverity, BadgeVariant> = {
  risk: "loss",
  opportunity: "profit",
  info: "outline",
};

function MoverRow({ mover }: { mover: WatchlistMover }) {
  const isPositive = mover.changePercent >= 0;
  const Icon = isPositive ? TrendingUp : TrendingDown;
  const trendClass = isPositive ? "text-gain" : "text-loss";

  return (
    <div className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full",
            isPositive ? "bg-gain/10" : "bg-loss/10",
          )}
        >
          <Icon className={cn("size-4", trendClass)} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{mover.symbol}</p>
          <p className="text-muted-foreground truncate text-xs">{mover.name}</p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-medium tabular-nums">
          {formatCurrency(mover.price, { currency: mover.currency })}
        </p>
        <p className={cn("text-xs font-semibold tabular-nums", trendClass)}>
          {formatPercent(mover.changePercent)}
        </p>
      </div>
      <Badge variant={SEVERITY_VARIANT[mover.severity]} className="hidden shrink-0 sm:inline-flex">
        {isPositive ? "Opportunity" : "Risk"}
      </Badge>
    </div>
  );
}

/**
 * Personal Intelligence's Watchlist slice — deliberately laid out
 * differently from `/portfolio`'s What's Working/Hurting (a single
 * magnitude-sorted mover list + a recent-changes chip row, rather than a
 * two-column contributors/detractors split) so the two cards read as
 * distinct surfaces even though they share the same severity/badge
 * language. Reads
 * `useWatchlistStore` (existing store, unchanged) and calls
 * `getWatchlistIntelligenceAction`, which fetches live quotes + real
 * `watchlist_items.created_at` server-side — nothing here is client-fetched
 * or fabricated.
 */
export function WatchlistIntelligenceCard() {
  const symbols = useWatchlistStore((state) => state.symbols);
  const [intelligence, setIntelligence] = useState<WatchlistIntelligence | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getWatchlistIntelligenceAction({ symbols }).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setHasError(true);
      } else {
        setIntelligence(result.intelligence);
        setHasError(false);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [symbols]);

  if (isLoading) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </CardContent>
      </Card>
    );
  }

  if (hasError || !intelligence) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="text-primary size-4 shrink-0" aria-hidden="true" />
            Wavjor Watchlist Intelligence
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Activity}
            title="Intelligence unavailable"
            description="Watchlist intelligence couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  const hasSymbols = symbols.length > 0;
  const movers = [...intelligence.positiveMovers, ...intelligence.negativeMovers].sort(
    (a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent),
  );

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Activity className="text-primary size-4 shrink-0" aria-hidden="true" />
          Wavjor Watchlist Intelligence
        </CardTitle>
        <CardDescription>
          Significant moves and changes across the assets you&apos;re tracking.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!hasSymbols ? (
          <EmptyState
            icon={Activity}
            title="Nothing to watch yet"
            description="Add assets to your watchlist to see significant moves and changes here."
          />
        ) : (
          <div className="flex flex-col gap-6">
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                Significant movers
              </p>
              {movers.length === 0 ? (
                <p className="text-muted-foreground py-2 text-sm">
                  No significant moves across your watchlist right now.
                </p>
              ) : (
                <div className="divide-border/30 divide-y">
                  {movers.map((mover) => (
                    <MoverRow key={mover.symbol} mover={mover} />
                  ))}
                </div>
              )}
            </div>

            {intelligence.recentChanges.length > 0 && (
              <div>
                <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
                  Recent watchlist changes
                </p>
                <div className="flex flex-wrap gap-2">
                  {intelligence.recentChanges.map((change) => (
                    <span
                      key={change.symbol}
                      className="border-border/50 bg-muted/40 text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs"
                    >
                      <Plus className="size-3 shrink-0" aria-hidden="true" />
                      <span className="text-foreground font-medium">{change.symbol}</span>
                      {change.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
