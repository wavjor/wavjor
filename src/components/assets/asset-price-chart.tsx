"use client";

import { type PointerEvent, useMemo, useState } from "react";
import { CandlestickChart, LineChart as LineChartIcon } from "lucide-react";
import { cn, formatCurrency } from "@/lib/utils";
import type { AssetChartPoint } from "@/lib/market-data";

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
 * Fed a real ~180-trading-day daily series from FMP (`getHistoricalPrices`)
 * — no intraday granularity on this plan, so there's no timeframe toggle
 * (1D/1W/etc.) here, just the one real window. Candlesticks are still
 * synthesized deterministically from the daily closes (consecutive points
 * as open/close, a sine-based wick) since FMP's "light" endpoint doesn't
 * include OHLC, only a daily close.
 */
export function AssetPriceChart({
  data,
  currentPrice,
  currency,
}: {
  data: AssetChartPoint[];
  currentPrice: number;
  currency: "USD" | "TRY";
}) {
  const [chartType, setChartType] = useState<ChartType>("line");
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const prices = useMemo(() => data.map((point) => point.price), [data]);
  const first = prices[0];
  const last = prices[prices.length - 1] ?? currentPrice;
  const changePercent = first ? ((last - first) / first) * 100 : 0;
  const isPositive = changePercent >= 0;
  const toneClass = isPositive ? "text-gain" : "text-loss";
  const strokeColor = isPositive ? "var(--gain)" : "var(--loss)";

  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  const points = prices.map((value, index) => ({
    x: (index / Math.max(prices.length - 1, 1)) * WIDTH,
    y: HEIGHT - ((value - min) / range) * HEIGHT,
    value,
  }));

  const linePath = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(2)},${point.y.toFixed(2)}`)
    .join(" ");
  const areaPath = `${linePath} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`;

  const candles = useMemo(() => buildCandles(prices, min, range), [prices, min, range]);

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const relativeX = ((event.clientX - bounds.left) / bounds.width) * WIDTH;
    const index = Math.round((relativeX / WIDTH) * (prices.length - 1));
    setHoverIndex(Math.min(Math.max(index, 0), prices.length - 1));
  }

  const hoverPoint = hoverIndex !== null ? points[hoverIndex] : null;
  const hoverDate = hoverIndex !== null ? data[hoverIndex]?.date : null;

  if (prices.length < 2) {
    return (
      <div className="text-muted-foreground flex h-56 items-center justify-center text-sm">
        No chart data available for this asset.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-xs">Last {prices.length} trading days</p>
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
        {hoverPoint && (
          <div
            className="border-border/50 bg-popover/95 pointer-events-none absolute -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums whitespace-nowrap shadow-lg backdrop-blur-sm"
            style={{ left: `${(hoverPoint.x / WIDTH) * 100}%`, top: `${(hoverPoint.y / HEIGHT) * 100}%` }}
          >
            {formatCurrency(hoverPoint.value, { currency })}
            {hoverDate && <span className="text-muted-foreground ml-1.5 font-normal">{hoverDate}</span>}
          </div>
        )}
      </div>
      <p className={cn("text-xs font-semibold", toneClass)}>
        Period change: {changePercent >= 0 ? "+" : ""}
        {changePercent.toFixed(2)}%
      </p>
    </div>
  );
}
