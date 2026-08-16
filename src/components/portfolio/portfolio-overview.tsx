"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { buildDeployableCapitalDashboardDisplay } from "@/features/deployable-capital/presentation";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import type { PortfolioHealth, PortfolioHealthState } from "@/features/portfolio-intelligence/v2-types";

const HEALTH_BADGE_VARIANT: Record<PortfolioHealthState, "profit" | "outline" | "loss" | "destructive"> = {
  HEALTHY: "profit",
  WATCH: "outline",
  NEEDS_ATTENTION: "loss",
  HIGH_RISK: "destructive",
};

/**
 * WAVJOR — Portfolio Page Redesign, Part 2.1 "Portfolio Overview".
 *
 * Replaces the old four-disconnected-`StatCard` grid (`portfolio-metrics.tsx`,
 * deleted) with ONE coherent surface — same card-free typography-and-dividers
 * language the Dashboard's `PortfolioSummary` already established, so a user
 * moving between the two never sees a different visual grammar for the same
 * numbers. TOTAL WALLET/TOTAL INVESTED/TOTAL P&L/HOLDINGS map 1:1 onto
 * `computePortfolioMetrics()`'s own canonical `totalBalance`/`totalCostBasis`/
 * `totalPnlValue`+`totalPnlPercent`/`holdings.length` — relabeled, never
 * redefined. Real numbers from `useLivePortfolio()`, the same hook every
 * other live-priced portfolio surface reads.
 *
 * `health` is NOT computed here — it arrives as a prop, composed once
 * server-side by `composePortfolioIntelligenceV2()`
 * (`features/portfolio-intelligence/service.ts`'s `getPortfolioPageData()`)
 * from real concentration/correlation/thesis/conflict evidence. This is the
 * ONE place that verdict is shown on this page; `WhatNeedsAttention`/
 * `PortfolioIntelligenceSection` never repeat it, they only explain it
 * further ("NO DUPLICATION").
 */
export function PortfolioOverview({
  health,
  deployableCapitalContext,
  className,
}: {
  health: PortfolioHealth;
  deployableCapitalContext?: DeployableCapitalContext | null;
  className?: string;
}) {
  const { holdings, metrics } = useLivePortfolio();
  const capitalDisplay = buildDeployableCapitalDashboardDisplay(deployableCapitalContext);
  const isPositive = metrics.totalPnlValue >= 0;

  if (holdings.length === 0) {
    return (
      <section className={cn("flex flex-col gap-2", className)}>
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">Portfolio Overview</p>
        <p className="text-foreground text-xl font-semibold">No holdings yet</p>
        <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
          Add a position to start tracking your real portfolio here.
        </p>
      </section>
    );
  }

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">Portfolio Overview</p>
        <Badge variant={HEALTH_BADGE_VARIANT[health.state]}>{health.headline}</Badge>
      </div>

      <p className="text-foreground/85 max-w-2xl text-sm leading-relaxed">{health.explanation}</p>

      <div className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-border/50 pt-4 sm:grid-cols-4">
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            Total Wallet
          </span>
          <span className="font-heading text-foreground text-xl font-semibold tabular-nums sm:text-2xl">
            {formatCurrency(metrics.totalBalance)}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            Total Invested
          </span>
          <span className="font-heading text-foreground text-xl font-semibold tabular-nums sm:text-2xl">
            {formatCurrency(metrics.totalCostBasis)}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            Total P&amp;L
          </span>
          <span
            className={cn(
              "font-heading text-xl font-semibold tabular-nums sm:text-2xl",
              isPositive ? "text-gain" : "text-loss",
            )}
          >
            {isPositive ? "+" : ""}
            {formatCurrency(metrics.totalPnlValue)}
            <span className="ml-1.5 text-sm font-medium">({formatPercent(metrics.totalPnlPercent)})</span>
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            Holdings
          </span>
          <span className="font-heading text-foreground text-xl font-semibold tabular-nums sm:text-2xl">
            {holdings.length}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-3 text-sm">
        <span className="text-muted-foreground text-xs">Available to invest</span>
        {capitalDisplay.status === "SET" ? (
          <span className="font-semibold tabular-nums">
            {formatCurrency(capitalDisplay.amount!)}
            {capitalDisplay.caption && (
              <span className="text-muted-foreground ml-1 text-xs font-normal">({capitalDisplay.caption})</span>
            )}
          </span>
        ) : (
          <span className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground font-medium">Not set</span>
            <Link
              href="/settings/investment-profile#deployable-capital"
              className="text-intelligence text-xs font-semibold hover:underline"
            >
              Set amount
            </Link>
          </span>
        )}
      </div>
    </section>
  );
}
