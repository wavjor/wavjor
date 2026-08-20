-- Security hotfix — public.grant_ai_chat_credits had no authorization at
-- all: SECURITY DEFINER, took a caller-supplied p_user_id, validated only
-- `p_amount > 0`, and (per the same project-wide default-privilege gap
-- already found and fixed for the Master Brain shadow RPC — see
-- 20260820020000) was actually reachable by `anon`/`authenticated` via
-- PostgREST despite its own original doc comment's stated intent
-- ("Not granted to `authenticated`; callable only via the service-role
-- client"). Concretely: any unauthenticated or authenticated API caller
-- could grant unlimited AI chat credits to any user, including themselves.
--
-- CALLER TRACE (before writing this fix): exhaustively grepped the
-- application source for every reference to `grant_ai_chat_credits` —
-- zero call sites exist anywhere in `src/`. The only application-code
-- reference at all is the generated `Database["public"]["Functions"]` type
-- entry. No admin panel action, no server action, no cron/orchestration
-- job, nothing wires this up yet. This matches the function's own original
-- doc comment exactly: "Infrastructure only — no plan/tier amounts decided
-- here... until a future subscription phase wires a real caller." There is
-- no proven authenticated staff/admin caller today — the only legitimate
-- model is service-role (a future server-side subscription/grant flow).
--
-- FIX (narrowest change that closes the gap):
-- 1. Explicit REVOKE from public/anon/authenticated (the missing half of
--    the original migration — a bare `grant ... to service_role` does not
--    restrict anyone else in this project, since new functions here
--    default to PUBLIC execute).
-- 2. Defense in depth: the function itself now rejects execution unless
--    `auth.role() = 'service_role'` — the same GUC-backed primitive
--    `auth.uid()` already uses everywhere else in this schema (reads the
--    PostgREST-set `request.jwt.claim.role` session setting; no new auth
--    system introduced). This means a FUTURE accidental re-grant to
--    anon/authenticated (exactly the class of mistake that caused this
--    bug and the Master Brain one) still cannot be exploited — the
--    function refuses to run for any caller whose JWT role isn't
--    `service_role`, independent of what the ACL says.
--
-- Scope discipline: touches ONLY this one function (its body + its
-- grants). Does not touch consume_ai_chat_credit/refund_ai_chat_credit
-- (already correctly self-scoped via auth.uid()), does not touch any
-- portfolio RPC, Master Brain table/function, Signal/Radar/Decision
-- table, or any RLS policy.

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
  if auth.role() is distinct from 'service_role' then
    raise exception 'Not authorized';
  end if;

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

comment on function public.grant_ai_chat_credits is
  'Infrastructure only — no plan/tier amounts decided here. Callable only via the service-role client: enforced BOTH by grant (service_role only, explicitly revoked from public/anon/authenticated) AND internally (rejects any caller whose auth.role() is not service_role, so a future grant drift cannot reopen this). Until a future subscription phase wires a real caller.';

revoke execute on function public.grant_ai_chat_credits(uuid, integer, text)
  from public, anon, authenticated;

grant execute on function public.grant_ai_chat_credits(uuid, integer, text)
  to service_role;
