export type RadarTransitionKind = "THESIS_STATE" | "ACTION_CHANGE";

/** `sourceEventId` is the dedup key written to `notifications.source_event_id` (see the Phase 9 migration) — deterministic from the transition itself, so re-running detection over the same transition never produces a duplicate row. */
export type RadarTransitionNotificationCandidate = {
  sourceEventId: string;
  radarSituationId: string;
  symbol: string | null;
  kind: RadarTransitionKind;
  title: string;
  message: string;
};
