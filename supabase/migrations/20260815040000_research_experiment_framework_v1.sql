-- Research Experiment Framework V1 (Pre-Phase-31 completion pass).
--
-- Generic, safe infrastructure for running FUTURE controlled experiments —
-- deliberately built with no real experiment defined yet. Nothing in this
-- schema (or the application code reading/writing it) is wired into any
-- live decision-guidance code path: assignment is a standalone, offline/
-- research-only utility, observation recording is a passive read of
-- already-computed decisions, and a CANDIDATE variant can only ever reach
-- production users through the pre-existing feature-flag mechanism
-- (Phase 18), gated explicitly per experiment, never by default.
--
-- Staff-only end to end (research tooling, not a user-facing surface) —
-- SELECT gated by is_staff(), every write gated by is_super_admin(), same
-- discipline as feature_flags.

create type public.experiment_status as enum ('DRAFT', 'READY', 'RUNNING', 'PAUSED', 'COMPLETE', 'CANCELLED');
create type public.experiment_variant_kind as enum ('CONTROL', 'CANDIDATE');

create table public.experiments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  hypothesis text not null,
  status public.experiment_status not null default 'DRAFT',
  owner_note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);

comment on table public.experiments is 'One row per experiment. Status is the only field this migration expects to change often; name/hypothesis are editable only while DRAFT (enforced in application code, not here).';

alter table public.experiments enable row level security;

create policy "experiments_select_staff"
  on public.experiments for select
  using (public.is_staff());

create policy "experiments_write_super_admin"
  on public.experiments for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- experiment_variants ----------------------------------------------------------
--
-- Exactly one CONTROL + one-or-more CANDIDATE rows per experiment.
-- `config_snapshot`/`config_hash` are treated as IMMUTABLE once created —
-- application code only ever inserts a variant while the parent
-- experiment is still DRAFT, never updates one after (Phase 24's own
-- "immutable experiment history" guardrail); this migration does not add
-- a DB-level trigger enforcing that (internal, service-role-only tooling
-- with a small number of privileged writers — see the feature's own
-- immutability test instead).

create table public.experiment_variants (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.experiments (id) on delete cascade,
  kind public.experiment_variant_kind not null,
  label text not null,
  description text,
  config_snapshot jsonb not null default '{}'::jsonb,
  config_hash text not null,
  created_at timestamptz not null default now()
);

comment on table public.experiment_variants is 'Immutable once created (enforced in application code) — a config change means a NEW variant, never an edit to an existing one.';

create index experiment_variants_experiment_id_idx on public.experiment_variants (experiment_id);
-- At most one CONTROL per experiment.
create unique index experiment_variants_one_control_idx
  on public.experiment_variants (experiment_id)
  where kind = 'CONTROL';

alter table public.experiment_variants enable row level security;

create policy "experiment_variants_select_staff"
  on public.experiment_variants for select
  using (public.is_staff());

create policy "experiment_variants_write_super_admin"
  on public.experiment_variants for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- experiment_assignments ---------------------------------------------------------
--
-- `subject_key` is deliberately opaque text (a user id, a symbol, or any
-- future subject unit) rather than a typed FK — this framework doesn't
-- know in advance what an experiment will be assigning. Deterministic:
-- application code computes the assignment via a stable hash of
-- (experiment_id, subject_key) and INSERTs it once; the unique index below
-- is what makes "never reassign silently" a real DB-enforced guarantee,
-- not just an application-code promise.

create table public.experiment_assignments (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.experiments (id) on delete cascade,
  variant_id uuid not null references public.experiment_variants (id) on delete cascade,
  subject_key text not null,
  assigned_at timestamptz not null default now()
);

comment on table public.experiment_assignments is 'One row per (experiment, subject) — the unique index is the real reassignment guard, not application discipline alone.';

create unique index experiment_assignments_subject_idx
  on public.experiment_assignments (experiment_id, subject_key);
create index experiment_assignments_variant_id_idx on public.experiment_assignments (variant_id);

alter table public.experiment_assignments enable row level security;

create policy "experiment_assignments_select_staff"
  on public.experiment_assignments for select
  using (public.is_staff());

create policy "experiment_assignments_write_super_admin"
  on public.experiment_assignments for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- experiment_observations ---------------------------------------------------------
--
-- `decision_ref`/`outcome_ref` are denormalized jsonb references (not a
-- typed FK) to a DecisionSnapshot/OutcomeEvaluation — same "extra columns
-- are for lookup only, the real object lives verbatim in a jsonb payload"
-- discipline as every other engine's persistence in this codebase.
-- `decision_snapshots` has no surrogate id to reference (its identity is
-- the composite user_id+symbol+version), so a denormalized reference is
-- the correct shape here, not a workaround.

create table public.experiment_observations (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.experiments (id) on delete cascade,
  variant_id uuid not null references public.experiment_variants (id) on delete cascade,
  subject_key text not null,
  decision_ref jsonb not null,
  outcome_ref jsonb,
  observed_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table public.experiment_observations is 'Append-only. One row per observed decision under an experiment variant; outcome_ref is filled in later once/if a matching resolved outcome exists.';

create index experiment_observations_experiment_id_idx on public.experiment_observations (experiment_id);
create index experiment_observations_variant_id_idx on public.experiment_observations (variant_id);

alter table public.experiment_observations enable row level security;

create policy "experiment_observations_select_staff"
  on public.experiment_observations for select
  using (public.is_staff());

create policy "experiment_observations_write_super_admin"
  on public.experiment_observations for all
  using (public.is_super_admin())
  with check (public.is_super_admin());
