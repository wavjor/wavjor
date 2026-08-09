-- Radar Engine V1: durable current-state + immutable history persistence.
--
-- STATUS: created locally as part of the Radar Engine V1 phase and
-- deliberately NOT applied to the shared/linked Supabase project — Signal +
-- Radar persistence will be reviewed together before any remote apply.
-- Until then features/radar-engine/service.ts degrades to a non-persisted,
-- stateless evaluation on query failure.
--
-- Two tables, exactly mirroring the Signal Engine persistence pattern
-- (20260809000000_signal_engine_persistence.sql):
-- - radar_situations: ONE row per (user_id, situation_id) — the current
--   state of a Radar situation. The same real situation evolves in place
--   (upsert); duplicates cannot exist by primary key.
-- - radar_history: append-only, immutable lifecycle/history events. No
--   update/delete policy exists for any role below service-role, and the
--   application layer (features/radar-engine/repository.ts) only ever
--   INSERTs — a duplicate event_id fails the primary key instead of
--   overwriting.
--
-- The full domain object is stored verbatim in payload (jsonb) — never
-- reconstructed from the indexed columns.

-- Enums ----------------------------------------------------------------------
-- Each mirrors a union type in features/radar-engine/types.ts 1:1.

create type public.radar_lifecycle_state as enum (
  'NEW',
  'ACTIVE',
  'STRENGTHENING',
  'WEAKENING',
  'RESOLVED',
  'INVALIDATED'
);

create type public.radar_area as enum (
  'PORTFOLIO_IMPACT',
  'OPPORTUNITY',
  'WORLD'
);

create type public.radar_severity_band as enum (
  'NORMAL',
  'IMPORTANT',
  'CRITICAL'
);

-- radar_situations ------------------------------------------------------------

create table public.radar_situations (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Deterministic, identity-stable id minted by the engine
  -- ('radar:<identityKey>') — persisted verbatim, never substituted.
  situation_id text not null,
  identity_key text not null,
  area public.radar_area not null,
  lifecycle public.radar_lifecycle_state not null,
  severity_band public.radar_severity_band not null,
  primary_symbol text,
  history_event_count integer not null check (history_event_count >= 0),

  -- The full, authoritative RadarSituationRecord, stored verbatim as the
  -- engine produced it — never mutated, never reconstructed from the
  -- columns above (those exist only for indexed filtering/ordering).
  payload jsonb not null,

  -- Mirrors RadarSituationRecord.createdAt/.updatedAt verbatim (the
  -- engine's own explicit evaluatedAt clock), not a write-time default.
  created_at timestamptz not null,
  updated_at timestamptz not null,

  primary key (user_id, situation_id)
);

comment on table public.radar_situations is 'Current state of each Radar situation (features/radar-engine/types.ts RadarSituationRecord), one row per user+situation, written only through features/radar-engine/repository.ts. payload is the authoritative, unmutated record.';

create index radar_situations_user_lifecycle_idx
  on public.radar_situations (user_id, lifecycle);
create index radar_situations_user_area_idx
  on public.radar_situations (user_id, area);
create index radar_situations_user_symbol_idx
  on public.radar_situations (user_id, primary_symbol);

alter table public.radar_situations enable row level security;

-- Read: owner only.
create policy "radar_situations_select_own"
  on public.radar_situations for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — a
-- RadarSituationRecord is always server-computed (never client-supplied
-- input), so every write must go through the service-role client, exactly
-- mirroring signal_states' write model.

-- radar_history ---------------------------------------------------------------

create table public.radar_history (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Deterministic '<situation_id>:h:<seq>' minted by the engine.
  event_id text not null,
  situation_id text not null,
  occurred_at timestamptz not null,
  new_lifecycle public.radar_lifecycle_state not null,

  -- The full, authoritative RadarHistoryEvent, stored verbatim. IMMUTABLE:
  -- no update path exists in the application layer, and no update/delete
  -- RLS policy exists for any client role.
  payload jsonb not null,

  created_at timestamptz not null default now(),

  primary key (user_id, event_id)
);

comment on table public.radar_history is 'Append-only, immutable Radar situation history (features/radar-engine/types.ts RadarHistoryEvent). Rows are only ever inserted — a duplicate event_id fails the primary key instead of overwriting.';

create index radar_history_user_situation_occurred_idx
  on public.radar_history (user_id, situation_id, occurred_at);

alter table public.radar_history enable row level security;

-- Read: owner only.
create policy "radar_history_select_own"
  on public.radar_history for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — see
-- radar_situations above; history writes are additionally insert-only in
-- the application layer (append-only guarantee).
