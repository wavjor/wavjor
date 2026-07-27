"use client";

import { type PointerEvent, useMemo, useState } from "react";
import { CandlestickChart, LineChart as LineChartIcon } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import type { AssetPerformance, AssetTimeframe } from "@/lib/mock-assets-data";

const TIMEFRAMES: AssetTimeframe[] = ["1D", "1W", "1M", "1Y"];
const WIDTH = 600;
const HEIGHT = 220;
const GRADIENT_ID = "asset-price-gradient";

type ChartType = "line" | "candles";

type Candle = {
  x: number;
  openY: number;
  closeY: number;
  highY: number;
  lowY: number;
  isUp: boolean;
  bodyWidth: number;
};

function buildCandles(data: number[], min: number, range: number): Candle[] {
  const slotWidth = WIDTH / data.length;
  const bodyWidth = Math.max(slotWidth * 0.5, 3);

  const candles: Candle[] = [];
  for (let index = 1; index < data.length; index += 1) {
    const open = data[index - 1];
    const close = data[index];
    const isUp = close >= open;
    // Deterministic pseudo-random wick offset — a pure function of index,
    // so server and client render identically (no Math.random here).
    const wick = Math.abs(Math.sin(index * 12.9898)) * range * 0.08;
    const high = Math.max(open, close) + wick;
    const low = Math.min(open, close) - wick * 0.6;
    const x = (index - 0.5) * slotWidth;

    candles.push({
      x,
      openY: HEIGHT - ((open - min) / range) * HEIGHT,
      closeY: HEIGHT - ((close - min) / range) * HEIGHT,
      highY: HEIGHT - ((high - min) / range) * HEIGHT,
      lowY: HEIGHT - ((low - min) / range) * HEIGHT,
      isUp,
      bodyWidth,
    });
  }
  return candles;
}

/**
 * SVG-based, matching the dashboard's `PortfolioPerformanceChart` approach.
 * Candlesticks are synthesized deterministically from the same line series
 * (consecutive points as open/close, a sine-based wick) rather than needing
 * a separate OHLC dataset — keeps the mock data model simple while still
 * giving the Line/Candles toggle real content.
 */
export function AssetPriceChart({
  performance,
  currentPrice,
  currency,
}: {
  performance: AssetPerformance;
  currentPrice: number;
  currency: "USD" | "TRY";
}) {
  const [timeframe, setTimeframe] = useState<AssetTimeframe>("1M");
  const [chartType, setChartType] = useState<ChartType>("line");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const series = performance[timeframe];
  const { data, changePercent } = series;
  const isPositive = changePercent >= 0;
  const toneClass = isPositive ? "text-gain" : "text-loss";
  const strokeColor = isPositive ? "var(--gain)" : "var(--loss)";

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

  const candles = useMemo(() => buildCandles(data, min, range), [data, min, range]);

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const relativeX = ((event.clientX - bounds.left) / bounds.width) * WIDTH;
    const index = Math.round((relativeX / WIDTH) * (data.length - 1));
    setHoverIndex(Math.min(Math.max(index, 0), data.length - 1));
  }

  const hoverPoint = hoverIndex !== null ? points[hoverIndex] : null;
  const lastValue = data[data.length - 1];
  const hoverPrice = hoverPoint ? (currentPrice / lastValue) * hoverPoint.value : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bg-muted flex h-9 w-fit items-center gap-1 rounded-lg p-1">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => {
                setTimeframe(tf);
                setHoverIndex(null);
              }}
              className={cn(
                "h-full rounded-md px-3 text-xs font-medium transition-all",
                timeframe === tf
                  ? "bg-card text-foreground shadow-sm"
                  : "text-foreground/70 hover:text-foreground",
              )}
            >
              {tf}
            </button>
          ))}
        </div>
        <div className="bg-muted flex h-9 w-fit items-center gap-1 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setChartType("line")}
            aria-label="Line chart"
            aria-pressed={chartType === "line"}
            className={cn(
              "flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
              chartType === "line"
                ? "bg-card text-foreground shadow-sm"
                : "text-foreground/70 hover:text-foreground",
            )}
          >
            <LineChartIcon className="size-3.5" aria-hidden="true" />
            Line
          </button>
          <button
            type="button"
            onClick={() => setChartType("candles")}
            aria-label="Candlestick chart"
            aria-pressed={chartType === "candles"}
            className={cn(
              "flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
              chartType === "candles"
                ? "bg-card text-foreground shadow-sm"
                : "text-foreground/70 hover:text-foreground",
            )}
          >
            <CandlestickChart className="size-3.5" aria-hidden="true" />
            Candles
          </button>
        </div>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="h-56 w-full cursor-crosshair"
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIndex(null)}
        >
          {chartType === "line" ? (
            <>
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
            </>
          ) : (
            candles.map((candle, index) => {
              const candleColor = candle.isUp ? "var(--gain)" : "var(--loss)";
              return (
                <g key={index}>
                  <line
                    x1={candle.x}
                    y1={candle.highY}
                    x2={candle.x}
                    y2={candle.lowY}
                    stroke={candleColor}
                    strokeWidth="1.5"
                  />
                  <rect
                    x={candle.x - candle.bodyWidth / 2}
                    y={Math.min(candle.openY, candle.closeY)}
                    width={candle.bodyWidth}
                    height={Math.max(Math.abs(candle.closeY - candle.openY), 1.5)}
                    fill={candleColor}
                    rx="1"
                  />
                </g>
              );
            })
          )}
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
        {hoverPoint && hoverPrice !== null && (
          <div
            className="border-border/50 bg-popover/95 pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums whitespace-nowrap shadow-lg backdrop-blur-sm"
            style={{ left: `${(hoverPoint.x / WIDTH) * 100}%`, top: `${(hoverPoint.y / HEIGHT) * 100}%` }}
          >
            {formatCurrency(hoverPrice, { currency })}
          </div>
        )}
      </div>
      <p className={cn("text-xs font-semibold", toneClass)}>
        {timeframe} change: {changePercent >= 0 ? "+" : ""}
        {changePercent.toFixed(2)}%
      </p>
    </div>
  );
}
