-- Personal Intelligence V2 Phase 4: Ask Wavjor credit ledger + chat storage.
--
-- Credits apply ONLY to Ask Wavjor / AI Chat (explicit product decision for
-- this phase) — every other AI surface (Personal Intelligence, Personal AI
-- Briefing, Asset/Portfolio AI analysis, Smart Alerts) remains ungated by
-- this table. Amounts (free/pro/premium/enterprise allowances) are
-- deliberately NOT decided here — this migration only builds the
-- infrastructure to track a balance and consume/refund it atomically; a
-- future subscription/monetization phase decides what number goes where.

-- ai_chat_credits ------------------------------------------------------------
-- One row per user, upserted lazily (same "not auto-created on signup"
-- shape as user_settings) via grant_ai_chat_credits() below — a user with no
-- row has an implicit balance of 0, enforced in application code, not by a
-- database default row.

create table public.ai_chat_credits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  lifetime_used integer not null default 0 check (lifetime_used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.ai_chat_credits is 'Ask Wavjor / AI Chat credit balance only — every other AI feature in this app is ungated by this table. balance/lifetime_used are only ever changed through consume_ai_chat_credit()/refund_ai_chat_credit()/grant_ai_chat_credits() below, never a direct client update — that is what keeps "balance can never go negative" actually true.';

alter table public.ai_chat_credits enable row level security;

create policy "ai_chat_credits_select_own"
  on public.ai_chat_credits for select
  using (auth.uid() = user_id);

-- No insert/update/delete policy for regular users: balance only ever
-- changes through the security-definer RPCs below, never a direct client
-- write.

create trigger set_ai_chat_credits_updated_at
  before update on public.ai_chat_credits
  for each row execute function public.set_updated_at();

-- ai_chat_credit_transactions --------------------------------------------------
-- Append-only audit ledger — a balance column alone can't answer "why is
-- the balance what it is" after the fact. Every RPC below writes exactly
-- one row here in the same transaction as its balance change.

create type public.ai_chat_credit_transaction_type as enum ('grant', 'consume', 'adjustment', 'refund');

create table public.ai_chat_credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount integer not null,
  transaction_type public.ai_chat_credit_transaction_type not null,
  reason text,
  chat_message_id uuid,
  created_at timestamptz not null default now()
);

comment on table public.ai_chat_credit_transactions is 'Append-only. amount is signed: positive for grant/refund (or a positive adjustment), negative for consume (or a negative adjustment) — a user''s balance is always re-derivable as the sum of their own transactions, useful for auditing ai_chat_credits.balance against this ledger if the two ever needed reconciling.';

create index ai_chat_credit_transactions_user_id_created_at_idx
  on public.ai_chat_credit_transactions (user_id, created_at desc);

alter table public.ai_chat_credit_transactions enable row level security;

create policy "ai_chat_credit_transactions_select_own"
  on public.ai_chat_credit_transactions for select
  using (auth.uid() = user_id);

-- No insert/update/delete policy: rows are written only by the
-- security-definer RPCs below — an authenticated user can read their own
-- ledger but can never fabricate an entry in it.

-- ai_chat_conversations --------------------------------------------------------

create table public.ai_chat_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.ai_chat_conversations is 'Ask Wavjor conversation shells. title is set from the first user message (truncated) once one exists — nullable until then.';

create index ai_chat_conversations_user_id_updated_at_idx
  on public.ai_chat_conversations (user_id, updated_at desc);

alter table public.ai_chat_conversations enable row level security;

create policy "ai_chat_conversations_select_own"
  on public.ai_chat_conversations for select
  using (auth.uid() = user_id);

create policy "ai_chat_conversations_insert_own"
  on public.ai_chat_conversations for insert
  with check (auth.uid() = user_id);

create policy "ai_chat_conversations_update_own"
  on public.ai_chat_conversations for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "ai_chat_conversations_delete_own"
  on public.ai_chat_conversations for delete
  using (auth.uid() = user_id);

create trigger set_ai_chat_conversations_updated_at
  before update on public.ai_chat_conversations
  for each row execute function public.set_updated_at();

-- ai_chat_messages ---------------------------------------------------------------
-- user_id is denormalized onto every message (not just derived via
-- conversation_id) so its own RLS policy can check ownership directly
-- without a subquery into ai_chat_conversations on every read — safe here
-- specifically because a message's owner never changes after insert, unlike
-- e.g. portfolio_holdings, which genuinely needs the subquery-based policy
-- style used in the Phase 3 migration.

create type public.ai_chat_message_role as enum ('user', 'assistant', 'system');

create table public.ai_chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_chat_conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.ai_chat_message_role not null,
  content text not null check (char_length(content) <= 4000),
  created_at timestamptz not null default now()
);

comment on table public.ai_chat_messages is 'Persisted chat turns only — no embeddings, no long-term memory (out of scope, see Phase 4 notes). content is capped at 4000 chars at the database level as a hard backstop against an oversized message, in addition to the tighter application-level limit in features/ai-chat/schema.ts.';

create index ai_chat_messages_conversation_id_created_at_idx
  on public.ai_chat_messages (conversation_id, created_at asc);

alter table public.ai_chat_messages enable row level security;

create policy "ai_chat_messages_select_own"
  on public.ai_chat_messages for select
  using (auth.uid() = user_id);

create policy "ai_chat_messages_insert_own"
  on public.ai_chat_messages for insert
  with check (auth.uid() = user_id);

