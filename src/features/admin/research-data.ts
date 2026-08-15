import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCalibrationReport } from "@/features/outcome-evaluation/service";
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

export type FailureAnalysisEntry = {
  radarSituationId: string;
  symbol: string;
  expectedDirection: string;
  realizedReturnPercent: number | null;
  horizon: string;
  setupQualityBand: string | null;
  causeClassification: string | null;
  evaluatedAt: string;
};

export type FailureAnalysisReport = {
  totalIncorrect: number;
  worstFailures: FailureAnalysisEntry[];
  byCauseClassification: Record<string, number>;
  bySetupQualityBand: Record<string, number>;
};

const EMPTY_FAILURE_ANALYSIS: FailureAnalysisReport = {
  totalIncorrect: 0,
  worstFailures: [],
  byCauseClassification: {},
  bySetupQualityBand: {},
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
    for (const evaluation of incorrect) {
      const cause = evaluation.causeClassification ?? "none";
      const quality = evaluation.setupQualityBand ?? "none";
      byCauseClassification[cause] = (byCauseClassification[cause] ?? 0) + 1;
      bySetupQualityBand[quality] = (bySetupQualityBand[quality] ?? 0) + 1;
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
        }),
      );

    return { totalIncorrect: incorrect.length, worstFailures, byCauseClassification, bySetupQualityBand };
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

export type PortfolioResearchReport = {
  buySignalCount: number;
  matchedToOutcome: number;
  favorableCount: number;
  unfavorableCount: number;
  /** `favorable / matched` — `null` when nothing matched yet. */
  favorableRatePercent: number | null;
};

const EMPTY_PORTFOLIO_RESEARCH: PortfolioResearchReport = {
  buySignalCount: 0,
  matchedToOutcome: 0,
  favorableCount: 0,
  unfavorableCount: 0,
  favorableRatePercent: null,
};

export async function getPortfolioResearchReport(): Promise<PortfolioResearchReport> {
  try {
    const supabase = createAdminClient();
    const [{ data: snapshots }, evaluations] = await Promise.all([
      supabase.from("decision_snapshots").select("symbol, action").limit(MAX_BOUNDED_ROWS),
      listOutcomeEvaluations(),
    ]);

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

export async function getPerformanceScorecard(): Promise<PerformanceScorecard> {
  const [calibration, decisionMemory, outcomeMemory, orchestration] = await Promise.all([
    getCalibrationReport(),
    getDecisionMemoryStats(),
    getOutcomeMemoryStats(),
    getOrchestrationDiagnostics(),
  ]);

  const pipelineHealthy =
    orchestration.lastRunAt !== null &&
    Date.now() - new Date(orchestration.lastRunAt).getTime() <= 30 * 60_000;

  return { calibration, decisionMemory, outcomeMemory, pipelineHealthy };
}
