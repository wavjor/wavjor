"use server";

import { resolveSession } from "@/lib/session";
import { aiChatMessageMetadataSchema, sendChatMessageSchema } from "@/features/ai-chat/schema";
import {
  consumeAiChatCredit,
  getAiChatCreditBalance,
  refundAiChatCredit,
} from "@/features/ai-chat/credits";
import {
  getPersonalIntelligenceContext,
  getServerPersonalSummaryInput,
} from "@/features/personal-intelligence/service";
import { buildAskWavjorIntelligenceBundle } from "@/features/intelligence-engine/service";
import { buildAskIntelligenceContext } from "@/features/ai-chat/intelligence-context";
import { applyAskResponseTrustGuard } from "@/features/ai-chat/trust-guard";
import { getCompressedMemoryForUser } from "@/features/memory-engine/integration";
import { chatPersonalIntelligenceAction } from "@/features/ai-analysis/actions";
import type {
  AiChatConversation,
  AiChatCreditStatus,
  AiChatMessage,
  AiChatMessageMetadata,
  ChatMessageRole,
} from "@/features/ai-chat/types";

/** One Ask Wavjor message currently costs this many credits. Not user-configurable and not plan-dependent yet — a future subscription phase may vary this per plan/message type, but the amount itself is out of scope here (see the migration's own "no amounts decided" note). */
const CHAT_CREDIT_COST = 1;

/** A hard ceiling on how large a single conversation can grow — bounds worst-case row scans/UI render size, independent of credits (which bound spend, not storage). */
const MAX_MESSAGES_PER_CONVERSATION = 100;

/** Truncated first-message preview used as a conversation's display title once one exists. */
const CONVERSATION_TITLE_LENGTH = 60;

type ChatMessageRow = {
  id: string;
  conversation_id: string;
  role: ChatMessageRole;
  content: string;
  metadata: unknown;
  created_at: string;
};

/** See `aiChatMessageMetadataSchema`'s own doc comment — a row that fails this re-check degrades to `null` metadata rather than throwing, so one malformed stored row can never break loading the rest of a conversation. */
function parseChatMessageMetadata(raw: unknown): AiChatMessageMetadata | null {
  if (raw == null) return null;
  const parsed = aiChatMessageMetadataSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function toAiChatMessage(row: ChatMessageRow): AiChatMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    metadata: parseChatMessageMetadata(row.metadata),
    createdAt: row.created_at,
  };
}

/**
 * Loads the user's most recently active conversation (creating one if none
 * exists yet) plus its message history and current credit balance — one
 * round-trip for the panel's initial load, rather than three separate
 * client fetches. This is intentionally a single active thread, not a
 * conversation list/switcher — matches the "minimal Ask Wavjor interface"
 * scope for this phase.
 */
export async function getOrCreateActiveChatConversationAction(): Promise<
  | { error: string }
  | {
      success: true;
      conversation: AiChatConversation;
      messages: AiChatMessage[];
      credits: AiChatCreditStatus;
    }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return {
      error: isPreview ? "Ask Wavjor isn't available in preview mode." : "Not authenticated.",
    };
  }

  const { data: existing } = await supabase
    .from("ai_chat_conversations")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let conversationRow = existing;
  if (!conversationRow) {
    const { data: created, error } = await supabase
      .from("ai_chat_conversations")
      .insert({ user_id: user.id })
      .select("*")
      .single();
    if (error || !created) {
      return { error: error?.message ?? "Couldn't start a new conversation." };
    }
    conversationRow = created;
  }

  const { data: messageRows } = await supabase
    .from("ai_chat_messages")
    .select("*")
    .eq("conversation_id", conversationRow.id)
    .order("created_at", { ascending: true });

  const credits = (await getAiChatCreditBalance()) ?? { balance: 0, lifetimeUsed: 0 };

  return {
    success: true,
    conversation: {
      id: conversationRow.id,
      title: conversationRow.title,
      createdAt: conversationRow.created_at,
      updatedAt: conversationRow.updated_at,
    },
    messages: (messageRows ?? []).map(toAiChatMessage),
    credits,
  };
}

/**
 * The full Ask Wavjor send flow, in the order specified for this phase:
 * resolveSession() → validate conversation ownership → message-count cap →
 * atomic credit consume → persist user message → build controlled context
 * (server-side only, see `getServerPersonalSummaryInput()` in
 * `features/personal-intelligence/service.ts`) → call AiProvider → persist
 * assistant response. Any failure from "persist user message" onward
 * triggers a credit refund, so a transient failure (a save error, a
 * malformed/invalid AI response, or a real provider timeout/rate-limit)
 * never permanently costs the user a credit — matches this phase's
 * "consume → AI processing → success keeps it consumed, failure refunds it"
 * requirement. `input` deliberately doesn't accept a client-supplied
 * context (Phase 5 fix) — only `conversationId`/`content` cross the
 * client/server boundary here.
 */
export async function sendChatMessageAction(input: {
  conversationId: string;
  content: string;
}): Promise<
  | { error: string; code?: "insufficient_credits" }
  | { success: true; userMessage: AiChatMessage; assistantMessage: AiChatMessage; balance: number }
