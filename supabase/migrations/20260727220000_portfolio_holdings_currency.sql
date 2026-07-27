-- Adds a native display currency to portfolio_holdings — BIST positions
-- (THYAO etc.) are priced in TRY, not USD, and the frontend previously had
-- no way to know that (every price rendered through USD formatting
-- regardless of the underlying asset). Text + check constraint, not an
-- enum, so adding a third currency later doesn't need a migration to alter
-- an enum type (which Postgres makes awkward mid-transaction).

alter table public.portfolio_holdings
  add column currency text not null default 'USD' check (currency in ('USD', 'TRY'));

comment on column public.portfolio_holdings.currency is 'The currency purchase_price/current_price are denominated in. Portfolio-wide totals convert non-USD holdings to USD at read time (see computePortfolioMetrics), never stored converted.';
