"use client";

import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { computeDeployableCash } from "@/features/portfolio/position-math";

/**
 * Today Experience V1 (Phase 5) — metrics integrated near the greeting, not
 * a separate boxed KPI grid. Reuses `useLivePortfolio()` (the same live-
 * priced hook every other real-numbers surface in this app reads) and the
 * store's ledger-backed `cashBalance`/`reservedCash` (Phase 1/2) for
 * deployable cash — no new computation, no reinvented deployable-cash
 * concept.
 */
export function TodayMetrics() {
  const { metrics, dailyChange } = useLivePortfolio();
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const deployableCash = computeDeployableCash(cashBalance, reservedCash);

  const isTotalPositive = metrics.totalPnlValue >= 0;
  const dailyAvailable = dailyChange.status === "AVAILABLE";
  const isDailyPositive = (dailyChange.changeValue ?? 0) >= 0;

  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
          Total money
        </span>
        <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
          {formatCurrency(metrics.totalBalance)}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
          Deployable cash
        </span>
        <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
          {formatCurrency(deployableCash)}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
          Today&apos;s P&amp;L
        </span>
        <span
          className={cn(
            "font-heading text-lg font-semibold tabular-nums",
            dailyAvailable
              ? isDailyPositive
                ? "text-gain"
                : "text-loss"
              : "text-muted-foreground",
          )}
        >
          {dailyAvailable
            ? `${isDailyPositive ? "+" : ""}${formatCurrency(dailyChange.changeValue!)} (${formatPercent(dailyChange.changePercent!)})`
            : "Not available"}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
          Total P&amp;L
        </span>
        <span
          className={cn(
            "font-heading text-lg font-semibold tabular-nums",
            isTotalPositive ? "text-gain" : "text-loss",
          )}
        >
          {isTotalPositive ? "+" : ""}
          {formatCurrency(metrics.totalPnlValue)} ({formatPercent(metrics.totalPnlPercent)})
        </span>
      </div>
    </div>
  );
}
