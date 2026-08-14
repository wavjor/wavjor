-- Smart Alerts V2 — severity-based, decision-aware alerting.
--
-- STATUS: created locally as part of this phase and deliberately NOT
-- applied to the shared/linked Supabase project. Until it is,
-- features/smart-alerts/repository.ts fails at query time and service.ts's
-- own try/catch degrades every run to a non-persisted, best-effort
-- evaluation (never a thrown error, never fabricated state) — the same
-- discipline as every other not-yet-applied migration in this codebase.
--
-- Reuses the EXISTING `notifications` table (Phase 34 — "reuse existing
-- notification creation path," proven safe by `radar-notifications`'s own
-- source_event_id upsert-ignore write) rather than a parallel Smart Alerts
-- table: additive only —
--   - one new `notification_type` enum value ('smart_alert')
--   - two new small enum types (severity, category) for two new nullable
--     columns
--   - one new index for the cooldown read path
--
-- No partial index is used anywhere in this migration — a partial unique
-- index on `notifications` already caused a real production bug once
-- (see 20260814020000_fix_notifications_source_event_conflict_target.sql's
-- own postmortem); every index here is a plain, full index instead.

alter type public.notification_type add value if not exists 'smart_alert';

create type public.smart_alert_severity as enum ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

create type public.smart_alert_category as enum (
  'POSITION_RISK',
  'POSITION_RECOVERY',
  'NEW_OPPORTUNITY',
  'OPPORTUNITY_WEAKENED',
  'DECISION_CHANGED',
  'THESIS_WARNING',
  'PROFILE_OR_PORTFOLIO_RISK',
  'SYSTEM_STATUS'
);

alter table public.notifications
  add column severity public.smart_alert_severity,
  add column category public.smart_alert_category;

comment on column public.notifications.severity is
  'Smart Alerts V2 — NULL for every pre-existing notification source (price/portfolio-risk alerts, AI-signal, radar-notifications), which have no severity concept. Never used for delivery decisions after the row is written — severity is decided once, at classification time (features/smart-alerts/policy.ts), before this insert.';
comment on column public.notifications.category is
  'Smart Alerts V2 — NULL for every pre-existing notification source. See features/smart-alerts/types.ts SmartAlertCategory for the fixed, deliberately small vocabulary.';

-- Phase 31's per-symbol cooldown read: the most recent smart_alert-type
-- notification per (user, symbol). A plain (non-partial) index — see this
-- file's own header comment on why partial indexes are avoided here.
create index notifications_user_symbol_created_idx
  on public.notifications (user_id, symbol, created_at desc);
