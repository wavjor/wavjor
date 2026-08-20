-- Master Brain Phase 5 — SHADOW-ONLY persistence for the new canonical
-- AssetState (Asset Intelligence Core). NOT applied to any remote project
-- this phase (§5.24/§5.30) — written and locally verifiable only.
--
-- One row per SYMBOL, genuinely global — no user_id, mirrors
-- master_brain_shadow_setup_state's own per-symbol shape exactly (AssetState
-- and SetupState answer different questions but share the same global-only
-- persistence discipline). Not read by any live production path.
--
-- Ships the atomic upsert RPC AND its full grant/revoke pair in ONE
-- migration from the start, same as master_brain_shadow_market_state's own
-- header comment explains: this project's default privilege posture grants
-- PUBLIC execute on new functions, so a bare `grant ... to service_role`
-- with no accompanying `revoke` would otherwise leave the function reachable
-- by anon/authenticated via PostgREST.

create table public.master_brain_shadow_asset_state (
  symbol text primary key,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  asset_class text not null,
  archetype_label text not null,
  trend_alignment text not null,
  momentum_state text not null,
  relative_strength_state text not null,
  reliability_band text not null,
  -- Deterministic semantic-identity hash (asset-intelligence/
  -- asset-state-hash.ts) — indexed so a future verification job can cheaply
  -- find "did this asset's semantic state change since last time" without
  -- deserializing `payload`.
  state_hash text not null,

  -- The full, authoritative AssetState, stored verbatim — never mutated,
  -- never reconstructed from the columns above (those exist only for
  -- indexed filtering, same discipline as master_brain_shadow_setup_state).
  payload jsonb not null,

  evaluated_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.master_brain_shadow_asset_state is
  'Master Brain Phase 5 — SHADOW ONLY. One row per symbol, genuinely global asset truth, no user_id. Not read by any live production path. payload is the authoritative canonical AssetState.';

create index master_brain_shadow_asset_state_evaluated_at_idx
  on public.master_brain_shadow_asset_state (evaluated_at);
create index master_brain_shadow_asset_state_hash_idx
  on public.master_brain_shadow_asset_state (state_hash);

alter table public.master_brain_shadow_asset_state enable row level security;

create policy "master_brain_shadow_asset_state_select_authenticated"
  on public.master_brain_shadow_asset_state for select
  to authenticated
  using (true);

-- Deliberately no insert/update/delete policy for anon/authenticated —
-- every write goes through the atomic upsert RPC below, service-role only.

-- ---------------------------------------------------------------------
-- Append-only material-change history — mirrors
-- master_brain_shadow_setup_state_history's own shape. A row is written
-- ONLY when evaluateAssetStateMaterialChange() judged the transition
-- material (asset-intelligence/asset-state-material-change.ts).
-- ---------------------------------------------------------------------

create table public.master_brain_shadow_asset_state_history (
  event_id text primary key,
  symbol text not null,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  previous_state_hash text,
  new_state_hash text not null,
  reason_codes text[] not null default '{}',

  payload jsonb not null,

  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.master_brain_shadow_asset_state_history is
  'Master Brain Phase 5 — SHADOW ONLY, append-only. One row per MATERIAL AssetState transition (never a no-op re-evaluation). Genuinely global, no user_id.';

create index master_brain_shadow_asset_state_history_symbol_idx
  on public.master_brain_shadow_asset_state_history (symbol, occurred_at);

alter table public.master_brain_shadow_asset_state_history enable row level security;

create policy "master_brain_shadow_asset_state_history_select_authenticated"
  on public.master_brain_shadow_asset_state_history for select
  to authenticated
  using (true);

-- Deliberately no insert/update/delete policy for anon/authenticated —
-- append-only, service-role writes only.

-- ---------------------------------------------------------------------
-- Atomic upsert RPC (Phase 3.1's proven pattern, applied from the start —
-- see this file's own header comment for why).
-- ---------------------------------------------------------------------

create or replace function public.upsert_master_brain_shadow_asset_state(
  p_symbol text,
  p_mode text,
  p_asset_class text,
  p_archetype_label text,
  p_trend_alignment text,
  p_momentum_state text,
  p_relative_strength_state text,
  p_reliability_band text,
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
  insert into public.master_brain_shadow_asset_state as t (
    symbol, mode, asset_class, archetype_label, trend_alignment, momentum_state,
    relative_strength_state, reliability_band, state_hash, payload, evaluated_at, created_at, updated_at
  )
  values (
    p_symbol, p_mode, p_asset_class, p_archetype_label, p_trend_alignment, p_momentum_state,
    p_relative_strength_state, p_reliability_band, p_state_hash, p_payload, p_evaluated_at, now(), now()
  )
  on conflict (symbol) do update set
    mode = excluded.mode,
    asset_class = excluded.asset_class,
    archetype_label = excluded.archetype_label,
    trend_alignment = excluded.trend_alignment,
    momentum_state = excluded.momentum_state,
    relative_strength_state = excluded.relative_strength_state,
    reliability_band = excluded.reliability_band,
    state_hash = excluded.state_hash,
    payload = excluded.payload,
    evaluated_at = excluded.evaluated_at,
    updated_at = now()
  where t.evaluated_at <= excluded.evaluated_at;

  get diagnostics v_row_count = row_count;
  return v_row_count > 0;
end;
$$;

comment on function public.upsert_master_brain_shadow_asset_state is
  'Master Brain Phase 5 — atomic, distributed-race-free upsert for master_brain_shadow_asset_state ONLY (single INSERT ... ON CONFLICT (symbol) DO UPDATE ... WHERE evaluated_at <= excluded.evaluated_at). Never touches Signal/Radar/Decision/user/portfolio tables or the SetupState/MarketState shadow tables. Not granted to authenticated/anon; callable only via the service-role client.';

revoke execute on function public.upsert_master_brain_shadow_asset_state(
  text, text, text, text, text, text, text, text, text, jsonb, timestamptz
) from public, anon, authenticated;

grant execute on function public.upsert_master_brain_shadow_asset_state(
  text, text, text, text, text, text, text, text, text, jsonb, timestamptz
) to service_role;
