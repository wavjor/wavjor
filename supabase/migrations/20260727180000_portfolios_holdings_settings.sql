-- Phase 3 (partial): user-owned portfolios, holdings, and settings.
-- Frontend for this is still mock/Zustand-driven (portfolio-store.ts,
-- alerts-store.ts) — this migration lays real schema ahead of that wiring,
-- matching how the Phase 1 migration shipped RBAC columns before the admin
-- panel UI existed.
--
-- No separate "users" table: auth.users + public.profiles (see the Phase 1
-- migration) already cover id/email/name/timestamps — id here always
-- references profiles(id), not a new user table.

create type public.asset_type as enum ('equity', 'crypto', 'commodity', 'cash');

-- portfolios -------------------------------------------------------------------

create table public.portfolios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null default 'My Portfolio',
  cash_balance numeric(18, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.portfolios is 'One or more portfolios per user.';

create index portfolios_user_id_idx on public.portfolios (user_id);

alter table public.portfolios enable row level security;

create policy "portfolios_select_own"
  on public.portfolios for select
  using (auth.uid() = user_id);

create policy "portfolios_insert_own"
  on public.portfolios for insert
  with check (auth.uid() = user_id);

create policy "portfolios_update_own"
  on public.portfolios for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "portfolios_delete_own"
  on public.portfolios for delete
  using (auth.uid() = user_id);

create trigger set_portfolios_updated_at
  before update on public.portfolios
  for each row execute function public.set_updated_at();

-- portfolio_holdings -------------------------------------------------------------

-- Named "holdings", not "assets": the frontend's Asset Explorer already
-- uses "asset" for the general market catalog (any tradeable symbol), while
-- this table is specifically what a user owns inside one portfolio —
-- matches the frontend's own `PortfolioHolding` type in mock-portfolio-data.ts.
create table public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios (id) on delete cascade,
  symbol text not null,
  name text not null,
  asset_type public.asset_type not null,
  quantity numeric(24, 8) not null check (quantity >= 0),
  purchase_price numeric(18, 4) not null check (purchase_price >= 0),
  current_price numeric(18, 4) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.portfolio_holdings is 'One row per position within a portfolio. current_price is a periodically-refreshed cache (Phase 2 market data), not a live quote.';

create index portfolio_holdings_portfolio_id_idx on public.portfolio_holdings (portfolio_id);
create unique index portfolio_holdings_portfolio_symbol_idx on public.portfolio_holdings (portfolio_id, symbol);

alter table public.portfolio_holdings enable row level security;

create policy "portfolio_holdings_select_own"
  on public.portfolio_holdings for select
  using (
    exists (
      select 1 from public.portfolios
      where portfolios.id = portfolio_holdings.portfolio_id and portfolios.user_id = auth.uid()
    )
  );

create policy "portfolio_holdings_insert_own"
  on public.portfolio_holdings for insert
  with check (
    exists (
      select 1 from public.portfolios
      where portfolios.id = portfolio_holdings.portfolio_id and portfolios.user_id = auth.uid()
    )
  );

create policy "portfolio_holdings_update_own"
  on public.portfolio_holdings for update
  using (
    exists (
      select 1 from public.portfolios
      where portfolios.id = portfolio_holdings.portfolio_id and portfolios.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.portfolios
      where portfolios.id = portfolio_holdings.portfolio_id and portfolios.user_id = auth.uid()
    )
  );

create policy "portfolio_holdings_delete_own"
  on public.portfolio_holdings for delete
  using (
    exists (
      select 1 from public.portfolios
      where portfolios.id = portfolio_holdings.portfolio_id and portfolios.user_id = auth.uid()
    )
  );

create trigger set_portfolio_holdings_updated_at
  before update on public.portfolio_holdings
  for each row execute function public.set_updated_at();

-- user_settings ------------------------------------------------------------------

-- Gives real backing to the Settings > Security & Notifications toggles
-- (currently client-only useState in security-preferences.tsx) once wired up.
create table public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  two_factor_enabled boolean not null default false,
  email_alerts_ai boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.user_settings is 'One row per user. Not auto-created on signup (unlike profiles) — upsert lazily on first settings write.';

alter table public.user_settings enable row level security;

create policy "user_settings_select_own"
  on public.user_settings for select
  using (auth.uid() = user_id);

create policy "user_settings_insert_own"
  on public.user_settings for insert
  with check (auth.uid() = user_id);

create policy "user_settings_update_own"
  on public.user_settings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create trigger set_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();
