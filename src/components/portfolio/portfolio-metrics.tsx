"use client";

import { Layers, PiggyBank, TrendingUp, Wallet } from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

/**
 * Every value here comes straight from `computePortfolioMetrics()` (via
 * `useLivePortfolio`) — no hardcoded/mock figures. There used to be a
 * fourth "Day P&L" card backed by a static mock baseline (no historical
 * price snapshots exist to compute a real one) — dropped rather than shown
 * as if it were real; see the Portfolio page's honest "Performance" empty
 * state for the same reasoning.
 */
export function PortfolioMetrics() {
  const { holdings, metrics } = useLivePortfolio();
  const isPositive = metrics.totalPnlValue >= 0;
  const cardClassName =
    "bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg";

  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      <StatCard
        label="Total value"
        value={formatCurrency(metrics.totalBalance)}
        icon={Wallet}
        className={cardClassName}
      />
      <StatCard
        label="Total invested"
        value={formatCurrency(metrics.totalCostBasis)}
        icon={PiggyBank}
        className={cardClassName}
      />
      <StatCard
        label="Total P&L"
        value={formatCurrency(metrics.totalPnlValue)}
        icon={TrendingUp}
        delta={{
          value: formatPercent(metrics.totalPnlPercent),
          direction: isPositive ? "up" : "down",
        }}
        className={cardClassName}
      />
      <StatCard label="Holdings" value={holdings.length} icon={Layers} className={cardClassName} />
    </div>
  );
}
