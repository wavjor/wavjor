"use client";

import { useEffect, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { Radar } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { getPersonalMarketInsightsAction } from "@/features/personal-intelligence/actions";
import type { PersonalMarketInsight } from "@/features/personal-intelligence/types";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const RELEVANCE_VARIANT: Record<PersonalMarketInsight["relevance"], BadgeVariant> = {
  portfolio: "signal",
  watchlist: "outline",
};

const RELEVANCE_LABEL: Record<PersonalMarketInsight["relevance"], string> = {
  portfolio: "Portfolio",
  watchlist: "Watchlist",
};

const ROW_CLASS =
  "hover:bg-muted/40 -mx-2 flex items-start gap-3 rounded-lg px-2 py-3 transition-colors duration-200 first:pt-0 last:pb-0";

/** Same link-vs-plain-row idiom as `NewsCard` (`components/news/news-card.tsx`) — a mock item's `url: "#"` stays non-navigable — plus a relevance badge `NewsCard` has no reason to carry. */
function InsightRow({ insight }: { insight: PersonalMarketInsight }) {
  const isLinkable = insight.url !== "#";

  const content = (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 text-sm font-semibold">{insight.headline}</p>
        <Badge variant={RELEVANCE_VARIANT[insight.relevance]} className="shrink-0">
          {RELEVANCE_LABEL[insight.relevance]}
        </Badge>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant="news" className="shrink-0">
          {insight.symbol}
        </Badge>
        <span className="text-muted-foreground text-xs">
          {insight.source} · {insight.publishedAt}
        </span>
      </div>
    </div>
  );

  if (isLinkable) {
    return (
      <a href={insight.url} target="_blank" rel="noopener noreferrer" className={cn(ROW_CLASS)}>
        {content}
      </a>
    );
  }

  return <div className={ROW_CLASS}>{content}</div>;
}

/**
 * Personal Intelligence's news slice — a compact, personally-filtered
 * subset, not a second `/news` feed: only articles that actually mention a
 * symbol in this user's own portfolio or watchlist, via the exact same
 * `searchNews()` (`lib/news-data.ts`) the global feed and Asset Detail's
 * "Related news" already use. Reads `usePortfolioStore`/`useWatchlistStore`
 * directly (not `useLivePortfolio()`) — only symbol/name are needed here,
 * no live price fetch.
 */
export function PersonalMarketInsightsCard() {
  const holdings = usePortfolioStore((state) => state.holdings);
  const watchlistSymbols = useWatchlistStore((state) => state.symbols);
  const [insights, setInsights] = useState<PersonalMarketInsight[] | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getPersonalMarketInsightsAction({
      portfolioHoldings: holdings.map((holding) => ({
        symbol: holding.symbol,
        name: holding.name,
      })),
      watchlistSymbols,
    }).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setHasError(true);
      } else {
        setInsights(result.insights);
        setHasError(false);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [holdings, watchlistSymbols]);

  if (isLoading) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radar className="text-primary size-4 shrink-0" aria-hidden="true" />
            Wavjor Market Intelligence
          </CardTitle>
          <CardDescription>These market developments are relevant to you.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </CardContent>
      </Card>
    );
  }

  if (hasError || !insights) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radar className="text-primary size-4 shrink-0" aria-hidden="true" />
            Wavjor Market Intelligence
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Radar}
            title="Insights unavailable"
            description="Personal market insights couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  const hasPersonalSymbols = holdings.length > 0 || watchlistSymbols.length > 0;

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Radar className="text-primary size-4 shrink-0" aria-hidden="true" />
          Wavjor Market Intelligence
        </CardTitle>
        <CardDescription>These market developments are relevant to you.</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasPersonalSymbols ? (
          <EmptyState
            icon={Radar}
            title="Nothing personal to show yet"
            description="Add a holding or watchlist symbol to see news relevant to what you actually track."
          />
        ) : insights.length === 0 ? (
          <EmptyState
            icon={Radar}
            title="No relevant news right now"
            description="Nothing recent for the assets you hold or watch — check back later."
          />
        ) : (
          <div className="divide-border/30 divide-y">
            {insights.map((insight) => (
              <InsightRow key={insight.id} insight={insight} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
