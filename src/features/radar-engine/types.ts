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
import type {
  SignalActionDirection,
  SignalLifecycleState,
  SignalMarketDirection,
  SignalStrengthBand,
  WavjorSignal,
} from "@/features/signal-engine/types";
import type { CauseAttributionResult, CauseSnapshot } from "@/features/cause-attribution/types";
import type { ThesisSnapshot } from "@/features/thesis-lifecycle/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionGuidanceAssessment } from "@/features/decision-guidance/types";

/**
 * Radar Engine V1 — the deterministic situation-tracking contract.
 *
 * Radar answers "WHAT CHANGED THAT MAY MATTER?"; the (frozen) Signal Engine
 * answers "what does it mean financially?". The two are never collapsed:
 * Radar only ever READS Signal output as a `RadarSignalLink` snapshot and
 * treats material Signal changes as one more evidence stream — no financial
 * calculation lives here.
 *
 * Structural guarantees, by construction:
 * - ONE REAL SITUATION = ONE RADAR SITUATION: identity anchors on Fusion's
 *   own per-real-situation dedup identity (see `identity.ts`) — Radar never
 *   re-merges evidence beyond what Fusion already proved belongs together
 *   (trust > aggressive dedup; false separation preferred to false merge).
 * - AI NEVER CALCULATES: zero LLM/Research/provider calls anywhere in this
 *   feature; every string is a machine-readable reason code, never prose.
 * - PERSONALIZATION CHANGES RELEVANCE, NEVER TRUTH: `relevance`, `area`,
 *   `severity` and `routing` are the only personal fields; identity,
 *   direction, evidence, magnitude, freshness, and provenance are computed
 *   before any personal input is read.
 * - FAIL CLOSED: mock/stale/unparseable evidence is excluded from support,
 *   can never make a situation push-eligible, and upstream omission or
 *   provider failure never RESOLVEs or INVALIDATEs anything (see
 *   `lifecycle.ts`).
 * - Deterministic: same inputs + same previous state + same `evaluatedAt`
 *   produce identical output — no hidden `Date.now()` in domain code.
 */

// ---------------------------------------------------------------------------
// Areas, taxonomy, lifecycle vocabulary
// ---------------------------------------------------------------------------

/**
 * The three user-facing Radar areas ("Seni Etkileyenler" / "Fırsatlar" /
 * "Etrafında Olanlar"). Area is ROUTING metadata derived from personal
 * relevance — it never alters the situation's truth or identity.
 */
export type RadarArea = "PORTFOLIO_IMPACT" | "OPPORTUNITY" | "WORLD";

/** Reuses Fusion's per-real-situation taxonomy verbatim — Radar adds no competing situation vocabulary. */
export type RadarSituationType = FusedSituationType;

/**
 * `RESOLVED` means the real-world situation naturally ended or deterministic
 * evidence establishes it is no longer materially present — NOT "Wavjor
 * stopped seeing evidence for it." As of the pre-freeze trust fix, V1's
 * lifecycle engine has no upstream fact that safely proves this
 * automatically (see `lifecycle.ts`'s module doc comment): time without
 * reconfirmation, upstream omission, and provider failure are all
 * explicitly NOT resolution evidence. The state remains fully supported
 * (dormant/reopen semantics apply identically to `INVALIDATED`) for a
 * future phase with genuine completion evidence.
 */
export type RadarLifecycleState =
  "NEW" | "ACTIVE" | "STRENGTHENING" | "WEAKENING" | "RESOLVED" | "INVALIDATED";

/** Routing-equivalent severity bands. NORMAL → Dashboard only; IMPORTANT → + Notification Center eligible; CRITICAL → + push eligible only when genuinely time-sensitive (see `routing.ts`). */
export type RadarSeverityBand = "NORMAL" | "IMPORTANT" | "CRITICAL";

