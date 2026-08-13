import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { SignalLifecycleState } from "@/features/signal-engine/types";
import type { RadarLifecycleState } from "@/features/radar-engine/types";
import type { CauseClassification } from "@/features/cause-attribution/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { RelevanceClass, RiskAlignment } from "@/features/personal-relevance/types";
import type { DecisionGuidanceAction, SetupQualityBand } from "@/features/decision-guidance/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Background Intelligence UX — the ONE presentation model every Dashboard
 * "While You Were Away" / "Wavjor Is Watching" surface reads, built purely
 * from already-persisted `signal_states`/`radar_situations` rows (never a
 * live engine re-run, never a second intelligence pipeline). Deliberately
 * NOT a re-export of `WavjorSignal`/`RadarSituation` — the presentation
 * layer only carries what a user-facing card actually needs, everything
 * else stays in the source engine records where it belongs. See
 * `presentation.ts` for how each field is derived (always deterministic,
 * template-based text over real fields — never AI-authored, never
 * fabricated).
 */

export type BackgroundIntelligenceSourceEngine = "signal" | "radar";

/**
 * Deterministic attention tiers (`presentation.ts`'s `classifySignalAttention`/
 * `classifyRadarAttention`). CRITICAL/ATTENTION may interrupt; NOTABLE is
 * "While You Were Away" material; WATCHING is "Wavjor Is Watching" material;
 * BACKGROUND_ONLY is persisted but never shown prominently (includes every
 * simulated/non-evidentiary/resolved/invalidated/irrelevant record — a hard
 * fail-closed floor no other rule can override).
 */
export type BackgroundIntelligenceAttentionClass =
  "CRITICAL" | "ATTENTION" | "NOTABLE" | "WATCHING" | "BACKGROUND_ONLY";

/**
 * Reuses each engine's OWN novelty/lifecycle vocabulary rather than
 * inventing a third — `NEW` (Radar `FIRST_DETECTION` / Signal `NEW`
 * lifecycle), `MATERIAL_CHANGE` (Radar `MATERIAL_CHANGE` / Signal
 * `STRENGTHENING`/`WEAKENING`), `CONFIRMING` (Radar `CONFIRMING_EVIDENCE`
 * only — Signal has no equivalent), `UNCHANGED` (everything else,
 * including a stable `ACTIVE` lifecycle).
 */
export type BackgroundIntelligenceNovelty = "NEW" | "MATERIAL_CHANGE" | "CONFIRMING" | "UNCHANGED";

export type BackgroundIntelligenceConfidenceLabel = "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";

export type BackgroundIntelligenceItem = {
  /** = the underlying `signalId`/`radarSituationId` — stable across evaluations, safe as a React key. */
  id: string;
  sourceEngine: BackgroundIntelligenceSourceEngine;
  symbol: string | null;
  /** Deterministic, template-derived — never AI-authored. */
  title: string;
  /** Deterministic, template-derived "what happened." */
  summary: string;
  /** Deterministic, personalized "why this matters to me" — derived from real relevance/weight data when available, else a restrained generic sentence. Never a fabricated causal claim. */
  whyItMatters: string;
  attentionClass: BackgroundIntelligenceAttentionClass;
  lifecycle: SignalLifecycleState | RadarLifecycleState;
  novelty: BackgroundIntelligenceNovelty;
  /**
   * Engine-truth novelty — "changed in the evaluation that produced this
   * record" (from `novelty`/`lifecycle`, above). This is what drives
   * notification eligibility (`notification-policy.ts`) — a notification
   * fires because something objectively just changed, independent of which
   * user is looking or when. It is NOT what drives "While You Were Away"
   * inclusion — see `isNewSinceLastVisit` for that.
   */
  isNewSinceLastView: boolean;
  /**
   * Personal viewing history — "changed since THIS user last looked at
   * their Dashboard," computed by `service.ts` from a per-user watermark
   * (`user_settings.background_intelligence_last_seen_at`) compared
   * against `observedAt`. Deliberately separate from `isNewSinceLastView`:
   * that field is pure engine truth and must never depend on who's asking
   * or when; this one is the personalization layer on top, used ONLY to
   * decide "While You Were Away" inclusion. `false` by default from
   * `presentation.ts`'s pure mapping functions (which have no watermark to
   * compare against) — `service.ts` always overwrites it via
   * `applyLastVisitWatermark()` before this reaches a caller.
   */
  isNewSinceLastVisit: boolean;
  confidenceLabel: BackgroundIntelligenceConfidenceLabel;
  /** Non-null whenever the underlying evidence is simulated/mock/insufficient — the UI must render this, never silently upgrade the item's trustworthiness. `null` means fully evidentiary. */
  trustCaveat: string | null;
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
  /** Most recent observation timestamp (`lastObservedAt`/`lastChangedAt`). */
  observedAt: string;
  firstSeenAt: string;
  lastSeenAt: string;
  /** `/assets/<symbol>` when a symbol exists, else `null` — never a fabricated route. */
  href: string | null;
  /**
   * Market Intelligence V2 Phase 11 — additive read-only fields surfacing
   * Phase 4/5/6's thesis/personal-relevance/decision-guidance overlays.
   * `null` for every `sourceEngine: "signal"` item (those concepts are
   * Radar-only) and for a `"radar"` item whose source
   * `RadarSituationRecord` predates that layer running (`thesis`/
   * `personalRelevance`/`decisionGuidance` absent) — never guessed.
   */
  thesisState: ThesisState | null;
  /**
   * Final Production Wiring Phase — the real state this thesis
   * transitioned FROM (`ThesisSnapshot.previousState`), read straight
   * through with no re-derivation. `null` whenever there's no honest prior
   * state to report (first-ever thesis, a reopened thesis, or no thesis at
   * all) — "While You Were Away" falls back to current-state-only wording
   * in that case, never fabricating a "from" state.
   */
  previousThesisState: ThesisState | null;
  causeClassification: CauseClassification | null;
  relevanceClass: RelevanceClass | null;
  riskAlignment: RiskAlignment | null;
  decisionAction: DecisionGuidanceAction | null;
  setupQualityBand: SetupQualityBand | null;
};

