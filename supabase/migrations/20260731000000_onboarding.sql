-- Onboarding: a completion flag on profiles, plus the handful of account
-- preferences the onboarding wizard collects. Reuses user_settings (Phase 3)
-- instead of a new table — same "one row per user, upsert lazily" shape as
-- its existing Security & Notifications columns.

alter table public.profiles
  add column onboarding_complete boolean not null default false;

comment on column public.profiles.onboarding_complete is
  'Set true once the user finishes the onboarding wizard; gates access to the (app) shell in middleware.ts.';

alter table public.user_settings
  add column timezone text,
  add column preferred_currency text not null default 'USD' check (preferred_currency in ('USD', 'TRY')),
  add column investment_interests text[] not null default '{}';

comment on column public.user_settings.investment_interests is
  'Market categories the user expressed interest in during onboarding (stocks/etfs/crypto/forex/commodities/indices) — informational, not yet used for feature gating.';
