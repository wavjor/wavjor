-- Settings & Onboarding V1 (Phase 7) — the two Investment Preferences
-- fields the master rebuild prompt asks for that had no existing home in
-- Personal Investment Profile V2's already-rich schema: "maximum single
-- position weight" and "target position count". Purely additive, nullable,
-- no default — same "never fabricate a value the user hasn't set" contract
-- every other Personal Investment Profile V2 column already follows.
--
-- STATUS: created locally, deliberately NOT applied to the shared/linked
-- Supabase project — same discipline as this phase's siblings
-- (20260819000000_position_transaction_ledger_v1.sql). Read paths degrade
-- these to `null` (never a fabricated default) until it's applied.

alter table public.user_settings
  add column max_single_position_weight_percent numeric(5, 2),
  add column target_position_count integer;

comment on column public.user_settings.max_single_position_weight_percent is
  'Settings & Onboarding V1 — the largest % of the portfolio the user wants a single position to reach. A stated preference only (0-100), never an automatic rebalancing rule. NULL = never set.';

comment on column public.user_settings.target_position_count is
  'Settings & Onboarding V1 — how many distinct positions the user is aiming to hold. A stated preference only, never enforced automatically. NULL = never set.';
