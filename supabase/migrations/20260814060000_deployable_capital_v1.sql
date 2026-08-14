-- Cash / Deployable Capital V1 — the real, numeric, honestly-unknown-when-
-- unknown answer to "how much capital do you actually have available for a
-- new position right now," kept strictly distinct from
-- investable_capital_range/monthly_contribution_range (privacy-preserving
-- BANDS added by Personal Investment Profile V2 — never exact figures).
--
-- Purely additive: every new column is nullable with no default, so an
-- existing row is completely unaffected until the user actually visits
-- Settings > Investment Profile > "Capital available to invest". NULL means
-- "never entered" (honestly unknown); this is never backfilled to 0 —
-- application code (deployable-capital/builder.ts) is the only place that
-- distinguishes "unknown" from "confirmed zero", and it does so by reading
-- NULL vs. 0 directly off these columns.
--
-- `deployable_capital_amount` is the explicit "treat this as available"
-- figure a user can enter directly. `deployable_capital_total_cash`/
-- `deployable_capital_reserved_cash` are optional broader context, only
-- used by application code to DERIVE a deployable figure when `amount`
-- itself is absent (total minus reserved) — never stored as a
-- pre-computed value here, so the derivation logic has exactly one place
-- to live (never duplicated in SQL).
--
-- Deliberately NOT touching `portfolios.cash_balance` (a real column with
-- zero write path anywhere in this codebase today — see this feature's
-- final report Phase 1 audit) — that limitation is a product decision to
-- fix later with a real connected-account phase, not something this
-- migration works around.

alter table public.user_settings
  add column deployable_capital_amount numeric(18, 2),
  add column deployable_capital_total_cash numeric(18, 2),
  add column deployable_capital_reserved_cash numeric(18, 2),
  add column deployable_capital_currency text,
  add column deployable_capital_updated_at timestamptz;

comment on column public.user_settings.deployable_capital_amount is
  'Cash / Deployable Capital V1 — explicit user-entered "treat this as available for new positions" figure. NULL = never entered (honestly unknown), never defaulted to 0. See src/features/deployable-capital/builder.ts.';
comment on column public.user_settings.deployable_capital_total_cash is
  'Cash / Deployable Capital V1 — optional broader context, only used to DERIVE deployable_capital_amount when it is itself NULL (total minus reserved). Never read directly by any engine.';
comment on column public.user_settings.deployable_capital_reserved_cash is
  'Cash / Deployable Capital V1 — cash the user explicitly wants kept out of new positions. Same derivation-only role as deployable_capital_total_cash.';
comment on column public.user_settings.deployable_capital_currency is
  'Cash / Deployable Capital V1 — always "USD" in V1 (no FX-converted deployable-capital concept yet). NULL defaults to USD at the application layer.';
comment on column public.user_settings.deployable_capital_updated_at is
  'Cash / Deployable Capital V1 — always server-stamped (never client-supplied) on every write, the input to the staleness policy in src/features/deployable-capital/builder.ts (FRESH under 60 days, AGING under 180, STALE beyond).';
