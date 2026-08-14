import type { HumanAction } from "@/features/human-action-engine/types";
import type { DecisionBasis } from "@/features/human-action-engine/decision-basis";
import type { DecisionEventSeverity } from "@/features/decision-tracking/types";

/**
 * Activity + Decision History V1 — operational product history, answering
 * "what did Wavjor think, what changed, why, when, what is current now."
 * NOT the later Research Decision Memory system (full immutable evidence
 * archive) — this is a thin, honest READ projection over two already-
 * persisted, already-immutable append-only sources:
 *
 * - `decision_events` (Decision Tracking) — MATERIAL action transitions
 *   only, by construction (a no-op re-evaluation never appends one).
 * - `radar_history` (Radar Engine) — lifecycle/evidence/severity deltas,
 *   including the low-severity "thesis improved but action unchanged"
 *   cases decision_events structurally can't capture (Position Protection
 *   V1's own doc comment: a HOLD->HOLD re-evaluation only updates the
 *   snapshot, never appends a transition).
 *
 * This module creates NO new persistence, NO new event taxonomy source of
 * truth — `category` is a deterministic presentation label derived from
 * each source's own already-decided fields, never a re-judgment.
 */

export type ActivityCategory =
  | "ACTION_CHANGED"
  | "THESIS_STRENGTHENED"
  | "THESIS_WEAKENED"
  | "THESIS_INVALIDATED"
  | "THESIS_RECOVERED"
  | "SETUP_CONFIRMED"
  | "SETUP_RESOLVED"
  | "IMPORTANT_EVIDENCE_CHANGE"
  | "INFORMATIONAL";

export type ActivitySourceType = "DECISION_EVENT" | "RADAR_HISTORY";

/**
 * The canonical, presentation-ready activity row. `currentActionNow` is
 * ALWAYS read from the canonical DecisionSnapshot resolver by the caller
 * (never re-derived here) — history never defines current truth, it only
 * reports what was true at `occurredAt`.
 */
export type ActivityEvent = {
  eventId: string;
  userId: string;
  symbol: string;
  occurredAt: string;
  category: ActivityCategory;
  severity: DecisionEventSeverity;
  title: string;
  summary: string;

  previousAction: HumanAction | null;
  actionAtEvent: HumanAction | null;
  /** Populated by the query layer from the canonical DecisionSnapshot — `null` when the caller didn't supply one (e.g. a bulk list that doesn't resolve per-symbol current state). */
  currentActionNow: HumanAction | null;

  decisionBasis: DecisionBasis | null;
  reasonCodes: string[];

  sourceType: ActivitySourceType;
  sourceEventId: string;
  /** Always `true` here — both source streams are already materiality-gated (decision_events: material transitions only; radar_history: only genuine lifecycle/evidence deltas ever get appended). A heartbeat/no-op tick never reaches either source, so this module never needs its own second materiality filter. */
  isMaterial: true;
  /** Grouping key for presentation-layer collapsing — `${sourceType}:${symbol}` — grouping/collapsing is a query-layer concern, never a rewrite of the underlying immutable rows (Phase 6.5/6.8). */
  groupKey: string;
};

export type ActivityQueryFilter = {
  symbol?: string;
  sinceIso?: string;
  materialOnly?: boolean;
  cursor?: string | null;
  limit?: number;
};

export type ActivityPage = {
  items: ActivityEvent[];
  nextCursor: string | null;
};
