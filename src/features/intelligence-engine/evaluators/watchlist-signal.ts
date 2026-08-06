import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import {
  BASELINE_STATE_NOVELTY,
  noveltyFromFreshTransition,
  noveltyFromWatchlistChange,
} from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import { formatCurrency } from "@/lib/utils";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { WatchlistMover } from "@/features/personal-intelligence/types";
import type {
  IntelligenceSignal,
  SignalDirection,
  SignalStrength,
} from "@/features/intelligence-engine/types";

function strengthFromMagnitude(magnitude: number): SignalStrength {
  if (magnitude >= 8) return "VERY_STRONG";
  if (magnitude >= 5) return "STRONG";
  return "MODERATE"; // getWatchlistIntelligence already floors this list at 3%
}

function buildMoverSignal(
  mover: WatchlistMover,
  direction: SignalDirection,
  facts: IntelligenceFacts,
): IntelligenceSignal {
  const held = facts.holdings.find((holding) => holding.symbol === mover.symbol) ?? null;
  const personalContext = held
    ? `You currently hold ${mover.symbol} (${held.weightPercent.toFixed(1)}% of your portfolio).`
    : `${mover.symbol} is on your watchlist but you don't currently hold it.`;

  // Section 11/30: a matching, already-fired `alert_rules` row (real, from
  // the existing Trigger Engine — never re-evaluated here) is a genuine
  // fresh-state-change fact, not an invented trend.
  const hasFreshAlert = facts.activeAlertRules.some(
    (rule) => rule.symbol === mover.symbol && rule.triggeredToday,
  );

  return finalizeSignal({
    id: signalId("watchlist-signal", "mover", mover.symbol),
    evaluator: "watchlist-signal",
    entity: { type: "watchlist-asset", symbol: mover.symbol, label: mover.symbol },
    direction,
    strength: strengthFromMagnitude(Math.abs(mover.changePercent)),
    confidence: 85,
    personalImpact: held ? clamp(held.weightPercent + 20) : 35,
    novelty: hasFreshAlert ? noveltyFromFreshTransition(true) : BASELINE_STATE_NOVELTY,
    headline: `${mover.symbol} moved ${mover.changePercent >= 0 ? "up" : "down"} ${Math.abs(mover.changePercent).toFixed(1)}% today`,
    description: `${mover.name} is trading at ${formatCurrency(mover.price, { currency: mover.currency })}, a significant move on your watchlist. ${personalContext}`,
    evidence: [
      {
        metric: "Change today",
        value: `${mover.changePercent >= 0 ? "+" : ""}${mover.changePercent.toFixed(1)}%`,
        unit: "%",
        source: "getWatchlistIntelligence()",
        timeframe: "today",
      },
    ],
  });
}

/**
 * Section 19 — reuses `getWatchlistIntelligence()`'s already-thresholded
 * (±3%) movers and `recentChanges` (`facts.watchlistIntelligence`). Adds
 * personal context (held vs. watchlist-only, and real portfolio weight when
 * held) that `getWatchlistIntelligence()` itself doesn't compute.
 */
export function evaluateWatchlistSignal(facts: IntelligenceFacts): IntelligenceSignal[] {
  const { positiveMovers, negativeMovers, recentChanges } = facts.watchlistIntelligence;
  const signals: IntelligenceSignal[] = [];

  for (const mover of positiveMovers) signals.push(buildMoverSignal(mover, "positive", facts));
  for (const mover of negativeMovers) signals.push(buildMoverSignal(mover, "negative", facts));

  for (const change of recentChanges) {
    signals.push(
      finalizeSignal({
        id: signalId("watchlist-signal", "added", change.symbol),
        evaluator: "watchlist-signal",
        entity: { type: "watchlist-asset", symbol: change.symbol, label: change.symbol },
        direction: "neutral",
        strength: "WEAK",
        confidence: 90,
        personalImpact: 25,
        novelty: noveltyFromWatchlistChange(change),
        headline: `${change.symbol} added to your watchlist`,
        description: `${change.label}.`,
        evidence: [
          {
            metric: "Added",
            value: change.label,
            unit: null,
            source: "watchlist_items.created_at",
            timeframe: "recent",
          },
        ],
      }),
    );
  }

  return signals;
}
