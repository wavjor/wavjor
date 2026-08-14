import type { DecisionEventSeverity, DecisionTransition } from "@/features/decision-tracking/types";
import type { RadarHistoryEvent, RadarLifecycleState } from "@/features/radar-engine/types";
import type { ActivityCategory, ActivityEvent } from "@/features/activity/types";

/**
 * Pure, deterministic mappers — the ONLY place a `DecisionTransition`/
 * `RadarHistoryEvent` becomes an `ActivityEvent`. No LLM, no re-judgment of
 * materiality (both inputs are already materiality-gated at their own
 * source), no fabricated category — every category below is derived
 * strictly from the source event's own already-decided fields.
 */

const SEVERITY_BAND_TO_ACTIVITY_SEVERITY: Record<string, DecisionEventSeverity> = {
  NORMAL: "LOW",
  IMPORTANT: "MEDIUM",
  CRITICAL: "CRITICAL",
};

const HUMAN_ACTION_LABEL: Record<string, string> = {
  CONSIDER_BUYING: "Consider buying",
  WAIT: "Wait",
  STAY_AWAY: "Stay away",
  HOLD: "Hold",
  CONSIDER_ADDING: "Consider adding",
  CONSIDER_REDUCING: "Consider reducing",
  CONSIDER_SELLING: "Consider selling",
  NO_ACTION_NEEDED: "No action needed",
};

function actionLabel(action: string | null): string {
  if (!action) return "Unknown";
  return HUMAN_ACTION_LABEL[action] ?? action;
}

export function mapDecisionTransitionToActivity(event: DecisionTransition): ActivityEvent {
  return {
    eventId: `decision:${event.eventId}`,
    userId: event.userId,
    symbol: event.symbol,
    occurredAt: event.occurredAt,
    category: "ACTION_CHANGED",
    severity: event.severity,
    title: `${actionLabel(event.from)} → ${actionLabel(event.to)}`,
    summary: event.explanation,
    previousAction: event.from,
    actionAtEvent: event.to,
    currentActionNow: null,
    decisionBasis: null,
    reasonCodes: event.reasonCodes,
    sourceType: "DECISION_EVENT",
    sourceEventId: event.eventId,
    isMaterial: true,
    groupKey: `DECISION_EVENT:${event.symbol}`,
  };
}

/**
 * Radar's own `RadarLifecycleState` vocabulary IS the operational thesis-
 * tracking mechanism (there is no separately-persisted `ThesisState`
 * transition history — see this module's own doc comment in `types.ts`),
 * so this mapping is a direct, honest read of that vocabulary rather than
 * an invented second taxonomy.
 */
function categoryForLifecycleTransition(
  previous: RadarLifecycleState | null,
  next: RadarLifecycleState,
  hasEvidenceDelta: boolean,
): ActivityCategory {
  const wasConcerned = previous === "WEAKENING" || previous === "INVALIDATED";
  const recoveredNow = next === "ACTIVE" || next === "STRENGTHENING";
  if (wasConcerned && recoveredNow) return "THESIS_RECOVERED";
  if (next === "INVALIDATED") return "THESIS_INVALIDATED";
  if (next === "RESOLVED") return "SETUP_RESOLVED";
  if (next === "STRENGTHENING") return "THESIS_STRENGTHENED";
  if (next === "WEAKENING") return "THESIS_WEAKENED";
  if (previous === "NEW" && next === "ACTIVE") return "SETUP_CONFIRMED";
  if (hasEvidenceDelta) return "IMPORTANT_EVIDENCE_CHANGE";
  return "INFORMATIONAL";
}

function summarizeRadarHistoryEvent(event: RadarHistoryEvent, category: ActivityCategory): string {
  if (event.invalidationReason) return event.invalidationReason;
  if (event.resolutionReason) return event.resolutionReason;
  const addedCount = event.evidenceAdded.length;
  const removedCount = event.evidenceRemoved.length;
  switch (category) {
    case "THESIS_STRENGTHENED":
      return addedCount > 0
        ? `New supporting evidence strengthened this setup (${addedCount} new).`
        : "This setup strengthened.";
    case "THESIS_WEAKENED":
      return removedCount > 0
        ? `Supporting evidence weakened (${removedCount} removed).`
        : "This setup weakened.";
    case "THESIS_RECOVERED":
      return "This setup recovered after previously weakening or being invalidated.";
    case "SETUP_CONFIRMED":
      return "This setup was confirmed and is now being actively tracked.";
    case "IMPORTANT_EVIDENCE_CHANGE":
      return `Evidence changed: ${addedCount} added, ${removedCount} removed.`;
    default:
      return "This situation changed.";
  }
}

export function mapRadarHistoryEventToActivity(params: {
  event: RadarHistoryEvent;
  userId: string;
  symbol: string;
}): ActivityEvent {
  const { event, userId, symbol } = params;
  const hasEvidenceDelta = event.evidenceAdded.length > 0 || event.evidenceRemoved.length > 0;
  const category = categoryForLifecycleTransition(
    event.previousLifecycle,
    event.newLifecycle,
    hasEvidenceDelta,
  );
  return {
    eventId: `radar:${event.eventId}`,
    userId,
    symbol,
    occurredAt: event.occurredAt,
    category,
    severity: SEVERITY_BAND_TO_ACTIVITY_SEVERITY[event.newSeverityBand] ?? "LOW",
    title: `${event.previousLifecycle ?? "NEW"} → ${event.newLifecycle}`,
    summary: summarizeRadarHistoryEvent(event, category),
    previousAction: null,
    actionAtEvent: null,
    currentActionNow: null,
    decisionBasis: null,
    reasonCodes: event.reasonCodes,
    sourceType: "RADAR_HISTORY",
    sourceEventId: event.eventId,
    isMaterial: true,
    groupKey: `RADAR_HISTORY:${symbol}`,
  };
}
