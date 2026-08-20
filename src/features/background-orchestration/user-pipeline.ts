import "server-only";
import { computePortfolioMetrics, convertHoldingValueToUsd } from "@/lib/portfolio-metrics";
import type { IntelligenceFactsInput } from "@/features/intelligence-engine/fact-builder";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type {
  RunSignalEngineParams,
  SignalEngineRunResult,
} from "@/features/signal-engine/service";
import type { WavjorSignal } from "@/features/signal-engine/types";
import type { RunRadarEngineParams, RadarEngineRunResult } from "@/features/radar-engine/service";
import type { HeavyStage, UserPipelineResult } from "@/features/background-orchestration/runner";
import type { LoadBackgroundUserContextResult } from "@/features/background-orchestration/user-context";
import type {
  CheapWatchOutcome,
  OrchestrationFailure,
  OrchestrationJob,
} from "@/features/background-orchestration/types";
import type { GlobalCandidateState } from "@/features/market-scanner/types";
import {
  DEFAULT_PERSONAL_RELEVANCE_PROFILE,
  type PersonalRelevanceHolding,
  type PersonalRelevanceProfile,
} from "@/features/personal-relevance/types";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { DecisionTrackingRunResult } from "@/features/decision-tracking/service";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import type { RunSmartAlertsResult } from "@/features/smart-alerts/service";
import type { ShadowSetupStateGenerationResult } from "@/features/master-brain/shadow/setup-state-shadow-service";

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
  /**
   * This user's stated risk profile / investment horizon
   * (`personal-relevance/profile-service.ts`'s `loadPersonalRelevanceProfileForUser`,
   * already hardened to never throw — a query failure, missing row, or
   * unrecognized stored value all degrade to
   * `DEFAULT_PERSONAL_RELEVANCE_PROFILE`). Still wrapped in an additional
   * try/catch below: an injected test double or a future caller COULD
   * throw, and a personalization input must never be able to fail the
   * whole pipeline run. Absent → the same safe default.
   */
  loadPersonalProfile?(userId: string): Promise<PersonalRelevanceProfile>;
  /**
   * The Global Scanner's already-persisted candidate list — read ONCE per
   * orchestration tick by the caller (`persistence.ts`'s
   * `getBackgroundUserPipeline`), never re-fetched per user job. Passed
   * straight through to `runRadar()`'s existing `discoveryCandidates`
   * bridge parameter (Final Bridge Phase), which applies this user's own
   * bounded eligibility (top-N shared + this user's held/watched symbols)
   * internally — this module does no candidate selection of its own.
   * Defaults to `[]` (never blocks a user's own portfolio/watchlist Radar
   * run when the scanner has nothing, hasn't run yet, or failed to load).
   */
  discoveryCandidates?: GlobalCandidateState[];
  /**
   * Per-user staged-rollout gate for Global Scanner discovery fan-out
   * (`market_intelligence_v2_discovery`) — structurally separate from
   * whether the scanner itself ran (`global_market_scanner`, checked
   * before the `GLOBAL_MARKET_SCAN` job is even scheduled — see
   * `service.ts`). A `false` result withholds ONLY `discoveryCandidates`
   * for this run; this user's own portfolio/watchlist Radar evaluation is
   * completely unaffected. Absent → discovery candidates flow through
   * unchanged (no gating requested by the caller — matches the historical/
   * test-default behavior). The production binding
   * (`persistence.ts`) always wires a real check, whose own default (no
   * flag row yet) is `false` — never inserted automatically, so rollout
   * stays at 0 users until an operator explicitly enables it.
   */
  isDiscoveryEnabledForUser?(userId: string): Promise<boolean>;
  /**
   * Position Protection & Decision Tracking V1 — both optional and always
   * used together; absent (every pre-existing test/caller) skips decision
   * tracking entirely and behaves exactly like before this phase. Kept as
   * two separate injected functions (context load vs. evaluate+persist)
   * rather than one, matching this file's existing DI granularity
   * (`loadPersonalProfile` is likewise separate from `runRadar`).
   */
  loadHumanActionContext?(userId: string): Promise<HumanActionWiringContext>;
  runDecisionTracking?(params: {
    userId: string;
    now: string;
    records: RadarEngineRunResult["situations"];
    humanActionContext: HumanActionWiringContext;
  }): Promise<DecisionTrackingRunResult>;
  /**
   * Smart Alerts V2 — optional, and only ever invoked after
   * `runDecisionTracking` itself returned (never a standalone trigger);
   * absent skips Smart Alert classification entirely, zero behavior
   * change. Runs from the SAME material transitions/snapshots Decision
   * Tracking's own run already produced (Phase 36) — never a second
   * Decision Tracking evaluation.
   */
  runSmartAlerts?(params: {
    userId: string;
    now: string;
    transitions: DecisionTransition[];
    snapshotsBySymbol: ReadonlyMap<string, DecisionSnapshot>;
    previousSnapshotsBySymbol?: ReadonlyMap<string, DecisionSnapshot>;
    decisionReady: boolean;
  }): Promise<RunSmartAlertsResult>;
  /**
   * Master Brain Phase 2 §2.14 — SHADOW ONLY, optional, best-effort.
   * Absent (the real production `persistence.ts` construction, and every
   * pre-Phase-2 test/caller) skips shadow SetupState generation entirely —
   * zero behavior change, exactly the same "absent = pre-existing
   * behavior" discipline as `runDecisionTracking`/`runSmartAlerts` above.
   * Deliberately NOT wired into `persistence.ts`'s real dependency
   * construction this phase (see `WAVJOR-MASTER-BRAIN-PHASE-2-REPORT.md`
   * §H for why) — this type exists so the pipeline CAN run the shadow
   * step once a real repository implementation exists, without needing a
   * second change to this file's own sequencing/failure-isolation logic
   * later. Reuses THIS run's own `signalResult.signals` — no new provider
   * call, no new I/O beyond whatever the injected function itself does.
   */
  runShadowSetupStateGeneration?(params: {
    signals: WavjorSignal[];
    evaluatedAt: string;
  }): Promise<ShadowSetupStateGenerationResult>;
};

