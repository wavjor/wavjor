-- Watchlist + Smart Alert rules — same get-or-create-on-write pattern as
-- the portfolios/portfolio_holdings migration, but neither table needs a
-- lazy "get or create a parent row" helper: unlike portfolios (one row per
-- user, holdings hang off it), watchlist items and alert rules are each
-- inserted directly under the user, no parent row to create first.

create type public.alert_rule_category as enum ('price', 'portfolio-risk');
create type public.notification_method as enum ('push', 'email', 'sms');

-- watchlist_items -----------------------------------------------------------

create table public.watchlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  symbol text not null,
  created_at timestamptz not null default now()
);

comment on table public.watchlist_items is 'Bare symbol list per user — display data (name/price/etc.) is resolved client-side from the symbol, not stored here.';

create unique index watchlist_items_user_symbol_idx on public.watchlist_items (user_id, symbol);
create index watchlist_items_user_id_idx on public.watchlist_items (user_id);

alter table public.watchlist_items enable row level security;

create policy "watchlist_items_select_own"
  on public.watchlist_items for select
  using (auth.uid() = user_id);

create policy "watchlist_items_insert_own"
  on public.watchlist_items for insert
  with check (auth.uid() = user_id);

create policy "watchlist_items_delete_own"
  on public.watchlist_items for delete
  using (auth.uid() = user_id);

-- alert_rules -----------------------------------------------------------------

create table public.alert_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category public.alert_rule_category not null,
  target_label text not null,
  metric_label text not null,
  notification_method public.notification_method not null default 'push',
  enabled boolean not null default true,
  is_ai_generated boolean not null default false,
  last_triggered_at timestamptz,
  triggered_today boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.alert_rules is 'User-configured trigger rules. No evaluation engine exists yet (Phase 6) — last_triggered_at/triggered_today stay at their defaults until one does.';

create index alert_rules_user_id_idx on public.alert_rules (user_id);

alter table public.alert_rules enable row level security;

create policy "alert_rules_select_own"
  on public.alert_rules for select
  using (auth.uid() = user_id);

create policy "alert_rules_insert_own"
  on public.alert_rules for insert
  with check (auth.uid() = user_id);

create policy "alert_rules_update_own"
  on public.alert_rules for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "alert_rules_delete_own"
  on public.alert_rules for delete
  using (auth.uid() = user_id);

create trigger set_alert_rules_updated_at
  before update on public.alert_rules
  for each row execute function public.set_updated_at();
