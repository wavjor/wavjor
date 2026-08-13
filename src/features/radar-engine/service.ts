import "server-only";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { FusionAvailabilityMeta } from "@/features/intelligence-fusion/types";
import type { WavjorSignal } from "@/features/signal-engine/types";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { evaluateRadarEngine } from "@/features/radar-engine/lifecycle";
import { getRadarRepository } from "@/features/radar-engine/persistence";
import type {
  RadarEngineInput,
  RadarHistoryEvent,
  RadarSituationRecord,
} from "@/features/radar-engine/types";
import { applyThesisLifecycle } from "@/features/thesis-lifecycle/builder";
import { applyPersonalRelevance } from "@/features/personal-relevance/builder";
import {
  DEFAULT_PERSONAL_RELEVANCE_PROFILE,
  type PersonalRelevanceHolding,
  type PersonalRelevanceProfile,
} from "@/features/personal-relevance/types";
import { applyDecisionGuidance } from "@/features/decision-guidance/builder";
import { buildDiscoveryRadarInputForUser } from "@/features/discovery-bridge/service";
import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Radar Engine V1 — server-only production entry point, and the ONLY
 * transport-facing surface: everything under it is pure domain logic with
 * zero React/Next.js/route/scheduler dependency, so background workers, an
 * authenticated HTTP API, the Next.js server surface, a future React
 * Native backend, and tests all consume the exact same typed engine.
 *
 * Consumes ONE already-built `WavjorIntelligenceContext` plus the caller's
 * already-computed Signal Engine output and server-derived holdings/
 * watchlist — never re-running any engine, never fetching a provider,
 * never calling an LLM, never triggering Research. The "cheap watch →
 * meaningful change → heavier engines" orchestration is a LATER phase's
 * job: this service only detects/tracks; a future orchestrator reads
 * `novelty`/history to decide when to request Signal reevaluation.
 *
 * No production surface calls this yet (same staging as signal-engine).
 * `holdings`/`watchlistSymbols`/`wavjorSignals`/`personalProfile` MUST come
 * from server-derived, session-scoped sources — never client-supplied
 * state.
 */

const EMPTY_FUSION_META: FusionAvailabilityMeta = {
  hasVerifiedLiveEventEvidence: false,
  hasSimulatedEventEvidence: false,
  hasMacroEvidence: false,
};

export type RunRadarEngineParams = {
  userId: string;
  context: WavjorIntelligenceContext;
  /** Already-computed Signal Engine records for this user — read-only enrichment; pass `[]` when unavailable. */
  wavjorSignals: WavjorSignal[];
  /** `assetType` is optional (Market Intelligence V2 Phase 5) — when a caller can't supply it, `personal-relevance/asset-risk.ts` falls back to a symbol heuristic rather than failing the assessment. */
  holdings: PersonalRelevanceHolding[];
  watchlistSymbols: string[];
  /** Market Intelligence V2 Phase 5 — this user's stated risk/horizon preferences; defaults to `DEFAULT_PERSONAL_RELEVANCE_PROFILE` (BALANCED/MEDIUM_TERM) when omitted, same as an unset `user_settings` row. */
  personalProfile?: PersonalRelevanceProfile;
  /**
   * Market Intelligence V2 Final Bridge Phase — the shared, already-computed
   * Global Candidate list (read once from `market-scanner`'s persisted
   * `global_candidates`, NEVER re-scanned per user or per call). Defaults to
   * `[]` — every pre-bridge caller/test simply gets today's exact behavior
   * back. `features/discovery-bridge` decides, per user, which of these are
   * eligible to materialize into THIS run's situations (see that module's
   * own doc comment for the bounded eligibility rule).
   */
  discoveryCandidates?: GlobalCandidateState[];
  /** Explicit evaluation clock for determinism/testing; defaults to now — the ONLY wall-clock read in this feature, at this outermost boundary. */
  evaluatedAt?: string;
  /** Injectable for tests; defaults to the Supabase-backed repository. */
  repository?: RadarRepository;
};

export type RadarEngineRunResult = {
  situations: RadarSituationRecord[];
  historyEvents: RadarHistoryEvent[];
  evaluatedAt: string;
  /** False when previous state could not be loaded or writes failed — evaluation still ran, nothing was written (a broken store can neither corrupt continuity nor block detection). */
  persisted: boolean;
  warnings: string[];
};

