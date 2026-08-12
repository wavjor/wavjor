-- Market Intelligence V2 Phase 5 — Personal Relevance. Adds the two
-- deterministic user preference inputs the personal-relevance classifier
-- needs (`src/features/personal-relevance/`): stated risk tolerance and
-- stated investment horizon. Reuses `user_settings` (same "one row per
-- user, upsert lazily" shape as onboarding's `investment_interests`) rather
-- than a new table — these are account-level preferences, not per-position
-- data.
--
-- Defaults are the least-committal middle ground (BALANCED / MEDIUM_TERM)
-- so every existing row — and every user who never visits a future
-- risk-profile settings screen — gets an honest, non-extreme default rather
-- than a fabricated strong opinion.

alter table public.user_settings
  add column risk_profile text not null default 'BALANCED'
    check (risk_profile in ('CONSERVATIVE', 'BALANCED', 'AGGRESSIVE')),
  add column investment_horizon text not null default 'MEDIUM_TERM'
    check (investment_horizon in ('SHORT_TERM', 'SWING', 'MEDIUM_TERM', 'LONG_TERM'));

comment on column public.user_settings.risk_profile is
  'Stated risk tolerance (Market Intelligence V2 Phase 5) — feeds src/features/personal-relevance risk-alignment classification. Never used to compute market truth, only personal relevance/routing.';
comment on column public.user_settings.investment_horizon is
  'Stated investment horizon preference (Market Intelligence V2 Phase 5) — SHORT_TERM/SWING/MEDIUM_TERM/LONG_TERM. Distinct from thesis-lifecycle''s per-situation ThesisHorizon; this app has no intraday data, so SHORT_TERM is never equated with intraday capability, only compared against the closest honestly-supported situation horizon.';
