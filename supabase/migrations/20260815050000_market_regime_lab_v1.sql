-- Market Regime Lab V1 (Pre-Phase-31 completion pass).
--
-- A point-in-time regime snapshot table, populated ONLY by an explicit
-- admin-triggered action (features/market-regime/service.ts's
-- `computeAndStoreCurrentRegimeSnapshot()`) — deliberately NOT wired into
-- any pg_cron job or the live background-orchestration runner in this
-- pass. Retroactive regime-by-evaluation analysis (Phase 27's other
-- requirement) does not need this table at all: `anchorAt` + the same
-- historical-close fetch this table's own classifier uses are already
-- sufficient to recompute a regime for any past evaluation on demand,
-- clearly labeled RETROACTIVE_RESEARCH_ONLY wherever it's shown — see
-- features/market-regime/service.ts's own doc comment for the full
-- reasoning on why this stays read-only/on-demand rather than a live
-- pipeline change.

create type public.market_trend_regime as enum ('TREND_UP', 'TREND_DOWN', 'RANGE');
create type public.market_volatility_regime as enum ('LOW_VOL', 'NORMAL_VOL', 'HIGH_VOL');

create table public.market_regime_snapshots (
  id uuid primary key default gen_random_uuid(),
  computed_at timestamptz not null,
  index_symbol text not null,
  window_trading_days integer not null,
  trend public.market_trend_regime not null,
  volatility public.market_volatility_regime not null,
  created_at timestamptz not null default now()
);

comment on table public.market_regime_snapshots is 'One row per manually-triggered regime computation. Never auto-populated by a cron job in V1 — an admin explicitly triggers each row.';

create index market_regime_snapshots_computed_at_idx on public.market_regime_snapshots (computed_at desc);

alter table public.market_regime_snapshots enable row level security;

create policy "market_regime_snapshots_select_staff"
  on public.market_regime_snapshots for select
  using (public.is_staff());

create policy "market_regime_snapshots_write_super_admin"
  on public.market_regime_snapshots for all
  using (public.is_super_admin())
  with check (public.is_super_admin());
