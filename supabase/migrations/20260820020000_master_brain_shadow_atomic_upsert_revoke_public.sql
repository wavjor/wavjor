-- Master Brain Phase 3.2 — correct an execute-privilege gap discovered
-- during remote verification of Phase 3.1's atomic shadow upsert RPC.
--
-- FINDING: Phase 3.1's migration (20260820010000) assumed, based on
-- `grant_ai_chat_credits`'s own doc comment, that this project's default
-- privilege posture already denies PUBLIC execute on newly created
-- public-schema functions, and therefore added only an explicit `grant
-- ... to service_role` with no accompanying `revoke`. Live ACL inspection
-- against the linked project (Phase 3.2, pre-testing verification) proved
-- that assumption FALSE: this project's actual default privileges grant
-- EXECUTE on new `public` schema functions to `anon`, `authenticated`,
-- and `service_role` alike (confirmed identical for the pre-existing
-- `grant_ai_chat_credits` function too — a separate, pre-existing
-- condition this migration does not touch or attempt to fix, since that
-- function is out of this migration's scope and any change to it is a
-- separate decision for a human to make).
--
-- FIX: explicitly revoke EXECUTE on `upsert_master_brain_shadow_setup_state`
-- from `public`, `anon`, and `authenticated` — `service_role` keeps it
-- (unaffected by this revoke; re-stated by the grant below defensively,
-- since a bare revoke touching only public/anon/authenticated should
-- already leave service_role's own explicit grant intact, but restating
-- it costs nothing and removes any doubt).
--
-- Scope discipline unchanged from Phase 3.1: this migration touches ONLY
-- this one function's privileges. No table is altered, no RLS is
-- touched, no other function's grants are changed.

revoke execute on function public.upsert_master_brain_shadow_setup_state(
  text, text, text, smallint, text, text, text, jsonb, timestamptz
) from public, anon, authenticated;

grant execute on function public.upsert_master_brain_shadow_setup_state(
  text, text, text, smallint, text, text, text, jsonb, timestamptz
) to service_role;
