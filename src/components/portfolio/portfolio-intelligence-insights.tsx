"use client";

import { useEffect, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { Gauge, PieChart, ShieldAlert, TrendingDown, TrendingUp } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { getPortfolioIntelligenceAction } from "@/features/personal-intelligence/actions";
import type {
  PersonalIntelligenceSeverity,
  PortfolioIntelligence,
  PortfolioMover,
} from "@/features/personal-intelligence/types";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SEVERITY_VARIANT: Record<PersonalIntelligenceSeverity, BadgeVariant> = {
  risk: "loss",
  opportunity: "profit",
  info: "outline",
};

const SEVERITY_LABEL: Record<PersonalIntelligenceSeverity, string> = {
  risk: "Risk",
  opportunity: "Opportunity",
  info: "Watch",
};

function MoverRow({ mover, tone }: { mover: PortfolioMover; tone: "gain" | "loss" }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{mover.symbol}</p>
        <p className="text-muted-foreground truncate text-xs">{mover.name}</p>
      </div>
      <div className="shrink-0 text-right">
        <p
          className={cn(
            "text-sm font-medium tabular-nums",
            tone === "gain" ? "text-gain" : "text-loss",
          )}
        >
          {formatCurrency(mover.totalReturn)}
        </p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {formatPercent(mover.totalReturnPercent)} · {mover.weightPercent.toFixed(1)}% of portfolio
        </p>
      </div>
    </div>
  );
}

/**
 * Personal Intelligence's Portfolio slice — a distinct product surface from
 * `portfolio-insights.tsx`'s "AI portfolio optimizer" panel (that one is
 * generic `AiProvider` prose/keyFactors); this card is structured
 * contributors/detractors/concentration/risk data, computed by
 * `features/personal-intelligence/service.ts` from the same live holdings
 * `useLivePortfolio()` already provides everywhere else on this page.
 */
export function PortfolioIntelligenceInsights() {
  const { holdings, cashBalance, exchangeRates } = useLivePortfolio();
  const [intelligence, setIntelligence] = useState<PortfolioIntelligence | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getPortfolioIntelligenceAction({ holdings, cashBalance, exchangeRates }).then((result) => {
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
  }, [holdings, cashBalance, exchangeRates]);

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
            <Gauge className="text-primary size-4 shrink-0" aria-hidden="true" />
            Portfolio Intelligence
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Gauge}
            title="Intelligence unavailable"
            description="Portfolio intelligence couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  const hasHoldings = holdings.length > 0;

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="text-primary size-4 shrink-0" aria-hidden="true" />
          Portfolio Intelligence
        </CardTitle>
        <CardDescription>
          Contributors, detractors, and concentration read from your real holdings.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!hasHoldings ? (
          <EmptyState
            icon={Gauge}
            title="No holdings yet"
            description="Add a position to see contributors, detractors, and risk observations."
          />
        ) : (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2">
              <div>
                <div className="text-muted-foreground mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                  <TrendingUp className="text-gain size-3.5 shrink-0" aria-hidden="true" />
                  Top contributors
                </div>
                {intelligence.topContributors.length === 0 ? (
                  <p className="text-muted-foreground py-2 text-sm">
                    No gaining positions right now.
                  </p>
                ) : (
                  <div className="divide-border/30 divide-y">
                    {intelligence.topContributors.map((mover) => (
                      <MoverRow key={mover.symbol} mover={mover} tone="gain" />
                    ))}
                  </div>
                )}
              </div>
              <div>
                <div className="text-muted-foreground mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                  <TrendingDown className="text-loss size-3.5 shrink-0" aria-hidden="true" />
                  Top detractors
                </div>
                {intelligence.topDetractors.length === 0 ? (
                  <p className="text-muted-foreground py-2 text-sm">
                    No losing positions right now.
                  </p>
                ) : (
                  <div className="divide-border/30 divide-y">
                    {intelligence.topDetractors.map((mover) => (
                      <MoverRow key={mover.symbol} mover={mover} tone="loss" />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {intelligence.concentration.length > 0 && (
              <div>
                <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                  <PieChart className="size-3.5 shrink-0" aria-hidden="true" />
                  Concentration insights
                </div>
                <div className="flex flex-col gap-2">
                  {intelligence.concentration.map((insight) => (
                    <div key={insight.label} className="flex items-start gap-2">
                      <Badge
                        variant={SEVERITY_VARIANT[insight.severity]}
                        className="mt-0.5 shrink-0"
                      >
                        {SEVERITY_LABEL[insight.severity]}
                      </Badge>
                      <p className="text-muted-foreground text-sm leading-relaxed">
                        {insight.description}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {intelligence.riskObservations.length > 0 && (
              <div>
                <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
                  <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                  Risk observations
                </div>
                <div className="flex flex-col gap-2">
                  {intelligence.riskObservations.map((observation) => (
                    <div key={observation.label} className="flex items-start gap-2">
                      <Badge
                        variant={SEVERITY_VARIANT[observation.severity]}
                        className="mt-0.5 shrink-0"
                      >
                        {SEVERITY_LABEL[observation.severity]}
                      </Badge>
                      <p className="text-muted-foreground text-sm leading-relaxed">
                        {observation.description}
                      </p>
                    </div>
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
