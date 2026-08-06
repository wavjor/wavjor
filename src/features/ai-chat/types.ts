export type ChatMessageRole = "user" | "assistant" | "system";

/**
 * Phase 5: the structured extras from an assistant turn's `AiChatResponse`
 * (`features/ai-analysis/types.ts`), persisted alongside `content` (which
 * still holds just `answer`, unchanged) so a reloaded conversation renders
 * the same key points/related assets/warnings/confidence it showed live,
 * not a degraded plain-text-only version. Always `null` on user messages —
 * only an assistant turn has a provider-produced response to store.
 */
export type AiChatMessageMetadata = {
  keyPoints: string[];
  relatedAssets: string[];
  warnings: string[];
  confidence: number;
  provider: "deterministic" | "openai";
  model: string | null;
};

export type AiChatMessage = {
  id: string;
  conversationId: string;
  role: ChatMessageRole;
  content: string;
  metadata: AiChatMessageMetadata | null;
  createdAt: string;
};

export type AiChatConversation = {
  id: string;
  title: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Server-authoritative only — never stored in Zustand/localStorage as a source of truth. See `features/ai-chat/credits.ts`. */
export type AiChatCreditStatus = {
  balance: number;
  lifetimeUsed: number;
};
