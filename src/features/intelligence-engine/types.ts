import type { BrainOutput } from "@/features/intelligence-engine/brain/types";
import type { FusedSituation, FusionAvailabilityMeta } from "@/features/intelligence-fusion/types";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";

/**
 * Wavjor Intelligence Engine V1 — the shared signal/story/context contract.
 *
 * Pipeline this module's types describe:
 *   REAL DATA -> FACT BUILDER -> SIGNAL ENGINE -> PRIORITY ENGINE
 *   -> STORY ENGINE -> AI INTERPRETER -> WAVJOR INTELLIGENCE CONTEXT
 *
 * Every field on `IntelligenceSignal` must be traceable back to real,
 * already-computed data (see `fact-builder.ts`) — nothing here is filled in
 * by an AI model. AI only ever consumes a `IntelligenceStory` to produce
 * prose (`AiExplanation` in `features/ai-analysis/types.ts`); it never
 * produces a `IntelligenceSignal` or a `IntelligenceStory` itself.
 */

export type EvaluatorId =
  | "portfolio-health"
  | "concentration"
  | "single-position-risk"
  | "performance-driver"
  | "performance-drag"
  | "diversification"
  | "stress-exposure"
  | "watchlist-signal"
  | "market-environment"
  | "market-session"
  | "historical-volatility"
  | "emerging-opportunity";

export type SignalDirection = "positive" | "negative" | "neutral";

/** Domain-appropriate thresholds live in each evaluator (section 7) — this is just the shared vocabulary every evaluator maps its own bands onto. */
export type SignalStrength = "WEAK" | "MODERATE" | "STRONG" | "VERY_STRONG";

export type PriorityBand = "HIGH" | "MEDIUM" | "LOW" | "SUPPRESS";

/** `"suppressed"` signals are still returned by an evaluator (for testability/traceability) but are filtered out of `WavjorIntelligenceContext.signals`/stories by the Priority Engine — see `suppression.ts`. */
export type SignalStatus = "active" | "suppressed";

export type SignalEntityType =
  "portfolio" | "holding" | "watchlist-asset" | "market-index" | "category" | "session";

export type SignalEntity = {
  type: SignalEntityType;
  /** Ticker symbol when the entity is a single asset — null for portfolio-wide/category/session-level signals. */
  symbol: string | null;
  label: string;
};

/**
 * One traceable fact behind a signal. `source` names the real function/table
 * that produced `value` (e.g. `"computePortfolioMetrics().diversificationIndex"`,
 * `"portfolio_holdings"`, `"getMarketIndices()"`) so a signal's evidence can
 * always be audited back to this repo's real data layer, never an opaque
 * AI-asserted fact.
 */
export type SignalEvidence = {
  metric: string;
  value: string;
  unit: string | null;
  source: string;
  timeframe: string | null;
};

/**
 * The single normalized signal type every evaluator returns (section 6).
 * `headline`/`description` are deterministic, template-generated strings
 * (never AI-authored) — the Story Engine and, for a single-signal story, the
 * dashboard can render them directly even before/without an AI explanation.
 */
export type IntelligenceSignal = {
  id: string;
  evaluator: EvaluatorId;
  entity: SignalEntity;
  direction: SignalDirection;
  strength: SignalStrength;
  /** 0-100, deterministic — see `scoring.ts`. */
  confidence: number;
  /** 0-100, deterministic — see `scoring.ts`. */
  personalImpact: number;
  /** 0-100, deterministic — see `scoring.ts`. */
  priority: number;
  priorityBand: PriorityBand;
  status: SignalStatus;
  headline: string;
  description: string;
  evidence: SignalEvidence[];
  createdAt: string;
};

export type IntelligenceStory = {
  id: string;
  headline: string;
  summary: string;
  signalIds: string[];
  primaryEntity: SignalEntity;
  /** The anchor (highest-priority) signal's direction — a UI-facing convenience so a consumer doesn't need to cross-reference `signals` just to pick an icon/color. */
  direction: SignalDirection;
  priority: number;
  priorityBand: PriorityBand;
  confidence: number;
  evidence: SignalEvidence[];
  createdAt: string;
};

/**
 * The final deterministic output of the pipeline (section 4) — what the
 * Dashboard and Ask Wavjor both consume as their single source of truth.
 * Never contains AI-generated content itself; AI explanation is a separate,
 * optional, per-story enrichment step (`explainIntelligenceStory` on
 * `AiProvider`) layered on top of this, never baked into it.
 */
export type WavjorIntelligenceContext = {
  stories: IntelligenceStory[];
  /** Every non-suppressed signal, not just the ones grouped into a top story — Ask Wavjor's context can ground an answer in a signal even if the Dashboard didn't feature its story. */
  signals: IntelligenceSignal[];
  generatedAt: string;
  /**
   * The Brain's (Phase 1 + Phase 1.5) additive extension over `stories`/
   * `signals` above — compound/conflict findings, cross-finding ranking, and
   * the selected Next Consideration. Purely additive: `stories`/`signals`
   * are always the real, unmodified V1 output regardless of what `brain`
   * contains. `null` only when `runBrain()` itself unexpectedly threw (see
   * `service.ts`'s `buildWavjorIntelligenceContext()`) — a consumer must
   * always be able to fall back to `stories` alone when this is `null`,
   * never treat it as a reason the whole context is invalid.
   */
  brain: BrainOutput | null;
  /**
   * Phase 5H — the Intelligence Fusion layer's cross-domain
   * `FusedSituation`s (`features/intelligence-fusion/builder.ts`), a pure
   * SIBLING output computed once from the same `facts`/`activeSignals` this
   * context is already built from — evaluators/Brain never consume it (no
   * circularity), and no Dashboard surface renders it yet (no duplicate
   * cards; consumption is 5I/UI-redesign scope). Optional so contexts
   * hand-built before 5H (older test fixtures) stay valid: absent means
   * "fusion unavailable", and `buildWavjorIntelligenceContext()` always
   * populates it (possibly `[]`; degrades to `[]` on an unexpected Fusion
   * failure, same isolation discipline as `brain`).
   */
  fusedSituations?: FusedSituation[];
  /**
   * Phase 5 audit fix — source-availability metadata computed from EVERY
   * situation Fusion built this run, BEFORE its own `MAX_FUSED_SITUATIONS`
   * truncation (see `FusionAvailabilityMeta`'s own doc comment). Optional
   * for the same reason `fusedSituations` is; defaults to
   * `{ hasVerifiedLiveEventEvidence: false, hasMacroEvidence: false }` when
   * Fusion didn't run — the honest "nothing confirmed" state, never a
   * fabricated "evidence exists".
   */
  fusionMeta?: FusionAvailabilityMeta;
  /**
   * Market Intelligence V2 Phase 3 — Cause Attribution's own sibling pass
   * over `fusedSituations` (`features/cause-attribution/builder.ts`), one
   * result per situation, same order. Optional for the same reason
   * `fusedSituations` is — absent means "not computed" (older fixtures, or
   * Fusion itself didn't run this time), and
   * `buildWavjorIntelligenceContext()` always populates it (possibly `[]`;
   * degrades to `[]` on an unexpected failure, same isolation discipline as
   * `brain`/`fusedSituations`). Signal Engine and Radar Engine both read
   * this straight off the shared context — neither recomputes cause logic
   * of its own (Phase 3K/3L).
   */
  causeAttributions?: CauseAttributionResult[];
};
