import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { SignalLifecycleState } from "@/features/signal-engine/types";
import type { RadarLifecycleState } from "@/features/radar-engine/types";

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
};

export type BackgroundIntelligenceForDashboard = {
  /** NOTABLE-or-higher, genuinely new/changed items — "While You Were Away" material, bounded (see `service.ts`). */
  whileYouWereAway: BackgroundIntelligenceItem[];
  /** WATCHING-tier items — ongoing, not urgent, "Wavjor Is Watching" material. */
  wavjorIsWatching: BackgroundIntelligenceItem[];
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
};

/** The honest "nothing to show" value for a read that genuinely succeeded — an unauthenticated caller and a genuinely brand-new user with zero background history safely collapse to this same shape. Never use this for a failed read; use `UNAVAILABLE_BACKGROUND_INTELLIGENCE` instead. */
export const EMPTY_BACKGROUND_INTELLIGENCE: BackgroundIntelligenceForDashboard = {
  whileYouWereAway: [],
  wavjorIsWatching: [],
  hasAnyBackgroundHistory: false,
  unavailable: false,
};

/** The honest "we could not check" value — used only when the underlying repository read itself failed (see `service.ts`'s try/catch). */
export const UNAVAILABLE_BACKGROUND_INTELLIGENCE: BackgroundIntelligenceForDashboard = {
  whileYouWereAway: [],
  wavjorIsWatching: [],
  hasAnyBackgroundHistory: false,
  unavailable: true,
};
