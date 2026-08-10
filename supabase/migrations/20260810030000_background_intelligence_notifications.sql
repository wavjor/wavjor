-- Background Intelligence UX → User Value & Notifications phase.
--
-- Two small, additive changes, neither destructive, neither rewriting
-- Signal/Radar history:
--
-- 1. A new `alert_rule_category` value, `'background-intelligence'`, so
--    Background Intelligence notifications can reuse the EXISTING
--    `alert_rules` + `notifications` tables and the exact same edge-trigger
--    dedup pattern `features/alerts/trigger-engine.ts`'s
--    `runPersonalAlertCheckForSession()` already established for
--    AI-detected (non-user-configured) conditions — a stable `alert_name`
--    (here, `background-intelligence:<signalId-or-radarSituationId>`, the
--    frozen engines' own stable per-entity id) plus `condition_met` as the
--    false→true edge that gates notification creation, and a reset back to
--    false when the underlying item is no longer notification-eligible so
--    a later re-escalation can fire again. No parallel notification system.
--
-- `ALTER TYPE ... ADD VALUE` must not be used in the same transaction as a
-- statement that reads the new value, which this migration does not do.
alter type public.alert_rule_category add value 'background-intelligence';

-- 2. A per-user "last saw the Background Intelligence Dashboard sections"
--    watermark — nullable, defaults to null (never viewed). This is
--    intentionally a single timestamp column on the existing per-user
--    `user_settings` singleton row, NOT a new per-item read-tracking table:
--    Signal/Radar records already carry an honest `lastChangedAt`/
--    `updatedAt` that only advances when something genuinely changed
--    (dormant/unchanged records are never rewritten — see
--    signal-engine/radar-engine `lifecycle.ts`), so comparing that
--    timestamp against one per-user watermark is sufficient to answer
--    "did this change since I last looked," without mutating Signal/Radar
--    truth and without a row-per-item read-state table.
alter table public.user_settings
  add column background_intelligence_last_seen_at timestamptz;

comment on column public.user_settings.background_intelligence_last_seen_at is
  'Set by features/background-intelligence/actions.ts AFTER a successful (non-unavailable) Dashboard read, never before — never advanced on a failed/unavailable read, so a failure cannot silently hide real content the user never actually saw. Null means "never viewed" (first-ever visit).';
