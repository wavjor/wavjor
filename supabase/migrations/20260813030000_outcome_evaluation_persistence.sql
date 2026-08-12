-- Market Intelligence V2 Phase 10 — Outcome Evaluation + Calibration.
-- `outcome_evaluations` is global/shared truth (a measured market outcome
-- is a fact, not a per-user opinion) — one row per radar_situation_id,
-- upserted with the CURRENT reading (PENDING -> RESOLVED evolves in
-- place). `payload` is the authoritative verbatim OutcomeEvaluation record
-- (src/features/outcome-evaluation/types.ts); other columns exist only for
-- indexed lookup/calibration aggregation.
--
-- Local migration only — deliberately NOT applied to the shared Supabase
-- project by this phase.

create table public.outcome_evaluations (
  radar_situation_id text primary key,
  symbol text not null,
  status text not null,
  direction_outcome text not null,
  payload jsonb not null,
  evaluated_at timestamptz not null
);

comment on table public.outcome_evaluations is 'Market Intelligence V2 Phase 10 — one row per situation''s current outcome measurement. Global/shared truth; no user_id column by design.';
comment on column public.outcome_evaluations.payload is 'Authoritative verbatim OutcomeEvaluation (src/features/outcome-evaluation/types.ts).';

create index outcome_evaluations_status_idx on public.outcome_evaluations (status);

alter table public.outcome_evaluations enable row level security;

-- Same trust boundary as global_candidates (Phase 7): shared market-wide
-- truth, readable by any authenticated user; writes are service-role only.
create policy "outcome_evaluations_select_authenticated"
  on public.outcome_evaluations for select
  to authenticated
  using (true);
