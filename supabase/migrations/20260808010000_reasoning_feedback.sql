-- Phase 4D.2: Reasoning Engine user feedback.
--
-- Phase 4D.1 (20260808000000_reasoning_engine_persistence.sql) added durable
-- storage for the deterministic `ReasoningResult` itself. This migration adds
-- ONE more table for a user's own explicit, unscored reaction to an already-
-- persisted result — HELPFUL / NOT_HELPFUL / UNCLEAR only. Deliberately data
-- only: no scoring, no aggregation, no trigger that touches
-- `reasoning_results` or any other table. No Outcome Tracking/Learning
-- Engine/Radar Engine/Memory 3D table exists here — out of scope for 4D.2.

create type public.reasoning_feedback_type as enum (
  'HELPFUL',
  'NOT_HELPFUL',
  'UNCLEAR'
);

-- reasoning_feedback ---------------------------------------------------------
--
-- One current row per (user_id, reasoning_result_id) — a user changing their
-- mind updates the same row (see the unique constraint + repository.ts's
-- upsert) rather than accumulating a history of reactions. `note` exists for
-- schema parity with `memory_feedback.note` (Phase 3B) but is not written by
-- any Phase 4D.2 UI — a future surface can start populating it without a
-- further migration.

create table public.reasoning_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  reasoning_result_id text not null references public.reasoning_results (id) on delete cascade,
  feedback_type public.reasoning_feedback_type not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint reasoning_feedback_one_per_user_result unique (user_id, reasoning_result_id)
);

comment on table public.reasoning_feedback is 'One current row per (user_id, reasoning_result_id) — a user''s own explicit HELPFUL/NOT_HELPFUL/UNCLEAR reaction to a persisted ReasoningResult. Data only: never read by result-builder.ts/orchestrator.ts, never alters reasoning_results, never a numeric score.';

create index reasoning_feedback_user_id_idx on public.reasoning_feedback (user_id);
create index reasoning_feedback_reasoning_result_id_idx on public.reasoning_feedback (reasoning_result_id);

alter table public.reasoning_feedback enable row level security;

-- Read: owner only.
create policy "reasoning_feedback_select_own"
  on public.reasoning_feedback for select
  using (user_id = auth.uid());

-- Write (insert/update): owner only, AND the target reasoning_results row
-- must itself already belong to that same user — feedback can never be
-- attached to another user's ReasoningResult even if its opaque text id is
-- somehow guessed, since reasoning_results has no cross-user read policy of
-- its own either (Phase 4D.1's own "select own" policy).
create policy "reasoning_feedback_insert_own"
  on public.reasoning_feedback for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.reasoning_results
      where reasoning_results.id = reasoning_feedback.reasoning_result_id
        and reasoning_results.user_id = auth.uid()
    )
  );

create policy "reasoning_feedback_update_own"
  on public.reasoning_feedback for update
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.reasoning_results
      where reasoning_results.id = reasoning_feedback.reasoning_result_id
        and reasoning_results.user_id = auth.uid()
    )
  );

-- No delete policy — a user changing their reaction updates the existing
-- row (see the unique constraint above) rather than deleting it. No policy
-- on reasoning_results is added or changed by this migration: feedback can
-- never alter the authoritative ReasoningResult.
