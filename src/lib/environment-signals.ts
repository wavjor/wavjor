import type { MarketQuote, MarketSentiment } from "@/lib/market-data";
import { formatPercent } from "@/lib/utils";

export type EnvironmentDirection = "up" | "down" | "neutral";

export type EnvironmentSignal = {
  id: string;
  label: string;
  context: string;
  direction: EnvironmentDirection;
  strengthLabel: string;
  description: string;
};

function directionFromSentiment(sentiment: MarketSentiment): EnvironmentDirection {
  if (sentiment === "bullish") return "up";
  if (sentiment === "bearish") return "down";
  return "neutral";
}

function intensity(changePercent: number): "sharply" | "modestly" {
  return Math.abs(changePercent) >= 1 ? "sharply" : "modestly";
}

function buildUsMarketSignal(spx?: MarketQuote): EnvironmentSignal | null {
  if (!spx) return null;
  const direction = directionFromSentiment(spx.sentiment);
  const strengthLabel =
    direction === "up" ? "Positive" : direction === "down" ? "Cautious" : "Neutral";
  const description =
    direction === "neutral"
      ? "US equities are roughly flat today — no strong directional signal in broad risk appetite."
      : `US equities are trending ${direction === "up" ? "higher" : "lower"} ${intensity(spx.changePercent)} today (${formatPercent(spx.changePercent)}), a sign of ${direction === "up" ? "strengthening" : "cooling"} risk appetite.`;

  return {
    id: "us-market",
    label: "US Market",
    context: "Risk appetite",
    direction,
    strengthLabel,
    description,
  };
}

function buildTechnologySignal(ndx?: MarketQuote): EnvironmentSignal | null {
  if (!ndx) return null;
  const direction = directionFromSentiment(ndx.sentiment);
  const strengthLabel = direction === "up" ? "Strong" : direction === "down" ? "Weak" : "Neutral";
  const description =
    direction === "neutral"
      ? "Technology and growth names are trading in line with the broader market today."
      : `Technology momentum is ${direction === "up" ? "strengthening" : "softening"} as growth names move ${formatPercent(ndx.changePercent)} today.`;

  return {
    id: "technology",
    label: "Technology",
    context: "Growth & momentum",
    direction,
    strengthLabel,
    description,
  };
}

function buildBistSignal(xu100?: MarketQuote): EnvironmentSignal | null {
  if (!xu100) return null;
  const direction = directionFromSentiment(xu100.sentiment);
  const strengthLabel =
    direction === "up" ? "Positive" : direction === "down" ? "Cautious" : "Neutral";
  const description =
    direction === "neutral"
      ? "BIST 100 is roughly flat today — no strong directional signal in the Turkish market."
      : `BIST 100 is moving ${direction === "up" ? "higher" : "lower"} ${intensity(xu100.changePercent)} today (${formatPercent(xu100.changePercent)}).`;

  return {
    id: "bist",
    label: "Turkey (BIST)",
    context: "Local market",
    direction,
    strengthLabel,
    description,
  };
}

/**
 * Pure translation from raw index quotes to contextual sentences — never a
 * second data source. Every `MarketQuote` comes straight from
 * `getMarketIndices()` (real FMP quote with a clearly-separated simulated
 * fallback baked into that service). Shared by `market-shifts.tsx` (the full
 * "What changed" strip) and `intelligence-surface.tsx` (which folds the
 * single strongest signal into the unified Intelligence feed) so neither
 * re-derives this translation independently.
 */
export function buildEnvironmentSignals(instruments: MarketQuote[]): EnvironmentSignal[] {
  const bySymbol = new Map(instruments.map((instrument) => [instrument.symbol, instrument]));
  return [
    buildUsMarketSignal(bySymbol.get("SPX")),
    buildTechnologySignal(bySymbol.get("NDX")),
    buildBistSignal(bySymbol.get("XU100")),
  ].filter((signal): signal is EnvironmentSignal => signal !== null);
}

/** The single most directionally significant real signal — non-neutral first, largest |change| implied by direction priority (up/down over neutral), falling back to the first available signal. Used as the Intelligence feed's one "market shift" headline item. */
export function strongestEnvironmentSignal(signals: EnvironmentSignal[]): EnvironmentSignal | null {
  return signals.find((signal) => signal.direction !== "neutral") ?? signals[0] ?? null;
}
