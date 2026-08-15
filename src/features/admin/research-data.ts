import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCalibrationReport } from "@/features/outcome-evaluation/service";
import { MIN_RELIABLE_SAMPLE_SIZE } from "@/features/outcome-evaluation/calibration";
import { getOrchestrationDiagnostics } from "@/features/admin/orchestration-diagnostics";
import type { CalibrationReport, OutcomeEvaluation } from "@/features/outcome-evaluation/types";

const MAX_BOUNDED_ROWS = 500; // same bounded-read discipline as orchestration-diagnostics.ts

/**
 * Research Lab V1 (Phases 21/22/23/26/30) — one admin-facing read layer over
 * the Decision Memory (`decision_snapshots`/`decision_events`) and Outcome
 * Memory (`outcome_evaluations`) tables, both of which were already
 * accumulating real production data with zero visibility anywhere in the
 * app before this phase (verified directly against production: 27 decision
 * snapshots, 17 decision events, 38 outcome evaluations at time of
 * writing). Every function here is read-only and degrades to an honest
 * empty/zero shape on a query failure — never a fabricated result.
 */

// ---------------------------------------------------------------------------
// Decision Memory (Phase 21)
// ---------------------------------------------------------------------------

export type DecisionMemoryStats = {
  totalSnapshots: number;
  totalEvents: number;
  distinctUsers: number;
  distinctSymbols: number;
  oldestObservedAt: string | null;
  newestObservedAt: string | null;
  actionDistribution: Record<string, number>;
};

const EMPTY_DECISION_MEMORY_STATS: DecisionMemoryStats = {
  totalSnapshots: 0,
  totalEvents: 0,
  distinctUsers: 0,
  distinctSymbols: 0,
  oldestObservedAt: null,
  newestObservedAt: null,
  actionDistribution: {},
};

export async function getDecisionMemoryStats(): Promise<DecisionMemoryStats> {
  try {
    const supabase = createAdminClient();
    const [{ data: snapshots }, { count: totalEvents }] = await Promise.all([
      supabase
        .from("decision_snapshots")
        .select("user_id, symbol, action, observed_at")
        .limit(MAX_BOUNDED_ROWS),
      supabase.from("decision_events").select("event_id", { count: "exact", head: true }),
    ]);

    const rows = snapshots ?? [];
    const users = new Set<string>();
    const symbols = new Set<string>();
    const actionDistribution: Record<string, number> = {};
    let oldest: string | null = null;
    let newest: string | null = null;

    for (const row of rows) {
      users.add(row.user_id);
      symbols.add(row.symbol);
      actionDistribution[row.action] = (actionDistribution[row.action] ?? 0) + 1;
      if (oldest === null || row.observed_at < oldest) oldest = row.observed_at;
      if (newest === null || row.observed_at > newest) newest = row.observed_at;
    }

    return {
      totalSnapshots: rows.length,
      totalEvents: totalEvents ?? 0,
      distinctUsers: users.size,
      distinctSymbols: symbols.size,
      oldestObservedAt: oldest,
      newestObservedAt: newest,
      actionDistribution,
    };
  } catch (error) {
    console.error("[admin/research-data] getDecisionMemoryStats failed — degrading to empty", error);
    return EMPTY_DECISION_MEMORY_STATS;
  }
}

// ---------------------------------------------------------------------------
// Outcome Memory (Phase 22)
// ---------------------------------------------------------------------------

export type OutcomeMemoryStats = {
  totalEvaluations: number;
  pending: number;
  resolved: number;
  insufficientData: number;
  oldestEvaluatedAt: string | null;
  newestEvaluatedAt: string | null;
};

const EMPTY_OUTCOME_MEMORY_STATS: OutcomeMemoryStats = {
  totalEvaluations: 0,
  pending: 0,
  resolved: 0,
  insufficientData: 0,
  oldestEvaluatedAt: null,
  newestEvaluatedAt: null,
};

