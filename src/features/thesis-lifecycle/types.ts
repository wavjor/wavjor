import type { CauseClassification, CauseSnapshot } from "@/features/cause-attribution/types";

/**
 * Market Intelligence V2 Phase 4 — Thesis Lifecycle. A first-class,
 * user-facing INTERPRETATION layered on top of the (frozen, authoritative)
 * Radar Engine lifecycle — never a second competing state machine. See
 * `interpreter.ts`'s own doc comment for the full mapping/derivation logic.
 *
 * Stored entirely inside `RadarSituation.thesis` (additive field, existing
 * `payload jsonb` column — no DB migration). Radar's own `lifecycle` column/
 * enum (`NEW`/`ACTIVE`/`STRENGTHENING`/`WEAKENING`/`RESOLVED`/`INVALIDATED`)
 * is never modified, never reinterpreted in place — this is a read-only
 * overlay a caller can ignore entirely and get today's exact behavior back.
 */

export type ThesisState =
  "EARLY_SETUP" | "CONFIRMING" | "CONFIRMED" | "WEAKENING" | "INVALIDATED" | "RESOLVED";

/**
 * Phase 4K — honest horizon labels, reusing `market-intelligence`'s own
 * `MomentumHorizonLabel` vocabulary (SWING/MEDIUM_TERM/LONG_TERM) rather
 * than inventing a parallel one. `UNKNOWN` when the situation carries no
 * `window` to derive a horizon from (e.g. a COMPANY_EVENT with no absorbed
 * move). Deliberately NO `SHORT_TERM`/`INTRADAY` value — this app has no
 * sub-daily price data to honestly support one (same rule Phase 2's
 * `MOMENTUM_HORIZON_LABEL` already established).
 */
export type ThesisHorizon = "SWING" | "MEDIUM_TERM" | "LONG_TERM" | "UNKNOWN";

/**
 * Phase 4N — a bounded, append-only-style record of a MATERIAL UPDATE that
 * did NOT itself change `state` (e.g. Cause Attribution's classification
 * improved while Radar's own lifecycle stayed materially unchanged this
 * run). Deliberately NOT a full second history table: capped at
 * `MAX_THESIS_MATERIAL_UPDATES` per situation (see `interpreter.ts`),
 * embedded in the same additive payload field as everything else here.
 */
export type ThesisMaterialUpdate = {
  occurredAt: string;
  reasonCodes: string[];
  previousCauseClassification: CauseClassification | null;
  newCauseClassification: CauseClassification | null;
  previousConfirmationScore: number;
  newConfirmationScore: number;
};

/**
 * The persisted thesis snapshot — everything Phase 4M's transition-history
 * requirement asks for, kept intentionally small (no duplicated evidence
 * payloads; `cause`/`confirmationScore`/`reasonCodes` ARE the "key evidence"
 * summary, structured refs stay on the parent `RadarSituation.evidence`/
 * `cause` fields, never copied here a second time).
 */
export type ThesisSnapshot = {
  state: ThesisState;
  /** When THIS state was first entered — distinct from the situation's own `firstDetectedAt`/`lastChangedAt`, since a thesis can persist across several Radar-level lifecycle labels (e.g. `EARLY_SETUP` while Radar cycles ACTIVE->ACTIVE). */
  sinceAt: string;
  /**
   * Final Production Wiring Phase — the real state this thesis transitioned
   * FROM, persisted alongside `sinceAt` so it survives runs where nothing
   * changed (same "sticky until the next genuine transition" pattern as
   * `sinceAt` itself — see `builder.ts`'s `attachThesis()`). `null` when
   * there is no honest prior state to report: the thesis's first-ever
   * evaluation, or a reopened thesis starting fresh. Never fabricated —
   * this is the ONLY source "While You Were Away" honest transition
   * wording (`EARLY_SETUP → CONFIRMING`) is allowed to read from; when
   * `null`, the UI falls back to current-state-only wording.
   */
  previousState: ThesisState | null;
  /** Every reason code that produced this evaluation's state — the full audit trail, same discipline as every other reasonCodes array in this app. */
  reasonCodes: string[];
  /** 0-100, deterministic — Phase 4S's interim confirmation-gate score (see `confirmation-gate.ts`'s own doc comment on why this is explicitly NOT the future Phase 6 Setup Quality system). */
  confirmationScore: number;
  horizon: ThesisHorizon;
  /** A read-only copy of the cause snapshot THIS evaluation used to compute `confirmationScore`/`state` — kept alongside (never instead of) the parent `RadarSituation.cause` so a thesis-history reader never needs to cross-reference a separate field to see "what cause reasoning applied at this state." */
  cause: CauseSnapshot | null;
  materialUpdates: ThesisMaterialUpdate[];
};
