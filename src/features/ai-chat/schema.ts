import { z } from "zod";

/** Well under the database's hard 4000-char backstop (`ai_chat_messages.content` check constraint) — this is the practical, user-facing limit for a single chat turn. */
export const MAX_CHAT_MESSAGE_LENGTH = 2000;

/**
 * Phase 5: validates `ai_chat_messages.metadata` (jsonb) when reading a row
 * back — this app's own code is what writes this column
 * (`sendChatMessageAction`, from an already-`aiChatResponseSchema`-validated
 * `AiChatResponse`), but a stored value is still just untrusted JSON once it
 * round-trips through the database, so it's re-checked on the way out
 * rather than cast blindly. A row that fails this (should never happen in
 * practice) degrades to `metadata: null` — the message still renders with
 * its plain `content`, just without the structured extras — rather than
 * crashing the whole conversation load.
 */
export const aiChatMessageMetadataSchema = z.object({
  keyPoints: z.array(z.string()).max(5),
  relatedAssets: z.array(z.string()).max(5),
  warnings: z.array(z.string()).max(5),
  confidence: z.number().min(0).max(100),
  provider: z.enum(["deterministic", "openai"]),
  model: z.string().nullable(),
});

export const sendChatMessageSchema = z.object({
  conversationId: z.string().uuid(),
  content: z
    .string()
    .trim()
    .min(1, "Message can't be empty.")
    .max(MAX_CHAT_MESSAGE_LENGTH, `Message can't exceed ${MAX_CHAT_MESSAGE_LENGTH} characters.`),
});
export type SendChatMessageInput = z.infer<typeof sendChatMessageSchema>;

export const conversationIdSchema = z.object({
  conversationId: z.string().uuid(),
});
export type ConversationIdInput = z.infer<typeof conversationIdSchema>;
