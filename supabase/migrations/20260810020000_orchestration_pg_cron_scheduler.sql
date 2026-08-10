-- Autonomous background scheduler, replacing the unreliable GitHub Actions
-- schedule trigger (.github/workflows/background-orchestration.yml — its
-- `on.schedule` cron never once fired an automatic run in production across
-- two different cron expressions, despite every checkable config being
-- correct; root cause is not visible from tracked source/config or GitHub's
-- public status page, so rather than keep tweaking cron syntax, scheduling
-- moves to pg_cron on this already-linked Supabase project instead).
--
-- Deliberately does NOT call a new HTTP endpoint or duplicate any
-- orchestration logic: this only wakes the exact same, already-tested,
-- already-authenticated production endpoint
-- (POST /api/internal/orchestration/run, features/background-orchestration/
-- trigger.ts's runOrchestrationTrigger()) that the GitHub workflow used to
-- call, with the exact same POST + x-orchestration-secret header contract,
-- completely unchanged. Reused verbatim, not reimplemented.
--
-- pg_cron and pg_net are both officially-supported, self-service-enablable
-- Supabase extensions (confirmed available via pg_available_extensions on
-- this project before writing this migration) — no new third-party vendor,
-- no new secret-storage location: the secret lives in Supabase Vault
-- (supabase_vault — already enabled on this project), the same DB-level
-- trust boundary this app's service-role key already lives behind.
--
-- IMPORTANT: this migration does NOT set the actual secret value — doing so
-- would mean committing it to git. A separate, one-time, out-of-band SQL
-- statement (run directly against the linked project, never captured in a
-- migration file) must insert it into Vault BEFORE this migration's cron
-- job can succeed:
--
--   select vault.create_secret(
--     '<the same value as ORCHESTRATION_INTERNAL_SECRET>',
--     'orchestration_internal_secret',
--     'Secret used by trigger_orchestration_run() to authenticate to POST /api/internal/orchestration/run'
--   );
--
-- Until that secret exists, trigger_orchestration_run() raises and pg_cron
-- records a failed run — it never silently calls the endpoint unauthenticated
-- and never falls back to a guessed/empty header (fail closed).

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- SECURITY DEFINER so pg_cron's job runner (which does not itself have
-- direct SELECT on vault.decrypted_secrets) can still read the secret
-- through this single, narrow, non-configurable function; search_path is
-- pinned empty so it can't be tricked into resolving an attacker-defined
-- object of the same name from a different schema.
create or replace function extensions.trigger_orchestration_run()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text;
  v_request_id bigint;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'orchestration_internal_secret'
  limit 1;

  if v_secret is null then
    raise exception 'orchestration_internal_secret is not set in Vault — see migration 20260810020000 for the one-time setup statement';
  end if;

  -- Fire-and-forget async POST (pg_net queues the request and returns
  -- immediately) — matches the existing GitHub Actions step's own
  -- fire-and-forget semantics (a 2-minute job timeout, no retry loop of its
  -- own): the endpoint's atomic claim/lease already makes a slow or lost
  -- response harmless, so this function does not block waiting on it.
  select net.http_post(
    url := 'https://www.wavjor.com/api/internal/orchestration/run',
    headers := jsonb_build_object('x-orchestration-secret', v_secret),
    timeout_milliseconds := 55000
  ) into v_request_id;
end;
$$;

revoke all on function extensions.trigger_orchestration_run() from public;

-- Same effective 5-minute cadence as the GitHub workflow it replaces.
-- `cron.schedule` with a named job upserts on re-run, so this migration is
-- safe to apply more than once.
select cron.schedule(
  'orchestration-trigger',
  '*/5 * * * *',
  $$ select extensions.trigger_orchestration_run(); $$
);
