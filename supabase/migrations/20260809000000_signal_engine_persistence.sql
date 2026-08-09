-- Signal Engine V1: durable current-state + immutable history persistence.
--
-- STATUS: created locally as part of the Signal Engine V1 phase and
-- deliberately NOT applied to the shared/linked Supabase project — apply it
-- explicitly (supabase db push / migration up) when the Radar phase needs
-- durable background state. Until then features/signal-engine/service.ts
-- degrades to a non-persisted, stateless evaluation on query failure.
--
-- Two tables, matching the Phase 3B/4D.1 "don't over-normalize" pattern:
-- - signal_states: ONE row per (user_id, signal_id) — the current state of
--   a signal. The same signal evolves in place (upsert); duplicates for the
--   same entity cannot exist by primary key.
-- - signal_history: append-only, immutable lifecycle/history events. No
--   update/delete policy exists for ANY role below service-role, and the
--   application layer (features/signal-engine/repository.ts) only ever
--   INSERTs — a duplicate event_id fails the primary key instead of
--   overwriting, which is the append-only guarantee at the DB boundary.
--
-- The full domain object is stored verbatim in payload (jsonb) — never
-- reconstructed from the indexed columns, exactly like reasoning_results.

-- Enums ----------------------------------------------------------------------
-- Each mirrors a union type in features/signal-engine/types.ts 1:1.

create type public.signal_lifecycle_state as enum (
  'NEW',
  'ACTIVE',
  'STRENGTHENING',
  'WEAKENING',
  'INVALIDATED',
  'CLOSED'
);

create type public.signal_market_direction as enum (
  'POSITIVE',
  'NEUTRAL',
  'NEGATIVE',
  'INSUFFICIENT_EVIDENCE'
);

-- Deliberately contains NO 'BUY'/'SELL' value — the compliance-safe action
-- vocabulary is closed at the database layer too.
create type public.signal_action_direction as enum (
  'CONSIDER_NEW_POSITION',
  'WATCH',
  'HOLD',
  'CONSIDER_REDUCING_RISK',
  'REEVALUATE_POSITION',
  'INSUFFICIENT_EVIDENCE'
);

-- signal_states ---------------------------------------------------------------

create table public.signal_states (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Deterministic, entity-stable id minted by the engine ('sig:asset:AAPL')
  -- — persisted verbatim, never substituted with a DB-generated id.
  signal_id text not null,
  symbol text not null,
  lifecycle public.signal_lifecycle_state not null,
  direction public.signal_market_direction not null,
  action_direction public.signal_action_direction not null,
  strength_score smallint not null check (strength_score between 0 and 100),
  history_event_count integer not null check (history_event_count >= 0),

  -- The full, authoritative SignalRecord, stored verbatim as the engine
  -- produced it — never mutated, never reconstructed from the columns
  -- above (those exist only for indexed filtering/ordering).
  payload jsonb not null,

  -- Mirrors SignalRecord.createdAt/.updatedAt verbatim (the engine's own
  -- explicit evaluatedAt clock), not a write-time default.
  created_at timestamptz not null,
  updated_at timestamptz not null,

  primary key (user_id, signal_id)
);

comment on table public.signal_states is 'Current state of each Wavjor Signal (features/signal-engine/types.ts SignalRecord), one row per user+signal, written only through features/signal-engine/repository.ts. payload is the authoritative, unmutated record.';

create index signal_states_user_lifecycle_idx
  on public.signal_states (user_id, lifecycle);
create index signal_states_user_symbol_idx
  on public.signal_states (user_id, symbol);

alter table public.signal_states enable row level security;

-- Read: owner only.
create policy "signal_states_select_own"
  on public.signal_states for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — a
-- SignalRecord is always server-computed (never client-supplied input), so
-- every write must go through the service-role client, exactly mirroring
-- reasoning_results' write model.

-- signal_history --------------------------------------------------------------

create table public.signal_history (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Deterministic '<signal_id>:h:<seq>' minted by the engine.
  event_id text not null,
  signal_id text not null,
  occurred_at timestamptz not null,
  new_lifecycle public.signal_lifecycle_state not null,

  -- The full, authoritative SignalHistoryEvent, stored verbatim. IMMUTABLE:
  -- no update path exists in the application layer, and no update/delete
  -- RLS policy exists for any client role.
  payload jsonb not null,

  created_at timestamptz not null default now(),

  primary key (user_id, event_id)
);

comment on table public.signal_history is 'Append-only, immutable Wavjor Signal history (features/signal-engine/types.ts SignalHistoryEvent). Rows are only ever inserted — a duplicate event_id fails the primary key instead of overwriting.';

create index signal_history_user_signal_occurred_idx
  on public.signal_history (user_id, signal_id, occurred_at);

alter table public.signal_history enable row level security;

-- Read: owner only.
create policy "signal_history_select_own"
  on public.signal_history for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — see
-- signal_states above; history writes are additionally insert-only in the
-- application layer (append-only guarantee).
