-- Phase 1: profiles + RBAC foundation.
-- RBAC columns/tables ship now even though the admin panel UI (Phase 7)
-- doesn't exist yet, so nothing downstream is retrofitted later.

-- Enums --------------------------------------------------------------------

create type public.admin_role as enum ('support', 'billing_admin', 'admin', 'super_admin');
create type public.profile_status as enum ('active', 'suspended');

-- Shared helpers -------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- profiles -------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  plan text not null default 'free',
  stripe_customer_id text,
  admin_role public.admin_role,
  status public.profile_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'One row per auth.users, extended with plan, RBAC role, and status.';
comment on column public.profiles.admin_role is 'NULL = regular user. Non-null = staff role — see the capability matrix in the architecture doc.';

create index profiles_admin_role_idx on public.profiles (admin_role) where admin_role is not null;

-- security definer + bypasses RLS on the inner select, so checking "is this
-- caller staff" from inside a profiles RLS policy doesn't recurse into itself.
-- Defined after public.profiles (not alongside the other shared helpers
-- above) since `language sql` functions are resolved against existing
-- catalog objects at CREATE time, not lazily like plpgsql.
create or replace function public.is_staff()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and admin_role is not null
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and admin_role = 'super_admin'
  );
$$;

alter table public.profiles enable row level security;

-- No insert policy: rows are created only by handle_new_user() below, which
-- runs security definer and bypasses RLS. Clients can never insert directly.

create policy "profiles_select_own_or_staff"
  on public.profiles for select
  using (auth.uid() = id or public.is_staff());

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-create a profile row when a new auth user signs up --------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- feature_flags ----------------------------------------------------------------

create table public.feature_flags (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  description text,
  is_enabled boolean not null default false,
  rollout_percentage smallint not null default 0 check (rollout_percentage between 0 and 100),
  target_plans text[] not null default '{}',
  target_user_ids uuid[] not null default '{}',
  created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.feature_flags is 'Evaluated client- and server-side to gate features; authored via the admin panel (Phase 7).';

alter table public.feature_flags enable row level security;

create policy "feature_flags_select_authenticated"
  on public.feature_flags for select
  to authenticated
  using (true);

create policy "feature_flags_write_super_admin"
  on public.feature_flags for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

create trigger set_feature_flags_updated_at
  before update on public.feature_flags
  for each row execute function public.set_updated_at();

-- system_settings --------------------------------------------------------------

create table public.system_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

comment on table public.system_settings is 'Key-value operational settings (maintenance mode, default limits); managed by super_admin (Phase 7).';

alter table public.system_settings enable row level security;

create policy "system_settings_select_staff"
  on public.system_settings for select
  using (public.is_staff());

create policy "system_settings_write_super_admin"
  on public.system_settings for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

create trigger set_system_settings_updated_at
  before update on public.system_settings
  for each row execute function public.set_updated_at();
