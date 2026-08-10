import "server-only";
import { computePortfolioMetrics, convertHoldingValueToUsd } from "@/lib/portfolio-metrics";
import type { IntelligenceFactsInput } from "@/features/intelligence-engine/fact-builder";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type {
  RunSignalEngineParams,
  SignalEngineRunResult,
} from "@/features/signal-engine/service";
import type { RunRadarEngineParams, RadarEngineRunResult } from "@/features/radar-engine/service";
import type { HeavyStage, UserPipelineResult } from "@/features/background-orchestration/runner";
import type { LoadBackgroundUserContextResult } from "@/features/background-orchestration/user-context";
import type {
  CheapWatchOutcome,
  OrchestrationFailure,
  OrchestrationJob,
} from "@/features/background-orchestration/types";

/**
 * Background User Pipeline Wiring — the real `USER_EVALUATION` executor
 * that replaces the foundation's deliberate `not-wired:user-pipeline`
 * gap. One finite pass per run:
 *
 *   validate job → load trusted user context → Intelligence/Fusion
 *   → Signal (evaluate + persist) → Radar (evaluate + persist,
 *   consuming THIS run's Signal output) → durable-success confirmation
 *
 * Structural guarantees:
 * - Signal ALWAYS runs before Radar; Radar consumes the Signal records as
 *   read-only enrichment and NEVER re-invokes Signal in the same run (the
 *   frozen engines' own locked sequence — see `stage-plan.ts`).
 * - The frozen engines decide WHAT is true; this module only sequences
 *   them and translates their honest results into orchestration stage
 *   outcomes. No financial/intelligence calculation is duplicated here —
 *   the only local math is the holdings weight mapping, computed with the
 *   exact `computePortfolioMetrics`/`convertHoldingValueToUsd` production
 *   functions the fact builder itself uses.
 * - NO PARTIAL-SUCCESS LYING: a Signal or Radar run that could not durably
 *   persist (`persisted: false`) FAILS its stage — the run can never be
 *   SUCCEEDED unless every required durable stage genuinely completed.
 * - Zero LLM calls, zero Research calls: `buildWavjorIntelligenceContext`
 *   is deterministic; provider I/O is the same bounded, cached fact-build
 *   path one Dashboard load already performs.
 * - Sessionless by construction: no React, no cookies, no `resolveSession`
 *   anywhere on this path — every dependency is injected, so a cron/queue
 *   worker or future mobile backend runs the identical pipeline.
 *
 * The Brain's Memory-derived `userModel` relevance input is deliberately
 * NOT resolved here: it only re-orders Brain finding relevance and never
 * reaches the `fusedSituations`/`signals` Signal and Radar consume, so
 * omitting it changes nothing this pipeline persists.
 */

export type UserPipelineDependencies = {
  /** The explicit evaluation clock — passed to both engines so the whole run shares one deterministic timestamp. */
  now: string;
  loadUserContext(userId: string | null): Promise<LoadBackgroundUserContextResult>;
  buildContext(input: IntelligenceFactsInput): Promise<WavjorIntelligenceContext>;
  runSignal(params: RunSignalEngineParams): Promise<SignalEngineRunResult>;
  runRadar(params: RunRadarEngineParams): Promise<RadarEngineRunResult>;
};

function fail(
  failure: OrchestrationFailure,
  failedStage: HeavyStage,
  completedStageCounts?: Partial<Record<HeavyStage, Record<string, number>>>,
): UserPipelineResult {
  return { ok: false, failure, failedStage, completedStageCounts };
}

/** Same USD-normalized weight math as the fact builder's own `weightPercentBySymbol` — shared production functions, not a re-derivation. */
function buildHoldingsWeights(
  personalInput: IntelligenceFactsInput,
): { symbol: string; weightPercent: number }[] {
  const exchangeRates = personalInput.exchangeRates ?? {};
  const metrics = computePortfolioMetrics(
    personalInput.holdings,
    personalInput.cashBalance,
    exchangeRates,
  );
  return personalInput.holdings.map((holding) => {
    const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
    return {
      symbol: holding.symbol,
      weightPercent: metrics.totalBalance > 0 ? (usdValue / metrics.totalBalance) * 100 : 0,
    };
  });
}

/** Maps the engines' honest non-persisted warnings to a retryable, stage-accurate failure reason. */
function persistenceFailureReason(prefix: string, warnings: string[]): string {
  return warnings.includes("previous-state-unavailable")
    ? `storage-unavailable:${prefix}-state-read`
    : `storage-unavailable:${prefix}-state-write`;
}

