-- Money & Transaction Foundation V1 — the first real, atomic, cash-affecting
-- transaction ledger for user-owned positions.
--
-- SCOPE DECISION (documented explicitly per this phase's own instructions):
-- this migration makes `portfolios.cash_balance` a REAL, ledger-backed
-- number for the first time (previously a column with zero write path
-- anywhere in the app — every real portfolio sat at the default 0 forever,
-- see CASH_DEPLOYABLE_CAPITAL_V1_REPORT.md's Phase 1 audit). It deliberately
-- does NOT touch, replace, or feed into the existing Cash / Deployable
-- Capital V1 system (`user_settings.deployable_capital_*`,
-- `features/deployable-capital/`), which remains the untouched, sole input
-- to Human Action Engine's Buy/Add capital-confidence gates. The two
-- "deployable cash" concepts are intentionally kept separate this phase —
-- a later phase can decide whether/how to merge them (e.g. wiring this
-- ledger in as V1's already-reserved but unused `PORTFOLIO_SYNC` source).
-- This was an explicit product decision, not an inference.
--
-- STATUS: created locally, deliberately NOT applied to the shared/linked
-- Supabase project — same discipline as
-- 20260814040000_decision_tracking_persistence.sql. Position-service.ts
-- degrades to a clean `{ error }` (never a thrown exception, never
-- fabricated state) until this migration is actually applied.

-- portfolio_holdings.opened_at ------------------------------------------------
-- Date only (no time) per this phase's spec. Nullable/no default: every
-- existing holding (created by the legacy savePosition/sellHolding actions,
-- which remain untouched this phase) simply has no known open date until
-- corrected or re-entered through the new position services.

alter table public.portfolio_holdings
  add column opened_at date;

comment on column public.portfolio_holdings.opened_at is
  'Money & Transaction Foundation V1 — date only, no time. NULL for holdings created before this phase (legacy savePosition path) or never corrected. Set on insert by open_position()/correct_position(), never inferred.';

-- user_settings.portfolio_reserved_cash ---------------------------------------
-- A second, deliberately DISTINCT "reserved cash" concept from
-- `deployable_capital_reserved_cash` (Cash / Deployable Capital V1) — that
-- column only ever informs V1's own user-entered deployable figure and is
-- read exclusively by features/deployable-capital/builder.ts. This new
-- column is the reserve preference for the real, ledger-backed
-- `portfolios.cash_balance` introduced below: deployable_cash =
-- max(cash_balance - portfolio_reserved_cash, 0), computed in
-- features/portfolio/position-service.ts. NULL is treated as "nothing
-- reserved" (0) at the application layer — unlike V1's capital fields,
-- absence here is a legitimate, unambiguous default, not an "unknown" state.

alter table public.user_settings
  add column portfolio_reserved_cash numeric(18, 2);

comment on column public.user_settings.portfolio_reserved_cash is
  'Money & Transaction Foundation V1 — cash the user wants kept out of new positions opened/added through the new ledger-backed position services. NULL = nothing reserved (treated as 0), not "unknown". Distinct from deployable_capital_reserved_cash (Cash / Deployable Capital V1), which feeds a separate, untouched Human Action Engine input.';

-- portfolio_transactions --------------------------------------------------------
-- Immutable ledger: one row per cash-affecting mutation (BUY/ADD/REDUCE/
-- CLOSE). Never updated, never deleted by application code. CORRECTION is
-- deliberately NOT a kind in this enum — see position_corrections below for
-- why a separate table, not a filtered kind, was chosen.
--
-- Write path: exclusively the five security-definer functions at the bottom
-- of this file (open_position/add_to_position/reduce_position/
-- close_position/correct_position) — no insert/update/delete RLS policy
-- exists for `authenticated`, mirroring ai_chat_credit_transactions. This is
-- what makes "a transaction affects cash exactly once" actually true: a
-- client can never insert an arbitrary ledger row that doesn't correspond to
-- a real, atomically-applied cash movement.

create type public.portfolio_transaction_kind as enum ('BUY', 'ADD', 'REDUCE', 'CLOSE');

create table public.portfolio_transactions (
  id uuid primary key default gen_random_uuid(),
  -- Denormalized (not just derivable via portfolio_id) so RLS can check
  -- ownership directly without a subquery, same reasoning as
  -- ai_chat_messages.user_id — safe here because a transaction's owner
  -- never changes after insert.
  user_id uuid not null references public.profiles (id) on delete cascade,
  portfolio_id uuid not null references public.portfolios (id) on delete cascade,
  -- Nullable: a CLOSE transaction's holding row is deleted in the same
  -- function call that inserts this row, which fires `on delete set null`
  -- immediately — the transaction still identifies the position via
  -- `symbol`. A holding later re-opened for the same symbol gets a new id,
  -- never re-attached to old transaction rows.
  holding_id uuid references public.portfolio_holdings (id) on delete set null,
  symbol text not null,
  kind public.portfolio_transaction_kind not null,
  quantity numeric(24, 8) not null check (quantity > 0),
  execution_price numeric(18, 4) not null check (execution_price >= 0),
  -- BUY/ADD: cost (quantity * execution_price). REDUCE/CLOSE: sale proceeds.
  gross_amount numeric(18, 2) not null check (gross_amount >= 0),
  transaction_date date not null,
  -- Only ever set for REDUCE/CLOSE. NULL for BUY/ADD (no realized P/L on
  -- entry) — never a fabricated 0.
  realized_pnl numeric(18, 2),
  -- Recommendation -> execution link foundation (data link only this
  -- phase). Deliberately a loose text reference, no FK constraint — mirrors
  -- ai_chat_credit_transactions.chat_message_id. Only ever set when the
  -- CALLER explicitly supplies it (a future phase's UI); nothing in this
  -- phase infers or guesses a match — "never auto-link when unsure" is
  -- satisfied by simply never attempting inference, not by a confidence
  -- threshold.
  recommendation_event_id text,
  recommended_amount numeric(18, 2),
  created_at timestamptz not null default now()
);

comment on table public.portfolio_transactions is 'Money & Transaction Foundation V1 — immutable, append-only ledger of every cash-affecting position mutation. Written exclusively by open_position/add_to_position/reduce_position/close_position below; never a direct client insert/update/delete.';

create index portfolio_transactions_user_date_idx
  on public.portfolio_transactions (user_id, transaction_date desc);
create index portfolio_transactions_portfolio_symbol_idx
  on public.portfolio_transactions (portfolio_id, symbol);

alter table public.portfolio_transactions enable row level security;

create policy "portfolio_transactions_select_own"
  on public.portfolio_transactions for select
  using (user_id = auth.uid());

-- No insert/update/delete policy for anon/authenticated — see table comment.

-- position_corrections -----------------------------------------------------------
-- Option (A) from this phase's spec: a SEPARATE table, not a filtered
-- `CORRECTION` kind on portfolio_transactions. Chosen because every History
-- read site (Phase 6B, not built yet) would otherwise need to remember to
-- filter `kind <> 'CORRECTION'` — one missed filter anywhere silently leaks
-- a non-transaction into transaction history. A separate table makes that
-- structurally impossible: History queries against portfolio_transactions
-- can never see a correction, by construction, not by convention. It also
-- keeps portfolio_transactions a strictly cash-affecting-only ledger
-- (every kind in its enum really did move cash), which is a cleaner
-- invariant for other future consumers (realized P/L rollups, etc.) to rely
-- on without re-deriving "which rows count."

create table public.position_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  portfolio_id uuid not null references public.portfolios (id) on delete cascade,
  holding_id uuid references public.portfolio_holdings (id) on delete set null,
  symbol text not null,
  previous_quantity numeric(24, 8) not null,
  previous_purchase_price numeric(18, 4) not null,
  previous_opened_at date,
  corrected_quantity numeric(24, 8) not null check (corrected_quantity >= 0),
  corrected_purchase_price numeric(18, 4) not null check (corrected_purchase_price >= 0),
  corrected_opened_at date,
  created_at timestamptz not null default now()
);

comment on table public.position_corrections is 'Money & Transaction Foundation V1 — audit trail for explicit data corrections (correct_position()). Cash is never affected, no realized P/L. Deliberately excluded from portfolio_transactions so normal transaction-history reads never need to filter it out.';

create index position_corrections_user_created_idx
  on public.position_corrections (user_id, created_at desc);

alter table public.position_corrections enable row level security;

create policy "position_corrections_select_own"
  on public.position_corrections for select
  using (user_id = auth.uid());

-- No insert/update/delete policy for anon/authenticated — written only by
-- correct_position() below.

-- Atomic position operations ----------------------------------------------------
--
-- Shared conventions across all five functions below:
-- - security definer + `set search_path = public`, identity derived ONLY
--   from `auth.uid()` (never a parameter) — same discipline as
--   consume_ai_chat_credit, and the reason a client can never write another
--   user's portfolio through these even though the functions bypass RLS.
-- - `select ... for update` on every row about to be mutated (the owning
--   portfolio, and/or the target holding) — serializes concurrent calls
--   against the same portfolio/symbol within Postgres's normal transaction
--   locking, which is this phase's actual duplicate-submit/double-execution
--   protection for ADD/REDUCE/CLOSE/CORRECTION. (openPosition's
--   check-then-insert has a narrow theoretical TOCTOU race under true
--   concurrent double-submits of a brand-new symbol — the `portfolio_id,
--   symbol` unique index still prevents a duplicate holding from ever being
--   committed; the loser's request only surfaces as a raw db uniqueness
--   error instead of a clean success:false. Documented as a known, narrow
--   V1 limitation rather than silently claimed as fully solved.)
-- - Exactly one failure mode raises a real Postgres exception:
--   `auth.uid() is null` (should never happen from the real app). Every
--   other failure — not found, not owned, insufficient cash, oversell,
--   already exists — returns a normal `success = false, error_code = '...'`
--   row, never a thrown error, matching this codebase's
--   actions.ts convention of `{ error: string }` rather than exceptions
--   across the action boundary (Supabase surfaces both as a non-throwing
--   `error` in the JS client either way, but a uniform result shape is
--   simpler for position-service.ts to handle).
-- - EVERY reference to a column that also appears as an OUT parameter name
--   in this function's own `returns table(...)` is either qualified with
--   its table name or copied into a `v_`-prefixed local variable first —
--   seenote on consume_ai_chat_credit in
--   20260803000000_ai_chat_credits_and_conversations.sql for the exact bug
--   this avoids (bare `balance` resolving ambiguously between the OUT
--   parameter and the table column). Nothing in these functions ever
--   references a bare unqualified column name.

-- open_position ---------------------------------------------------------------

create or replace function public.open_position(
  p_portfolio_id uuid,
  p_symbol text,
  p_name text,
  p_asset_type public.asset_type,
  p_quantity numeric,
  p_execution_price numeric,
  p_opened_at date,
  p_currency text default 'USD',
  p_current_price numeric default null,
  p_recommendation_event_id text default null,
  p_recommended_amount numeric default null
)
returns table (
  success boolean,
  error_code text,
  holding_id uuid,
  quantity numeric,
  purchase_price numeric,
  cash_balance numeric,
  transaction_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_portfolio_cash numeric;
  v_existing_holding_id uuid;
  v_gross numeric;
  v_reserved numeric;
  v_deployable numeric;
  v_new_holding_id uuid;
  v_new_cash numeric;
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select portfolios.cash_balance into v_portfolio_cash
  from public.portfolios
  where portfolios.id = p_portfolio_id and portfolios.user_id = v_user_id
  for update;

  if v_portfolio_cash is null then
    return query select false, 'PORTFOLIO_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  select portfolio_holdings.id into v_existing_holding_id
  from public.portfolio_holdings
  where portfolio_holdings.portfolio_id = p_portfolio_id and portfolio_holdings.symbol = p_symbol
  for update;

  if v_existing_holding_id is not null then
    return query select false, 'POSITION_ALREADY_EXISTS'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  v_gross := p_quantity * p_execution_price;
  v_reserved := coalesce((select user_settings.portfolio_reserved_cash from public.user_settings where user_settings.user_id = v_user_id), 0);
  v_deployable := greatest(v_portfolio_cash - v_reserved, 0);

  if v_gross > v_deployable then
    return query select false, 'INSUFFICIENT_DEPLOYABLE_CASH'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  insert into public.portfolio_holdings (
    portfolio_id, symbol, name, asset_type, quantity, purchase_price, current_price, currency, opened_at
  ) values (
    p_portfolio_id, p_symbol, p_name, p_asset_type, p_quantity, p_execution_price,
    coalesce(p_current_price, p_execution_price), p_currency, p_opened_at
  )
  returning portfolio_holdings.id into v_new_holding_id;

  insert into public.portfolio_transactions (
    user_id, portfolio_id, holding_id, symbol, kind, quantity, execution_price, gross_amount,
    transaction_date, recommendation_event_id, recommended_amount
  ) values (
    v_user_id, p_portfolio_id, v_new_holding_id, p_symbol, 'BUY', p_quantity, p_execution_price, v_gross,
    p_opened_at, p_recommendation_event_id, p_recommended_amount
  )
  returning portfolio_transactions.id into v_transaction_id;

  update public.portfolios
  set cash_balance = portfolios.cash_balance - v_gross
  where portfolios.id = p_portfolio_id
  returning portfolios.cash_balance into v_new_cash;

  return query select true, null::text, v_new_holding_id, p_quantity, p_execution_price, v_new_cash, v_transaction_id;
end;
$$;

comment on function public.open_position is 'Money & Transaction Foundation V1 — atomically creates a new holding + BUY transaction + decrements cash_balance. Fails cleanly (success=false) if the symbol is already held (use add_to_position) or deployable cash is insufficient.';

grant execute on function public.open_position(uuid, text, text, public.asset_type, numeric, numeric, date, text, numeric, text, numeric) to authenticated;

-- add_to_position ---------------------------------------------------------------

create or replace function public.add_to_position(
  p_portfolio_id uuid,
  p_symbol text,
  p_quantity numeric,
  p_execution_price numeric,
  p_transaction_date date,
  p_current_price numeric default null,
  p_recommendation_event_id text default null,
  p_recommended_amount numeric default null
)
returns table (
  success boolean,
  error_code text,
  holding_id uuid,
  quantity numeric,
  purchase_price numeric,
  cash_balance numeric,
  transaction_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_portfolio_cash numeric;
  v_holding_id uuid;
  v_holding_quantity numeric;
  v_holding_price numeric;
  v_gross numeric;
  v_reserved numeric;
  v_deployable numeric;
  v_new_quantity numeric;
  v_new_avg_price numeric;
  v_new_cash numeric;
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select portfolios.cash_balance into v_portfolio_cash
  from public.portfolios
  where portfolios.id = p_portfolio_id and portfolios.user_id = v_user_id
  for update;

  if v_portfolio_cash is null then
    return query select false, 'PORTFOLIO_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  select portfolio_holdings.id, portfolio_holdings.quantity, portfolio_holdings.purchase_price
  into v_holding_id, v_holding_quantity, v_holding_price
  from public.portfolio_holdings
  where portfolio_holdings.portfolio_id = p_portfolio_id and portfolio_holdings.symbol = p_symbol
  for update;

  if v_holding_id is null then
    return query select false, 'POSITION_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  v_gross := p_quantity * p_execution_price;
  v_reserved := coalesce((select user_settings.portfolio_reserved_cash from public.user_settings where user_settings.user_id = v_user_id), 0);
  v_deployable := greatest(v_portfolio_cash - v_reserved, 0);

  if v_gross > v_deployable then
    return query select false, 'INSUFFICIENT_DEPLOYABLE_CASH'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  v_new_quantity := v_holding_quantity + p_quantity;
  v_new_avg_price := (v_holding_quantity * v_holding_price + p_quantity * p_execution_price) / v_new_quantity;

  update public.portfolio_holdings
  set quantity = v_new_quantity,
      purchase_price = v_new_avg_price,
      current_price = coalesce(p_current_price, portfolio_holdings.current_price)
  where portfolio_holdings.id = v_holding_id;

  insert into public.portfolio_transactions (
    user_id, portfolio_id, holding_id, symbol, kind, quantity, execution_price, gross_amount,
    transaction_date, recommendation_event_id, recommended_amount
  ) values (
    v_user_id, p_portfolio_id, v_holding_id, p_symbol, 'ADD', p_quantity, p_execution_price, v_gross,
    p_transaction_date, p_recommendation_event_id, p_recommended_amount
  )
  returning portfolio_transactions.id into v_transaction_id;

  update public.portfolios
  set cash_balance = portfolios.cash_balance - v_gross
  where portfolios.id = p_portfolio_id
  returning portfolios.cash_balance into v_new_cash;

  return query select true, null::text, v_holding_id, v_new_quantity, v_new_avg_price, v_new_cash, v_transaction_id;
end;
$$;

comment on function public.add_to_position is 'Money & Transaction Foundation V1 — atomically increases an existing holding''s quantity, recomputes weighted-average cost, records an ADD transaction, decrements cash_balance.';

grant execute on function public.add_to_position(uuid, text, numeric, numeric, date, numeric, text, numeric) to authenticated;

-- reduce_position ---------------------------------------------------------------
-- Accepts an already-normalized `p_quantity` (dollar/percentage -> quantity
-- normalization happens in features/portfolio/position-service.ts, clamped
-- to held quantity there) and independently re-checks it can't exceed what's
-- held. If the normalized quantity fully liquidates the position, this is
-- recorded as a CLOSE transaction (not REDUCE) per this phase's explicit
-- "remaining quantity = 0 -> normalize to CLOSE semantics" rule — this is
-- the one place ALL three REDUCE UI input modes (dollar/quantity/percentage)
-- converge, so it is the correct single place to apply that normalization
-- regardless of which mode produced a full-liquidation quantity.

create or replace function public.reduce_position(
  p_portfolio_id uuid,
  p_symbol text,
  p_quantity numeric,
  p_execution_price numeric,
  p_transaction_date date,
  p_recommendation_event_id text default null,
  p_recommended_amount numeric default null
)
returns table (
  success boolean,
  error_code text,
  holding_id uuid,
  quantity numeric,
  purchase_price numeric,
  cash_balance numeric,
  realized_pnl numeric,
  transaction_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_portfolio_exists uuid;
  v_holding_id uuid;
  v_holding_quantity numeric;
  v_holding_price numeric;
  v_remaining numeric;
  v_proceeds numeric;
  v_realized numeric;
  v_kind public.portfolio_transaction_kind;
  v_new_cash numeric;
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select portfolios.id into v_portfolio_exists
  from public.portfolios
  where portfolios.id = p_portfolio_id and portfolios.user_id = v_user_id
  for update;

  if v_portfolio_exists is null then
    return query select false, 'PORTFOLIO_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  select portfolio_holdings.id, portfolio_holdings.quantity, portfolio_holdings.purchase_price
  into v_holding_id, v_holding_quantity, v_holding_price
  from public.portfolio_holdings
  where portfolio_holdings.portfolio_id = p_portfolio_id and portfolio_holdings.symbol = p_symbol
  for update;

  if v_holding_id is null then
    return query select false, 'POSITION_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  if p_quantity > v_holding_quantity then
    return query select false, 'EXCEEDS_HELD_QUANTITY'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  v_remaining := v_holding_quantity - p_quantity;
  v_proceeds := p_quantity * p_execution_price;
  v_realized := (p_execution_price - v_holding_price) * p_quantity;
  v_kind := case when v_remaining <= 0 then 'CLOSE' else 'REDUCE' end;

  insert into public.portfolio_transactions (
    user_id, portfolio_id, holding_id, symbol, kind, quantity, execution_price, gross_amount,
    transaction_date, realized_pnl, recommendation_event_id, recommended_amount
  ) values (
    v_user_id, p_portfolio_id, v_holding_id, p_symbol, v_kind, p_quantity, p_execution_price, v_proceeds,
    p_transaction_date, v_realized, p_recommendation_event_id, p_recommended_amount
  )
  returning portfolio_transactions.id into v_transaction_id;

  if v_remaining <= 0 then
    delete from public.portfolio_holdings where portfolio_holdings.id = v_holding_id;
  else
    update public.portfolio_holdings
    set quantity = v_remaining
    where portfolio_holdings.id = v_holding_id;
  end if;

  update public.portfolios
  set cash_balance = portfolios.cash_balance + v_proceeds
  where portfolios.id = p_portfolio_id
  returning portfolios.cash_balance into v_new_cash;

  return query select
    true, null::text,
    case when v_remaining <= 0 then null else v_holding_id end,
    greatest(v_remaining, 0), v_holding_price, v_new_cash, v_realized, v_transaction_id;
end;
$$;

comment on function public.reduce_position is 'Money & Transaction Foundation V1 — atomically decreases a holding''s quantity (average cost unchanged), records realized P/L, credits sale proceeds to cash_balance. A reduction that fully liquidates the position is recorded as kind=CLOSE, not REDUCE (this phase''s explicit remaining=0 normalization rule).';

grant execute on function public.reduce_position(uuid, text, numeric, numeric, date, text, numeric) to authenticated;

-- close_position ------------------------------------------------------------------

create or replace function public.close_position(
  p_portfolio_id uuid,
  p_symbol text,
  p_execution_price numeric,
  p_transaction_date date,
  p_recommendation_event_id text default null,
  p_recommended_amount numeric default null
)
returns table (
  success boolean,
  error_code text,
  holding_id uuid,
  quantity numeric,
  purchase_price numeric,
  cash_balance numeric,
  realized_pnl numeric,
  transaction_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_portfolio_exists uuid;
  v_holding_id uuid;
  v_holding_quantity numeric;
  v_holding_price numeric;
  v_proceeds numeric;
  v_realized numeric;
  v_new_cash numeric;
  v_transaction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select portfolios.id into v_portfolio_exists
  from public.portfolios
  where portfolios.id = p_portfolio_id and portfolios.user_id = v_user_id
  for update;

  if v_portfolio_exists is null then
    return query select false, 'PORTFOLIO_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  select portfolio_holdings.id, portfolio_holdings.quantity, portfolio_holdings.purchase_price
  into v_holding_id, v_holding_quantity, v_holding_price
  from public.portfolio_holdings
  where portfolio_holdings.portfolio_id = p_portfolio_id and portfolio_holdings.symbol = p_symbol
  for update;

  if v_holding_id is null then
    return query select false, 'POSITION_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  v_proceeds := v_holding_quantity * p_execution_price;
  v_realized := (p_execution_price - v_holding_price) * v_holding_quantity;

  insert into public.portfolio_transactions (
    user_id, portfolio_id, holding_id, symbol, kind, quantity, execution_price, gross_amount,
    transaction_date, realized_pnl, recommendation_event_id, recommended_amount
  ) values (
    v_user_id, p_portfolio_id, v_holding_id, p_symbol, 'CLOSE', v_holding_quantity, p_execution_price, v_proceeds,
    p_transaction_date, v_realized, p_recommendation_event_id, p_recommended_amount
  )
  returning portfolio_transactions.id into v_transaction_id;

  delete from public.portfolio_holdings where portfolio_holdings.id = v_holding_id;

  update public.portfolios
  set cash_balance = portfolios.cash_balance + v_proceeds
  where portfolios.id = p_portfolio_id
  returning portfolios.cash_balance into v_new_cash;

  return query select true, null::text, null::uuid, 0::numeric, v_holding_price, v_new_cash, v_realized, v_transaction_id;
end;
$$;

comment on function public.close_position is 'Money & Transaction Foundation V1 — atomically sells 100% of a holding, records realized P/L, credits proceeds to cash_balance, removes the holding.';

grant execute on function public.close_position(uuid, text, numeric, date, text, numeric) to authenticated;

-- correct_position ---------------------------------------------------------------
-- NOT a transaction: cash is never touched, no realized P/L, written to
-- position_corrections instead of portfolio_transactions (see that table's
-- comment for why).

create or replace function public.correct_position(
  p_portfolio_id uuid,
  p_symbol text,
  p_quantity numeric,
  p_purchase_price numeric,
  p_opened_at date default null
)
returns table (
  success boolean,
  error_code text,
  holding_id uuid,
  quantity numeric,
  purchase_price numeric,
  correction_id uuid
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_portfolio_exists uuid;
  v_holding_id uuid;
  v_holding_quantity numeric;
  v_holding_price numeric;
  v_holding_opened_at date;
  v_correction_id uuid;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select portfolios.id into v_portfolio_exists
  from public.portfolios
  where portfolios.id = p_portfolio_id and portfolios.user_id = v_user_id
  for update;

  if v_portfolio_exists is null then
    return query select false, 'PORTFOLIO_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  select portfolio_holdings.id, portfolio_holdings.quantity, portfolio_holdings.purchase_price, portfolio_holdings.opened_at
  into v_holding_id, v_holding_quantity, v_holding_price, v_holding_opened_at
  from public.portfolio_holdings
  where portfolio_holdings.portfolio_id = p_portfolio_id and portfolio_holdings.symbol = p_symbol
  for update;

  if v_holding_id is null then
    return query select false, 'POSITION_NOT_FOUND'::text, null::uuid, null::numeric, null::numeric, null::uuid;
    return;
  end if;

  insert into public.position_corrections (
    user_id, portfolio_id, holding_id, symbol,
    previous_quantity, previous_purchase_price, previous_opened_at,
    corrected_quantity, corrected_purchase_price, corrected_opened_at
  ) values (
    v_user_id, p_portfolio_id, v_holding_id, p_symbol,
    v_holding_quantity, v_holding_price, v_holding_opened_at,
    p_quantity, p_purchase_price, coalesce(p_opened_at, v_holding_opened_at)
  )
  returning position_corrections.id into v_correction_id;

  update public.portfolio_holdings
  set quantity = p_quantity,
      purchase_price = p_purchase_price,
      opened_at = coalesce(p_opened_at, portfolio_holdings.opened_at)
  where portfolio_holdings.id = v_holding_id;

  return query select true, null::text, v_holding_id, p_quantity, p_purchase_price, v_correction_id;
end;
$$;

comment on function public.correct_position is 'Money & Transaction Foundation V1 — explicit data correction: overwrites quantity/average cost/opened_at, cash unchanged, no realized P/L, recorded in position_corrections (never portfolio_transactions).';

grant execute on function public.correct_position(uuid, text, numeric, numeric, date) to authenticated;
