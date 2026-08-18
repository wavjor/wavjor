"use client";

import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { computeDeployableCash } from "@/features/portfolio/position-math";
import { MoneySettingsDialog } from "@/components/portfolio/money-settings-dialog";

/**
 * Portfolio Redesign V1 (Phase 2) — "Portfolio Summary" per this phase's
 * spec: Total Portfolio Value / Cash / Reserved cash / Deployable cash /
 * Total P&L / Total Assets, no allocation/distribution chart, not a large
 * boxed KPI grid. Sits above the pre-existing `PortfolioOverview` (Portfolio
 * Health verdict + old Total Wallet/Invested numbers) — deliberately left
 * that component untouched rather than merging/removing it, since its
 * health verdict is real, tested Portfolio Intelligence V2 output with no
 * equivalent in this new section (see this phase's own report for the
 * reasoning). Cash/Reserved/Deployable are the NEW ledger figures
 * (`portfolios.cash_balance` / `user_settings.portfolio_reserved_cash`),
 * never the older Deployable Capital V1 ("Available to invest") figure
 * `PortfolioOverview` still shows separately.
 */
export function PortfolioMoneySummary() {
  const { holdings, metrics } = useLivePortfolio();
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const deployableCash = computeDeployableCash(cashBalance, reservedCash);
  const isPositive = metrics.totalPnlValue >= 0;

  const stats: { label: string; value: string; tone?: "gain" | "loss" }[] = [
    { label: "Total portfolio value", value: formatCurrency(metrics.totalBalance) },
    { label: "Cash", value: formatCurrency(cashBalance) },
    { label: "Reserved cash", value: formatCurrency(reservedCash) },
    { label: "Deployable cash", value: formatCurrency(deployableCash) },
    {
      label: "Total P&L",
      value: `${isPositive ? "+" : ""}${formatCurrency(metrics.totalPnlValue)} (${formatPercent(metrics.totalPnlPercent)})`,
      tone: isPositive ? "gain" : "loss",
    },
    { label: "Total assets", value: String(holdings.length) },
  ];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
          Portfolio Summary
        </p>
        <MoneySettingsDialog />
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-1">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              {stat.label}
            </span>
            <span
              className={cn(
                "font-heading text-foreground text-xl font-semibold tabular-nums sm:text-2xl",
                stat.tone === "gain" && "text-gain",
                stat.tone === "loss" && "text-loss",
              )}
            >
              {stat.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
