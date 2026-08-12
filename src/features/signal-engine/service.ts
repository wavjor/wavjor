import "server-only";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { FusionAvailabilityMeta } from "@/features/intelligence-fusion/types";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import { evaluateSignalEngine } from "@/features/signal-engine/lifecycle";
import { getSignalRepository } from "@/features/signal-engine/persistence";
import type {
  SignalEngineInput,
  SignalHistoryEvent,
  SignalRecord,
} from "@/features/signal-engine/types";

/**
 * Signal Engine V1 — server-only production entry point.
 *
 * Consumes ONE already-built `WavjorIntelligenceContext` (its fused
 * situations, evaluator signals, and availability meta) plus the caller's
 * server-derived holdings/watchlist — never re-running the Intelligence
 * Engine, never fetching a provider, never calling an LLM, and never
 * triggering Research. The entire computation is `lifecycle.ts`'s pure
 * `evaluateSignalEngine()`; this module only adds previous-state loading
 * and durable persistence around it.
 *
 * No production surface calls this yet (deliberate — same "persistence
 * only, no caller" staging as memory-engine Phase 3B): consumption is
 * Radar/UI scope in a later phase. `holdings`/`watchlistSymbols` MUST come
 * from a server-derived, session-scoped source (e.g.
 * `getServerPersonalSummaryInput()`) — never from client-supplied state,
 * per the codebase-wide security discipline.
 */

const EMPTY_FUSION_META: FusionAvailabilityMeta = {
  hasVerifiedLiveEventEvidence: false,
  hasSimulatedEventEvidence: false,
  hasMacroEvidence: false,
};

export type RunSignalEngineParams = {
  userId: string;
  context: WavjorIntelligenceContext;
  holdings: { symbol: string; weightPercent: number }[];
  watchlistSymbols: string[];
  /** Explicit evaluation clock for determinism/testing; defaults to now — the ONLY wall-clock read in this feature, and only at this outermost boundary. */
  evaluatedAt?: string;
  /** Injectable for tests; defaults to the Supabase-backed repository. */
  repository?: SignalRepository;
};

export type SignalEngineRunResult = {
  signals: SignalRecord[];
  /** Only the events this run produced (append-only; already persisted when `persisted` is true). */
  historyEvents: SignalHistoryEvent[];
  evaluatedAt: string;
  /**
   * False when previous state could not be loaded or writes failed — the
   * returned signals are then a stateless evaluation (everything looks
   * NEW) and nothing was written, so a broken store can neither corrupt
   * lifecycle continuity nor block the evaluation itself.
   */
  persisted: boolean;
  warnings: string[];
};

export async function runSignalEngine(
  params: RunSignalEngineParams,
): Promise<SignalEngineRunResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  const warnings: string[] = [];

  const input: SignalEngineInput = {
    situations: params.context.fusedSituations ?? [],
    fusionMeta: params.context.fusionMeta ?? EMPTY_FUSION_META,
    evaluatorSignals: params.context.signals,
    holdings: params.holdings,
    watchlistSymbols: params.watchlistSymbols,
    evaluatedAt,
    causeAttributions: params.context.causeAttributions ?? [],
  };

  let repository: SignalRepository | null = params.repository ?? null;
  let previousRecords: SignalRecord[] = [];
  let previousStateLoaded = false;
  try {
    repository = repository ?? (await getSignalRepository());
    previousRecords = await repository.listSignalStates(params.userId);
    previousStateLoaded = true;
  } catch (error) {
    console.error(
      "[signal-engine/service] loading previous signal states failed — evaluating statelessly, nothing will be persisted",
      error,
    );
    warnings.push("previous-state-unavailable");
  }

  const result = evaluateSignalEngine(input, previousRecords);

  // Persist ONLY when the previous state genuinely loaded — writing
  // "everything is NEW" records over real lifecycle state because a read
  // failed would corrupt history continuity.
  let persisted = false;
  if (previousStateLoaded && repository) {
    try {
      for (const record of result.records) {
        await repository.saveSignalState(params.userId, record);
      }
      await repository.appendHistoryEvents(params.userId, result.historyEvents);
      persisted = true;
    } catch (error) {
      console.error(
        "[signal-engine/service] persisting signal evaluation failed — returning in-memory result only",
        error,
      );
      warnings.push("persistence-failed");
    }
  }

  return {
    signals: result.records,
    historyEvents: result.historyEvents,
    evaluatedAt,
    persisted,
    warnings,
  };
}
