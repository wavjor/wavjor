import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import {
  categoryForSymbol,
  isCategoryConfirmedByEnvironment,
} from "@/features/intelligence-engine/evaluators/market-environment";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";

export type EmergingOpportunityState = "EMERGING" | "CONFIRMED";
export type EmergingOpportunityActionability = "OBSERVE" | "INVESTIGATE";

const MOMENTUM_THRESHOLD_PERCENT = 5;
const CONFIRMED_THRESHOLD_PERCENT = 10;

type Candidate = {
  symbol: string;
  momentumPercent: number;
  held: boolean;
  weightPercent: number;
};

/**
 * Section 23 — intentionally strict. A signal is only emitted when THREE
 * independent, real evidence items all hold at once:
 *   1. Momentum — real return/change % crosses `MOMENTUM_THRESHOLD_PERCENT`.
 *   2. Market/sector confirmation — a real `EnvironmentSignal` (section 20)
 *      genuinely covers this asset's real category and is currently "up".
 *   3. Confluence — the asset's own momentum and its market context agree
 *      in direction (a derived comparison of facts 1+2, not a third
 *      independent data source — this app has no relative-strength-vs-peer
 *      infrastructure yet; documented here rather than silently overclaimed).
 * PLUS meaningful personal relevance (already held, or on the watchlist) —
 * satisfied by construction, since candidates only ever come from real
 * holdings/watchlist data (never introduced independently).
 *
 * Output is strictly OBSERVE/INVESTIGATE — never a buy/sell instruction.
 */
export function evaluateEmergingOpportunity(facts: IntelligenceFacts): IntelligenceSignal[] {
  const candidates: Candidate[] = [
    ...facts.portfolioIntelligence.topContributors.map((mover) => ({
      symbol: mover.symbol,
      momentumPercent: mover.totalReturnPercent,
      held: true,
      weightPercent: mover.weightPercent,
    })),
    ...facts.watchlistIntelligence.positiveMovers
      .filter((mover) => !facts.holdings.some((holding) => holding.symbol === mover.symbol))
      .map((mover) => ({
        symbol: mover.symbol,
        momentumPercent: mover.changePercent,
        held: false,
        weightPercent: 0,
      })),
  ];

  const signals: IntelligenceSignal[] = [];

  for (const candidate of candidates) {
    const momentumConfirmed = candidate.momentumPercent >= MOMENTUM_THRESHOLD_PERCENT;
    if (!momentumConfirmed) continue;

    const category = categoryForSymbol(candidate.symbol);
    const marketConfirmed = isCategoryConfirmedByEnvironment(category, facts.environmentSignals);
    if (!marketConfirmed) continue;

    // Confluence (the 3rd, derived evidence item required by section 23):
    // both real facts above already agree in direction by the time both
    // guards above have passed — recorded explicitly in `evidence` below.

    const state: EmergingOpportunityState =
      candidate.momentumPercent >= CONFIRMED_THRESHOLD_PERCENT ? "CONFIRMED" : "EMERGING";
    const actionability: EmergingOpportunityActionability =
      state === "CONFIRMED" ? "INVESTIGATE" : "OBSERVE";

    signals.push(
      finalizeSignal({
        id: signalId("emerging-opportunity", candidate.symbol),
        evaluator: "emerging-opportunity",
        entity: {
          type: candidate.held ? "holding" : "watchlist-asset",
          symbol: candidate.symbol,
          label: candidate.symbol,
        },
        direction: "positive",
        strength: state === "CONFIRMED" ? "STRONG" : "MODERATE",
        confidence: 80,
        personalImpact: candidate.held ? clamp(candidate.weightPercent + 10) : 30,
        novelty: BASELINE_STATE_NOVELTY,
        headline: `${candidate.symbol}: ${state === "CONFIRMED" ? "confirmed" : "emerging"} opportunity — ${actionability.toLowerCase()}`,
        description: `${candidate.symbol} shows real momentum (${candidate.momentumPercent.toFixed(1)}%) alongside a positive market signal in its category. This is worth ${actionability === "INVESTIGATE" ? "a closer look" : "keeping an eye on"} — not a buy or sell instruction.`,
        evidence: [
          {
            metric: "Momentum",
            value: `${candidate.momentumPercent.toFixed(1)}%`,
            unit: "%",
            source: candidate.held
              ? "getPortfolioIntelligence().topContributors"
              : "getWatchlistIntelligence().positiveMovers",
            timeframe: candidate.held ? "all-time" : "today",
          },
          {
            metric: "Market/sector confirmation",
            value: "Positive",
            unit: null,
            source: "buildEnvironmentSignals()",
            timeframe: "today",
          },
          {
            metric: "Confluence (momentum + market agree)",
            value: "Yes",
            unit: null,
            source: "derived from the two evidence items above",
            timeframe: "today",
          },
        ],
      }),
    );
  }

  return signals;
}