function fail(
  failure: OrchestrationFailure,
  failedStage: HeavyStage,
  completedStageCounts?: Partial<Record<HeavyStage, Record<string, number>>>,
): UserPipelineResult {
  return { ok: false, failure, failedStage, completedStageCounts };
}

/**
 * Same USD-normalized weight math as the fact builder's own
 * `weightPercentBySymbol` — shared production functions, not a
 * re-derivation.
 *
 * Production Semantic + Risk-Fit Cleanup V1 — root cause of the blanket
 * "Your risk fit for this asset isn't fully known yet." warning on every
 * owned position: this function used to return `{symbol, weightPercent}`
 * only, silently dropping `holding.assetType` even though it's already
 * populated on `personalInput.holdings` (real DB data, see
 * `personal-intelligence/sessionless.ts`). `personal-relevance/classifier.ts`'s
 * `resolveRiskAlignment` treats a missing `assetType` as "asset risk tier
 * unknown" and returns `riskAlignment: "UNKNOWN"` BEFORE it ever reaches the
 * user's own risk profile — so every real user's risk alignment was
 * unconditionally "unknown," regardless of a completed profile or the
 * asset's real, already-known type. `assetType` now flows through
 * unchanged; `RunSignalEngineParams.holdings`'s narrower `{symbol,
 * weightPercent}` contract still accepts this (structurally compatible,
 * the frozen Signal engine simply never reads the extra field).
 */
