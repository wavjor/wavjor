-- Market Intelligence V2 — Radar Notifications production bugfix.
--
-- ROOT CAUSE (confirmed empirically against production, error 42P10):
-- the original migration (20260813020000_notifications_source_event_dedup.sql)
-- created a PARTIAL unique index (`where source_event_id is not null`).
-- PostgREST's `.upsert(..., { onConflict: "user_id,source_event_id" })` —
-- used by src/features/radar-notifications/service.ts's
-- writeRadarNotification()/createServiceRoleWriteRadarNotification() —
-- generates a plain `ON CONFLICT (user_id, source_event_id)` clause with no
-- predicate. Postgres's conflict-target inference can only match a partial
-- unique index when the SAME predicate is specified directly on the ON
-- CONFLICT clause itself; a column-list-only target (all PostgREST's
-- `on_conflict` query parameter can express) never matches a partial index.
-- Every upsert from this path has therefore failed at the database layer
-- since deployment, silently swallowed by the caller's best-effort
-- try/catch (by design, so a notification failure never fails the
-- pipeline run) — meaning zero rows were ever written through this path.
--
-- FIX: replace the partial index with a full (non-partial) unique index on
-- the identical two columns. This changes NOTHING about which rows are
-- considered conflicting: Postgres already excludes a row from a unique
-- check the moment ANY indexed column is NULL (`source_event_id is null`
-- rows — every pre-Phase-9 notification source — were already exempt for
-- that reason alone, making the old partial predicate redundant with
-- Postgres's own default NULL-handling, not an additional safeguard). The
-- only actual change is that a full index IS inferable by PostgREST's
-- plain column-list on_conflict target, so the existing, unchanged
-- application code now succeeds. Dedup guarantee is preserved exactly.

drop index if exists public.notifications_user_source_event_idx;

create unique index notifications_user_source_event_idx
  on public.notifications (user_id, source_event_id);