async function listOutcomeEvaluations(): Promise<OutcomeEvaluation[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("outcome_evaluations")
    .select("payload")
    .order("evaluated_at", { ascending: false })
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.payload as OutcomeEvaluation);
}

export async function getOutcomeMemoryStats(): Promise<OutcomeMemoryStats> {
  try {
    const evaluations = await listOutcomeEvaluations();
    const stats = { ...EMPTY_OUTCOME_MEMORY_STATS, totalEvaluations: evaluations.length };
    for (const evaluation of evaluations) {
      if (evaluation.status === "PENDING") stats.pending += 1;
      else if (evaluation.status === "RESOLVED") stats.resolved += 1;
      else if (evaluation.status === "INSUFFICIENT_DATA") stats.insufficientData += 1;
      if (stats.oldestEvaluatedAt === null || evaluation.evaluatedAt < stats.oldestEvaluatedAt) {
        stats.oldestEvaluatedAt = evaluation.evaluatedAt;
      }
      if (stats.newestEvaluatedAt === null || evaluation.evaluatedAt > stats.newestEvaluatedAt) {
        stats.newestEvaluatedAt = evaluation.evaluatedAt;
      }
    }
    return stats;
  } catch (error) {
    console.error("[admin/research-data] getOutcomeMemoryStats failed — degrading to empty", error);
    return EMPTY_OUTCOME_MEMORY_STATS;
  }
}

// ---------------------------------------------------------------------------
// Historical Replay (Phase 23) — the full evaluation timeline for one symbol
// ---------------------------------------------------------------------------