> {
  const parsed = sendChatMessageSchema.safeParse({
    conversationId: input.conversationId,
    content: input.content,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid message." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return {
      error: isPreview ? "Ask Wavjor isn't available in preview mode." : "Not authenticated.",
    };
  }

  const { data: conversation } = await supabase
    .from("ai_chat_conversations")
    .select("id, title")
    .eq("id", parsed.data.conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!conversation) {
    return { error: "Conversation not found." };
  }

  const { count: existingMessageCount } = await supabase
    .from("ai_chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("conversation_id", parsed.data.conversationId);
  if ((existingMessageCount ?? 0) >= MAX_MESSAGES_PER_CONVERSATION) {
    return {
      error: "This conversation has reached its message limit — start a new one to continue.",
    };
  }

  const consumeResult = await consumeAiChatCredit(supabase, CHAT_CREDIT_COST, "ask_wavjor_message");
  if (!consumeResult.success) {
    return { error: "No Chat credits remaining.", code: "insufficient_credits" };
  }

  try {
    const { data: userMessageRow, error: userMessageError } = await supabase
      .from("ai_chat_messages")
      .insert({
        conversation_id: parsed.data.conversationId,
        user_id: user.id,
        role: "user",
        content: parsed.data.content,
      })
      .select("*")
      .single();
    if (userMessageError || !userMessageRow) {
      console.error("[ai-chat] failed to persist user message", userMessageError);
      throw new Error("Couldn't save your message.");
    }

    if (!conversation.title) {
      await supabase
        .from("ai_chat_conversations")
        .update({ title: parsed.data.content.slice(0, CONVERSATION_TITLE_LENGTH) })
        .eq("id", conversation.id);
    }

    const personalContextInput = await getServerPersonalSummaryInput();
    if (!personalContextInput) {
      throw new Error("Couldn't load your portfolio/watchlist data.");
    }
    // Phase 3C Sprint 2 — never throws (see `getCompressedMemoryForUser`'s
    // own doc comment), so a Memory Engine failure never blocks Ask Wavjor.
    // Phase 4C — fetched before `buildIntelligenceContextSummaries` (rather
    // than in parallel with it) because that call now peeks the Reasoning
    // Engine's cache using this SAME `CompressedMemoryContext`; a different
    // one would compute a different cache fingerprint and silently miss a
    // real cached `ReasoningResult`.
    const compressedMemory = await getCompressedMemoryForUser(user.id, new Date().toISOString());
    // Phase 5I — ONE engine run produces both the compressed summaries and
    // the Fusion situations (`buildAskWavjorIntelligenceBundle` — identical
    // provider/engine cost to the previous `buildIntelligenceContextSummaries`
    // call, never a second fact build). The raw `FusedSituation`s are handed
    // ONLY to the deterministic adapter below; they are never spread into
    // the provider-facing context themselves.
    const [baseContext, intelligenceBundle] = await Promise.all([
      getPersonalIntelligenceContext(personalContextInput),
      buildAskWavjorIntelligenceBundle(personalContextInput, compressedMemory),
    ]);
    // Deterministic, question-aware selection + plain-language translation
    // (`ai-chat/intelligence-context.ts`) — zero LLM involvement; Fusion
    // being unavailable simply yields no `situations`, and the chat degrades
    // to exactly the pre-5I context.
    const askIntelligence = buildAskIntelligenceContext({
      fusedSituations: intelligenceBundle.fusedSituations,
      meta: intelligenceBundle.fusionMeta,
      question: parsed.data.content,
    });
    const context = {
      ...baseContext,
      ...intelligenceBundle.summaries,
      situations: askIntelligence.situations,
      dataLimitations: askIntelligence.dataLimitations,
      memoryContext: compressedMemory.facts.map((fact) => fact.text),
    };
    const chatResult = await chatPersonalIntelligenceAction(context, parsed.data.content);
    if ("error" in chatResult) {
      throw new Error(chatResult.error);
    }

    // Phase 5 audit fix — a deterministic, zero-LLM structural backstop
    // over the already-generated response, gated on the SAME
    // `askIntelligence` context the provider itself received. Never
    // throws (fails safe to the original response internally); adds no
    // provider/LLM call and no I/O.
    const { response: guardedResponse } = applyAskResponseTrustGuard(
      chatResult.response,
      askIntelligence,
    );
    const { answer, keyPoints, relatedAssets, warnings, confidence, provider, model } =
      guardedResponse;

    const { data: assistantMessageRow, error: assistantMessageError } = await supabase
      .from("ai_chat_messages")
      .insert({
        conversation_id: parsed.data.conversationId,
        user_id: user.id,
        role: "assistant",
        content: answer,
        metadata: { keyPoints, relatedAssets, warnings, confidence, provider, model },
      })
      .select("*")
      .single();
    if (assistantMessageError || !assistantMessageRow) {
      console.error("[ai-chat] failed to persist assistant message", assistantMessageError);
      throw new Error("Couldn't save the response.");
    }

    return {
      success: true,
      userMessage: toAiChatMessage(userMessageRow),
      assistantMessage: toAiChatMessage(assistantMessageRow),
      balance: consumeResult.balance,
    };
  } catch (error) {
    // Every throw above this catch is already a short, user-safe message
    // (our own strings, or `chatResult.error` — itself already sanitized by
    // `chatPersonalIntelligenceAction`/`service.ts`, which never let a raw
    // provider/database error escape either). Logging the full error here
    // keeps a real server-side trail without ever surfacing internals to
    // the client.
    console.error("[ai-chat] sendChatMessageAction failed after credit consumption", error);
    await refundAiChatCredit(supabase, CHAT_CREDIT_COST, "ai_processing_failed");
    return {
      error:
        error instanceof Error
          ? `${error.message} Your credit was refunded.`
          : "Ask Wavjor couldn't respond right now. Your credit was refunded.",
    };
  }
}
