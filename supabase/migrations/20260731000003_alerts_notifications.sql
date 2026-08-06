-- Alerts + Notifications completion.
--
-- `alert_rules` (Phase 3) only ever stored free-text display strings
-- (target_label/metric_label, e.g. "Price above $233.77") — there was no
-- structured field a trigger engine could actually evaluate. This adds
-- exactly that, nullable so existing AI/portfolio-risk rows (which have no
-- programmatic engine yet) are unaffected; the checker only ever queries
-- rows where these are non-null.
alter table public.alert_rules
  add column symbol text,
  add column alert_type text check (alert_type in ('price_above', 'price_below', 'percent_change')),
  add column target_value numeric,
  add column alert_name text,
  add column condition_met boolean not null default false;

comment on column public.alert_rules.condition_met is
  'Edge-trigger state: true once the condition has fired and stayed true, reset to false the moment it goes false again — this is what stops a sustained condition from spamming a notification on every check, while still re-firing the next time it crosses.';

-- notifications ----------------------------------------------------------------

create type public.notification_type as enum ('price_alert', 'system');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null default 'price_alert',
  title text not null,
  message text not null,
  symbol text,
  alert_rule_id uuid references public.alert_rules (id) on delete set null,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

comment on table public.notifications is 'In-app notifications only (no email/SMS/push delivery yet) — created by the alert trigger engine when a price alert condition first fires.';

create index notifications_user_id_created_at_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy "notifications_select_own"
  on public.notifications for select
  using (auth.uid() = user_id);

create policy "notifications_insert_own"
  on public.notifications for insert
  with check (auth.uid() = user_id);

create policy "notifications_update_own"
  on public.notifications for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "notifications_delete_own"
  on public.notifications for delete
  using (auth.uid() = user_id);