// ---------------------------------------------------------------------------
// Trust & Activity — "did Wavjor really work, and how completely?" This is
// deliberately a SEPARATE concept from the findings themselves
// (`whileYouWereAway`/`wavjorIsWatching`): a user can have zero findings AND
// full confidence ("Wavjor checked everything and found nothing"), or zero
// findings and reduced confidence ("Wavjor checked, but part of its evidence
// was unavailable — treat 'nothing surfaced' with that caveat"). Equating
// "no surfaced intelligence" with "everything is fine" is exactly the trust
// bug this contract exists to prevent. Entirely derived from data the
// Dashboard already fetches (the same `signalRecords`/`radarRecords` behind
// `whileYouWereAway`/`wavjorIsWatching`) — see `monitoring-status.ts`. No
// new provider/LLM/Research calls, no new repository reads.
// ---------------------------------------------------------------------------

/**
 * Per-evidence-family coverage, derived from real evidence provenance —
 * never from a hardcoded provider name (a future provider swap, e.g. for
 * news, changes nothing here, only what feeds it).
 * - `AVAILABLE`: at least one live, non-simulated evidence item for this
 *   family fed into this evaluation.
 * - `LIMITED`: evidence for this family exists, but none of it is
 *   evidentiary (all simulated/mock/fallback) — the real, current state of
 *   `newsEvents` in production (FMP's news endpoints are plan-restricted).
 * - `UNAVAILABLE`: the read itself failed — see `status: "UNAVAILABLE"`
 *   below, which sets every family to this value uniformly rather than
 *   fabricating a per-family distinction the data can't actually support.
 * - `NOT_APPLICABLE`: this evaluation never attempted this family at all
 *   (e.g. no evidence of any kind exists yet to categorize).
 */
export type CoverageState = "AVAILABLE" | "LIMITED" | "UNAVAILABLE" | "NOT_APPLICABLE";

export type BackgroundMonitoringCoverage = {
  /** Evidence family `"market"` — momentum/volatility/52-week-position facts, built from quotes + historical prices. */
  marketData: CoverageState;
  /** Evidence family `"company"` — profile/ratios/financials facts. */
  fundamentals: CoverageState;
  /** Evidence family `"event"` — news-derived company-event facts. */
  newsEvents: CoverageState;
};

/**
 * - `NEVER_RUN`: no background history exists yet for this user.
 * - `UNAVAILABLE`: the persisted-state read itself failed — Wavjor cannot
 *   make ANY trustworthy statement about coverage or findings right now.
 *   The ONLY state that can follow `hasAnyBackgroundHistory`/`unavailable`'s
 *   existing "read failed" signal.
 * - `PARTIAL`: the read succeeded and history exists, but at least one
 *   evidence family is `LIMITED` — "nothing surfaced" must be qualified,
 *   never presented as unconditional calm.
 * - `HEALTHY`: the read succeeded, history exists, and every evidence
 *   family is `AVAILABLE` or `NOT_APPLICABLE` — the ONLY state allowed to
 *   make an unqualified "everything looks steady" claim.
 */
export type BackgroundMonitoringStatusValue = "HEALTHY" | "PARTIAL" | "UNAVAILABLE" | "NEVER_RUN";

export type BackgroundMonitoringStatus = {
  status: BackgroundMonitoringStatusValue;
  /** The most recent `observedAt` across every persisted item — `null` only when `status` is `NEVER_RUN` or `UNAVAILABLE`. Never backdated, never "just now" when it wasn't. */
  lastCheckedAt: string | null;
  /** Distinct symbols with at least one persisted Signal/Radar record — deliberately NOT "checks since last visit" (see `monitoring-status.ts`'s doc comment for why that's omitted rather than approximated). */
  monitoredAssetCount: number;
  coverage: BackgroundMonitoringCoverage;
  /** `true` when `whileYouWereAway` has at least one real, trust-worthy finding — when true, the findings are the hero (Phase 6's hierarchy) and this status becomes supporting proof, never the other way around. */
  hasReliableFindings: boolean;
};

