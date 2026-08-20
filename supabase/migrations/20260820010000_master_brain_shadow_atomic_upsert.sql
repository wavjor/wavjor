-- Master Brain Phase 3.1 — atomic shadow upsert RPC (distributed race fix).
--
-- ROOT CAUSE (Phase 3 pre-release verification, §"DISTRIBUTED_RACE_RISK:
-- PRESENT"): `supabase-repository.ts`'s previous `save()` did a conditional
-- UPDATE (`evaluated_at <= incoming`), and only on zero matched rows fell
-- back to a plain INSERT. That two-step "check, then act" is NOT atomic
-- across two concurrent writers who both observe zero existing rows for the
-- same symbol at the same time (the very first write ever persisted for
-- that symbol) — whichever INSERT commits second is rejected by the
-- primary-key uniqueness constraint regardless of which writer's
-- `evaluated_at` is actually newer, silently dropping a genuinely newer
-- state for one tick.
--
-- FIX: a single atomic statement — `INSERT ... ON CONFLICT (symbol) DO
-- UPDATE ... WHERE <existing>.evaluated_at <= excluded.evaluated_at` — folds
-- "no row / older / equal / newer" into one Postgres-atomic operation. When
-- the WHERE condition is false (existing row is strictly newer), Postgres
-- leaves the row untouched and the statement affects zero rows for that
-- key — there is no separate INSERT step left to race. This is correct
-- under concurrent transactions by construction (enforced by the row's own
-- conflict/lock resolution inside one statement), not by any in-process
-- mutex.
--
-- Scope discipline: this migration ONLY adds one function operating on
-- `master_brain_shadow_setup_state`. It does not touch
-- `master_brain_shadow_setup_state_history` (already race-free — a plain
-- idempotent-by-primary-key INSERT, never needed a conditional update), and
-- it does not touch any Signal/Radar/Decision/user/portfolio table or RPC.
--
-- Not granted to `authenticated`/`anon` — this project's default privilege
-- posture (same as every other service-role-only function in this schema,
-- e.g. `grant_ai_chat_credits`) already denies PUBLIC execute on new
-- functions; only an explicit grant below opens it, and that grant is
-- `service_role` only. No client/browser mutation path is introduced.
-- Identity here is deliberately NOT `auth.uid()` — this table is genuinely
-- global (no `user_id`), and the only caller is the server-side background
-- orchestration worker using the service-role client, which has no
-- session/JWT to derive `auth.uid()` from in the first place (same
-- rationale as `grant_ai_chat_credits`'s own doc comment).

create or replace function public.upsert_master_brain_shadow_setup_state(
  p_symbol text,
  p_mode text,
  p_direction text,
  p_strength_score smallint,
  p_strength_band text,
  p_time_horizon text,
  p_state_hash text,
  p_payload jsonb,
  p_evaluated_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row_count integer;
begin
  insert into public.master_brain_shadow_setup_state as t (
    symbol, mode, direction, strength_score, strength_band, time_horizon,
    state_hash, payload, evaluated_at, created_at, updated_at
  )
  values (
    p_symbol, p_mode, p_direction, p_strength_score, p_strength_band, p_time_horizon,
    p_state_hash, p_payload, p_evaluated_at, now(), now()
  )
  on conflict (symbol) do update set
    mode = excluded.mode,
    direction = excluded.direction,
    strength_score = excluded.strength_score,
    strength_band = excluded.strength_band,
    time_horizon = excluded.time_horizon,
    state_hash = excluded.state_hash,
    payload = excluded.payload,
    evaluated_at = excluded.evaluated_at,
    updated_at = now()
  where t.evaluated_at <= excluded.evaluated_at;

  -- Correctly reflects both branches: 1 for a fresh insert, 1 for an
  -- applied conflict-update, 0 when the WHERE guard suppressed the update
  -- (existing row strictly newer than the incoming write) — this is the
  -- documented, standard way to detect an INSERT ... ON CONFLICT ... WHERE
  -- no-op in plpgsql, not an approximation.
  get diagnostics v_row_count = row_count;
  return v_row_count > 0;
end;
$$;

comment on function public.upsert_master_brain_shadow_setup_state is
  'Master Brain Phase 3.1 — atomic, distributed-race-free upsert for master_brain_shadow_setup_state ONLY (single INSERT ... ON CONFLICT (symbol) DO UPDATE ... WHERE evaluated_at <= excluded.evaluated_at). Replaces the Phase 3 conditional-UPDATE/INSERT-fallback save() path, which had a narrow first-insert race under two concurrent writers. Never touches Signal/Radar/Decision/user/portfolio tables. Not granted to authenticated/anon; callable only via the service-role client.';

grant execute on function public.upsert_master_brain_shadow_setup_state(
  text, text, text, smallint, text, text, text, jsonb, timestamptz
) to service_role;