/** Genuine time sensitivity — a separate dimension from severity; push requires BOTH (high score alone is never enough). */
export type RadarTimeSensitivity = "IMMEDIATE" | "ELEVATED" | "ROUTINE";

/** FRESH ≤ `EVIDENCE_FRESH_MAX_HOURS`, AGING ≤ `EVIDENCE_STALE_AFTER_HOURS`, STALE beyond, UNKNOWN when no live evidence exists to measure — computed over live evidence only (mock never makes anything look fresh). */
export type RadarFreshnessState = "FRESH" | "AGING" | "STALE" | "UNKNOWN";

/**
 * Per-evaluation novelty/anti-spam state:
 * - `FIRST_DETECTION`: situation created this evaluation.
 * - `MATERIAL_CHANGE`: lifecycle/severity/relevance/urgency/signal change.
 * - `CONFIRMING_EVIDENCE`: genuinely new supporting evidence arrived
 *   without changing the material assessment.
 * - `NO_MEANINGFUL_CHANGE`: identical/immaterial rescan — later delivery
 *   layers stay silent on this state ("yeni bilgi yoksa sessiz kalır").
 */
export type RadarNoveltyState =
  "FIRST_DETECTION" | "MATERIAL_CHANGE" | "CONFIRMING_EVIDENCE" | "NO_MEANINGFUL_CHANGE";

export type RadarRelevanceTier = "OWNED" | "WATCHLIST" | "OPPORTUNITY" | "GENERAL" | "NONE";

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

/**
 * Why an evidence item did or did not support the situation — same
 * fail-closed classification discipline as the Signal Engine's evidence:
 * non-evidentiary provenance and stale items are represented for audit but
 * contribute nothing; `CONTEXT` items (non-directional facts, Signal-change
 * enrichment) inform without voting on the situation's truth.
 */
export type RadarEvidenceSupportStatus =
  "SUPPORTING" | "EXCLUDED_PROVENANCE" | "EXCLUDED_STALE" | "CONTEXT";

/**
 * A bounded reference to one upstream item — a `FusedSituation` (the normal
 * case) or a material Signal change (enrichment). Provenance, timestamps,
 * and simulation state are copied VERBATIM from the source, never
 * re-derived or upgraded, so trust survives end-to-end into routing.
 */
export type RadarEvidenceRef = {
  /** The upstream `FusedSituation.id`, or the signalId for `signal-change` refs. */
  refId: string;
  kind: "fused-situation" | "signal-change";
  /** `null` for `signal-change` refs. */
  situationType: RadarSituationType | null;
  subjectKey: string;
  direction: FinancialEventDirection;
  importanceBand: "HIGH" | "MEDIUM" | "LOW";
  confidenceScore: number;
  window: MarketFactWindow | null;
  evidenceFamilies: FusionEvidenceFamily[];
  observedAt: string;
  effectiveAt: string;
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
  supportStatus: RadarEvidenceSupportStatus;
  /** Machine-readable, e.g. `"supporting:live-fresh-directional"`, `"excluded:stale-evidence"`, `"context:signal-change"`. */
  reasonCode: string;
};

export type RadarEvidenceQuality = {
  liveSupportingCount: number;
  /** Distinct upstream evidence families across supporting refs. */
  familyCount: number;
  maxConfidenceScore: number;
};

// ---------------------------------------------------------------------------
// Personal layer (relevance — never truth)
// ---------------------------------------------------------------------------

/**
 * The ONLY personal computation inputs' output. `personalImpact` is a
 * bounded 0-100 relevance intensity for routing/priority — it never feeds
 * identity, direction, magnitude, freshness, or provenance.
 */
