-- Settings/Account/User Data — Account Deletion V1 (Pre-Phase-31 completion pass).
--
-- Policy (given explicitly, not invented by this migration): a user can
-- request deletion; the account enters a 30-day grace period
-- (`pending_deletion`); the user can cancel any time before a controlled
-- cleanup job actually runs; after the grace period, an admin-triggered
-- cleanup job (application code, NOT a new pg_cron job — see
-- features/account-deletion/service.ts's own doc comment for why this
-- stays a reviewable manual trigger rather than new unattended automation)
-- calls `auth.admin.deleteUser()`, which this schema's own existing
-- `on delete cascade` chain (every user-owned table already references
-- `profiles(id) on delete cascade`, which itself references
-- `auth.users(id) on delete cascade`) then correctly and atomically removes
-- ALL of that user's owned data in one DB-enforced operation — this
-- migration does not hand-roll a second, parallel deletion path that could
-- drift out of sync with that cascade as new tables are added.
--
-- What this migration does NOT decide (left for you / counsel, never
-- guessed): whether any category of data must be legally RETAINED past
-- deletion (e.g. financial-transaction-adjacent records for a compliance
-- window) — see LEGAL_HANDOFF.md. V1's default is "delete everything the
-- cascade reaches"; if a real retention requirement exists, the cleanup
-- job will need an explicit exemption added before it's used for real.

create type public.account_deletion_status as enum ('active', 'pending_deletion', 'deleted');

alter table public.profiles
  add column deletion_status public.account_deletion_status not null default 'active',
  add column deletion_requested_at timestamptz,
  add column deletion_effective_at timestamptz,
  add column deletion_cancelled_at timestamptz;

comment on column public.profiles.deletion_status is 'active = normal; pending_deletion = grace period running, user can still cancel; deleted = terminal, set by the cleanup job just before it removes the underlying auth user (at which point this row itself cascades away — deleted is observed only in account_deletion_audit afterward).';

-- Only ever queried for `pending_deletion` rows past their effective date —
-- a partial index keeps the cleanup job's own query cheap without indexing
-- every `active` row for no reason.
create index profiles_pending_deletion_due_idx
  on public.profiles (deletion_effective_at)
  where deletion_status = 'pending_deletion';

-- account_deletion_audit -----------------------------------------------------
--
-- Deliberately NOT foreign-keyed to profiles(id) — it must survive the
-- cascade that removes the profile row itself, so admin visibility into
-- "who was deleted and when" doesn't disappear along with the user. Holds
-- an email captured at request time for support/audit purposes; whether
-- THIS record itself needs its own retention/purge policy once a user is
-- long gone is exactly the kind of question flagged in LEGAL_HANDOFF.md
-- rather than guessed here.
create table public.account_deletion_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text not null,
  requested_at timestamptz not null,
  effective_at timestamptz not null,
  cancelled_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.account_deletion_audit is 'Durable audit trail for account-deletion requests/cancellations/completions. Not FK-linked to profiles so it survives the cascade delete it records.';

create index account_deletion_audit_user_id_idx on public.account_deletion_audit (user_id);

alter table public.account_deletion_audit enable row level security;

-- No insert/update policy for any client role: every write goes through
-- the service-role client from features/account-deletion/service.ts,
-- gated by requirePanelAdmin() for the admin-visible reads and by
-- resolveSession()'s own-user check for the request/cancel actions (which
-- write to profiles directly, not this table).
create policy "account_deletion_audit_select_staff"
  on public.account_deletion_audit for select
  using (public.is_staff());
