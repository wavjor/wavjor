import type { DecisionGuidanceAction } from "@/features/decision-guidance/types";
import type { RadarTransitionNotificationCandidate } from "@/features/radar-notifications/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";

/**
 * Market Intelligence V2 Phase 9 — pure, deterministic detection of
 * "meaningful" Radar situation transitions worth a notification, PLUS the
 * relevance/freshness eligibility gates. Zero I/O, zero AI — every string
 * is template-derived from already-computed fields, never invented prose.
 *
 * Notify only meaningful state changes: a fixed allowlist of thesis-state
 * transitions (the phase spec's own examples: EARLY_SETUP -> CONFIRMING,
 * CONFIRMING -> CONFIRMED, CONFIRMED -> WEAKENING, CONFIRMED -> INVALIDATED,
 * plus the two other directionally-meaningful pairs the same state machine
 * can produce) and a transition INTO an "important" Decision Guidance
 * action (REVIEW_RISK/REVIEW_POSITION — the two actions that mean
 * "something now needs your attention").
 */

const THESIS_STATE_LABEL: Record<ThesisState, string> = {
  EARLY_SETUP: "Early setup",
  CONFIRMING: "Confirming",
  CONFIRMED: "Confirmed",
  WEAKENING: "Weakening",
  INVALIDATED: "Invalidated",
  RESOLVED: "Resolved",
};

const MEANINGFUL_THESIS_TRANSITIONS: ReadonlySet<string> = new Set([
  "EARLY_SETUP->CONFIRMING",
  "EARLY_SETUP->CONFIRMED",
  "CONFIRMING->CONFIRMED",
  "CONFIRMED->WEAKENING",
  "CONFIRMED->INVALIDATED",
  "CONFIRMING->INVALIDATED",
  "CONFIRMING->WEAKENING",
]);

/** The two Decision Guidance actions that mean "something now needs your attention" — a transition INTO either is notification-worthy; every other action change is not. */
const IMPORTANT_ACTIONS: ReadonlySet<DecisionGuidanceAction> = new Set([
  "REVIEW_RISK",
  "REVIEW_POSITION",
]);

/**
 * Freshness/relevance/trust gate, applied uniformly to every candidate
 * transition: never notify from simulated/non-live evidence, never for a
 * genuinely stale record, and never for pure market noise with no personal
 * tie at all (`MARKET_WIDE` with no qualifying reason — a `BROADER_OPPORTUNITY`
 * still passes, since that IS meaningful to surface per Phase 5's discovery
 * goal).
 */
function isEligibleForNotification(current: RadarSituationRecord): boolean {
  if (current.isSimulated) return false;
  if (current.freshness === "STALE" || current.freshness === "UNKNOWN") return false;
  if (current.personalRelevance?.relevanceClass === "MARKET_WIDE") return false;
  return true;
}

function detectThesisTransition(
  previous: RadarSituationRecord | null,
  current: RadarSituationRecord,
): RadarTransitionNotificationCandidate | null {
  const previousState = previous?.thesis?.state ?? null;
  const newState = current.thesis?.state ?? null;
  if (!newState || previousState === newState) return null;

  const key = `${previousState ?? "NONE"}->${newState}`;
  if (!MEANINGFUL_THESIS_TRANSITIONS.has(key)) return null;

  const symbol = current.primarySymbol;
  const previousLabel = previousState ? THESIS_STATE_LABEL[previousState] : "No prior thesis";
  const newLabel = THESIS_STATE_LABEL[newState];

  return {
    sourceEventId: `radar-thesis:${current.radarSituationId}:${newState}:${current.thesis!.sinceAt}`,
    radarSituationId: current.radarSituationId,
    symbol,
    kind: "THESIS_STATE",
    title: symbol ? `${symbol} setup update` : "Market setup update",
    message: `${symbol ? `${symbol}: ` : ""}${previousLabel} → ${newLabel}`,
  };
}

function detectActionChange(
  previous: RadarSituationRecord | null,
  current: RadarSituationRecord,
): RadarTransitionNotificationCandidate | null {
  // Final Production Wiring Phase — first-run burst protection: unlike
  // `detectThesisTransition` (whose `"NONE->X"` key is never in the
  // allowlist, so a null previous already can't fire), a null previous
  // ACTION here would otherwise read as "no action -> REVIEW_RISK", a real
  // transition into an IMPORTANT_ACTIONS state — and incorrectly notify on
  // this situation's very first evaluation, with no genuine prior state to
  // compare against. Require a real previous record before ever detecting
  // an action change at all.
  if (!previous) return null;
  const previousAction = previous.decisionGuidance?.action ?? null;
  const newAction = current.decisionGuidance?.action ?? null;
  if (!newAction || previousAction === newAction) return null;
  if (!IMPORTANT_ACTIONS.has(newAction)) return null;

  const symbol = current.primarySymbol;
  const actionLabel = newAction.replace(/_/g, " ").toLowerCase();

  return {
    sourceEventId: `radar-action:${current.radarSituationId}:${newAction}:${current.updatedAt}`,
    radarSituationId: current.radarSituationId,
    symbol,
    kind: "ACTION_CHANGE",
    title: symbol ? `${symbol} needs a look` : "Action needed",
    message: symbol ? `${symbol}: ${actionLabel}` : actionLabel,
  };
}

/** Every notification-worthy transition for ONE situation's before/after pair — `[]` when nothing meaningful changed or the record isn't eligible. */
export function detectRadarTransitions(
  previous: RadarSituationRecord | null,
  current: RadarSituationRecord,
): RadarTransitionNotificationCandidate[] {
  if (!isEligibleForNotification(current)) return [];

  const candidates = [
    detectThesisTransition(previous, current),
    detectActionChange(previous, current),
  ];
  return candidates.filter(
    (candidate): candidate is RadarTransitionNotificationCandidate => candidate !== null,
  );
}