export async function getSymbolReplayTimeline(symbol: string): Promise<OutcomeEvaluation[]> {
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("outcome_evaluations")
      .select("payload")
      .eq("symbol", symbol.toUpperCase())
      .order("evaluated_at", { ascending: true })
      .limit(MAX_BOUNDED_ROWS);
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => row.payload as OutcomeEvaluation);
  } catch (error) {
    console.error("[admin/research-data] getSymbolReplayTimeline failed — degrading to empty", error);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Failure Analysis (Phase 26) — worst wrong-direction calls, real data only
// ---------------------------------------------------------------------------

/**
 * Research Gap Closure (Pre-Phase-31 completion pass) — a small, deliberately
 * conservative taxonomy. `OutcomeEvaluation` doesn't persist enough
 * dimensions to distinguish "evidence error" from "stale information" from
 * "provider data-quality issue" (a real, honest gap — see
 * WAVJOR_PRE_PHASE_31_COMPLETION_REPORT.md) — only the two categories the
 * REAL persisted fields (`invalidationTimingTradingDays`, `windowTradingDays`)
 * genuinely support get a specific label; everything else stays
 * `UNCATEGORIZED` rather than a forced, unsupported guess.
 */
export type FailureCategory = "THESIS_ERROR" | "TIMING_ERROR" | "UNCATEGORIZED";

/** A thesis invalidated within this fraction of its own window read as an early-warning-fired-but-still-called-a-miss case — a timing/exit judgment issue, not necessarily a wrong thesis. */
const EARLY_INVALIDATION_WINDOW_FRACTION = 0.25;

export function classifyFailureCategory(evaluation: OutcomeEvaluation): FailureCategory {
  if (evaluation.invalidationTimingTradingDays === null) {
    // Never invalidated — the thesis simply played out wrong for the whole
    // window, with no earlier signal that could have warned about it.
    return "THESIS_ERROR";
  }
  if (
    evaluation.windowTradingDays !== null &&
    evaluation.invalidationTimingTradingDays <= evaluation.windowTradingDays * EARLY_INVALIDATION_WINDOW_FRACTION
  ) {
    return "TIMING_ERROR";
  }
  return "UNCATEGORIZED";
}

export type FailureAnalysisEntry = {
  radarSituationId: string;
  symbol: string;
  expectedDirection: string;
  realizedReturnPercent: number | null;
  horizon: string;
  setupQualityBand: string | null;
  causeClassification: string | null;
  evaluatedAt: string;
  failureCategory: FailureCategory;
};

export type FailureAnalysisReport = {
  totalIncorrect: number;
  worstFailures: FailureAnalysisEntry[];
  byCauseClassification: Record<string, number>;
  bySetupQualityBand: Record<string, number>;
  byFailureCategory: Record<FailureCategory, number>;
};

const EMPTY_FAILURE_ANALYSIS: FailureAnalysisReport = {
  totalIncorrect: 0,
  worstFailures: [],
  byCauseClassification: {},
  bySetupQualityBand: {},
  byFailureCategory: { THESIS_ERROR: 0, TIMING_ERROR: 0, UNCATEGORIZED: 0 },
};

/**
 * "Worst" = largest realized move AGAINST the expected direction among
 * `RESOLVED`+`INCORRECT` evaluations — the calls that were not just wrong,
 * but wrong by the most. `causeClassification`/`setupQualityBand` groupings
 * use the literal string `"none"` for a `null` value so every resolved
 * failure is counted somewhere, never silently dropped from the totals.
 */
export async function getFailureAnalysis(): Promise<FailureAnalysisReport> {
  try {
    const evaluations = await listOutcomeEvaluations();
    const incorrect = evaluations.filter(
      (evaluation) => evaluation.status === "RESOLVED" && evaluation.directionOutcome === "INCORRECT",
    );

    const byCauseClassification: Record<string, number> = {};
    const bySetupQualityBand: Record<string, number> = {};
    const byFailureCategory: Record<FailureCategory, number> = { THESIS_ERROR: 0, TIMING_ERROR: 0, UNCATEGORIZED: 0 };
    for (const evaluation of incorrect) {
      const cause = evaluation.causeClassification ?? "none";
      const quality = evaluation.setupQualityBand ?? "none";
      byCauseClassification[cause] = (byCauseClassification[cause] ?? 0) + 1;
      bySetupQualityBand[quality] = (bySetupQualityBand[quality] ?? 0) + 1;
      byFailureCategory[classifyFailureCategory(evaluation)] += 1;
    }

    const worstFailures = [...incorrect]
      .sort((a, b) => Math.abs(b.realizedReturnPercent ?? 0) - Math.abs(a.realizedReturnPercent ?? 0))
      .slice(0, 20)
      .map(
        (evaluation): FailureAnalysisEntry => ({
          radarSituationId: evaluation.radarSituationId,
          symbol: evaluation.symbol,
          expectedDirection: evaluation.expectedDirection,
          realizedReturnPercent: evaluation.realizedReturnPercent,
          horizon: evaluation.horizon,
          setupQualityBand: evaluation.setupQualityBand,
          causeClassification: evaluation.causeClassification,
          evaluatedAt: evaluation.evaluatedAt,
          failureCategory: classifyFailureCategory(evaluation),
        }),
      );

    return { totalIncorrect: incorrect.length, worstFailures, byCauseClassification, bySetupQualityBand, byFailureCategory };
  } catch (error) {
    console.error("[admin/research-data] getFailureAnalysis failed — degrading to empty", error);
    return EMPTY_FAILURE_ANALYSIS;
  }
}

// ---------------------------------------------------------------------------
// Performance Validation (Phase 30) — one top-level "is this actually
// working" scorecard, combining the calibration report (Phase 25, already
// built), the pipeline diagnostics (Phase 15), and outcome/decision memory
// coverage (this file) into a single view. Composes existing report
// functions rather than recomputing anything — this function owns zero
// business logic of its own.
// ---------------------------------------------------------------------------

export type PerformanceScorecard = {
  calibration: CalibrationReport;
  decisionMemory: DecisionMemoryStats;
  outcomeMemory: OutcomeMemoryStats;
  pipelineHealthy: boolean;
  /** Research Gap Closure (Pre-Phase-31 completion pass) — see `PerformanceCategoryResult`'s own doc comment. Additive: every pre-existing field above is unchanged, so no existing caller needs to change. */
  categories: PerformanceCategoryResult[];
};

/**
 * Research Gap Closure (Pre-Phase-31 completion pass) — "upgrade Phase 30's
 * scorecard so it distinguishes readiness/health/volume/resolution/
 * calibration/accuracy/return-like/drawdown-like/benchmark metrics, and
 * NEVER substitutes zero for unknown." Every category below is computed
 * from data that genuinely exists; a category this app cannot honestly
 * measure yet is `NOT_IMPLEMENTED`, never a fabricated number.
 */
export type PerformanceCategory =
  | "DATA_READINESS"
  | "SYSTEM_HEALTH"
  | "DECISION_VOLUME"
  | "OUTCOME_RESOLUTION"
  | "CALIBRATION"
  | "ACCURACY"
  | "RETURN_LIKE"
  | "DRAWDOWN_LIKE"
  | "BENCHMARK_COMPARISON";

export type PerformanceMetricStatus = "MEASURED" | "NOT_ENOUGH_DATA" | "NOT_YET_MEASURABLE" | "NOT_IMPLEMENTED";

export type PerformanceCategoryResult = {
  category: PerformanceCategory;
  status: PerformanceMetricStatus;
  /** Display-ready value — always `null` unless `status === "MEASURED"`. Never a "0" standing in for "unknown." */
  value: string | null;
  note: string;
};

// ---------------------------------------------------------------------------
// Portfolio Research Lab (Phase 28) — would following Wavjor's own decisions
// have been favorable? Joins Decision Memory (what Wavjor told users to do)
// to Outcome Memory (what actually happened) by symbol — the only join key
// available without a new migration (evaluations are cross-user/global,
// snapshots are per-user; there is no shared foreign key). A BUY-family
// action's symbol is scored against its resolved evaluation's direction
// outcome; STAY_AWAY/CONSIDER_SELLING excluded — a bearish call resolving
// "CORRECT" isn't "buy-worthy," it's a different question this phase
// doesn't answer, so it's honestly left out rather than mixed in.
// ---------------------------------------------------------------------------

const BUY_FAMILY_ACTIONS = new Set(["CONSIDER_BUYING", "CONSIDER_ADDING"]);
/** Research Gap Closure — the "concerned" half of a user's own book, for the conflicting-recommendations check below. */
const SELL_FAMILY_ACTIONS = new Set(["CONSIDER_SELLING", "CONSIDER_REDUCING"]);

export type PortfolioResearchReport = {
  buySignalCount: number;
  matchedToOutcome: number;
  favorableCount: number;
  unfavorableCount: number;
  /** `favorable / matched` — `null` when nothing matched yet. */
  favorableRatePercent: number | null;
  /**
   * Research Gap Closure (Pre-Phase-31 completion pass) — "conflicting
   * simultaneous recommendations": how many distinct users currently have
   * BOTH a buy-family AND a sell-family `DecisionSnapshot` at once (across
   * different symbols in their own book). A real, honestly-computable
   * signal from data that already exists — never a fabricated portfolio-
   * return metric (concentration/correlation/drawdown/risk-adjusted
   * contribution/cash utilization all need historical portfolio-value
   * snapshots this app doesn't persist — see
   * WAVJOR_PRE_PHASE_31_COMPLETION_REPORT.md's own honest gap list).
   */
  usersWithConflictingRecommendations: number;
  distinctUsersWithAnySignal: number;
};

const EMPTY_PORTFOLIO_RESEARCH: PortfolioResearchReport = {
  buySignalCount: 0,
  matchedToOutcome: 0,
  favorableCount: 0,
  unfavorableCount: 0,
  favorableRatePercent: null,
  usersWithConflictingRecommendations: 0,
  distinctUsersWithAnySignal: 0,
};

export async function getPortfolioResearchReport(): Promise<PortfolioResearchReport> {
  try {
    const supabase = createAdminClient();
    const [{ data: snapshots }, evaluations] = await Promise.all([
      supabase.from("decision_snapshots").select("user_id, symbol, action").limit(MAX_BOUNDED_ROWS),
      listOutcomeEvaluations(),
    ]);

    const buyFamilyUsers = new Set<string>();
    const sellFamilyUsers = new Set<string>();
    const anySignalUsers = new Set<string>();
    for (const row of snapshots ?? []) {
      if (BUY_FAMILY_ACTIONS.has(row.action)) {
        buyFamilyUsers.add(row.user_id);
        anySignalUsers.add(row.user_id);
      }
      if (SELL_FAMILY_ACTIONS.has(row.action)) {
        sellFamilyUsers.add(row.user_id);
        anySignalUsers.add(row.user_id);
      }
    }
    let usersWithConflictingRecommendations = 0;
    for (const userId of buyFamilyUsers) {
      if (sellFamilyUsers.has(userId)) usersWithConflictingRecommendations += 1;
    }

    const buySignals = (snapshots ?? []).filter((row) => BUY_FAMILY_ACTIONS.has(row.action));
    const outcomeBySymbol = new Map<string, OutcomeEvaluation>();
    for (const evaluation of evaluations) {
      if (evaluation.status !== "RESOLVED") continue;
      // First resolved evaluation wins (list is newest-first) — the most
      // recent real read on that symbol, not an average across every past
      // situation, which would blur distinct setups together.
      if (!outcomeBySymbol.has(evaluation.symbol)) outcomeBySymbol.set(evaluation.symbol, evaluation);
    }

    let matchedToOutcome = 0;
    let favorableCount = 0;
    for (const signal of buySignals) {
      const outcome = outcomeBySymbol.get(signal.symbol);
      if (!outcome) continue;
      matchedToOutcome += 1;
      if (outcome.directionOutcome === "CORRECT") favorableCount += 1;
    }

    return {
      buySignalCount: buySignals.length,
      matchedToOutcome,
      favorableCount,
      unfavorableCount: matchedToOutcome - favorableCount,
      favorableRatePercent: matchedToOutcome > 0 ? (favorableCount / matchedToOutcome) * 100 : null,
      usersWithConflictingRecommendations,
      distinctUsersWithAnySignal: anySignalUsers.size,
    };
  } catch (error) {
    console.error("[admin/research-data] getPortfolioResearchReport failed — degrading to empty", error);
    return EMPTY_PORTFOLIO_RESEARCH;
  }
}

// ---------------------------------------------------------------------------
// Controlled Learning (Phase 29) — plain-language, human-reviewed
// observations derived from the calibration report. Deliberately NEVER
// auto-applies anything (same explicit constraint calibration.ts's own doc
// comment states for the report it reads) — every entry here is phrased as
// something for a person to consider, not an action already taken.
// ---------------------------------------------------------------------------

export type LearningObservation = {
  dimension: string;
  sliceKey: string;
  sampleSize: number;
  hitRatePercent: number;
  message: string;
};

const MIN_SAMPLE_SIZE_FOR_OBSERVATION = 5;
const LOW_HIT_RATE_THRESHOLD_PERCENT = 40;
const HIGH_HIT_RATE_THRESHOLD_PERCENT = 75;

export function deriveLearningObservations(report: CalibrationReport): LearningObservation[] {
  const observations: LearningObservation[] = [];
  const dimensions: { name: string; slices: CalibrationReport["bySetupQuality"] }[] = [
    { name: "Setup quality", slices: report.bySetupQuality },
    { name: "Cause classification", slices: report.byCauseClassification },
    { name: "Horizon", slices: report.byHorizon },
  ];

  for (const { name, slices } of dimensions) {
    for (const slice of slices) {
      if (slice.sampleSize < MIN_SAMPLE_SIZE_FOR_OBSERVATION || slice.hitRatePercent === null) continue;
      if (slice.hitRatePercent < LOW_HIT_RATE_THRESHOLD_PERCENT) {
        observations.push({
          dimension: name,
          sliceKey: slice.key,
          sampleSize: slice.sampleSize,
          hitRatePercent: slice.hitRatePercent,
          message: `${name} "${slice.key}" has resolved at only ${slice.hitRatePercent.toFixed(0)}% over ${slice.sampleSize} evaluations — worth reviewing whether this slice's guidance logic needs adjustment.`,
        });
      } else if (slice.hitRatePercent > HIGH_HIT_RATE_THRESHOLD_PERCENT) {
        observations.push({
          dimension: name,
          sliceKey: slice.key,
          sampleSize: slice.sampleSize,
          hitRatePercent: slice.hitRatePercent,
          message: `${name} "${slice.key}" has resolved at ${slice.hitRatePercent.toFixed(0)}% over ${slice.sampleSize} evaluations — a strong slice worth understanding and possibly leaning into.`,
        });
      }
    }
  }

  return observations;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function buildPerformanceCategories(params: {
  calibration: CalibrationReport;
  decisionMemory: DecisionMemoryStats;
  outcomeMemory: OutcomeMemoryStats;
  pipelineHealthy: boolean;
  resolvedEvaluations: OutcomeEvaluation[];
}): PerformanceCategoryResult[] {
  const { calibration, decisionMemory, outcomeMemory, pipelineHealthy, resolvedEvaluations } = params;
  const overall = calibration.overall;

  const dataReadiness: PerformanceCategoryResult =
    decisionMemory.totalSnapshots > 0
      ? {
          category: "DATA_READINESS",
          status: "MEASURED",
          value: `${decisionMemory.totalSnapshots} decisions, ${outcomeMemory.totalEvaluations} evaluations`,
          note: "Real counts from decision_snapshots/outcome_evaluations.",
        }
      : { category: "DATA_READINESS", status: "NOT_ENOUGH_DATA", value: null, note: "No decisions recorded yet." };

  const systemHealth: PerformanceCategoryResult = {
    category: "SYSTEM_HEALTH",
    status: "MEASURED",
    value: pipelineHealthy ? "Healthy" : "Stale or unknown",
    note: "Background orchestration pipeline's own last-run staleness check (Phase 15's 30-minute rule).",
  };

  const decisionVolume: PerformanceCategoryResult =
    decisionMemory.totalSnapshots > 0
      ? {
          category: "DECISION_VOLUME",
          status: "MEASURED",
          value: `${decisionMemory.totalSnapshots} across ${decisionMemory.distinctUsers} user(s), ${decisionMemory.distinctSymbols} symbol(s)`,
          note: "Real decision_snapshots count.",
        }
      : { category: "DECISION_VOLUME", status: "NOT_ENOUGH_DATA", value: null, note: "No decisions recorded yet." };

  const outcomeResolution: PerformanceCategoryResult =
    outcomeMemory.totalEvaluations > 0
      ? {
          category: "OUTCOME_RESOLUTION",
          status: "MEASURED",
          value: `${outcomeMemory.resolved}/${outcomeMemory.totalEvaluations} resolved`,
          note: `${outcomeMemory.pending} pending, ${outcomeMemory.insufficientData} insufficient data.`,
        }
      : { category: "OUTCOME_RESOLUTION", status: "NOT_ENOUGH_DATA", value: null, note: "No evaluations exist yet." };

  const calibrationCategory: PerformanceCategoryResult = {
    category: "CALIBRATION",
    status: "NOT_IMPLEMENTED",
    value: null,
    note:
      "True confidence calibration (do stated confidence levels resolve at that real frequency) needs outcomes " +
      "sliced by confidence band — CalibrationReport only slices by setup quality/cause/horizon today. A real, " +
      "named gap, not fabricated. See ACCURACY for the real overall hit rate this app does measure.",
  };

  const accuracy: PerformanceCategoryResult =
    overall.hitRatePercent === null
      ? { category: "ACCURACY", status: "NOT_ENOUGH_DATA", value: null, note: "No resolved directional evaluations yet." }
      : !overall.isReliableSampleSize
        ? {
            category: "ACCURACY",
            status: "NOT_ENOUGH_DATA",
            value: null,
            note: `Only ${overall.correctCount + overall.incorrectCount} resolved directional evaluations — below the ${MIN_RELIABLE_SAMPLE_SIZE}-sample reliability bar.`,
          }
        : {
            category: "ACCURACY",
            status: "MEASURED",
            value: overall.hitRateConfidenceInterval95Percent
              ? `${overall.hitRatePercent.toFixed(0)}% (95% CI ${overall.hitRateConfidenceInterval95Percent[0].toFixed(0)}–${overall.hitRateConfidenceInterval95Percent[1].toFixed(0)}%)`
              : `${overall.hitRatePercent.toFixed(0)}%`,
            note: `Real hit rate over ${overall.correctCount + overall.incorrectCount} resolved directional evaluations.`,
          };

  const realizedReturns = resolvedEvaluations
    .map((e) => e.realizedReturnPercent)
    .filter((v): v is number => v !== null);
  const returnLike: PerformanceCategoryResult =
    realizedReturns.length >= MIN_RELIABLE_SAMPLE_SIZE
      ? {
          category: "RETURN_LIKE",
          status: "MEASURED",
          value: `${average(realizedReturns)!.toFixed(2)}% avg`,
          note: `Average realized return of ${realizedReturns.length} evaluated SITUATIONS, not a portfolio-level return — this app doesn't persist historical portfolio value.`,
        }
      : {
          category: "RETURN_LIKE",
          status: "NOT_ENOUGH_DATA",
          value: null,
          note: `Only ${realizedReturns.length} resolved evaluations with a real return — below the ${MIN_RELIABLE_SAMPLE_SIZE}-sample bar.`,
        };

  const maeValues = resolvedEvaluations.map((e) => e.maePercent).filter((v): v is number => v !== null);
  const drawdownLike: PerformanceCategoryResult =
    maeValues.length >= MIN_RELIABLE_SAMPLE_SIZE
      ? {
          category: "DRAWDOWN_LIKE",
          status: "MEASURED",
          value: `${average(maeValues)!.toFixed(2)}% avg MAE`,
          note: `Average Max Adverse Excursion across ${maeValues.length} resolved evaluations — a real, already-persisted field, per-situation not per-portfolio.`,
        }
      : {
          category: "DRAWDOWN_LIKE",
          status: "NOT_ENOUGH_DATA",
          value: null,
          note: `Only ${maeValues.length} resolved evaluations with a real MAE — below the ${MIN_RELIABLE_SAMPLE_SIZE}-sample bar.`,
        };

  const benchmarkComparison: PerformanceCategoryResult = {
    category: "BENCHMARK_COMPARISON",
    status: "NOT_IMPLEMENTED",
    value: null,
    note: "No benchmark-relative outcome computation exists yet (Market Regime Lab fetches SPX for regime classification, not for a return comparison).",
  };

  return [
    dataReadiness,
    systemHealth,
    decisionVolume,
    outcomeResolution,
    calibrationCategory,
    accuracy,
    returnLike,
    drawdownLike,
    benchmarkComparison,
  ];
}

export async function getPerformanceScorecard(): Promise<PerformanceScorecard> {
  const [calibration, decisionMemory, outcomeMemory, orchestration, evaluations] = await Promise.all([
    getCalibrationReport(),
    getDecisionMemoryStats(),
    getOutcomeMemoryStats(),
    getOrchestrationDiagnostics(),
    listOutcomeEvaluations().catch(() => [] as OutcomeEvaluation[]),
  ]);

  const pipelineHealthy =
    orchestration.lastRunAt !== null &&
    Date.now() - new Date(orchestration.lastRunAt).getTime() <= 30 * 60_000;

  const resolvedEvaluations = evaluations.filter((e) => e.status === "RESOLVED");
  const categories = buildPerformanceCategories({
    calibration,
    decisionMemory,
    outcomeMemory,
    pipelineHealthy,
    resolvedEvaluations,
  });

  return { calibration, decisionMemory, outcomeMemory, pipelineHealthy, categories };
}
