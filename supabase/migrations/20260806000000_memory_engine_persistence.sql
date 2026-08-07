-- Phase 3B: Memory Engine persistence.
--
-- Phase 3A (features/memory-engine) shipped a fully deterministic core —
-- write-policy.ts, read-policy.ts, decay.ts, dedup.ts, conflict.ts,
-- ranking.ts, taxonomy.ts — plus a single in-memory `MemoryRepository`
-- implementation used only to prove the policies correct. This migration
-- lays the real schema behind that same repository contract. Nothing reads
-- or writes these tables yet: no Dashboard/Ask Wavjor/Brain/Research/AI
-- integration exists (that's Phase 3C+) — this is schema + RLS ahead of
-- that wiring, same pattern as the Phase 3 portfolios/holdings migration.
--
-- Five tables only, matching MemoryRecord/MemoryConflict from
-- features/memory-engine/types.ts:
--   memory_records      — one row per MemoryRecord
--   memory_links        — record-to-record relationships (Phase 3B only
--                          populates 'conflicts-with', mirroring
--                          MemoryConflict; supersedes is already a column
--                          on memory_records itself, findingId/researchId
--                          references stay as array columns below — no
--                          need to normalize those into this table too)
--   memory_access_log   — audit trail (action + scope only, never payload)
--   memory_feedback     — schema only, no writer/reader until Phase 3D
--   memory_tombstones   — irreversible hash + timestamp + reason only,
--                          written by an AFTER DELETE trigger on
--                          memory_records
--
-- memory_summaries and denormalized memory_preferences are deliberately
-- NOT created here — reserved for Phase 3D per the approved plan.

create extension if not exists pgcrypto;

-- Enums ----------------------------------------------------------------------
-- Every enum here is a 1:1 mirror of a union type in
-- features/memory-engine/types.ts. If that union ever changes, this
-- migration (or a follow-up one — enums aren't editable in place) must
-- change with it.

create type public.memory_type as enum (
  'PRIOR_FINDING',
  'PRIOR_RESEARCH',
  'RECURRENCE',
  'EXPLICIT_PREFERENCE',
  'INFERRED_PREFERENCE',
  'DISMISSAL',
  'EVENT_SUMMARY',
  'SOURCE_RELIABILITY',
  'NEXT_CONSIDERATION_HISTORY'
);

create type public.memory_scope_kind as enum (
  'user-private',
  'portfolio-specific',
  'asset-specific',
  'market-wide',
  'system-global'
);

create type public.memory_source as enum (
  'intelligence-engine',
  'intelligence-brain',
  'research-engine',
  'user-interaction',
  'system'
);

create type public.memory_confidence_basis as enum (
  'single-observation',
  'repeated-observation',
  'explicit-user-statement',
  'system-derived'
);

create type public.memory_status as enum (
  'ACTIVE',
  'STALE',
  'SUPERSEDED',
  'CONFLICTED',
  'ARCHIVED',
  'EXPIRED',
  'DELETED'
);

create type public.memory_conflict_kind as enum (
  'explicit-vs-inferred',
  'inferred-vs-inferred',
  'stale-vs-fresh-disagreement'
);

create type public.memory_conflict_resolution_rule as enum (
  'explicit-wins',
  'most-recent-wins',
  'manual-review-required'
);

create type public.memory_link_kind as enum (
  'conflicts-with'
);

create type public.memory_access_action as enum (
  'CREATE',
  'REINFORCE',
  'SUPERSEDE',
  'CONFLICT',
  'REJECT',
  'READ'
);

create type public.memory_feedback_signal as enum (
  'helpful',
  'not-helpful',
  'incorrect',
  'dismiss'
);

-- memory_records ---------------------------------------------------------------
--
-- scope_kind + user_id + portfolio_id + symbol together reconstruct exactly
-- one `MemoryScope` variant — memory_records_scope_shape below enforces the
-- same "no field to leak" discipline the TS type documents (asset-specific/
-- market-wide/system-global rows can never carry a user_id, not just be
-- filtered as if they don't).

create table public.memory_records (
  -- NOT a uuid: `MemoryRecord.id` (types.ts) is an opaque, caller-supplied
  -- string minted by orchestrator.ts's injected `generateId()` (production
  -- default is `mem-<counter>-<timestamp36>`; tests use their own
  -- sequential generator) — repository.ts must persist exactly what it's
  -- given, never substitute a DB-generated id, or a record's id would
  -- silently change between write and the next read.
  id text primary key,
  type public.memory_type not null,

  scope_kind public.memory_scope_kind not null,
  user_id uuid references public.profiles (id) on delete cascade,
  portfolio_id uuid references public.portfolios (id) on delete cascade,
  symbol text,

  source public.memory_source not null,
  status public.memory_status not null default 'ACTIVE',

  confidence_score smallint not null check (confidence_score between 0 and 100),
  confidence_basis public.memory_confidence_basis not null,
  observation_count integer not null default 1 check (observation_count >= 1),

  subject_key text not null,
  related_entities jsonb not null default '[]'::jsonb,
  related_finding_ids text[] not null default '{}',
  related_research_ids text[] not null default '{}',
  related_cache_fingerprint text,

  payload jsonb not null,

  explicit_expires_at timestamptz,

  created_at timestamptz not null default now(),
  last_observed_at timestamptz not null default now(),
  last_accessed_at timestamptz,

  decay_half_life_days integer,
  decay_floor_confidence smallint not null default 0,
  decay_stale_after_days integer,
  decay_expire_after_days integer,

  supersedes text references public.memory_records (id) on delete set null,

  written_by_engine public.memory_source not null,
  written_by_version text not null,

  constraint memory_records_scope_shape check (
    (scope_kind = 'user-private' and user_id is not null and portfolio_id is null and symbol is null)
    or (scope_kind = 'portfolio-specific' and user_id is not null and portfolio_id is not null and symbol is null)
    or (scope_kind = 'asset-specific' and symbol is not null and user_id is null and portfolio_id is null)
    or (scope_kind = 'market-wide' and user_id is null and portfolio_id is null and symbol is null)
    or (scope_kind = 'system-global' and user_id is null and portfolio_id is null and symbol is null)
  )
);

comment on table public.memory_records is 'One row per MemoryRecord (features/memory-engine/types.ts). Written only through features/memory-engine/repository.ts — no other caller exists yet (Phase 3B ships persistence, not integration).';
comment on column public.memory_records.payload is 'MemoryPayload discriminated union, stored verbatim as written by write-policy.ts. payload.type always matches the row''s own `type` column.';
comment on column public.memory_records.related_entities is 'SignalEntity[] (intelligence-engine/types.ts), stored verbatim.';

-- Indexes — matches the bounded/indexed retrieval patterns
-- read-policy.ts + repository.ts actually query by.
create index memory_records_scope_type_status_idx
  on public.memory_records (scope_kind, user_id, type, status);
create index memory_records_portfolio_type_status_idx
  on public.memory_records (portfolio_id, type, status);
create index memory_records_symbol_type_status_idx
  on public.memory_records (symbol, type, status);
create index memory_records_subject_key_idx
  on public.memory_records (subject_key);
create index memory_records_cache_fingerprint_idx
  on public.memory_records (related_cache_fingerprint);
create index memory_records_last_observed_at_idx
  on public.memory_records (last_observed_at);

alter table public.memory_records enable row level security;

-- user-private/portfolio-specific rows: owner only, checked two independent
-- ways (stored user_id AND live portfolio ownership) — same
-- "leakage requires two independent failures" discipline
-- read-policy.ts's own comment documents for the application-layer
-- re-check. asset-specific/market-wide/system-global rows: shared,
-- authenticated-read-only, no anon.
create policy "memory_records_select_own_or_shared"
  on public.memory_records for select
  using (
    (
      scope_kind = 'user-private'
      and user_id = auth.uid()
    )
    or (
      scope_kind = 'portfolio-specific'
      and user_id = auth.uid()
      and exists (
        select 1 from public.portfolios
        where portfolios.id = memory_records.portfolio_id and portfolios.user_id = auth.uid()
      )
    )
    or (
      scope_kind in ('asset-specific', 'market-wide', 'system-global')
      and auth.uid() is not null
    )
  );

-- No insert/update policy branch exists for asset-specific/market-wide/
-- system-global — a row in one of those scopes can only ever be written by
-- the service-role client (bypasses RLS entirely), matching "service-role
-- write only" for shared memory. features/memory-engine/repository.ts
-- enforces this same rule in application code before it ever reaches here;
-- this is the DB-level backstop if that check is ever bypassed.
create policy "memory_records_insert_own"
  on public.memory_records for insert
  with check (
    (
      scope_kind = 'user-private'
      and user_id = auth.uid()
    )
    or (
      scope_kind = 'portfolio-specific'
      and user_id = auth.uid()
      and exists (
        select 1 from public.portfolios
        where portfolios.id = memory_records.portfolio_id and portfolios.user_id = auth.uid()
      )
    )
  );

create policy "memory_records_update_own"
  on public.memory_records for update
  using (
    (
      scope_kind = 'user-private'
      and user_id = auth.uid()
    )
    or (
      scope_kind = 'portfolio-specific'
      and user_id = auth.uid()
      and exists (
        select 1 from public.portfolios
        where portfolios.id = memory_records.portfolio_id and portfolios.user_id = auth.uid()
      )
    )
  )
  with check (
    (
      scope_kind = 'user-private'
      and user_id = auth.uid()
    )
    or (
      scope_kind = 'portfolio-specific'
      and user_id = auth.uid()
      and exists (
        select 1 from public.portfolios
        where portfolios.id = memory_records.portfolio_id and portfolios.user_id = auth.uid()
      )
    )
  );

-- No delete policy: memory_records is never row-DELETEd by application
-- code (status moves to ARCHIVED/EXPIRED/DELETED logically instead, via
-- update). The only real DELETEs are the FK cascades below (account/
-- portfolio deletion), which run as the table owner and bypass RLS by
-- definition — that's what the tombstone trigger exists to capture.

-- memory_tombstones --------------------------------------------------------------
--
-- Created before memory_links/memory_access_log/memory_feedback so the
-- AFTER DELETE trigger on memory_records (defined further down, after all
-- five tables exist) can reference it.

create table public.memory_tombstones (
  id uuid primary key default gen_random_uuid(),
  record_hash text not null,
  deleted_at timestamptz not null default now(),
  reason text not null
);

comment on table public.memory_tombstones is 'Irreversible proof-of-deletion only — a one-way hash of the deleted record''s id+subject_key, plus timestamp and reason. Never the record''s scope, payload, or any recoverable content. No RLS policies for anon/authenticated: this table is fully closed to ordinary clients, written only by the security-definer tombstone trigger.';

alter table public.memory_tombstones enable row level security;
-- Deliberately zero policies: RLS-enabled + no policy = default deny for
-- every role except the table owner / service-role (both bypass RLS).

-- memory_links -------------------------------------------------------------------
--
-- Record-to-record relationships. Phase 3B populates exactly one
-- link_kind ('conflicts-with', mirroring MemoryConflict) — the enum stays
-- open for future kinds so this table doesn't need a redesign later.

create table public.memory_links (
  -- Also NOT a uuid, same reasoning as memory_records.id: a
  -- 'conflicts-with' row's id must be exactly `MemoryConflict.id`, the
  -- caller-supplied string `conflict.ts`'s `buildConflict()` minted via
  -- the same injected `generateId()` — never a DB-generated substitute.
  id text primary key,
  memory_record_id text not null references public.memory_records (id) on delete cascade,
  linked_record_id text not null references public.memory_records (id) on delete cascade,
  link_kind public.memory_link_kind not null,

  -- Populated only for link_kind = 'conflicts-with', mirroring
  -- MemoryConflict.kind/resolutionRule/description/resolvedAt.
  conflict_kind public.memory_conflict_kind,
  resolution_rule public.memory_conflict_resolution_rule,
  description text,
  resolved_at timestamptz,

  created_at timestamptz not null default now(),

  constraint memory_links_no_self_link check (memory_record_id <> linked_record_id),
  constraint memory_links_conflict_fields_check check (
    link_kind <> 'conflicts-with'
    or (conflict_kind is not null and resolution_rule is not null and description is not null)
  )
);

comment on table public.memory_links is 'Record-to-record relationships. memory_record_id/linked_record_id together store MemoryConflict.recordIds (both sides always preserved, matching conflict.ts''s own "never a record of which side was correct" discipline).';

create index memory_links_memory_record_id_idx on public.memory_links (memory_record_id);
create index memory_links_linked_record_id_idx on public.memory_links (linked_record_id);

alter table public.memory_links enable row level security;

-- "Inherit access through parent memory_records" — visibility/write rights
-- are computed by re-checking memory_record_id against the exact same
-- ownership/shared rules as memory_records' own policies above, never an
-- independent rule that could drift out of sync with them.
create policy "memory_links_select_via_parent"
  on public.memory_links for select
  using (
    exists (
      select 1 from public.memory_records
      where memory_records.id = memory_links.memory_record_id
        and (
          (memory_records.scope_kind = 'user-private' and memory_records.user_id = auth.uid())
          or (
            memory_records.scope_kind = 'portfolio-specific'
            and memory_records.user_id = auth.uid()
            and exists (
              select 1 from public.portfolios
              where portfolios.id = memory_records.portfolio_id and portfolios.user_id = auth.uid()
            )
          )
          or (
            memory_records.scope_kind in ('asset-specific', 'market-wide', 'system-global')
            and auth.uid() is not null
          )
        )
    )
  );

create policy "memory_links_insert_via_parent"
  on public.memory_links for insert
  with check (
    exists (
      select 1 from public.memory_records
      where memory_records.id = memory_links.memory_record_id
        and (
          (memory_records.scope_kind = 'user-private' and memory_records.user_id = auth.uid())
          or (
            memory_records.scope_kind = 'portfolio-specific'
            and memory_records.user_id = auth.uid()
            and exists (
              select 1 from public.portfolios
              where portfolios.id = memory_records.portfolio_id and portfolios.user_id = auth.uid()
            )
          )
        )
    )
  );

-- No update/delete policy: nothing in the Phase 3A/3B repository contract
-- (insertConflict) ever updates or deletes a link row. Shared-scope
-- (asset-specific/market-wide/system-global) conflict inserts fall through
-- to "no matching branch" here too, same service-role-only rule as
-- memory_records.

-- memory_access_log ---------------------------------------------------------------

create table public.memory_access_log (
  id uuid primary key default gen_random_uuid(),
  action public.memory_access_action not null,
  scope_kind public.memory_scope_kind not null,
  user_id uuid references public.profiles (id) on delete cascade,
  portfolio_id uuid references public.portfolios (id) on delete cascade,
  symbol text,
  subject_key text,
  memory_record_id text references public.memory_records (id) on delete set null,
  occurred_at timestamptz not null default now()
);

comment on table public.memory_access_log is 'Audit trail of memory operations — action + scope identifiers only, never the record payload. Not readable by ordinary users; only the service-role client (bypasses RLS) can query it.';

create index memory_access_log_occurred_at_idx on public.memory_access_log (occurred_at);

alter table public.memory_access_log enable row level security;

-- user_id is null for asset-specific/market-wide/system-global operations
-- (those scopes carry no userId at the type level — see MemoryScope in
-- types.ts) — allow both "logging my own scoped operation" and "logging a
-- shared-scope operation I read/wrote as an authenticated user". This table
-- never holds payload content, so a permissive insert policy carries no
-- real user-content exposure risk.
create policy "memory_access_log_insert_own_or_shared"
  on public.memory_access_log for insert
  with check (auth.uid() = user_id or user_id is null);

-- No select policy for anon/authenticated: default-deny. Nothing in Phase
-- 3B justifies an ordinary-user read of this table.

-- memory_feedback ------------------------------------------------------------------
--
-- Schema only — Phase 3D (preference-learning) is the first thing that
-- will read or write this table. No repository method touches it yet.

create table public.memory_feedback (
  id uuid primary key default gen_random_uuid(),
  memory_record_id text not null references public.memory_records (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  signal public.memory_feedback_signal not null,
  note text,
  created_at timestamptz not null default now()
);

comment on table public.memory_feedback is 'User feedback on a memory record — schema laid down for Phase 3D preference-learning; no writer or reader exists yet in Phase 3B.';

create index memory_feedback_memory_record_id_idx on public.memory_feedback (memory_record_id);
create index memory_feedback_user_id_idx on public.memory_feedback (user_id);

alter table public.memory_feedback enable row level security;

create policy "memory_feedback_select_own"
  on public.memory_feedback for select
  using (auth.uid() = user_id);

create policy "memory_feedback_insert_own"
  on public.memory_feedback for insert
  with check (auth.uid() = user_id);

create policy "memory_feedback_delete_own"
  on public.memory_feedback for delete
  using (auth.uid() = user_id);

-- Tombstone trigger ----------------------------------------------------------------
--
-- Fires on every memory_records delete. In Phase 3B the only deletes that
-- ever happen are the FK cascades above (profiles/portfolios on delete
-- cascade) — account deletion and portfolio deletion — since no RLS delete
-- policy exists for memory_records itself. security definer so it runs
-- regardless of which role triggered the cascade.
create or replace function public.tombstone_memory_record()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.memory_tombstones (record_hash, reason)
  values (
    encode(digest(old.id::text || '|' || old.subject_key, 'sha256'), 'hex'),
    case old.scope_kind
      when 'user-private' then 'account-deleted'
      when 'portfolio-specific' then 'portfolio-or-account-deleted'
      else 'cascade-delete'
    end
  );
  return old;
end;
$$;

create trigger memory_records_tombstone_on_delete
  after delete on public.memory_records
  for each row execute function public.tombstone_memory_record();
