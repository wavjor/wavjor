import "server-only";
import { resolveSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { AiChatCreditStatus } from "@/features/ai-chat/types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Ask Wavjor's credit balance/consume/refund layer — the ONLY AI surface in
 * this app gated by credits (Personal Intelligence, Personal AI Briefing,
 * Asset/Portfolio AI analysis, and Smart Alerts remain ungated). Every
 * write here goes through `consume_ai_chat_credit`/`refund_ai_chat_credit`
 * (`supabase/migrations/20260803000000_ai_chat_credits_and_conversations.sql`)
 * — `security definer` Postgres functions that derive identity from
 * `auth.uid()` internally, never from a parameter, so a single atomic
 * `UPDATE ... WHERE balance >= amount` is what actually prevents two
 * concurrent requests from both spending the same last credit — this
 * module is a thin, race-free wrapper around that, not a second
 * implementation of the check.
 */

/** Dev-preview has no real `ai_chat_credits` row (no real user id to key one on) — reports a firm 0 rather than a fabricated balance, consistent with Ask Wavjor being unavailable in preview (see `features/ai-chat/actions.ts`). */
export async function getAiChatCreditBalance(): Promise<AiChatCreditStatus | null> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { balance: 0, lifetimeUsed: 0 } : null;
  }

  const { data } = await supabase
    .from("ai_chat_credits")
    .select("balance, lifetime_used")
    .eq("user_id", user.id)
    .maybeSingle();

  return {
    balance: data?.balance ?? 0,
    lifetimeUsed: data?.lifetime_used ?? 0,
  };
}

export type ConsumeCreditResult = { success: boolean; balance: number };

/**
 * Accepts the caller's already-resolved `supabase` client rather than
 * calling `resolveSession()` itself — this is always invoked from within
 * one already-authenticated action (`sendChatMessageAction`), so threading
 * the existing session-scoped client avoids a redundant re-resolve within
 * the same request.
 */
export async function consumeAiChatCredit(
  supabase: SupabaseServerClient,
  amount = 1,
  reason?: string,
): Promise<ConsumeCreditResult> {
  const { data, error } = await supabase.rpc("consume_ai_chat_credit", {
    p_amount: amount,
    p_reason: reason ?? null,
    p_chat_message_id: null,
  });

  if (error || !data || data.length === 0) {
    return { success: false, balance: 0 };
  }

  const row = data[0];
  return { success: row.success, balance: row.balance };
}

/** The companion to `consumeAiChatCredit` — called when AI processing fails after a credit was already consumed for the same request, so a transient failure never permanently costs the user a credit. Returns `null` (rather than throwing) on failure so a refund failure can't itself crash the caller's error-handling path. */
export async function refundAiChatCredit(
  supabase: SupabaseServerClient,
  amount = 1,
  reason?: string,
): Promise<number | null> {
  const { data, error } = await supabase.rpc("refund_ai_chat_credit", {
    p_amount: amount,
    p_reason: reason ?? null,
    p_chat_message_id: null,
  });

  if (error || typeof data !== "number") {
    return null;
  }

  return data;
}
