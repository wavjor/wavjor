"use client";

import { useEffect, useState } from "react";
import { HeartPulse, TrendingUp, Wallet } from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { mockPortfolioTrackerSummary } from "@/lib/mock-portfolio-data";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

/** A small, once-only drawn ring — local to this page, matching the same pattern used elsewhere (Hero, Portfolio Intelligence). */
function HealthRing({ value }: { value: number }) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const size = 36;
  const strokeWidth = 4;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (drawn ? value : 0) / 100);
  const center = size / 2;

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <circle cx={center} cy={center} r={radius} strokeWidth={strokeWidth} className="stroke-border/40 fill-none" />
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          className="stroke-gain fill-none transition-[stroke-dashoffset] duration-1000 ease-out"
          style={{ strokeDasharray: circumference, strokeDashoffset: offset }}
        />
      </svg>
    </div>
  );
}

export function PortfolioMetrics() {
  const { metrics } = useLivePortfolio();

  // Day P&L has no dynamic source — holdings only track current price, not
  // yesterday's close, so it stays on the static mock baseline.
  const dayPnl = mockPortfolioTrackerSummary;
  const isDayPositive = dayPnl.dayPnlPercent >= 0;
  const isTotalPositive = metrics.totalPnlPercent >= 0;
  const cardClassName = "bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg";

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        label="Total balance"
        value={formatCurrency(metrics.totalBalance)}
        icon={Wallet}
        className={cardClassName}
      />
      <StatCard
        label="Day P&L"
        value={formatCurrency(dayPnl.dayPnlValue)}
        icon={TrendingUp}
        delta={{ value: formatPercent(dayPnl.dayPnlPercent), direction: isDayPositive ? "up" : "down" }}
        className={cardClassName}
      />
      <StatCard
        label="Total P&L"
        value={formatCurrency(metrics.totalPnlValue)}
        icon={TrendingUp}
        delta={{ value: formatPercent(metrics.totalPnlPercent), direction: isTotalPositive ? "up" : "down" }}
        className={cardClassName}
      />
      <StatCard
        label="AI health score"
        value={`${metrics.healthScore}/100`}
        icon={HeartPulse}
        className={cardClassName}
      >
        <HealthRing value={metrics.healthScore} />
      </StatCard>
    </div>
  );
}
