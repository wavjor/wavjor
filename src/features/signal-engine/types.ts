import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type {
  FusedSituation,
  FusedSituationType,
  FusionAvailabilityMeta,
  FusionEvidenceFamily,
} from "@/features/intelligence-fusion/types";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { CauseAttributionResult, CauseSnapshot } from "@/features/cause-attribution/types";

/**
 * Signal Engine V1 — the deterministic, auditable financial Signal contract.
 *
 * The engine converts the already-verified intelligence/fusion context into
 * two SEPARATE outputs that are never collapsed:
 *
 * 1. MARKET SIGNAL (`direction`/`strength`) — "what is the financial
 *    outlook for this asset?" Computed with ZERO knowledge of the user's
 *    holdings (see `direction.ts`/`strength.ts` — neither module receives
 *    portfolio input at all, so personalization structurally cannot change
 *    market truth).
 * 2. USER ACTION DIRECTION (`actionDirection`) — "what could this user
 *    consider, given their portfolio context?" Personalization changes
 *    relevance and action, never direction, evidence, or truth.
 *
 * Structural guarantees, by construction:
 * - AI NEVER CALCULATES: this feature performs zero LLM calls, zero
 *   Research calls, zero provider calls. Every field is deterministic and
 *   reason-coded; every string is a machine-readable code, never prose.
 * - No BUY/SELL exists anywhere in the vocabulary: `SignalActionDirection`
 *   is a closed union of compliance-safe considerations, enforced a second
 *   time at runtime by `compliance.ts`'s final gate.
 * - Fail-closed trust: MOCK/FALLBACK/simulated evidence is excluded from
 *   support (`isEvidentiaryProvenance()` + `isSimulated`, reusing the
 *   Research Engine's exact vocabulary) and can never make a signal
 *   actionable; stale critical evidence downgrades to not-actionable.
 * - Determinism: same input + same previous state + same `evaluatedAt`
 *   always produce identical output — no hidden `Date.now()` in any pure
 *   module, all arrays deterministically sorted.
 */

// ---------------------------------------------------------------------------
// Market signal (truth) vocabulary
// ---------------------------------------------------------------------------

/** The market-truth direction. NEVER collapsed with `SignalActionDirection` — a POSITIVE asset outlook can still map to WATCH for a concentrated user. */
export type SignalMarketDirection = "POSITIVE" | "NEUTRAL" | "NEGATIVE" | "INSUFFICIENT_EVIDENCE";

/** `NONE` is reserved for `INSUFFICIENT_EVIDENCE` signals; a determined direction always carries at least `WEAK`. */
export type SignalStrengthBand = "NONE" | "WEAK" | "MODERATE" | "STRONG";

/**
 * Internal bounded score + calibrated band. `score` is deterministic and
 * reproducible (see `strength.ts` for the exact component formula), exists
 * for lifecycle delta detection, and is NOT a user-facing "82/100" — no UI
 * decision exposes it in this phase. `components` lists every additive term
 * that produced it (`component:<name>=<value>`), so the calculation is
 * fully auditable.
 */
export type SignalStrength = {
  /** 0-100, clamped, deterministic. */
  score: number;
  band: SignalStrengthBand;
  components: string[];
};

// ---------------------------------------------------------------------------
// Action direction (personal) vocabulary
// ---------------------------------------------------------------------------

/**
 * Compliance-safe action considerations — the COMPLETE vocabulary this
 * engine can ever emit. Deliberately no BUY/SELL/STRONG_BUY/STRONG_SELL
 * value exists, so an unconditional trade instruction is unrepresentable in
 * the type system; `compliance.ts` re-enforces this at runtime as the final
 * non-bypassable gate.
 */
export type SignalActionDirection =
  | "CONSIDER_NEW_POSITION"
  | "WATCH"
  | "HOLD"
  | "CONSIDER_REDUCING_RISK"
  | "REEVALUATE_POSITION"
  | "INSUFFICIENT_EVIDENCE";

// ---------------------------------------------------------------------------
// Time horizon + review guidance
// ---------------------------------------------------------------------------

/**
 * VERY_SHORT ≈ 1-5 days, SHORT ≈ 1-4 weeks, MEDIUM ≈ 1-6 months,
 * LONG ≈ 6+ months. `UNKNOWN` is the honest state when no supporting
 * evidence carries a horizon basis — never a guessed default (mirrors
 * `FinancialEventTimeHorizon`'s own "V1 always emits UNKNOWN" discipline).
 */
