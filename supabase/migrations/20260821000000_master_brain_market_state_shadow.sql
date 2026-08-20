-- Master Brain Phase 4 — SHADOW-ONLY persistence for the new canonical
-- MarketState (Market Intelligence Core). NOT applied to any remote
-- project this phase (§4.21/§4.25) — written and locally verifiable only.
--
-- Genuinely global, ONE row total (market_id = 'GLOBAL') — MarketState is
-- computed once for shared market truth, never per user, never per symbol
-- (mirrors master_brain_shadow_setup_state's "no user_id" shape, one level
-- more global still: that table is one row per SYMBOL; this one is one row
-- period). Not read by any live production path.
--
-- Learned directly from the Master Brain shadow RPC gap found and fixed
-- this session (Phase 3.1's atomic-upsert follow-up, and the separate
-- execute-privilege gap found in Phase 3.2 for the SAME function): this
-- migration ships the atomic upsert RPC AND its full grant/revoke pair in
-- ONE migration from the start — never a bare `grant ... to service_role`
-- with no accompanying `revoke`, which on this project's actual default
-- privilege posture (new public-schema functions default to PUBLIC
-- execute) would otherwise leave the function reachable by anon/
-- authenticated via PostgREST.

create table public.master_brain_shadow_market_state (
  market_id text primary key,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  index_symbol text not null,
  regime_label text not null,
  risk_appetite text not null,
  volatility_band text not null,
  breadth_state text not null,
  -- Deterministic semantic-identity hash (market-intelligence/
  -- market-state-hash.ts) — indexed so a future verification job can
  -- cheaply find "did the market's semantic state change since last time"
  -- without deserializing `payload`.
  state_hash text not null,

  -- The full, authoritative MarketState, stored verbatim — never mutated,
  -- never reconstructed from the columns above (those exist only for
  -- indexed filtering, same discipline as master_brain_shadow_setup_state).
  payload jsonb not null,

  evaluated_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.master_brain_shadow_market_state is
  'Master Brain Phase 4 — SHADOW ONLY. One row total (market_id = ''GLOBAL''), genuinely global market truth, no user_id, no symbol. Not read by any live production path. payload is the authoritative canonical MarketState.';

create index master_brain_shadow_market_state_evaluated_at_idx
  on public.master_brain_shadow_market_state (evaluated_at);
create index master_brain_shadow_market_state_hash_idx
  on public.master_brain_shadow_market_state (state_hash);

alter table public.master_brain_shadow_market_state enable row level security;

create policy "master_brain_shadow_market_state_select_authenticated"
  on public.master_brain_shadow_market_state for select
  to authenticated
  using (true);

-- Deliberately no insert/update/delete policy for anon/authenticated —
-- every write goes through the atomic upsert RPC below, service-role only.

-- ---------------------------------------------------------------------
-- Append-only material-change history — mirrors
-- master_brain_shadow_setup_state_history's own shape. A row is written
-- ONLY when evaluateMarketStateMaterialChange() judged the transition
-- material (market-intelligence/market-state-material-change.ts).
-- ---------------------------------------------------------------------

create table public.master_brain_shadow_market_state_history (
  event_id text primary key,
  market_id text not null,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  previous_state_hash text,
  new_state_hash text not null,
  reason_codes text[] not null default '{}',

  payload jsonb not null,

  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.master_brain_shadow_market_state_history is
  'Master Brain Phase 4 — SHADOW ONLY, append-only. One row per MATERIAL MarketState transition (never a no-op re-evaluation). Genuinely global, no user_id.';

create index master_brain_shadow_market_state_history_market_idx
  on public.master_brain_shadow_market_state_history (market_id, occurred_at);

alter table public.master_brain_shadow_market_state_history enable row level security;

create policy "master_brain_shadow_market_state_history_select_authenticated"
  on public.master_brain_shadow_market_state_history for select
  to authenticated
  using (true);

-- Deliberately no insert/update/delete policy for anon/authenticated —
-- append-only, service-role writes only.

-- ---------------------------------------------------------------------
-- Atomic upsert RPC (Phase 3.1's proven pattern, applied from the start —
-- see this file's own header comment for why).
-- ---------------------------------------------------------------------

create or replace function public.upsert_master_brain_shadow_market_state(
  p_market_id text,
  p_mode text,
  p_index_symbol text,
  p_regime_label text,
  p_risk_appetite text,
  p_volatility_band text,
  p_breadth_state text,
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
  insert into public.master_brain_shadow_market_state as t (
    market_id, mode, index_symbol, regime_label, risk_appetite, volatility_band,
    breadth_state, state_hash, payload, evaluated_at, created_at, updated_at
  )
  values (
    p_market_id, p_mode, p_index_symbol, p_regime_label, p_risk_appetite, p_volatility_band,
    p_breadth_state, p_state_hash, p_payload, p_evaluated_at, now(), now()
  )
  on conflict (market_id) do update set
    mode = excluded.mode,
    index_symbol = excluded.index_symbol,
    regime_label = excluded.regime_label,
    risk_appetite = excluded.risk_appetite,
    volatility_band = excluded.volatility_band,
    breadth_state = excluded.breadth_state,
    state_hash = excluded.state_hash,
    payload = excluded.payload,
    evaluated_at = excluded.evaluated_at,
    updated_at = now()
  where t.evaluated_at <= excluded.evaluated_at;

  get diagnostics v_row_count = row_count;
  return v_row_count > 0;
end;
$$;

comment on function public.upsert_master_brain_shadow_market_state is
  'Master Brain Phase 4 — atomic, distributed-race-free upsert for master_brain_shadow_market_state ONLY (single INSERT ... ON CONFLICT (market_id) DO UPDATE ... WHERE evaluated_at <= excluded.evaluated_at). Never touches Signal/Radar/Decision/user/portfolio tables or the SetupState shadow tables. Not granted to authenticated/anon; callable only via the service-role client.';

revoke execute on function public.upsert_master_brain_shadow_market_state(
  text, text, text, text, text, text, text, text, jsonb, timestamptz
) from public, anon, authenticated;

grant execute on function public.upsert_master_brain_shadow_market_state(
  text, text, text, text, text, text, text, text, jsonb, timestamptz
) to service_role;
