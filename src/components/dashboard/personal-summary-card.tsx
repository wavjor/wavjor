"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Circle, ListChecks, Sparkles, TriangleAlert } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import type { VariantProps } from "class-variance-authority";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { getPersonalSummaryAction } from "@/features/personal-intelligence/actions";
import type {
  PersonalIntelligenceSeverity,
  PersonalSummaryItem,
} from "@/features/personal-intelligence/types";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SEVERITY_ICON: Record<PersonalIntelligenceSeverity, typeof Sparkles> = {
  opportunity: Sparkles,
  risk: TriangleAlert,
  info: Circle,
};

const SEVERITY_ICON_CLASS: Record<PersonalIntelligenceSeverity, string> = {
  opportunity: "text-gain",
  risk: "text-loss",
  info: "text-muted-foreground",
};

const SEVERITY_TAG_LABEL: Record<PersonalIntelligenceSeverity, string> = {
  opportunity: "Opportunity",
  risk: "Risk",
  info: "Watch",
};

const SEVERITY_TAG_VARIANT: Record<PersonalIntelligenceSeverity, BadgeVariant> = {
  opportunity: "profit",
  risk: "loss",
  info: "outline",
};

function SummaryItemRow({ item }: { item: PersonalSummaryItem }) {
  const Icon = SEVERITY_ICON[item.severity];
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <Icon
        className={cn("mt-0.5 size-4 shrink-0", SEVERITY_ICON_CLASS[item.severity])}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold">{item.title}</p>
          {item.symbol && (
            <Badge variant="outline" className="shrink-0">
              {item.symbol}
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground mt-0.5 text-sm leading-relaxed">{item.description}</p>
      </div>
      <Badge variant={SEVERITY_TAG_VARIANT[item.severity]} className="mt-0.5 shrink-0">
        {SEVERITY_TAG_LABEL[item.severity]}
      </Badge>
    </div>
  );
}

/**
 * The Wavjor Today composite — "What matters to me today?" A
 * distinct product surface from `AIInsightCard` (that one is a single
 * AI-provider read on portfolio holdings only); this card is a
 * deterministic, prioritized shortlist pulled from all three Personal
 * Intelligence services (Portfolio/Watchlist Intelligence + Personal Market
 * Insights) via one composite server action. Reads `useLivePortfolio()`
 * (same live-priced holdings `/portfolio`'s Portfolio Overview uses, so the
 * numbers agree) and `useWatchlistStore` — no new client state.
 */
export function PersonalSummaryCard() {
  const { holdings, cashBalance, exchangeRates } = useLivePortfolio();
  const watchlistSymbols = useWatchlistStore((state) => state.symbols);
  const [items, setItems] = useState<PersonalSummaryItem[] | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getPersonalSummaryAction({ holdings, cashBalance, exchangeRates, watchlistSymbols }).then(
      (result) => {
        if (cancelled) return;
        if ("error" in result) {
          setHasError(true);
        } else {
          setItems(result.summary.items);
          setHasError(false);
        }
        setIsLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [holdings, cashBalance, exchangeRates, watchlistSymbols]);

  if (isLoading) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="text-primary size-4 shrink-0" aria-hidden="true" />
            Wavjor Today
          </CardTitle>
          <CardDescription>What matters to me today?</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </CardContent>
      </Card>
    );
  }

  if (hasError || !items) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="text-primary size-4 shrink-0" aria-hidden="true" />
            Wavjor Today
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={ListChecks}
            title="Summary unavailable"
            description="Your personal summary couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="text-primary size-4 shrink-0" aria-hidden="true" />
          Wavjor Today
        </CardTitle>
        <CardDescription>What matters to me today?</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Nothing significant requires your attention right now."
            description="Your portfolio and watchlist look steady — check back later for new signals."
          />
        ) : (
          <div className="divide-border/30 divide-y">
            {items.map((item, index) => (
              <SummaryItemRow key={`${item.category}-${index}`} item={item} />
            ))}
          </div>
        )}
      </CardContent>
      {items.length > 0 && (
        <CardFooter className="border-border/30 bg-transparent">
          <p className="text-muted-foreground text-xs">
            Based on your portfolio, watchlist and relevant market activity.
          </p>
        </CardFooter>
      )}
    </Card>
  );
}
