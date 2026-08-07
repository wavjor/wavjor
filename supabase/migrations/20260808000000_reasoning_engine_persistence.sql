-- Phase 4D.1: Reasoning Engine persistence.
--
-- Phase 4A-4C shipped a fully deterministic Reasoning pipeline
-- (features/reasoning-engine/{orchestrator,result-builder,cache}.ts) whose
-- only output storage is an in-memory `Map` (cache.ts) — gone on process
-- restart. This migration adds durable storage for the exact same
-- `ReasoningResult` (features/reasoning-engine/types.ts), so a completed
-- result survives a restart/redeploy and can be retrieved as history later.
--
-- One table only, matching the Phase 3B/4D.1 instruction to not
-- over-normalize: reasoning_results. The full `ReasoningResult` is stored
-- verbatim as jsonb (payload) — never reconstructed field-by-field from
-- normalized columns — with a handful of columns duplicated out of the
-- payload purely for indexed/filterable lookup (finding_id, mode, status,
-- confidence_tier, expires_at, ...). No feedback/observability/outcome-
-- tracking/learning/radar/memory-3d table exists here — out of scope for
-- 4D.1 by design.

-- Enums ------------------------------------------------------------------
-- Each mirrors a union type in features/reasoning-engine/types.ts 1:1.

create type public.reasoning_mode as enum (
  'NO_REASONING_NEEDED',
  'LIGHT',
  'STANDARD',
  'DEEP',
  'INSUFFICIENT_CONTEXT'
);

create type public.reasoning_result_status as enum (
  'COMPLETED',
  'PARTIAL',
  'INSUFFICIENT_EVIDENCE',
  'CONFLICTING_EVIDENCE',
  'NO_REASONING_NEEDED',
  'FAILED',
  'EXPIRED',
  'CANCELLED'
);

create type public.reasoning_confidence_tier as enum (
  'HIGH',
  'MODERATE',
  'LOW',
  'INSUFFICIENT'
);

-- reasoning_results --------------------------------------------------------

create table public.reasoning_results (
  -- NOT a uuid: ReasoningResult.reasoningId (types.ts) is an opaque,
  -- caller-supplied string minted by result-builder.ts's injected
  -- generateId() (production default `reasoning-<counter>-<timestamp36>`) —
  -- this table must persist exactly what it's given, never substitute a
  -- DB-generated id, matching memory_records.id's own documented reasoning.
  id text primary key,

  user_id uuid not null references public.profiles (id) on delete cascade,
  finding_id text not null,
  request_id text not null,

  -- ReasoningResult.cacheFingerprint (result-builder.ts's own fingerprint,
  -- distinct from cache.ts's service-level fingerprint used as the
  -- in-memory Map key) — kept as an indexed column for lookup/traceability,
  -- never reparsed out of payload for that purpose.
  cache_fingerprint text not null,

  mode public.reasoning_mode not null,
  status public.reasoning_result_status not null,
  confidence_tier public.reasoning_confidence_tier not null,
  confidence_score smallint check (confidence_score is null or confidence_score between 0 and 100),
  deterministic_version text not null,

  -- The full, authoritative ReasoningResult, stored verbatim exactly as
  -- result-builder.ts produced it — never mutated, never partially
  -- reconstructed from the columns above (those exist only for indexed
  -- filtering/ordering).
  payload jsonb not null,

  -- Mirrors ReasoningResult.generatedAt/.expiresAt verbatim, not a
  -- write-time default — repository.ts sets both explicitly from the
  -- result it was handed.
  created_at timestamptz not null,
  expires_at timestamptz not null
);

comment on table public.reasoning_results is 'One row per persisted ReasoningResult (features/reasoning-engine/types.ts), written only through features/reasoning-engine/repository.ts. payload is the authoritative, unmutated result; the other columns exist only for indexed lookup.';
comment on column public.reasoning_results.payload is 'ReasoningResult, stored verbatim as produced by result-builder.ts. Never mutated for storage.';

-- Matches the one bounded read pattern repository.ts actually issues:
-- "latest non-expired result for this user+finding".
create index reasoning_results_user_finding_created_idx
  on public.reasoning_results (user_id, finding_id, created_at desc);
create index reasoning_results_expires_at_idx
  on public.reasoning_results (expires_at);
create index reasoning_results_cache_fingerprint_idx
  on public.reasoning_results (cache_fingerprint);

alter table public.reasoning_results enable row level security;

-- Read: owner only. No cross-user leakage — the only filter is the row's
-- own user_id against the authenticated caller's own auth.uid().
create policy "reasoning_results_select_own"
  on public.reasoning_results for select
  using (user_id = auth.uid());

-- Deliberately no insert/update/delete policy for anon/authenticated — a
-- ReasoningResult is always server-computed (never client-supplied input),
-- so every write must go through the service-role client
-- (features/reasoning-engine/repository.ts), which bypasses RLS entirely.
-- RLS-enabled + no policy for a given command = default deny for every
-- role except the table owner / service-role: an authenticated client can
-- never insert a forged row, even one carrying its own real user_id.
