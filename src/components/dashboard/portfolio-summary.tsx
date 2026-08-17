"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import type { BackgroundMonitoringStatus } from "@/features/background-intelligence/types";
import { buildDeployableCapitalDashboardDisplay } from "@/features/deployable-capital/presentation";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";

/**
 * WAVJOR — Dashboard Portfolio Summary + Portfolio Intelligence V2, Part 1.
 *
 * ONE coherent "what do I have?" surface — not four floating stat cards
 * (that pattern still exists deliberately on `/portfolio`, `portfolio-metrics.tsx`,
 * a full detailed tracker page this task explicitly leaves untouched). No
 * `<Card>` wrapper here at all, just typography and dividers, matching the
 * Dashboard rebuild's established card-free philosophy.
 *
 * TOTAL WALLET / TOTAL INVESTED / TOTAL P&L / HOLDINGS map 1:1 onto
 * `computePortfolioMetrics()`'s own canonical `totalBalance`/`totalCostBasis`/
 * `totalPnlValue`+`totalPnlPercent`/`holdings.length` — this component
 * relabels, it never redefines. Real `totalBalance`/`totalPnlValue`/cash/
 * holdings/`dailyChange` from `useLivePortfolio()` — same hook every other
 * Dashboard surface reads, so numbers always agree.
 *
 * The old inline risk badge/why-sentence (`riskPresentationTier`/
 * `deriveRiskExplanation`) and diversification's raw N/100 number both moved
 * to `/portfolio`'s Portfolio Overview + Portfolio Structure — Portfolio
 * Page Redesign's Part 1 ("Dashboard Cleanup") removed the Dashboard's own
 * copy of Portfolio Health/Needs Attention/Structure/Watching entirely
 * ("NO DUPLICATION": Dashboard answers "what's happening right now?",
 * `/portfolio` answers "what does it mean and what should I watch?"). This
 * component only ever shows the four canonical totals + available cash —
 * never a second, competing health verdict.
 *
 * Deliberately renders NO performance chart: this app doesn't store real
 * historical portfolio snapshots yet, and a prior version's illustrative/
 * mock-shaped line rendered convincingly enough to be mistaken for genuine
 * portfolio history — an unacceptable trust gap for a financial product.
 *
 * `monitoringStatus` is passed down from `page.tsx`'s single
 * `getBackgroundIntelligenceAction()` call (shared with other Dashboard
 * surfaces) — this component never triggers its own Background Intelligence
 * read.
 */
export function PortfolioSummary({
  className,
  monitoringStatus,
  deployableCapitalContext,
}: {
  className?: string;
  monitoringStatus: BackgroundMonitoringStatus;
  /** Cash / Deployable Capital V1 — Phase 24: replaces the old `cashBalance`-driven "Cash" stat, which had no real write path and was always $0 for real users (see the feature's final report). `undefined`/`null` renders the same honest "Not set" state as `UNKNOWN`. */
  deployableCapitalContext?: DeployableCapitalContext | null;
}) {
  const t = useTranslations("dashboard");
  const tCommon = useTranslations("common");
  const { holdings, metrics, dailyChange } = useLivePortfolio();
  const capitalDisplay = buildDeployableCapitalDashboardDisplay(deployableCapitalContext);

  const isPositive = metrics.totalPnlValue >= 0;
  const isDailyChangePositive = (dailyChange.changeValue ?? 0) >= 0;

  if (holdings.length === 0) {
    return (
      <section className={cn("flex flex-col gap-2", className)}>
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">{t("portfolioSummaryLabel")}</p>
        <p className="text-foreground text-xl font-semibold">{t("noHoldingsTitle")}</p>
        <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
          {t("noHoldingsDescription")}
        </p>
        <Link
          href="/portfolio"
          className="text-intelligence inline-flex w-fit items-center gap-1 text-xs font-semibold"
        >
          {t("openPortfolio")}
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
        </Link>
      </section>
    );
  }

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">{t("portfolioSummaryLabel")}</p>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1.5">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            {t("totalWallet")}
          </span>
          <p className="font-heading text-foreground text-[30px] leading-none font-semibold tabular-nums sm:text-[34px]">
            {formatCurrency(metrics.totalBalance)}
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 sm:justify-end">
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              {t("todayLabel")}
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
                {dailyChange.status === "LIMITED" ? t("limitedCoverage") : tCommon("unavailable")}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              {t("totalPnl")}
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

      <div className="border-border/50 flex flex-wrap items-center gap-x-6 gap-y-1.5 border-t pt-3 text-sm">
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">{t("totalInvested")}</span>
          <span className="font-semibold tabular-nums">{formatCurrency(metrics.totalCostBasis)}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">{t("holdingsLabel")}</span>
          <span className="font-semibold tabular-nums">{holdings.length}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">{t("availableToInvest")}</span>
          {capitalDisplay.status === "SET" ? (
            <span className="font-semibold tabular-nums">
              {formatCurrency(capitalDisplay.amount!)}
              {capitalDisplay.caption && (
                <span className="text-muted-foreground ml-1 text-xs font-normal">({capitalDisplay.caption})</span>
              )}
            </span>
          ) : (
            <span className="flex items-baseline gap-1.5">
              <span className="text-muted-foreground font-medium">{t("notSet")}</span>
              <Link
                href="/settings/investment-profile#deployable-capital"
                className="text-intelligence text-xs font-semibold hover:underline"
              >
                {t("setAmount")}
              </Link>
            </span>
          )}
        </span>
        {monitoringStatus.monitoredAssetCount > 0 && (
          <span className="text-muted-foreground text-xs">
            {t("assetsMonitored", { count: monitoringStatus.monitoredAssetCount })}
          </span>
        )}
      </div>

      <div className="flex justify-end text-xs">
        <Link
          href="/portfolio"
          className="text-intelligence inline-flex shrink-0 items-center gap-1 font-semibold"
        >
          {t("openPortfolioForFullAnalysis")}
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
