import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import {
  categoryForSymbol,
  isCategoryConfirmedByEnvironment,
} from "@/features/intelligence-engine/evaluators/market-environment";
import { findMarketFact } from "@/features/market-intelligence";
import { findCompanyFact } from "@/features/company-intelligence";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal, SignalEvidence } from "@/features/intelligence-engine/types";

/** Phase 5B — the window a held candidate's momentum is measured over. Chosen for consistency with `evaluators/shared.ts`'s own 20-day rolling volatility window, not an independent choice. */
const MOMENTUM_WINDOW = "20D";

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
 *      Phase 5B: for a HELD candidate this is now genuine bounded-window
 *      price momentum (`MarketFact` `MOMENTUM`/`20D`, from real close
 *      history via `market-intelligence/builder.ts`) — never the all-time
 *      `totalReturnPercent` approximation this evaluator used before (a
 *      number that's true of almost any position held a while, not a real
 *      "momentum" signal). A held candidate with no `20D` fact yet
 *      (insufficient close history) simply isn't a candidate at all — never
 *      falls back to the old all-time number. A WATCHLIST candidate still
 *      uses today's real quote `changePercent` — this app doesn't fetch
 *      historical closes for watchlist symbols (only holdings), so a
 *      same-window comparison across both candidate types isn't available
 *      yet; documented here rather than silently unified.
 *   2. Market/sector confirmation — a real `EnvironmentSignal` (section 20)
 *      genuinely covers this asset's real category and is currently "up".
 *   3. Confluence — the asset's own momentum and its market context agree
 *      in direction (a derived comparison of facts 1+2, not a third
 *      independent data source — this app still has no relative-strength-
 *      vs-peer infrastructure; documented here rather than silently
 *      overclaimed).
 * PLUS meaningful personal relevance (already held, or on the watchlist) —
 * satisfied by construction, since candidates only ever come from real
 * holdings/watchlist data (never introduced independently).
 *
 * Phase 5B additionally attaches a real benchmark-relative-return evidence
 * item (`MarketFact` `BENCHMARK_RELATIVE_RETURN`/`20D` vs. SPX) when one
 * exists for the candidate — purely additive context, never a fourth gate;
 * the three-evidence-item requirement above is unchanged.
 *
 * Output is strictly OBSERVE/INVESTIGATE — never a buy/sell instruction.
 */
export function evaluateEmergingOpportunity(facts: IntelligenceFacts): IntelligenceSignal[] {
  const heldCandidates: Candidate[] = facts.portfolioIntelligence.topContributors
    .map((mover) => {
      const momentumFact = findMarketFact(
        facts.marketFacts,
        mover.symbol,
        "MOMENTUM",
        MOMENTUM_WINDOW,
      );
      if (!momentumFact) return null;
      return {
        symbol: mover.symbol,
        momentumPercent: momentumFact.value,
        held: true,
        weightPercent: mover.weightPercent,
      };
    })
    .filter((candidate): candidate is Candidate => candidate !== null);

  const watchlistCandidates: Candidate[] = facts.watchlistIntelligence.positiveMovers
    .filter((mover) => !facts.holdings.some((holding) => holding.symbol === mover.symbol))
    .map((mover) => ({
      symbol: mover.symbol,
      momentumPercent: mover.changePercent,
      held: false,
      weightPercent: 0,
    }));

  const candidates: Candidate[] = [...heldCandidates, ...watchlistCandidates];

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

    const evidence: SignalEvidence[] = [
      {
        metric: "Momentum",
        value: `${candidate.momentumPercent.toFixed(1)}%`,
        unit: "%",
        source: candidate.held
          ? "market-intelligence/builder.ts (MarketFact MOMENTUM/20D)"
          : "getWatchlistIntelligence().positiveMovers",
        timeframe: candidate.held ? "trailing 20 trading days" : "today",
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
    ];

    const relativeReturnFact = findMarketFact(
      facts.marketFacts,
      candidate.symbol,
      "BENCHMARK_RELATIVE_RETURN",
      MOMENTUM_WINDOW,
    );
    if (relativeReturnFact) {
      evidence.push({
        metric: `Return vs. ${relativeReturnFact.benchmarkSymbol ?? "benchmark"}`,
        value: `${relativeReturnFact.value >= 0 ? "+" : ""}${relativeReturnFact.value.toFixed(1)}%`,
        unit: "%",
        source: "market-intelligence/builder.ts (MarketFact BENCHMARK_RELATIVE_RETURN/20D)",
        timeframe: "trailing 20 trading days",
      });
    }

    // Phase 5C — real sector context only, never a valuation judgment
    // ("Technology" is a fact, not "undervalued" or "a good buy"). Purely
    // additive explanation; the 3-item gate above is unaffected.
    const sectorFact = findCompanyFact(facts.companyFacts, candidate.symbol, "SECTOR");
    if (sectorFact) {
      evidence.push({
        metric: "Sector",
        value: String(sectorFact.value),
        unit: null,
        source: "company-intelligence/builder.ts (CompanyFact SECTOR)",
        timeframe: "current",
      });
    }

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
        evidence,
      }),
    );
  }

  return signals;
}
