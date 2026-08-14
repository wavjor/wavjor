"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import {
  deriveRiskExplanation,
  riskPresentationTier,
  type RiskPresentationTier,
} from "@/lib/portfolio-metrics";
import type { BackgroundMonitoringStatus } from "@/features/background-intelligence/types";
import { buildDeployableCapitalDashboardDisplay } from "@/features/deployable-capital/presentation";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";

const RISK_BADGE_LABEL: Record<RiskPresentationTier, string> = {
  LOW: "Low risk",
  MODERATE: "Moderate risk",
  HIGH: "High risk",
  VERY_HIGH: "Very high risk",
};

/** Reuses the same fintech-semantic badge presets every other Dashboard surface already uses (`while-you-were-away.tsx`'s `ATTENTION_BADGE_VARIANT`) — risk color only where it's meaningful, never a fifth ad hoc palette. */
const RISK_BADGE_VARIANT: Record<
  RiskPresentationTier,
  "profit" | "outline" | "loss" | "destructive"
> = {
  LOW: "profit",
  MODERATE: "outline",
  HIGH: "loss",
  VERY_HIGH: "destructive",
};

/**
 * "Portfolio Right Now" — the Dashboard's top status surface, an open
 * financial command surface, not a boxed card (see the Dashboard rebuild's
 * "card philosophy": no `<Card>` wrapper here at all, just typography and
 * dividers). Real `totalBalance`/`totalPnlValue`/cash/holdings/`dailyChange`
 * from `useLivePortfolio()` — same hook every other dashboard surface reads,
 * so numbers always agree.
 *
 * Deliberately renders NO performance chart: this app doesn't store real
 * historical portfolio snapshots yet, and a prior version's illustrative/
 * mock-shaped line (`mockPortfolioPerformance`, `lib/mock-dashboard-data.ts`)
 * rendered convincingly enough to be mistaken for genuine portfolio history —
 * an unacceptable trust gap for a financial product. That mock data/type
 * still exists in `lib/mock-dashboard-data.ts` (untouched, in case another
 * surface wants it) but nothing here imports it. When real portfolio history
 * exists, a real chart can replace this gap — not before.
 *
 * `monitoringStatus` is passed down from `page.tsx`'s single
 * `getBackgroundIntelligenceAction()` call (shared with `WhileYouWereAway`/
 * `WavjorWatching`) — this component never triggers its own Background
 * Intelligence read. The risk badge/why-sentence are deterministic,
 * evidence-backed derivations of `metrics`/`holdings`
 * (`riskPresentationTier`/`deriveRiskExplanation`, `lib/portfolio-metrics.ts`)
 * — never an AI call, never a second Brain run.
 */
export function PortfolioCommand({
  className,
  monitoringStatus,
  deployableCapitalContext,
}: {
  className?: string;
  monitoringStatus: BackgroundMonitoringStatus;
  /** Cash / Deployable Capital V1 — Phase 24: replaces the old `cashBalance`-driven "Cash" stat, which had no real write path and was always $0 for real users (see the feature's final report). `undefined`/`null` renders the same honest "Not set" state as `UNKNOWN`. */
  deployableCapitalContext?: DeployableCapitalContext | null;
}) {
  const { holdings, metrics, dailyChange } = useLivePortfolio();
  const capitalDisplay = buildDeployableCapitalDashboardDisplay(deployableCapitalContext);

  const isPositive = metrics.totalPnlValue >= 0;
  const riskTier = riskPresentationTier(metrics.riskRating, metrics.diversificationIndex);
  const riskExplanation = useMemo(
    () => deriveRiskExplanation(holdings, metrics),
    [holdings, metrics],
  );
  const isDailyChangePositive = (dailyChange.changeValue ?? 0) >= 0;

  if (holdings.length === 0) {
    return (
      <section className={cn("flex flex-col gap-2", className)}>
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
          Your portfolio
        </p>
        <p className="text-foreground text-xl font-semibold">No holdings yet</p>
        <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
          Add a position to start tracking your real portfolio value here.
        </p>
      </section>
    );
  }

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            Portfolio right now
          </p>
          <p className="font-heading text-foreground text-[30px] leading-none font-semibold tabular-nums sm:text-[34px]">
            {formatCurrency(metrics.totalBalance)}
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 sm:justify-end">
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              Today
            </span>
            {dailyChange.status === "AVAILABLE" &&
            dailyChange.changeValue !== null &&
            dailyChange.changePercent !== null ? (
              <span
                className={cn(
                  "text-sm font-semibold tabular-nums",
                  isDailyChangePositive ? "text-gain" : "text-loss",
                )}
              >
                {isDailyChangePositive ? "+" : ""}
                {formatCurrency(dailyChange.changeValue)} (
                {formatPercent(dailyChange.changePercent)})
              </span>
            ) : (
              <span className="text-muted-foreground text-xs">
                {dailyChange.status === "LIMITED" ? "Limited coverage" : "Unavailable"}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              All time
            </span>
            <span
              className={cn(
                "text-sm font-semibold tabular-nums",
                isPositive ? "text-gain" : "text-loss",
              )}
            >
              {isPositive ? "+" : ""}
              {formatCurrency(metrics.totalPnlValue)} ({formatPercent(metrics.totalPnlPercent)})
            </span>
          </div>
        </div>
      </div>

      <div className="border-border/50 flex flex-wrap items-center gap-3 border-t pt-3">
        <Badge variant={RISK_BADGE_VARIANT[riskTier]}>{RISK_BADGE_LABEL[riskTier]}</Badge>
        <p className="text-muted-foreground max-w-lg text-sm leading-relaxed">
          {riskExplanation.text}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 text-sm">
        <span className="flex items-baseline gap-1.5">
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
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">Holdings</span>
          <span className="font-semibold tabular-nums">{holdings.length}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">Diversification</span>
          <span className="font-semibold tabular-nums">{metrics.diversificationIndex}/100</span>
        </span>
        {monitoringStatus.monitoredAssetCount > 0 && (
          <span className="text-muted-foreground text-xs">
            {monitoringStatus.monitoredAssetCount} asset
            {monitoringStatus.monitoredAssetCount === 1 ? "" : "s"} monitored
          </span>
        )}
      </div>
    </section>
  );
}
