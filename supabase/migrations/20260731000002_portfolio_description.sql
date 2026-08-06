-- Portfolio Completion: lets a user create more than one named portfolio
-- (the app already supported one-per-user via lazy-create; the table
-- itself never enforced that — user_id has no unique constraint — so this
-- migration is purely additive, no backfill needed).

alter table public.portfolios
  add column description text;

comment on column public.portfolios.description is
  'Optional user-facing note (e.g. "Long-term holdings", "Crypto only") shown in the portfolio switcher.';
