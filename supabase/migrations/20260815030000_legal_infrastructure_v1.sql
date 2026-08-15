-- Legal/Compliance Technical Completion (Pre-Phase-31 completion pass).
--
-- Engineering infrastructure only — no real legal text ships in this
-- migration or anywhere else in this codebase. `legal_documents` tracks
-- WHICH version of each document type is currently "current"; the actual
-- body text always lives in the app's own /privacy /terms pages (still the
-- honest "pending counsel" placeholder from Phase 19), never in this table
-- — storing legal prose in a DB row a non-lawyer could edit via SQL would
-- be a worse pattern than the static page it already is. `legal_acceptances`
-- is the durable, append-only audit trail of what a user acknowledged and
-- when, keyed to a document_type + version pair so a later version bump
-- can be detected (`needsReconsent()`) without guessing at a re-consent UX.
--
-- `document_type` deliberately includes 'cookies' alongside 'privacy'/
-- 'terms' — the SAME acceptance-versioning mechanism covers a future
-- cookie-consent banner once cookie categories are legally classified
-- (see LEGAL_HANDOFF.md), rather than a second, parallel schema.

create type public.legal_document_type as enum ('privacy', 'terms', 'cookies');

create table public.legal_documents (
  document_type public.legal_document_type primary key,
  version text not null,
  effective_date date not null,
  updated_at timestamptz not null default now()
);

comment on table public.legal_documents is 'One row per document type — the CURRENT version pointer only. Body text lives in the app pages themselves, never here.';

alter table public.legal_documents enable row level security;

create policy "legal_documents_select_authenticated"
  on public.legal_documents for select
  to authenticated
  using (true);

-- Public/anon can read too — /privacy and /terms render for logged-out
-- visitors (marketing route group), and showing an accurate "Version X,
-- effective Y" line there is exactly the kind of real-not-fabricated
-- detail this codebase's own discipline expects.
create policy "legal_documents_select_anon"
  on public.legal_documents for select
  to anon
  using (true);

create policy "legal_documents_write_super_admin"
  on public.legal_documents for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- legal_acceptances ------------------------------------------------------------

create table public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  document_type public.legal_document_type not null,
  version text not null,
  accepted_at timestamptz not null default now()
);

comment on table public.legal_acceptances is 'Append-only audit trail — one row per (user, document_type, version) acceptance event. Never updated/deleted by application code; a version bump produces a NEW row, it never rewrites history.';

create index legal_acceptances_user_id_idx on public.legal_acceptances (user_id);
-- Fast "did this user already accept the CURRENT version" lookup.
create index legal_acceptances_user_document_idx on public.legal_acceptances (user_id, document_type, version);

alter table public.legal_acceptances enable row level security;

create policy "legal_acceptances_select_own_or_staff"
  on public.legal_acceptances for select
  using (auth.uid() = user_id or public.is_staff());

create policy "legal_acceptances_insert_own"
  on public.legal_acceptances for insert
  with check (auth.uid() = user_id);

-- No update/delete policy at all, for any role including the user
-- themselves — an acceptance record is a fact about what happened; nothing
-- should ever be able to alter or remove it after the fact.