export type SignalTimeHorizon = "VERY_SHORT" | "SHORT" | "MEDIUM" | "LONG" | "UNKNOWN";

/**
 * Deterministic review guidance. An exact `reviewAt` date is allowed ONLY
 * when grounded in a verified LIVE catalyst date already present in
 * evidence (`basis: "VERIFIED_EVENT_DATE"`, `catalystRefId` set) — never a
 * fabricated exit date. Otherwise `reviewAt` is `evaluatedAt` plus the
 * horizon's deterministic `reviewAfterDays` constant.
 */
export type SignalReviewGuidance = {
  reviewAfterDays: number | null;
  /** ISO timestamp — deterministic from `evaluatedAt`, never from a wall clock. */
  reviewAt: string | null;
  basis: "HORIZON_DEFAULT" | "VERIFIED_EVENT_DATE" | "NONE";
  /** The supporting situation whose verified event date anchors `reviewAt` — only for `VERIFIED_EVENT_DATE`. */
  catalystRefId: string | null;
  /** Always includes `review-earlier-if-invalidation-triggered` for actionable signals. */
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Invalidation conditions
// ---------------------------------------------------------------------------

export type SignalInvalidationConditionType =
  | "MOMENTUM_SUPPORT_LOST"
  | "SECTOR_SUPPORT_LOST"
  | "VERIFIED_NEGATIVE_EVENT"
  | "VERIFIED_POSITIVE_EVENT"
  | "MACRO_REGIME_CHANGED"
  | "RISK_THRESHOLD_BREACHED"
  | "EVIDENCE_CONFLICT_INCREASED"
  | "CRITICAL_EVIDENCE_STALE";

/**
 * A typed, monitorable condition — never AI prose. `evidenceRefIds` are the
 * supporting situation ids that made this condition exist, and `params`
 * carries the deterministic thresholds a later Radar phase needs to monitor
 * it (window, max age, current weight, ...).
 */
export type SignalInvalidationCondition = {
  type: SignalInvalidationConditionType;
  evidenceRefIds: string[];
  params: Record<string, string | number>;
  reasonCode: string;
};

// ---------------------------------------------------------------------------
// Evidence references + trust state
// ---------------------------------------------------------------------------

/**
 * Why an evidence item did or did not support the signal:
 * - `SUPPORTING`: evidentiary provenance (LIVE/CACHED_LIVE, not simulated),
 *   fresh enough, directional — counted by `direction.ts`/`strength.ts`.
 * - `EXCLUDED_PROVENANCE`: MOCK/FALLBACK/simulated — represented for
 *   auditability but contributes NOTHING (the Critical Data Integrity Rule).
 * - `EXCLUDED_STALE`: live but older than `EVIDENCE_STALE_AFTER_HOURS` —
 *   fail-closed, not counted.
 * - `NON_DIRECTIONAL`: live and fresh but carries no directional read
 *   (direction UNKNOWN) — context, never a vote.
 */
export type SignalEvidenceSupportStatus =
  "SUPPORTING" | "EXCLUDED_PROVENANCE" | "EXCLUDED_STALE" | "NON_DIRECTIONAL";

/**
 * A bounded reference to one upstream `FusedSituation` — full traceability
 * (`refId` is the situation id), never a copied payload. Freshness/
 * provenance are preserved verbatim from the source (never re-derived or
 * upgraded), so trust state survives end-to-end.
 */
export type SignalEvidenceRef = {
  /** The upstream `FusedSituation.id`. */
  refId: string;
  situationType: FusedSituationType;
  subjectKey: string;
  /** The situation's own directional read — preserved verbatim. */
  direction: FinancialEventDirection;
  importanceBand: "HIGH" | "MEDIUM" | "LOW";
  confidenceScore: number;
  window: MarketFactWindow | null;
  /** `PRIMARY` = the situation's primaryEntity is this signal's asset; `CONTEXTUAL` = the asset is only in `affectedAssets` (sector/market/macro context) — weighted lower, see `direction.ts`. */
  role: "PRIMARY" | "CONTEXTUAL";
  /** Distinct upstream evidence families the situation itself carries (sorted) — feeds `strength.ts`'s diversity component, mirroring Fusion's own "diversity over volume" scoring rule. */
  evidenceFamilies: FusionEvidenceFamily[];
  /** How many conflicts the situation itself recorded — feeds the conflict penalty in `strength.ts`. */
  conflictCount: number;
  observedAt: string;
  effectiveAt: string;
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
  supportStatus: SignalEvidenceSupportStatus;
  /** Machine-readable, e.g. `"excluded:non-evidentiary-provenance"`, `"supporting:primary"`. */
  reasonCode: string;
};

/** FRESH ≤ `EVIDENCE_FRESH_MAX_HOURS`, AGING ≤ `EVIDENCE_STALE_AFTER_HOURS`, STALE beyond, UNKNOWN when no live evidence exists to measure. Computed over live (evidentiary, non-simulated) evidence only — mock data never makes anything look fresh. */
export type SignalFreshnessState = "FRESH" | "AGING" | "STALE" | "UNKNOWN";

// ---------------------------------------------------------------------------
// User relevance (personal context — relevance, never truth)
// ---------------------------------------------------------------------------

/**
 * The ONLY user-dependent inputs on a signal. Feeds `actionDirection` and
 * relevance metadata exclusively — `direction`/`strength` are computed
 * before this exists and are never revisited (tested).
 */
export type SignalUserRelevance = {
  tier: "HOLDING" | "WATCHLIST" | "NONE";
  /** Portfolio weight of this asset when held — `null` otherwise. */
  positionWeightPercent: number | null;
  /** Portfolio-level concentration warning is active (a negative active `concentration` evaluator signal exists). */
  portfolioConcentrationFlag: boolean;
  /** This specific position is oversized (negative active `single-position-risk` signal for this symbol, or weight ≥ `OVERWEIGHT_POSITION_WEIGHT_PERCENT`). */
  assetConcentrationFlag: boolean;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Compliance + eligibility
// ---------------------------------------------------------------------------

/**
 * The deterministic final gate's decision record (see `compliance.ts`).
 * The gate re-derives eligibility from the signal's own evidence — it never
 * trusts an upstream flag, so no code path (and no AI, which this feature
 * never calls) can hand it a pre-approved signal. It governs action/
 * presentation eligibility only and NEVER rewrites `direction` (market
 * truth) or strips `invalidationConditions` (risk information).
 */
export type SignalComplianceDecision = {
  actionEligible: boolean;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Lifecycle + the Signal itself
// ---------------------------------------------------------------------------

export type SignalLifecycleState =
  "NEW" | "ACTIVE" | "STRENGTHENING" | "WEAKENING" | "INVALIDATED" | "CLOSED";

/**
 * The Signal contract. `signalId` is deterministic and stable per entity
 * (`sig:asset:<SYMBOL>`) so the same real-world signal EVOLVES across
 * evaluations instead of spawning duplicates — lifecycle/history compare
 * against the previous record for the same id (see `lifecycle.ts`).
 */
export type WavjorSignal = {
  signalId: string;
  /** V1 emits asset-scoped signals only; the field exists so sector/market signals can be added without a contract change. */
  entityType: "asset";
  /** Uppercase ticker. */
  symbol: string;

  // Market truth — computed with zero personal input.
  direction: SignalMarketDirection;
  directionReasons: string[];
  strength: SignalStrength;

  // Personal layer — relevance and action only, never truth.
  actionDirection: SignalActionDirection;
  actionReasons: string[];
  relevance: SignalUserRelevance;

  timeHorizon: SignalTimeHorizon;
  horizonReasons: string[];
  review: SignalReviewGuidance;
  invalidationConditions: SignalInvalidationCondition[];

  // Trust state — preserved end-to-end for Radar routing later.
  evidence: SignalEvidenceRef[];
  freshness: SignalFreshnessState;
  freshnessReasons: string[];
  /** `LIVE` when ≥1 supporting live evidence exists; `MOCK` when only simulated evidence exists; `UNAVAILABLE` when no evidence exists at all. Fail-closed — never upgraded. */
  provenance: SourceProvenanceStatus;
  /** True when the signal's evidence pool contains ONLY simulated items — such a signal is never actionable. */
  isSimulated: boolean;
  compliance: SignalComplianceDecision;

  lifecycle: SignalLifecycleState;
  createdAt: string;
  updatedAt: string;

  /**
   * Market Intelligence V2 Phase 3K — a read-only snapshot of Cause
   * Attribution's already-computed result for this signal's own PRIMARY
   * evidence situation (see `evidence.ts`'s `attachCause()`). This engine
   * never computes cause logic itself — it only attaches what
   * `intelligence-engine/service.ts` already produced this run. `null`
   * when this signal has no PRIMARY evidence ref, or Cause Attribution
   * didn't run/produce a result for it — an honest "no cause read
   * available," never a fabricated one.
   */
  cause: CauseSnapshot | null;
};

/**
 * The persisted current-state record: the signal plus append-only history
 * bookkeeping. `historyEventCount` makes history event ids deterministic
 * (`<signalId>:h:<seq>`) without any random/time-based id generation.
 */
export type SignalRecord = WavjorSignal & {
  historyEventCount: number;
};

// ---------------------------------------------------------------------------
// Immutable history
// ---------------------------------------------------------------------------

/**
 * One immutable, append-only history event. Records are NEVER rewritten —
 * the repository only ever inserts (`appendHistoryEvents`), and
 * "Wavjor neden fikrini değiştirdi?" is answered by replaying these
 * deterministic before/after snapshots + reason codes + evidence deltas —
 * never by an LLM.
 */
export type SignalHistoryEvent = {
  /** `<signalId>:h:<seq>` — deterministic from the previous record's `historyEventCount`. */
  eventId: string;
  signalId: string;
  /** The evaluation's explicit `evaluatedAt` — never a wall clock read. */
  occurredAt: string;
  previousLifecycle: SignalLifecycleState | null;
  newLifecycle: SignalLifecycleState;
  previousDirection: SignalMarketDirection | null;
  newDirection: SignalMarketDirection;
  previousStrengthScore: number | null;
  newStrengthScore: number;
  previousStrengthBand: SignalStrengthBand | null;
  newStrengthBand: SignalStrengthBand;
  previousActionDirection: SignalActionDirection | null;
  newActionDirection: SignalActionDirection;
  previousTimeHorizon: SignalTimeHorizon | null;
  newTimeHorizon: SignalTimeHorizon;
  /** Machine-readable, e.g. `"signal-created"`, `"strength-increased-materially"`, `"direction-reversed"`. */
  reasonCodes: string[];
  /** Supporting evidence refIds present now but not before — the evidence delta that explains the change. */
  evidenceAdded: string[];
  evidenceRemoved: string[];
  triggeredInvalidationType: SignalInvalidationConditionType | null;
  closure: { reasonCode: string } | null;
};

// ---------------------------------------------------------------------------
// Engine input/output
// ---------------------------------------------------------------------------

/**
 * Everything the pure engine consumes — all of it already computed by ONE
 * `buildWavjorIntelligenceContext()` run upstream. The engine never
 * re-fetches, never re-derives a fact, and never calls a provider.
 * `evaluatedAt` is the explicit evaluation clock every module uses.
 */
export type SignalEngineInput = {
  situations: FusedSituation[];
  fusionMeta: FusionAvailabilityMeta;
  /** Evaluator signals from the SAME engine run — used ONLY to derive concentration/risk personalization flags (see `action-direction.ts`), never re-evaluated. */
  evaluatorSignals: IntelligenceSignal[];
  /** Feeds `relevance`/`actionDirection` ONLY — never direction/strength. */
  holdings: { symbol: string; weightPercent: number }[];
  watchlistSymbols: string[];
  evaluatedAt: string;
  /**
   * Market Intelligence V2 Phase 3K — the SAME engine run's already-computed
   * Cause Attribution results (one per `situations` entry), read-only
   * enrichment attached per-signal by `evidence.ts`'s `attachCause()`. This
   * engine never recomputes cause logic. Defaults to `[]` — every existing
   * caller/test predates this field and simply gets `cause: null` on every
   * signal, unchanged behavior otherwise.
   */
  causeAttributions?: CauseAttributionResult[];
};

/** A signal as computed this evaluation, before lifecycle/history are resolved against the previous persisted state (see `lifecycle.ts`). */
export type SignalAssessment = Omit<WavjorSignal, "lifecycle" | "createdAt" | "updatedAt">;

export type SignalEvaluationResult = {
  records: SignalRecord[];
  /** Only the NEW events this evaluation produced — appended by the caller, never rewritten. */
  historyEvents: SignalHistoryEvent[];
  evaluatedAt: string;
};