export const NEVER_RUN_MONITORING_STATUS: BackgroundMonitoringStatus = {
  status: "NEVER_RUN",
  lastCheckedAt: null,
  monitoredAssetCount: 0,
  coverage: {
    marketData: "NOT_APPLICABLE",
    fundamentals: "NOT_APPLICABLE",
    newsEvents: "NOT_APPLICABLE",
  },
  hasReliableFindings: false,
};

export const UNAVAILABLE_MONITORING_STATUS: BackgroundMonitoringStatus = {
  status: "UNAVAILABLE",
  lastCheckedAt: null,
  monitoredAssetCount: 0,
  coverage: {
    marketData: "UNAVAILABLE",
    fundamentals: "UNAVAILABLE",
    newsEvents: "UNAVAILABLE",
  },
  hasReliableFindings: false,
};

export type BackgroundIntelligenceForDashboard = {
  /** NOTABLE-or-higher, genuinely new/changed items — "While You Were Away" material, bounded (see `service.ts`). */
  whileYouWereAway: BackgroundIntelligenceItem[];
  /** WATCHING-tier items — ongoing, not urgent, "Wavjor Is Watching" material. */
  wavjorIsWatching: BackgroundIntelligenceItem[];
  /**
   * `sourceEngine === "radar"` items at NOTABLE/WATCHING tier — "Wavjor
   * Radar" material, bounded (see `service.ts`). Deliberately NOT filtered
   * by `isNewSinceLastVisit` (unlike `whileYouWereAway`) — Radar is an
   * ongoing "what's worth a look" surface, not a since-you-left digest, so
   * it never touches the watermark and is never acknowledged. Excludes
   * CRITICAL/ATTENTION (that urgency belongs to `whileYouWereAway`'s risk
   * framing, not Radar's exploratory one) and BACKGROUND_ONLY (the same
   * fail-closed floor as every other bucket here — a simulated/non-
   * evidentiary/resolved/invalidated record never reaches this list).
   */
  radarHighlights: BackgroundIntelligenceItem[];
  /**
   * Radar Intelligence Presentation V2 — the full "why Wavjor thinks this"
   * detail for every RADAR-origin item that appears in ANY of the three
   * buckets above, keyed by `BackgroundIntelligenceItem.id`
   * (`radarSituationId`). Computed once, purely from the same already-
   * fetched `radar_situations` rows (`service.ts`'s `buildRadarIntelligencePresentation`)
   * — never a second engine run, never a new provider/AI call. A `signal`-
   * origin item, or a `radar`-origin item whose id isn't a key here,
   * simply has no richer detail surface to open (the Dashboard falls back
   * to the asset link in that case) — never a fabricated placeholder.
   */
  radarPresentations: Record<string, RadarIntelligencePresentation>;
  /** `false` only when NEITHER `signal_states` nor `radar_situations` has ever produced a row for this user — the honest "background hasn't evaluated you yet" signal, distinct from "evaluated and found nothing." */
  hasAnyBackgroundHistory: boolean;
  /**
   * `true` ONLY when the read itself could not be honestly completed (a
   * repository error — e.g. the persistence migration not yet applied to
   * this environment, or a transient DB failure) — NEVER when the read
   * succeeded and genuinely found nothing. Phase 10's trust rule: the UI
   * must never render "nothing changed" when the real state is "we
   * couldn't reliably check." Distinct from `hasAnyBackgroundHistory` —
   * a brand-new user with zero history is `unavailable: false`.
   */
  unavailable: boolean;
  /** The Trust & Activity summary — see above. Always present, always consistent with `hasAnyBackgroundHistory`/`unavailable`. */
  monitoringStatus: BackgroundMonitoringStatus;
};

/** The honest "nothing to show" value for a read that genuinely succeeded — an unauthenticated caller and a genuinely brand-new user with zero background history safely collapse to this same shape. Never use this for a failed read; use `UNAVAILABLE_BACKGROUND_INTELLIGENCE` instead. */
export const EMPTY_BACKGROUND_INTELLIGENCE: BackgroundIntelligenceForDashboard = {
  whileYouWereAway: [],
  wavjorIsWatching: [],
  radarHighlights: [],
  radarPresentations: {},
  hasAnyBackgroundHistory: false,
  unavailable: false,
  monitoringStatus: NEVER_RUN_MONITORING_STATUS,
};

/** The honest "we could not check" value — used only when the underlying repository read itself failed (see `service.ts`'s try/catch). */
export const UNAVAILABLE_BACKGROUND_INTELLIGENCE: BackgroundIntelligenceForDashboard = {
  whileYouWereAway: [],
  wavjorIsWatching: [],
  radarHighlights: [],
  radarPresentations: {},
  hasAnyBackgroundHistory: false,
  unavailable: true,
  monitoringStatus: UNAVAILABLE_MONITORING_STATUS,
};
