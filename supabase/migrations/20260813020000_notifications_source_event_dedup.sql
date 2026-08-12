-- Market Intelligence V2 Phase 9 — lets a deterministic notifier (e.g.
-- src/features/radar-notifications) upsert-ignore on a stable external
-- dedup key instead of SELECTing for an existing row first. NULL for every
-- pre-Phase-9 notification source (price/portfolio-risk alerts in
-- features/alerts/trigger-engine.ts), which keep their own
-- alert_rules.condition_met edge-trigger dedup unchanged.

alter table public.notifications
  add column source_event_id text;

comment on column public.notifications.source_event_id is
  'Market Intelligence V2 Phase 9 — external dedup key (e.g. "<radarSituationId>:<thesisState>:<sinceAt>"). NULL for notification sources with their own dedup mechanism.';

create unique index notifications_user_source_event_idx
  on public.notifications (user_id, source_event_id)
  where source_event_id is not null;
