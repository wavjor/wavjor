-- Background Orchestration V1: durable job/run/snapshot state.
--
-- STATUS: created locally and deliberately NOT applied to the shared/
-- linked Supabase project. The Signal (20260809000000), Radar
-- (20260810000000), and this orchestration migration are to be reviewed
-- TOGETHER before any remote apply. Until then
-- features/background-orchestration/service.ts degrades to non-persisted
-- behavior on query failure.
--
-- Three tables:
-- - orchestration_jobs: mutable coordination rows. UNLIKE the engines'
--   payload-authoritative pattern, a job's mutable fields (status, lease,
--   attempts, due_at) live in COLUMNS so claim/lease transitions can be
--   single atomic conditional UPDATEs (the serverless concurrency
--   foundation); the immutable definition (symbols, reason codes, shared
--   change reference) lives in `definition` jsonb. job_id is the
--   deterministic idempotency key — the primary key IS the dedup guarantee.
-- - orchestration_runs: append-only, immutable run history (payload
--   authoritative, engine pattern).
-- - cheap_watch_snapshots: one row per watch scope — the previous baseline
--   the cheap-watch change detection compares against.
--
-- Also adds the two symbol-first indexes the fanout affinity lookup
-- ("which users own/watch AAPL?") needs: watchlist_items and
-- portfolio_holdings currently only index by user/portfolio, so a
-- symbol→users query would be a sequential scan at scale. Additive only.

-- Enums ----------------------------------------------------------------------
-- Each mirrors a union type in features/background-orchestration/types.ts 1:1.

create type public.orchestration_job_type as enum (
  'SHARED_CHEAP_WATCH',
  'USER_EVALUATION'
);

create type public.orchestration_job_status as enum (
  'PENDING',
  'RUNNING',
  'SUCCEEDED',
  'FAILED',
  'SKIPPED',
  'DEFERRED'
);

create type public.orchestration_run_status as enum (
  'SUCCEEDED',
  'FAILED',
  'SKIPPED'
);

-- orchestration_jobs ----------------------------------------------------------

create table public.orchestration_jobs (
  -- The deterministic idempotency key (features/background-orchestration/
  -- idempotency.ts) — same logical work in the same evaluation bucket
  -- always produces the same id, so duplicate enqueues collide here.
  job_id text primary key,
  job_type public.orchestration_job_type not null,
  scope_kind text not null check (scope_kind in ('shared', 'user')),
  -- Null for shared-scope jobs: market truth carries no userId.
  user_id uuid references public.profiles (id) on delete cascade,
  status public.orchestration_job_status not null,
  priority smallint not null check (priority between 0 and 100),
  due_at timestamptz not null,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  lease_owner text,
  lease_expires_at timestamptz,
  -- Immutable job definition (symbols, reasonCodes, sharedChangeKey,
  -- idempotencyKey) — never used for claim/lease state.
  definition jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint orchestration_jobs_user_scope check (
    (scope_kind = 'user' and user_id is not null) or (scope_kind = 'shared' and user_id is null)
  )
);

comment on table public.orchestration_jobs is 'Background orchestration work queue (features/background-orchestration). job_id is the deterministic idempotency key; mutable coordination state lives in columns so claims are single atomic conditional UPDATEs; written only via the service-role client.';

create index orchestration_jobs_status_due_idx
  on public.orchestration_jobs (status, due_at);
create index orchestration_jobs_user_idx
  on public.orchestration_jobs (user_id);

alter table public.orchestration_jobs enable row level security;
-- Deliberately NO policies at all: orchestration state is internal engine
-- coordination, never client-facing — every read and write goes through
-- the service-role client (RLS-enabled + zero policies = default deny for
-- anon/authenticated).

-- orchestration_runs ----------------------------------------------------------

create table public.orchestration_runs (
  -- Deterministic '<job_id>:r:<attempt>'.
  run_id text primary key,
  job_id text not null,
  status public.orchestration_run_status not null,
  started_at timestamptz not null,
  completed_at timestamptz not null,
  -- The full, authoritative OrchestrationRun, stored verbatim. IMMUTABLE:
  -- the application layer only ever INSERTs — a duplicate run_id fails the
  -- primary key instead of overwriting.
  payload jsonb not null,
  created_at timestamptz not null default now()
);

comment on table public.orchestration_runs is 'Append-only, immutable orchestration run history (features/background-orchestration/types.ts OrchestrationRun). Rows are only ever inserted.';

create index orchestration_runs_job_started_idx
  on public.orchestration_runs (job_id, started_at);

alter table public.orchestration_runs enable row level security;
-- Same default-deny posture as orchestration_jobs.

-- cheap_watch_snapshots -------------------------------------------------------

create table public.cheap_watch_snapshots (
  -- Deterministic 'watch:<scope>:<symbols-hash>' (idempotency.ts).
  scope_key text primary key,
  captured_at timestamptz not null,
  -- The full CheapWatchSnapshot, stored verbatim.
  payload jsonb not null,
  updated_at timestamptz not null
);

comment on table public.cheap_watch_snapshots is 'Previous cheap-watch baseline per watch scope — what change detection compares the current cheap observation against. Upserted by the orchestration repository only.';

alter table public.cheap_watch_snapshots enable row level security;
-- Same default-deny posture as orchestration_jobs.

-- Affinity indexes ------------------------------------------------------------
-- Additive only: symbol-first lookups for shared-change fanout
-- ("which users own/watch this symbol?"). Existing indexes on these tables
-- are all user/portfolio-first and cannot serve this access path.

create index if not exists watchlist_items_symbol_idx
  on public.watchlist_items (symbol);
create index if not exists portfolio_holdings_symbol_idx
  on public.portfolio_holdings (symbol);
