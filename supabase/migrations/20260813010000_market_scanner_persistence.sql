-- Market Intelligence V2 Phase 7 — Global Market Universe + Shared
-- Scanner. `global_candidates` is genuinely GLOBAL/shared state: ONE row
-- per candidate symbol, computed once per scan and read by every user's
-- personalization pass — never partitioned by user_id (that would defeat
-- the whole point of O(global distinct symbols), not O(users x symbols)).
--
-- `payload` is the authoritative verbatim GlobalCandidateState record
-- (src/features/market-scanner/types.ts) — the extra columns exist only
-- for indexed lookup/filtering, same "payload is truth, columns are index"
-- discipline as radar_situations/radar_history
-- (20260810000000_radar_engine_persistence.sql).
--
-- Local migration only — deliberately NOT applied to the shared Supabase
-- project by this phase (see repository.ts's own doc comment: every
-- repository method fails at query time until it is, and service.ts
-- degrades to non-persisted on that failure, never a thrown error).

create table public.global_candidates (
  candidate_id text primary key,
  symbol text not null,
  asset_class text not null,
  coverage text not null,
  qualifies boolean not null default false,
  payload jsonb not null,
  first_detected_at timestamptz not null,
  updated_at timestamptz not null default now()
);

comment on table public.global_candidates is 'Market Intelligence V2 Phase 7 — one row per globally-discovered candidate symbol. Global/shared truth, not user-owned; no user_id column by design.';
comment on column public.global_candidates.payload is 'Authoritative verbatim GlobalCandidateState (src/features/market-scanner/types.ts) — other columns exist only for indexed lookup.';

create index global_candidates_asset_class_idx on public.global_candidates (asset_class);
create index global_candidates_qualifies_idx on public.global_candidates (qualifies) where qualifies;

alter table public.global_candidates enable row level security;

-- Any authenticated user may READ global candidates — this is shared
-- market-wide truth, not a per-user secret (the same trust boundary as
-- market quotes/news, which carry no RLS at all today). Writes are
-- service-role only: the scanner is a background/server process, never a
-- direct client write, and there is no per-user owner to check a write
-- policy against.
create policy "global_candidates_select_authenticated"
  on public.global_candidates for select
  to authenticated
  using (true);
