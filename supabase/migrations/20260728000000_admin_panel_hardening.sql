-- Phase 7: admin panel — schema hardening + FMP usage counter.

-- profiles.plan was unconstrained free text (default 'free') since Phase 1.
-- Now that the admin panel can actually write to it, constrain it to the
-- three tiers the product supports.
alter table public.profiles
  add constraint profiles_plan_check check (plan in ('free', 'pro', 'enterprise'));

-- Security fix (pre-existing, found while building this panel) ------------
--
-- "profiles_update_own" (Phase 1) allows any authenticated user to update
-- their OWN row with no column restriction: `using (auth.uid() = id) with
-- check (auth.uid() = id)`. Nothing stopped a user from calling
-- `supabase.from('profiles').update({ admin_role: 'super_admin' }).eq('id',
-- myId)` directly via the anon key + their own session — bypassing the
-- Next.js app entirely, since RLS (not the app) is Supabase's actual
-- enforcement boundary. This trigger closes that hole: a self-update can
-- never change admin_role/status/plan/stripe_customer_id unless the caller
-- is already super_admin. Real admin-panel writes (features/admin/actions.ts)
-- go through the service-role client instead, which has no JWT/auth.uid()
-- at all, so this trigger doesn't apply to them — those writes are gated in
-- application code by requirePanelAdmin() before they ever reach the DB.
create or replace function public.enforce_profile_self_update_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() = old.id and not public.is_super_admin() then
    if new.admin_role is distinct from old.admin_role
      or new.status is distinct from old.status
      or new.plan is distinct from old.plan
      or new.stripe_customer_id is distinct from old.stripe_customer_id
    then
      raise exception 'Not authorized to change protected profile fields';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_self_update
  before update on public.profiles
  for each row execute function public.enforce_profile_self_update_guard();

-- FMP usage counter ---------------------------------------------------------
--
-- Global (not per-user) daily count of real FMP calls, for the admin panel's
-- System Health module. Reuses system_settings (Phase 1) instead of a new
-- table — one row, key 'fmp_daily_usage', value {"date": "...", "count": N}.
-- security definer + granted to public because market-data.ts (a shared,
-- unauthenticated-capable service — dev-preview and anonymous quote fetches
-- also hit it) calls this fire-and-forget on every real FMP request; it only
-- ever increments a counter, never exposes data, so public execute is safe.
create or replace function public.increment_fmp_usage()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.system_settings (key, value, updated_at)
  values ('fmp_daily_usage', jsonb_build_object('date', current_date, 'count', 1), now())
  on conflict (key) do update
  set
    value = case
      when (system_settings.value ->> 'date')::date = current_date
        then jsonb_set(
          system_settings.value,
          '{count}',
          to_jsonb(((system_settings.value ->> 'count')::int + 1))
        )
      else jsonb_build_object('date', current_date, 'count', 1)
    end,
    updated_at = now();
end;
$$;

grant execute on function public.increment_fmp_usage() to public;
