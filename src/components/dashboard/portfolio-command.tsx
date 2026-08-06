"use client";

import { type PointerEvent, useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { mockPortfolioPerformance, type PortfolioTimeframe } from "@/lib/mock-dashboard-data";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

const TIMEFRAMES: PortfolioTimeframe[] = ["1D", "1W", "1M", "3M", "1Y"];
const WIDTH = 960;
const HEIGHT = 170;
const GRID_LINES = 3;

/**
 * "Your Portfolio" — rebuilt from zero as an open financial command surface,
 * not a boxed card (see the Dashboard rebuild's "card philosophy": no
 * `<Card>` wrapper here at all, just typography, a divider below, and a
 * chart that feels integrated into the page rather than trapped in a box).
 * Real `totalBalance`/`totalPnlValue`/cash/holdings from `useLivePortfolio()`
 * — same hook every other dashboard surface reads, so numbers always agree.
 * The line shape stays the same honest per-timeframe illustrative trend this
 * app has always used (no historical portfolio snapshots are stored yet to
 * draw a real one) — never presented as live.
 */
export function PortfolioCommand({ className }: { className?: string } = {}) {
  const { holdings, cashBalance, metrics } = useLivePortfolio();
  const [timeframe, setTimeframe] = useState<PortfolioTimeframe>("1M");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const series = useMemo(
    () =>
      mockPortfolioPerformance.find((entry) => entry.timeframe === timeframe) ??
      mockPortfolioPerformance[0],
    [timeframe],
  );

  const { data } = series;
  const isPositive = metrics.totalPnlValue >= 0;
  const toneClass = isPositive ? "text-gain" : "text-loss";
  const strokeColor = isPositive ? "var(--gain)" : "var(--loss)";

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data.map((value, index) => ({
    x: (index / (data.length - 1)) * WIDTH,
    y: HEIGHT - ((value - min) / range) * HEIGHT,
  }));

  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(" ");
  const areaPath = `${linePath} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`;

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const relativeX = ((event.clientX - bounds.left) / bounds.width) * WIDTH;
    const index = Math.round((relativeX / WIDTH) * (data.length - 1));
    setHoverIndex(Math.min(Math.max(index, 0), data.length - 1));
  }

  const hoverPoint = hoverIndex !== null ? points[hoverIndex] : null;
  const lastValue = data[data.length - 1];
  const hoverDollarValue = hoverPoint
    ? (metrics.totalBalance / lastValue) * data[hoverIndex ?? data.length - 1]
    : null;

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
    <section className={cn("flex flex-col gap-6", className)}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            Your portfolio
          </p>
          <p className="font-heading text-foreground text-[38px] leading-none font-semibold tabular-nums sm:text-[44px]">
            {formatCurrency(metrics.totalBalance)}
          </p>
          <div className="flex items-center gap-2 text-sm">
            <span className={cn("font-semibold tabular-nums", toneClass)}>
              {isPositive ? "+" : ""}
              {formatCurrency(metrics.totalPnlValue)}
            </span>
            <span className={cn("font-semibold tabular-nums", toneClass)}>
              {formatPercent(metrics.totalPnlPercent)}
            </span>
          </div>
        </div>
        <Tabs
          value={timeframe}
          onValueChange={(value) => {
            setTimeframe(value as PortfolioTimeframe);
            setHoverIndex(null);
          }}
        >
          <TabsList className="bg-transparent p-0">
            {TIMEFRAMES.map((tf) => (
              <TabsTrigger
                key={tf}
                value={tf}
                className="text-muted-foreground data-[state=active]:text-foreground px-2.5 text-xs font-medium"
              >
                {tf}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="relative -mx-1">
        <svg
          key={timeframe}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="animate-in fade-in h-32 w-full cursor-crosshair duration-500 sm:h-40"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIndex(null)}
        >
          <defs>
            <linearGradient id="portfolio-command-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </linearGradient>
          </defs>

          {Array.from({ length: GRID_LINES }, (_, index) => {
            const y = (HEIGHT / (GRID_LINES + 1)) * (index + 1);
            return (
              <line
                key={index}
                x1={0}
                y1={y}
                x2={WIDTH}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
                strokeOpacity="0.4"
              />
            );
          })}

          <path d={areaPath} fill="url(#portfolio-command-area)" stroke="none" />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-draw-line"
            style={{
              strokeDasharray: 2000,
              strokeDashoffset: 2000,
              filter: `drop-shadow(0 0 8px color-mix(in oklch, ${strokeColor} 45%, transparent))`,
            }}
          />

          {hoverPoint && (
            <>
              <line
                x1={hoverPoint.x}
                y1={0}
                x2={hoverPoint.x}
                y2={HEIGHT}
                stroke="var(--border)"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
              <circle
                cx={hoverPoint.x}
                cy={hoverPoint.y}
                r="4"
                fill={strokeColor}
                stroke="var(--background)"
                strokeWidth="2"
              />
            </>
          )}
        </svg>

        {hoverPoint && hoverDollarValue !== null && (
          <div
            className="border-border/50 bg-popover/95 pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap tabular-nums shadow-lg backdrop-blur-sm"
            style={{
              left: `${(hoverPoint.x / WIDTH) * 100}%`,
              top: `${(hoverPoint.y / HEIGHT) * 100}%`,
            }}
          >
            {formatCurrency(hoverDollarValue)}
          </div>
        )}
      </div>

      <div className="border-border/50 flex flex-wrap items-center gap-x-8 gap-y-2 border-t pt-4 text-sm">
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">Cash</span>
          <span className="font-semibold tabular-nums">{formatCurrency(cashBalance)}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">Holdings</span>
          <span className="font-semibold tabular-nums">{holdings.length}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-muted-foreground text-xs">Diversification</span>
          <span className="font-semibold tabular-nums">{metrics.diversificationIndex}/100</span>
        </span>
      </div>
    </section>
  );
}