-- No update/delete policy: messages are an append-only transcript once
-- written, same principle as notifications never allowing content edits.

-- Atomic credit consumption -----------------------------------------------------
-- A single UPDATE ... WHERE balance >= amount RETURNING is inherently
-- race-free under Postgres MVCC/row-locking: two concurrent calls against
-- the same last credit can never both succeed. security definer so the
-- function can write ai_chat_credit_transactions (which has no client-facing
-- insert policy at all) while still deriving identity only from auth.uid()
-- — never a parameter, so no caller can consume another user's credit.

create or replace function public.consume_ai_chat_credit(
  p_amount integer default 1,
  p_reason text default null,
  p_chat_message_id uuid default null
)
returns table (success boolean, balance integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_new_balance integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;
  if p_amount <= 0 then
    raise exception 'p_amount must be positive';
  end if;

  -- Every column reference below is qualified with the table name
  -- (ai_chat_credits.balance, not bare balance) — this function's OUT
  -- signature (`returns table (success boolean, balance integer)`)
  -- implicitly declares `balance` as a PL/pgSQL variable in scope for the
  -- whole function body, which otherwise collides with the identically-
  -- named table column under this database's default
  -- `plpgsql.variable_conflict = error` setting, raising "column reference
  -- \"balance\" is ambiguous" on every call. Confirmed by direct
  -- reproduction against the linked project before this fix.
  update public.ai_chat_credits
  set balance = ai_chat_credits.balance - p_amount,
      lifetime_used = ai_chat_credits.lifetime_used + p_amount
  where ai_chat_credits.user_id = v_user_id and ai_chat_credits.balance >= p_amount
  returning ai_chat_credits.balance into v_new_balance;

  if v_new_balance is null then
    return query
      select false, coalesce(
        (select ai_chat_credits.balance from public.ai_chat_credits where ai_chat_credits.user_id = v_user_id),
        0
      );
    return;
  end if;

  insert into public.ai_chat_credit_transactions (user_id, amount, transaction_type, reason, chat_message_id)
  values (v_user_id, -p_amount, 'consume', p_reason, p_chat_message_id);

  return query select true, v_new_balance;
end;
$$;

comment on function public.consume_ai_chat_credit is 'Ask Wavjor only. Atomically decrements ai_chat_credits.balance and appends a consume ledger row in one transaction; returns success=false (balance unchanged) rather than raising when the caller has insufficient credits, so application code can render an honest "insufficient credits" state instead of catching an exception.';

grant execute on function public.consume_ai_chat_credit(integer, text, uuid) to authenticated;

-- Atomic refund -------------------------------------------------------------------
-- The companion to consume_ai_chat_credit() — called when AI processing
-- fails after a credit was already consumed, so a transient failure never
-- silently costs the user a credit. Same auth.uid()-derived identity, same
-- one-function-call-is-one-transaction atomicity.

create or replace function public.refund_ai_chat_credit(
  p_amount integer default 1,
  p_reason text default null,
  p_chat_message_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_new_balance integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;
  if p_amount <= 0 then
    raise exception 'p_amount must be positive';
  end if;

  update public.ai_chat_credits
  set balance = balance + p_amount,
      lifetime_used = greatest(lifetime_used - p_amount, 0)
  where user_id = v_user_id
  returning ai_chat_credits.balance into v_new_balance;

  if v_new_balance is null then
    raise exception 'No credit account found for this user';
  end if;

  insert into public.ai_chat_credit_transactions (user_id, amount, transaction_type, reason, chat_message_id)
  values (v_user_id, p_amount, 'refund', p_reason, p_chat_message_id);

  return v_new_balance;
end;
$$;

comment on function public.refund_ai_chat_credit is 'Ask Wavjor only. Companion to consume_ai_chat_credit() — call when AI processing fails after a credit was consumed for the same request, so a transient provider failure never permanently costs the user a credit.';

grant execute on function public.refund_ai_chat_credit(integer, text, uuid) to authenticated;

-- Grant (infrastructure only — no amounts/plan wiring decided here) -------------
-- Deliberately NOT granted to `authenticated`: an end user must never be
-- able to call this for themselves, which is why identity here is an
-- explicit p_user_id rather than auth.uid() — the service-role client that
-- is meant to call this has no session/JWT to derive auth.uid() from in the
-- first place. A future subscription/monetization phase decides *when* and
-- *how much* to grant; this only provides the atomic primitive to do it.

create or replace function public.grant_ai_chat_credits(
  p_user_id uuid,
  p_amount integer,
  p_reason text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_balance integer;
begin
  if p_amount <= 0 then
    raise exception 'p_amount must be positive';
  end if;

  insert into public.ai_chat_credits (user_id, balance, lifetime_used)
  values (p_user_id, p_amount, 0)
  on conflict (user_id) do update
  set balance = ai_chat_credits.balance + p_amount
  returning ai_chat_credits.balance into v_new_balance;

  insert into public.ai_chat_credit_transactions (user_id, amount, transaction_type, reason)
  values (p_user_id, p_amount, 'grant', p_reason);

  return v_new_balance;
end;
$$;

comment on function public.grant_ai_chat_credits is 'Infrastructure only — no plan/tier amounts decided here. Not granted to `authenticated`; callable only via the service-role client (bypasses grants) until a future subscription phase wires a real caller.';

grant execute on function public.grant_ai_chat_credits(uuid, integer, text) to service_role;
