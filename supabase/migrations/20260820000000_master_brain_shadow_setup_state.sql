-- Master Brain Foundation (Phase 1 §1.5/§1.15, extended Phase 2 §2.6) —
-- SHADOW-ONLY persistence for the new canonical `SetupState` (the
-- user-invariant subset of `WavjorSignal` proven in the Phase 0 audit:
-- `direction`/`strength`/`evidence`/`freshness`/`provenance`/`timeHorizon`
-- — see `src/features/master-brain/adapters/signal-engine-adapter.ts`'s own
-- doc comment for the exact proof).
--
-- STATUS (Phase 3 §3.2/§3.13): applied to the linked remote project —
-- verified via `supabase migration list --linked` (both tables present,
-- zero drift against the other 38 migrations), `supabase db push --linked
-- --dry-run` (this file was the only pending migration), and a direct
-- `information_schema`/`pg_policies` read confirming the exact column set,
-- RLS enabled on both tables, and exactly one SELECT-only policy each (no
-- user_id column, no insert/update/delete policy for anon/authenticated).
-- A real Supabase-backed repository now exists
-- (`src/features/master-brain/shadow/supabase-repository.ts`), wired into
-- production behind an explicit, DB-backed feature flag
-- (`MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY`, default OFF — see
-- `background-orchestration/persistence.ts`). See
-- `WAVJOR-MASTER-BRAIN-PHASE-3-REPORT.md` for the full activation record.
--
-- Genuinely global, one row per symbol (mirrors `global_candidates`'
-- proven "no user_id column by design" shape, NOT `signal_states`' current
-- per-`(user_id, signal_id)` shape) — this table exists specifically so a
-- future cutover does not have to keep paying `signal_states`' redundant
-- per-user storage for a value already proven identical across every user
-- watching the same symbol.

create table public.master_brain_shadow_setup_state (
  symbol text primary key,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  direction text not null,
  strength_score smallint not null check (strength_score between 0 and 100),
  strength_band text not null,
  time_horizon text not null,
  -- Deterministic semantic-identity hash (Phase 2 §2.5,
  -- `global/setup-state-hash.ts`) — excludes evaluated_at/persistence
  -- metadata/evidence ordering by construction; indexed so a future
  -- verification job can cheaply find "did this symbol's semantic state
  -- change since last time" without deserializing `payload`.
  state_hash text not null,

  -- The full, authoritative SetupState, stored verbatim — never mutated,
  -- never reconstructed from the columns above (those exist only for
  -- indexed filtering, same discipline as every other `payload jsonb`
  -- table in this schema, e.g. `signal_states`/`radar_situations`).
  payload jsonb not null,

  evaluated_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.master_brain_shadow_setup_state is
  'Master Brain Phase 1/2 — SHADOW ONLY. One row per symbol (genuinely global, no user_id, mirrors global_candidates'' shape). Not read by any live production path. payload is the authoritative canonical SetupState.';

create index master_brain_shadow_setup_state_evaluated_at_idx
  on public.master_brain_shadow_setup_state (evaluated_at);
create index master_brain_shadow_setup_state_hash_idx
  on public.master_brain_shadow_setup_state (state_hash);

alter table public.master_brain_shadow_setup_state enable row level security;

-- Same trust boundary as `global_candidates`: genuinely shared market
-- truth, readable by any authenticated user, writable only by the
-- service-role client (this is server-computed shadow state, never a
-- direct client write).
create policy "master_brain_shadow_setup_state_select_authenticated"
  on public.master_brain_shadow_setup_state for select
  to authenticated
  using (true);

-- Deliberately no insert/update/delete policy for anon/authenticated —
-- every write goes through the service-role client, exactly mirroring
-- every other server-computed table in this schema.

-- ---------------------------------------------------------------------
-- Append-only material-change history (Phase 2 §2.6) — mirrors
-- signal_history's/radar_history's own append-only shape. A row is
-- written ONLY when `evaluateSetupStateMaterialChange()`
-- (`global/setup-state-material-change.ts`) judged the transition
-- material — a re-evaluation that changed nothing, or changed something
-- below the materiality bar, never appends a row here (same "no history
-- spam" discipline as every other lifecycle-tracking table in this
-- schema).
-- ---------------------------------------------------------------------

create table public.master_brain_shadow_setup_state_history (
  event_id text primary key,
  symbol text not null,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  previous_state_hash text,
  new_state_hash text not null,
  reason_codes text[] not null default '{}',

  -- The full DecisionEvent-shaped payload (previous/next SetupState
  -- summary + reason codes), stored verbatim — never mutated.
  payload jsonb not null,

  occurred_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.master_brain_shadow_setup_state_history is
  'Master Brain Phase 2 — SHADOW ONLY, append-only. One row per MATERIAL SetupState transition (never a no-op re-evaluation). Genuinely global, no user_id.';

create index master_brain_shadow_setup_state_history_symbol_idx
  on public.master_brain_shadow_setup_state_history (symbol, occurred_at);

alter table public.master_brain_shadow_setup_state_history enable row level security;

create policy "master_brain_shadow_setup_state_history_select_authenticated"
  on public.master_brain_shadow_setup_state_history for select
  to authenticated
  using (true);

-- Deliberately no insert/update/delete policy for anon/authenticated —
-- append-only, service-role writes only.