export function createUserPipelineExecutor(deps: UserPipelineDependencies) {
  return async function runUserPipeline(params: {
    job: OrchestrationJob;
    outcome: CheapWatchOutcome | null;
  }): Promise<UserPipelineResult> {
    const { job } = params;

    // Fail closed on any malformed/mismatched job — a user pipeline must
    // never run for anything but a user-scoped USER_EVALUATION job with an
    // explicit target user.
    if (job.jobType !== "USER_EVALUATION" || job.scopeKind !== "user" || !job.userId) {
      return fail(
        { classification: "NON_RETRYABLE", reasonCode: "invalid-input:job-scope" },
        "INTELLIGENCE_FUSION",
      );
    }

    const loaded = await deps.loadUserContext(job.userId);
    if (!loaded.ok) return fail(loaded.failure, "INTELLIGENCE_FUSION");
    const { personalInput, activeAlertRules, trustedAccess, userId } = loaded.context;

    let context: WavjorIntelligenceContext;
    try {
      context = await deps.buildContext({
        ...personalInput,
        activeAlertRules,
        trustedAccess,
      });
    } catch {
      return fail(
        { classification: "RETRYABLE", reasonCode: "upstream-unavailable:intelligence-fusion" },
        "INTELLIGENCE_FUSION",
      );
    }

    const fusionCounts = {
      activeSignals: context.signals.length,
      stories: context.stories.length,
      fusedSituations: (context.fusedSituations ?? []).length,
    };
    const completed: Partial<Record<HeavyStage, Record<string, number>>> = {
      INTELLIGENCE_FUSION: fusionCounts,
    };

    const holdingsWeights = buildHoldingsWeights(personalInput);
    const watchlistSymbols = personalInput.watchlistSymbols;

    // Signal — evaluate + persist. Runs BEFORE Radar, always.
    let signalResult: SignalEngineRunResult;
    try {
      signalResult = await deps.runSignal({
        userId,
        context,
        holdings: holdingsWeights,
        watchlistSymbols,
        evaluatedAt: deps.now,
      });
    } catch {
      return fail(
        { classification: "UNKNOWN", reasonCode: "signal-evaluation-threw" },
        "SIGNAL_EVALUATION",
        completed,
      );
    }
    if (!signalResult.persisted) {
      return fail(
        {
          classification: "RETRYABLE",
          reasonCode: persistenceFailureReason("signal", signalResult.warnings),
        },
        "SIGNAL_EVALUATION",
        completed,
      );
    }
    completed.SIGNAL_EVALUATION = {
      signalsEvaluated: signalResult.signals.length,
      signalHistoryEvents: signalResult.historyEvents.length,
    };

    // Radar — evaluate + persist, consuming THIS run's Signal records as
    // read-only enrichment. Never triggers a Signal re-evaluation.
    let radarResult: RadarEngineRunResult;
    try {
      radarResult = await deps.runRadar({
        userId,
        context,
        wavjorSignals: signalResult.signals,
        holdings: holdingsWeights,
        watchlistSymbols,
        evaluatedAt: deps.now,
      });
    } catch {
      return fail(
        { classification: "UNKNOWN", reasonCode: "radar-evaluation-threw" },
        "RADAR_EVALUATION",
        completed,
      );
    }
    if (!radarResult.persisted) {
      return fail(
        {
          classification: "RETRYABLE",
          reasonCode: persistenceFailureReason("radar", radarResult.warnings),
        },
        "RADAR_EVALUATION",
        completed,
      );
    }

    return {
      ok: true,
      // A fanout-spawned job reuses the shared change's already-settled
      // market-truth gate (its cheap watch is skipped entirely) — reported
      // honestly on the run record.
      reusedUpstreamResult: job.sharedChangeKey !== null,
      stageCounts: {
        ...completed,
        RADAR_EVALUATION: {
          situationsEvaluated: radarResult.situations.length,
          radarHistoryEvents: radarResult.historyEvents.length,
        },
        PERSIST_RESULTS: {
          signalStatesPersisted: signalResult.signals.length,
          signalHistoryEventsAppended: signalResult.historyEvents.length,
          radarSituationsPersisted: radarResult.situations.length,
          radarHistoryEventsAppended: radarResult.historyEvents.length,
        },
      },
    };
  };
}
