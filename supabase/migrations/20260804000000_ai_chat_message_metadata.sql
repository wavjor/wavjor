-- Personal Intelligence V2 Phase 5: Ask Wavjor structured response metadata.
--
-- Phase 4's ai_chat_messages only ever stored the plain-text answer
-- (`content`). Phase 5 made `AiChatResponse` structured (key points/related
-- assets/warnings/confidence, see `features/ai-analysis/types.ts`) so a
-- reloaded conversation can render the same structured extras it showed
-- live, instead of silently degrading to plain text on refresh. `content`
-- itself is unchanged (still just the answer text, still capped at 4000
-- chars by its existing check constraint) — this only adds a place to keep
-- the extras that came with it.
--
-- Nullable, no default needed: every pre-existing row (and every user-role
-- row, which never has provider-produced extras to store) simply has
-- metadata = null, which the application layer already treats as "no
-- structured extras available" (see `features/ai-chat/actions.ts`'s
-- `parseChatMessageMetadata`) — no backfill required, unlike the
-- onboarding_complete flag's backfill migration.

alter table public.ai_chat_messages
  add column metadata jsonb;

comment on column public.ai_chat_messages.metadata is 'Structured AiChatResponse extras (keyPoints/relatedAssets/warnings/confidence/provider/model) for assistant-role messages; always null for user-role messages. Written only by sendChatMessageAction from an already aiChatResponseSchema-validated AiChatResponse — never trusted blindly on read either (see aiChatMessageMetadataSchema in features/ai-chat/schema.ts).';