export async function runRadarEngine(params: RunRadarEngineParams): Promise<RadarEngineRunResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  const warnings: string[] = [];

  // Market Intelligence V2 Final Bridge Phase — turns this user's eligible
  // slice of the shared Global Candidate list into additional
  // FusedSituation/CauseAttributionResult entries, MERGED into the same
  // arrays the user's own portfolio/watchlist Fusion run already produced.
  // `assessRadar`'s existing `groupSituationsByIdentity` (identity.ts) then
  // handles same-symbol/same-direction merging automatically — a discovery
  // situation for a symbol the user already holds/watches naturally
  // combines into ONE Radar situation, never a duplicate (Phase V of the
  // bridge spec). A bridge failure degrades to zero discovery situations
  // this run, never blocks the user's own normal Radar evaluation.
  let discoveryFusedSituations: RadarEngineInput["situations"] = [];
  let discoveryCauseAttributions: NonNullable<RadarEngineInput["causeAttributions"]> = [];
  try {
    const discoveryInput = buildDiscoveryRadarInputForUser(
      params.discoveryCandidates ?? [],
      params.holdings.map((holding) => holding.symbol),
      params.watchlistSymbols,
    );
    discoveryFusedSituations = discoveryInput.situations;
    discoveryCauseAttributions = discoveryInput.causeAttributions;
  } catch (error) {
    console.error(
      "[radar-engine/service] discovery bridge failed — evaluating with this user's own Fusion situations only",
      error,
    );
    warnings.push("discovery-bridge-failed");
  }

  const input: RadarEngineInput = {
    situations: [...(params.context.fusedSituations ?? []), ...discoveryFusedSituations],
    fusionMeta: params.context.fusionMeta ?? EMPTY_FUSION_META,
    evaluatorSignals: params.context.signals,
    wavjorSignals: params.wavjorSignals,
    // The frozen pure engine's own `holdings` contract is `{ symbol,
    // weightPercent }` only — Phase 5's additive `assetType` never reaches
    // it, same "extend additively, never widen the frozen surface itself"
    // discipline as everywhere else in this app.
    holdings: params.holdings.map((holding) => ({
      symbol: holding.symbol,
      weightPercent: holding.weightPercent,
    })),
    watchlistSymbols: params.watchlistSymbols,
    evaluatedAt,
    causeAttributions: [...(params.context.causeAttributions ?? []), ...discoveryCauseAttributions],
  };

  let repository: RadarRepository | null = params.repository ?? null;
  let previousRecords: RadarSituationRecord[] = [];
  let previousStateLoaded = false;
  try {
    repository = repository ?? (await getRadarRepository());
    previousRecords = await repository.listSituations(params.userId);
    previousStateLoaded = true;
  } catch (error) {
    console.error(
      "[radar-engine/service] loading previous radar state failed — evaluating statelessly, nothing will be persisted",
      error,
    );
    warnings.push("previous-state-unavailable");
  }

  const result = evaluateRadarEngine(input, previousRecords);

  // Market Intelligence V2 Phase 4 — a purely additive, read-only
  // interpretation pass over Radar's own already-decided output. Wrapped in
  // try/catch exactly like the Brain's own degrade discipline
  // (`intelligence-engine/service.ts`): a Thesis Lifecycle failure must
  // never block or corrupt Radar's own frozen V1 evaluation/persistence —
  // it degrades to Radar's unmodified `result.records` (no `thesis` field)
  // instead.
  let situations = result.records;
  try {
    situations = applyThesisLifecycle(result.records, previousRecords, evaluatedAt);
  } catch (error) {
    console.error(
      "[radar-engine/service] thesis lifecycle interpretation failed — persisting Radar's own result unchanged",
      error,
    );
    warnings.push("thesis-lifecycle-failed");
  }

  // Market Intelligence V2 Phase 5 — another purely additive, read-only
  // pass, same degrade discipline as Thesis Lifecycle above: a Personal
  // Relevance failure must never block or corrupt Radar's own evaluation/
  // persistence, and it runs AFTER Thesis Lifecycle so it can read this
  // run's `thesis.horizon` for horizon alignment.
  try {
    situations = applyPersonalRelevance(
      situations,
      params.holdings,
      params.watchlistSymbols,
      params.personalProfile ?? DEFAULT_PERSONAL_RELEVANCE_PROFILE,
    );
  } catch (error) {
    console.error(
      "[radar-engine/service] personal relevance assessment failed — persisting Radar's own result unchanged",
      error,
    );
    warnings.push("personal-relevance-failed");
  }

  // Market Intelligence V2 Phase 6 — another purely additive, read-only
  // pass, same degrade discipline as the two above: a Decision Guidance
  // failure must never block or corrupt Radar's own evaluation/persistence,
  // and it runs AFTER Personal Relevance so it can read this run's own
  // `record.personalRelevance`.
  try {
    situations = applyDecisionGuidance(
      situations,
      (params.personalProfile ?? DEFAULT_PERSONAL_RELEVANCE_PROFILE).riskProfile,
    );
  } catch (error) {
    console.error(
      "[radar-engine/service] decision guidance assessment failed — persisting Radar's own result unchanged",
      error,
    );
    warnings.push("decision-guidance-failed");
  }

  // Persist ONLY when the previous state genuinely loaded — writing
  // "everything is NEW" over real lifecycle state because a read failed
  // would corrupt history continuity (fail closed).
  let persisted = false;
  if (previousStateLoaded && repository) {
    try {
      for (const record of situations) {
        await repository.saveSituation(params.userId, record);
      }
      await repository.appendHistoryEvents(params.userId, result.historyEvents);
      persisted = true;
    } catch (error) {
      console.error(
        "[radar-engine/service] persisting radar evaluation failed — returning in-memory result only",
        error,
      );
      warnings.push("persistence-failed");
    }
  }

  return {
    situations,
    historyEvents: result.historyEvents,
    evaluatedAt,
    persisted,
    warnings,
  };
}
