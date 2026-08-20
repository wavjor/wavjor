-- Master Brain Foundation (Phase 1, §1.5/§1.15) — SHADOW-ONLY persistence
-- for the new canonical `SetupState` (the user-invariant subset of
-- `WavjorSignal` proven in the Phase 0 audit: `direction`/`strength`/
-- `evidence`/`freshness`/`provenance`/`timeHorizon`/`invalidationConditions`
-- — see `src/features/master-brain/adapters/signal-engine-adapter.ts`'s own
-- doc comment for the exact proof).
--
-- IMPORTANT: this migration is created LOCALLY ONLY and has NOT been
-- applied to the linked remote project as of this commit (verified via
-- `supabase migration list --linked` immediately before Phase 1 work
-- started — see WAVJOR-BRAIN-REBUILD-IMPLEMENTATION-AUDIT.md addendum /
-- the Phase 0/1 final report). Applying it remotely is an explicit,
-- separate decision for a later phase.
--
-- Genuinely global, one row per symbol (mirrors `global_candidates`'
-- proven "no user_id column by design" shape, NOT `signal_states`' current
-- per-`(user_id, signal_id)` shape) — this table exists specifically so a
-- future cutover does not have to keep paying `signal_states`' redundant
-- per-user storage for a value already proven identical across every user
-- watching the same symbol. Nothing in this codebase reads or writes this
-- table yet: `src/features/master-brain/shadow/repository.ts`'s
-- Supabase-backed implementation exists but is imported by nothing outside
-- its own test file (see `isolation.test.ts`).

create table public.master_brain_shadow_setup_state (
  symbol text primary key,
  mode text not null default 'SHADOW' check (mode = 'SHADOW'),

  direction text not null,
  strength_score smallint not null check (strength_score between 0 and 100),
  strength_band text not null,
  time_horizon text not null,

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
  'Master Brain Phase 1 — SHADOW ONLY. One row per symbol (genuinely global, no user_id, mirrors global_candidates'' shape). Not read by any live production path. payload is the authoritative canonical SetupState.';

create index master_brain_shadow_setup_state_evaluated_at_idx
  on public.master_brain_shadow_setup_state (evaluated_at);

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
