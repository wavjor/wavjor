import { evaluatePortfolioHealth } from "@/features/intelligence-engine/evaluators/portfolio-health";
import { evaluateConcentration } from "@/features/intelligence-engine/evaluators/concentration";
import { evaluateSinglePositionRisk } from "@/features/intelligence-engine/evaluators/single-position-risk";
import { evaluatePerformanceDriver } from "@/features/intelligence-engine/evaluators/performance-driver";
import { evaluatePerformanceDrag } from "@/features/intelligence-engine/evaluators/performance-drag";
import { evaluateDiversification } from "@/features/intelligence-engine/evaluators/diversification";
import { evaluateStressExposure } from "@/features/intelligence-engine/evaluators/stress-exposure";
import { evaluateWatchlistSignal } from "@/features/intelligence-engine/evaluators/watchlist-signal";
import { evaluateMarketEnvironment } from "@/features/intelligence-engine/evaluators/market-environment";
import { evaluateMarketSession } from "@/features/intelligence-engine/evaluators/market-session";
import { evaluateHistoricalVolatility } from "@/features/intelligence-engine/evaluators/historical-volatility";
import { evaluateEmergingOpportunity } from "@/features/intelligence-engine/evaluators/emerging-opportunity";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";

/** Section 12 — exactly these 12 evaluators, run over one shared `IntelligenceFacts` object (no evaluator fetches its own data). Order here has no scoring effect (priority alone controls ranking) — it only determines tie-break order before sorting. */
const EVALUATORS = [
  evaluatePortfolioHealth,
  evaluateConcentration,
  evaluateSinglePositionRisk,
  evaluatePerformanceDriver,
  evaluatePerformanceDrag,
  evaluateDiversification,
  evaluateStressExposure,
  evaluateWatchlistSignal,
  evaluateMarketEnvironment,
  evaluateMarketSession,
  evaluateHistoricalVolatility,
  evaluateEmergingOpportunity,
] as const;

/** Runs every evaluator and returns the flat, unfiltered signal list (both `"active"` and `"suppressed"`) — suppression/ranking for the dashboard/Ask Wavjor surface happens one layer up, in `service.ts`, so tests can inspect what an evaluator produced even when it was suppressed. */
export function runAllEvaluators(facts: IntelligenceFacts): IntelligenceSignal[] {
  return EVALUATORS.flatMap((evaluate) => evaluate(facts));
}

export { EVALUATORS };