export type RadarRelevance = {
  tier: RadarRelevanceTier;
  /** 0-100, deterministic — see `relevance.ts` for the exact table. */
  personalImpact: number;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Severity, magnitude, routing
// ---------------------------------------------------------------------------

/** Objective situation size — from Fusion's own importance bands, zero personal input. `NONE` when no live supporting evidence exists (fail-closed, never defaulted upward). */
export type RadarMagnitude = {
  band: "HIGH" | "MEDIUM" | "LOW" | "NONE";
  reasons: string[];
};

/**
 * Internal bounded severity score + routing band. The score exists for
 * material-change detection and auditability (`components` lists every
 * term); user-facing contracts expose the band, not a fake-precision
 * number.
 */
export type RadarSeverity = {
  /** 0-100, clamped, deterministic. */
  score: number;
  band: RadarSeverityBand;
  components: string[];
};

/**
 * Delivery ELIGIBILITY metadata only — Radar never sends anything. Push is
 * strict by design: CRITICAL band alone is never enough; it additionally
 * requires IMMEDIATE time sensitivity, FRESH freshness, and live
 * (non-simulated, evidentiary) provenance.
 */
export type RadarRouting = {
  dashboardEligible: boolean;
  notificationCenterEligible: boolean;
  pushEligible: boolean;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Signal linkage (read-only enrichment)
// ---------------------------------------------------------------------------

/**
 * A read-only snapshot of the (frozen) Signal Engine's current output for
 * the situation's primary asset — linkage and change detection only, never
 * recomputation. Comparing this snapshot against the previously persisted
 * one is how Radar deterministically detects material Signal changes
 * without importing any Signal service or scheduler.
 */
export type RadarSignalLink = {
  signalId: string;
  lifecycle: SignalLifecycleState;
  direction: SignalMarketDirection;
  strengthBand: SignalStrengthBand;
  strengthScore: number;
  actionDirection: SignalActionDirection;
  /** The signal's own trust/currency state, copied verbatim — a simulated or stale signal snapshot can never masquerade as live enrichment. */
  updatedAt: string;
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
};

// ---------------------------------------------------------------------------
// The situation itself
// ---------------------------------------------------------------------------

/**
 * The Radar situation contract. `radarSituationId` (`radar:<identityKey>`)
 * is deterministic and stable across ordinary rescans — the same real
 * situation EVOLVES in place; evidence-count/score wobble never mints a new
 * id (see `identity.ts`). Every surface (Dashboard Radar, Notification
 * Center, Daily Briefing, Radar Detail, Ask Wavjor, mobile clients)
 * references this one canonical record; none gets its own copy.
 *
 * User scoping lives at the repository row level (same convention as
 * `signal-engine`) — the record itself carries no userId.
 */
export type RadarSituation = {
  radarSituationId: string;
  /** The canonical dedup identity (see `identity.ts`) — the "one real situation" key. */
  identityKey: string;
  area: RadarArea;
  situationType: RadarSituationType;
  /** Uppercase ticker when the situation has a single primary asset; `null` for sector/market/macro situations. */
  primarySymbol: string | null;
  /** Uppercase, sorted, deduped. */
  affectedAssets: string[];
  /**
   * Deterministic, summary-ready structured facts (`key=value` codes, e.g.
   * `"type=ASSET_MOVE"`, `"asset=AAPL"`, `"direction=NEGATIVE"`,
   * `"window=5D"`) — a UI layer renders human text from these; the engine
   * itself never emits prose, and no developer jargon is required as
   * user-facing text.
   */
  summaryFacts: string[];
  /** The situation's own directional read, preserved verbatim from the anchoring evidence — truth, never personalized. */
  direction: FinancialEventDirection;
  magnitude: RadarMagnitude;
  severity: RadarSeverity;
  timeSensitivity: RadarTimeSensitivity;
  relevance: RadarRelevance;
  novelty: RadarNoveltyState;
  evidenceQuality: RadarEvidenceQuality;
  evidence: RadarEvidenceRef[];
  signalLink: RadarSignalLink | null;
  freshness: RadarFreshnessState;
  freshnessReasons: string[];
  /** `LIVE` when ≥1 supporting live evidence exists; `MOCK` when only simulated evidence exists; `UNAVAILABLE` otherwise. Fail-closed, never upgraded. */
  provenance: SourceProvenanceStatus;
  /** True when the situation's evidence pool contains ONLY simulated items — such a situation can never be notification/push eligible. */
  isSimulated: boolean;
  /**
   * Market Intelligence V2 Phase 3L — a read-only snapshot of Cause
   * Attribution's already-computed result for this situation's own anchor
   * (see `assessment.ts`'s lookup by `radarSituationIdFor`'s underlying
   * Fusion identity). Radar never computes cause logic itself — this lets a
   * future "Why Wavjor thinks this" view render without rerunning Cause
   * Attribution from scratch. `null` when Cause Attribution didn't run/
   * produce a result for this situation's anchor.
   */
  cause: CauseSnapshot | null;
  /**
   * Market Intelligence V2 Phase 4 — a read-only, purely additive thesis
   * interpretation layered on top of this ALREADY-RESOLVED lifecycle by
   * `thesis-lifecycle/builder.ts`. Deliberately OPTIONAL (unlike `cause`
   * above): computing it requires comparing against the PREVIOUS persisted
   * record, so it can never be produced inside `assessment.ts`'s single
   * synchronous pass the way `cause` is — every pre-Phase-4 caller/test
   * simply omits it and gets today's exact behavior back. `null` means the
   * thesis layer evaluated this situation and found no thesis worth
   * surfacing (honest noise suppression); `undefined`/absent means the
   * thesis layer did not run at all (e.g. an older persisted row, or a
   * caller that never invokes `applyThesisLifecycle()`).
   */
  thesis?: ThesisSnapshot | null;
  /**
   * Market Intelligence V2 Phase 5 — a read-only, purely additive personal
   * relevance/risk/horizon assessment layered on top of this situation by
   * `personal-relevance/builder.ts`'s `applyPersonalRelevance()`. Same
   * optionality contract as `thesis` above: `null` means the layer ran and
   * found nothing more specific than the default assessment is impossible
   * (in practice this layer always produces a result when it runs, since
   * every situation resolves to at least `MARKET_WIDE`/`UNKNOWN`);
   * `undefined`/absent means the layer did not run at all (an older
   * persisted row, or a caller that never invokes
   * `applyPersonalRelevance()`). Never feeds back into `relevance`/`area`/
   * `severity` — those remain Radar's own, unrelated personalization
   * fields computed inside `assessment.ts`.
   */
  personalRelevance?: PersonalRelevanceAssessment | null;
  /**
   * Market Intelligence V2 Phase 6 — a read-only, purely additive Setup
   * Quality / Personal Action Confidence / Decision Guidance assessment
   * layered on top of this situation (and its `personalRelevance` above) by
   * `decision-guidance/builder.ts`'s `applyDecisionGuidance()`. Same
   * optionality contract as `personalRelevance`: `undefined`/absent means
   * the layer did not run at all (an older persisted row, or a caller that
   * never invokes `applyDecisionGuidance()`). Never emits a BUY/SELL
   * instruction — see that module's own doc comment.
   */
  decisionGuidance?: DecisionGuidanceAssessment | null;
  routing: RadarRouting;
  lifecycle: RadarLifecycleState;
  /** Machine-readable codes explaining the CURRENT state (top-level view over the per-dimension reasons). */
  reasonCodes: string[];
  firstDetectedAt: string;
  /** Last evaluation that produced a material change (history event). */
  lastChangedAt: string;
  /** Last evaluation that saw live evidence for this situation — absence/provider failure leaves this honestly old. */
  lastObservedAt: string;
  createdAt: string;
  updatedAt: string;
};

/** The persisted current-state record: the situation plus append-only history bookkeeping (deterministic `<id>:h:<seq>` event ids, same convention as the Signal Engine). */
export type RadarSituationRecord = RadarSituation & {
  historyEventCount: number;
};

// ---------------------------------------------------------------------------
// Immutable history
// ---------------------------------------------------------------------------

/**
 * One immutable, append-only history event. Never rewritten — the
 * repository only ever inserts. "Why did Wavjor start/stop watching this?"
 * is answered by replaying these deterministic before/after snapshots +
 * reason codes + evidence deltas, never by an LLM.
 */
export type RadarHistoryEvent = {
  /** `<radarSituationId>:h:<seq>` — deterministic from the previous record's `historyEventCount`. */
  eventId: string;
  radarSituationId: string;
  occurredAt: string;
  previousLifecycle: RadarLifecycleState | null;
  newLifecycle: RadarLifecycleState;
  previousSeverityBand: RadarSeverityBand | null;
  newSeverityBand: RadarSeverityBand;
  previousSeverityScore: number | null;
  newSeverityScore: number;
  previousRelevanceTier: RadarRelevanceTier | null;
  newRelevanceTier: RadarRelevanceTier;
  previousTimeSensitivity: RadarTimeSensitivity | null;
  newTimeSensitivity: RadarTimeSensitivity;
  previousFreshness: RadarFreshnessState | null;
  newFreshness: RadarFreshnessState;
  /** Supporting evidence refIds present now but not before — the delta that explains the change. */
  evidenceAdded: string[];
  evidenceRemoved: string[];
  /** Machine-readable Signal delta when one contributed, e.g. `"signal:strengthBand=STRONG->MODERATE"` — `null` otherwise. */
  signalChange: string | null;
  reasonCodes: string[];
  /** Set ONLY on a RESOLVED transition — RESOLVED and INVALIDATED are never interchangeable. */
  resolutionReason: string | null;
  /** Set ONLY on an INVALIDATED transition. */
  invalidationReason: string | null;
};

// ---------------------------------------------------------------------------
// Engine input/output
// ---------------------------------------------------------------------------

/**
 * Everything the pure engine consumes — all already computed upstream (one
 * Intelligence/Fusion run + already-persisted Signal output). The engine
 * never fetches, never re-derives a fact, never calls a provider, and is
 * callable identically from background workers, an authenticated API, the
 * Next.js server surface, a future mobile backend, and tests.
 */
export type RadarEngineInput = {
  situations: FusedSituation[];
  fusionMeta: FusionAvailabilityMeta;
  /** Evaluator signals from the SAME engine run — used ONLY for concentration/risk relevance flags, never re-evaluated. */
  evaluatorSignals: IntelligenceSignal[];
  /** Already-computed Signal Engine output, read-only — linkage/change-detection enrichment only. */
  wavjorSignals: WavjorSignal[];
  /** Feeds `relevance`/`area`/`severity` routing ONLY — never identity/direction/magnitude. */
  holdings: { symbol: string; weightPercent: number }[];
  watchlistSymbols: string[];
  evaluatedAt: string;
  /**
   * Market Intelligence V2 Phase 3L — the SAME engine run's already-computed
   * Cause Attribution results (one per `situations` entry), read-only
   * enrichment attached per-situation by `assessment.ts`. This engine never
   * recomputes cause logic. Defaults to `[]` — every existing caller/test
   * predates this field and simply gets `cause: null` on every situation.
   */
  causeAttributions?: CauseAttributionResult[];
};

/** A situation as computed this evaluation, before lifecycle/novelty/timestamps are resolved against the previous persisted state (see `lifecycle.ts`). */
export type RadarAssessment = Omit<
  RadarSituation,
  | "lifecycle"
  | "novelty"
  | "firstDetectedAt"
  | "lastChangedAt"
  | "lastObservedAt"
  | "createdAt"
  | "updatedAt"
>;

export type RadarEvaluationResult = {
  /** Only records this evaluation changed or created — untouched records (preserved omissions, dormant terminals) are omitted. */
  records: RadarSituationRecord[];
  /** Only the NEW events this evaluation produced — appended by the caller, never rewritten. */
  historyEvents: RadarHistoryEvent[];
  evaluatedAt: string;
};
