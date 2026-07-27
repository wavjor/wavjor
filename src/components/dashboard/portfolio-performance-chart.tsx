"use client";

import { type PointerEvent, useMemo, useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { mockPortfolioPerformance, type PortfolioTimeframe } from "@/lib/mock-dashboard-data";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

const TIMEFRAMES: PortfolioTimeframe[] = ["1D", "1W", "1M", "3M", "YTD", "1Y", "ALL"];
const WIDTH = 600;
const HEIGHT = 220;
const GRADIENT_ID = "portfolio-performance-gradient";

/**
 * SVG-based rather than a charting library — keeps the dependency surface
 * the same as the rest of the app's hand-rolled `Sparkline`, just with real
 * interactivity (timeframe switch, hover scrub) layered on top.
 */
export function PortfolioPerformanceChart({ className }: { className?: string } = {}) {
  const { metrics } = useLivePortfolio();
  const [timeframe, setTimeframe] = useState<PortfolioTimeframe>("1M");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const series = useMemo(
    () =>
      mockPortfolioPerformance.find((entry) => entry.timeframe === timeframe) ??
      mockPortfolioPerformance[0],
    [timeframe],
  );

  // The line shape/color below stays illustrative (per-timeframe mock trend
  // — no historical price snapshots are stored yet to draw a real one); the
  // header numbers are real, so they get their own tone from real PnL.
  const { data, changePercent } = series;
  const isPositive = changePercent >= 0;
  const strokeColor = isPositive ? "var(--gain)" : "var(--loss)";
  const isRealPositive = metrics.totalPnlValue >= 0;
  const realToneClass = isRealPositive ? "text-gain" : "text-loss";

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const points = data.map((value, index) => ({
    x: (index / (data.length - 1)) * WIDTH,
    y: HEIGHT - ((value - min) / range) * HEIGHT,
    value,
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
    ? (metrics.totalBalance / lastValue) * hoverPoint.value
    : null;

  return (
    <Card
      className={cn(
        "bg-card/70 shadow-md gap-0 py-0 backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg",
        className,
      )}
    >
      <CardHeader className="flex flex-col gap-4 pt-6 pb-0 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            Portfolio performance
          </p>
          <p className="font-heading text-2xl font-bold tabular-nums">
            {formatCurrency(metrics.totalBalance)}
          </p>
          <div className="flex items-center gap-2 text-xs">
            <span className={cn("font-semibold tabular-nums", realToneClass)}>
              {formatPercent(metrics.totalPnlPercent)}
            </span>
            <span className="text-muted-foreground">
              {formatCurrency(metrics.totalPnlValue)} all-time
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
          <TabsList>
            {TIMEFRAMES.map((tf) => (
              <TabsTrigger key={tf} value={tf} className="px-2.5 text-xs">
                {tf}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </CardHeader>

      <CardContent className="pt-4 pb-6">
        <div className="relative">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            preserveAspectRatio="none"
            className="h-48 w-full cursor-crosshair"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIndex(null)}
          >
            <defs>
              <linearGradient id={GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill={`url(#${GRADIENT_ID})`} stroke="none" />
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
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
                  stroke="var(--card)"
                  strokeWidth="2"
                />
              </>
            )}
          </svg>
          {hoverPoint && hoverDollarValue !== null && (
            <div
              className="border-border/50 bg-popover/95 pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums whitespace-nowrap shadow-lg backdrop-blur-sm"
              style={{
                left: `${(hoverPoint.x / WIDTH) * 100}%`,
                top: `${(hoverPoint.y / HEIGHT) * 100}%`,
              }}
            >
              {formatCurrency(hoverDollarValue)}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