function buildHoldingsWeights(personalInput: IntelligenceFactsInput): PersonalRelevanceHolding[] {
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
      assetType: holding.assetType,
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

    // Master Brain Phase 2 §2.14/§2.15 — SHADOW ONLY, best-effort, isolated.
    // Reuses THIS run's own already-computed `signalResult.signals` (no new
    // provider/LLM call). A failure here is logged and otherwise ignored —
    // it must NEVER fail this stage, block Radar below, or affect anything
    // this function returns. Absent (the real production wiring today)
    // skips this entirely, byte-for-byte the same behavior as before this
    // phase.
    if (deps.runShadowSetupStateGeneration) {
      try {
        await deps.runShadowSetupStateGeneration({
          signals: signalResult.signals,
          evaluatedAt: deps.now,
        });
      } catch (error) {
        console.error(
          "[background-orchestration/user-pipeline] shadow SetupState generation failed — isolated, best-effort, never fails the pipeline run",
          error,
        );
      }
    }

    // This user's stated risk profile / investment horizon — an additive
    // personalization input, never allowed to fail the pipeline. Even
    // though `loadPersonalProfile` (production: `loadPersonalRelevanceProfileForUser`)
    // is itself hardened to never throw, this second try/catch is the
    // pipeline's own compatibility-safe read: an injected dependency
    // throwing here degrades to the honest default rather than failing
    // RADAR_EVALUATION over a personalization-only input.
    let personalProfile: PersonalRelevanceProfile = DEFAULT_PERSONAL_RELEVANCE_PROFILE;
    if (deps.loadPersonalProfile) {
      try {
        personalProfile = await deps.loadPersonalProfile(userId);
      } catch (error) {
        console.error(
          "[background-orchestration/user-pipeline] loadPersonalProfile threw — defaulting safely",
          error,
        );
      }
    }

    // Per-user staged-rollout gate for discovery fan-out — withholds ONLY
    // `discoveryCandidates`, never this user's own portfolio/watchlist
    // Radar evaluation. Fails closed to "withheld" on any evaluation
    // error, matching the underlying flag evaluator's own missing/failure
    // default (never silently leaks fan-out on an error).
    let discoveryCandidates = deps.discoveryCandidates ?? [];
    if (discoveryCandidates.length > 0 && deps.isDiscoveryEnabledForUser) {
      try {
        const allowed = await deps.isDiscoveryEnabledForUser(userId);
        if (!allowed) discoveryCandidates = [];
      } catch (error) {
        console.error(
          "[background-orchestration/user-pipeline] isDiscoveryEnabledForUser threw — withholding discovery fan-out safely",
          error,
        );
        discoveryCandidates = [];
      }
    }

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
        discoveryCandidates,
        personalProfile,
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

    // Position Protection & Decision Tracking V1 — best-effort, additive,
    // same degrade-on-failure discipline as Thesis Lifecycle/Personal
    // Relevance/Decision Guidance's own passes inside `radar-engine/service.ts`:
    // a failure here must never corrupt or block the Signal+Radar
    // persistence this run already durably achieved. Absent injected deps
    // (every pre-existing test) skips this entirely — zero behavior change.
    let decisionTrackingCounts: Record<string, number> = {};
    let smartAlertCounts: Record<string, number> = {};
    if (deps.runDecisionTracking && deps.loadHumanActionContext) {
      try {
        const humanActionContext = await deps.loadHumanActionContext(userId);
        const trackingResult = await deps.runDecisionTracking({
          userId,
          now: deps.now,
          records: radarResult.situations,
          humanActionContext,
        });
        decisionTrackingCounts = {
          decisionSnapshotsEvaluated: trackingResult.evaluatedSymbols.length,
          decisionMaterialTransitions: trackingResult.materialTransitions.length,
          decisionTrackingPersisted: trackingResult.persisted ? 1 : 0,
        };

        // Smart Alerts V2 — Phase 36: runs AFTER Decision Tracking's own
        // persistence succeeded, from the SAME material transitions/
        // snapshots that run already produced (never a second Decision
        // Tracking evaluation). Same best-effort, isolated-failure
        // discipline as decision tracking itself — a Smart Alerts failure
        // must never corrupt or block Signal/Radar/Decision Tracking's own
        // already-durable results.
        if (deps.runSmartAlerts) {
          try {
            const snapshotsBySymbol = new Map(trackingResult.snapshots.map((s) => [s.symbol, s]));
            const alertsResult = await deps.runSmartAlerts({
              userId,
              now: deps.now,
              transitions: trackingResult.materialTransitions,
              snapshotsBySymbol,
              previousSnapshotsBySymbol: trackingResult.previousSnapshots,
              decisionReady: humanActionContext.decisionProfile?.decisionReady ?? false,
            });
            smartAlertCounts = {
              smartAlertEvaluated: alertsResult.smartAlertEvaluated,
              smartAlertCreated: alertsResult.smartAlertCreated,
              smartAlertSuppressed: alertsResult.smartAlertSuppressed,
              smartAlertPersisted: alertsResult.persisted ? 1 : 0,
            };
          } catch (error) {
            console.error(
              "[background-orchestration/user-pipeline] smart alerts failed — best-effort, never fails the pipeline run",
              error,
            );
          }
        }
      } catch (error) {
        console.error(
          "[background-orchestration/user-pipeline] decision tracking failed — best-effort, never fails the pipeline run",
          error,
        );
      }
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
          ...decisionTrackingCounts,
          ...smartAlertCounts,
        },
      },
    };
  };
}
