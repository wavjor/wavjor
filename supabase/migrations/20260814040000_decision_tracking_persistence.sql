-- Position Protection & Decision Tracking V1 — durable current-state +
-- immutable history persistence for the Human Action Engine.
--
-- STATUS: created locally as part of this phase and deliberately NOT
-- applied to the shared/linked Supabase project — will be reviewed and
-- applied together with the Signal/Radar Engine persistence precedent this
-- migration mirrors. Until then features/decision-tracking/repository.ts
-- fails at query time and service.ts's own try/catch degrades every run to
-- a non-persisted, stateless evaluation (never a thrown error, never
-- fabricated state) — the exact same discipline as
-- 20260810000000_radar_engine_persistence.sql.
--
-- Two tables, exactly mirroring the Radar Engine persistence pattern:
-- - decision_snapshots: ONE row per (user_id, symbol) — "what does Wavjor
--   think about this symbol right now." Upserted every evaluation, but
--   ONLY when the incoming version is strictly newer than what's stored
--   (see the partial unique index + application-level guard in
--   repository.ts) — a late-arriving stale evaluation can never overwrite
--   a newer one (Phase 38 out-of-order safety).
-- - decision_events: append-only, immutable MATERIAL decision-transition
--   history. No update/delete policy exists for any role below
--   service-role, and the application layer (repository.ts) only ever
--   INSERTs — a duplicate event_id is treated as an idempotent no-op, never
--   an overwrite (Phase 39).
--
-- The full domain object is stored verbatim in payload (jsonb) — never
-- reconstructed from the indexed columns, same discipline as every other
-- engine's persistence in this codebase.

-- Enums ----------------------------------------------------------------------
-- Each mirrors a union type in features/human-action-engine/types.ts /
-- features/decision-tracking/types.ts 1:1.

create type public.human_action as enum (
  'CONSIDER_BUYING',
  'WAIT',
  'HOLD',
  'CONSIDER_ADDING',
  'CONSIDER_REDUCING',
  'CONSIDER_SELLING',
  'STAY_AWAY',
  'NO_ACTION_NEEDED'
);

create type public.decision_event_severity as enum (
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL'
);

-- decision_snapshots -----------------------------------------------------

create table public.decision_snapshots (
  user_id uuid not null references public.profiles (id) on delete cascade,
  symbol text not null,
  -- Simple per-(user,symbol) monotonic counter (1, 2, 3, ...) bumped on
  -- EVERY evaluation, material or not — the out-of-order/idempotency guard
  -- (features/decision-tracking/types.ts DecisionSnapshot.version).
  version integer not null check (version > 0),
  action public.human_action not null,
  owned boolean not null,
  thesis_health_state text not null,

  -- Mirrors DecisionSnapshot.observedAt verbatim (the pipeline's own
  -- explicit evaluation clock), not a write-time default.
  observed_at timestamptz not null,

  -- The full, authoritative DecisionSnapshot, stored verbatim — never
  -- mutated, never reconstructed from the columns above (those exist only
  -- for indexed filtering/ordering).
  payload jsonb not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (user_id, symbol)
);

comment on table public.decision_snapshots is 'Current Human Action decision state per (user, symbol) — features/decision-tracking/types.ts DecisionSnapshot. Written only through features/decision-tracking/repository.ts. payload is the authoritative, unmutated record.';

create index decision_snapshots_user_owned_idx
  on public.decision_snapshots (user_id, owned);
create index decision_snapshots_user_action_idx
  on public.decision_snapshots (user_id, action);

alter table public.decision_snapshots enable row level security;

-- Read: owner only.
create policy "decision_snapshots_select_own"
  on public.decision_snapshots for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — a
-- DecisionSnapshot is always server-computed (never client-supplied input),
-- so every write must go through the service-role client, exactly
-- mirroring radar_situations' write model.

-- decision_events ---------------------------------------------------------

create table public.decision_events (
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Deterministic '<userId>:<symbol>:t:<version>' minted by transition.ts —
  -- the identity that makes a retried evaluation idempotent (Phase 39).
  event_id text not null,
  symbol text not null,
  occurred_at timestamptz not null,
  from_action public.human_action,
  to_action public.human_action not null,
  severity public.decision_event_severity not null,

  -- The full, authoritative DecisionTransition, stored verbatim. IMMUTABLE:
  -- no update path exists in the application layer, and no update/delete
  -- RLS policy exists for any client role. Only ever written for MATERIAL
  -- transitions (Phase 33/40 — no history spam from no-op re-evaluations).
  payload jsonb not null,

  created_at timestamptz not null default now(),

  primary key (user_id, event_id)
);

comment on table public.decision_events is 'Append-only, immutable material Human Action transition history (features/decision-tracking/types.ts DecisionTransition). Rows are only ever inserted — a duplicate event_id is an idempotent no-op, never an overwrite.';

create index decision_events_user_symbol_occurred_idx
  on public.decision_events (user_id, symbol, occurred_at);
create index decision_events_user_severity_occurred_idx
  on public.decision_events (user_id, severity, occurred_at);

alter table public.decision_events enable row level security;

-- Read: owner only.
create policy "decision_events_select_own"
  on public.decision_events for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — see
-- decision_snapshots above; history writes are additionally insert-only in
-- the application layer (append-only guarantee).
