"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Send, Sparkles, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  getOrCreateActiveChatConversationAction,
  sendChatMessageAction,
} from "@/features/ai-chat/actions";
import { MAX_CHAT_MESSAGE_LENGTH } from "@/features/ai-chat/schema";
import type { AiChatCreditStatus, AiChatMessage } from "@/features/ai-chat/types";

/**
 * `variant="ai"` (gold) for the normal balance, `variant="destructive"` for
 * exhausted — deliberately not `variant="loss"`: that preset is reserved for
 * financial profit/loss pills elsewhere in the app (see `badge.tsx`), and a
 * "no chat credits" state isn't a financial loss, just an AI-usage limit.
 */
function CreditIndicator({ credits }: { credits: AiChatCreditStatus | null }) {
  if (!credits) {
    return <Badge variant="outline">Credits: —</Badge>;
  }
  if (credits.balance <= 0) {
    return <Badge variant="destructive">No Chat credits remaining</Badge>;
  }
  return <Badge variant="ai">Credits: {credits.balance}</Badge>;
}

/**
 * Phase 5: renders the structured extras (`AiChatMessageMetadata`) an
 * assistant message may carry, alongside its plain `content` bubble.
 * `keyPoints` only renders as a separate bullet list when there's more than
 * one — a single key point would just repeat the answer bubble verbatim,
 * which is redundant rather than informative. `relatedAssets` renders as
 * small outline badges (ticker symbols only, never a trade suggestion).
 * `warnings` always has at least one entry (every provider guarantees this,
 * see `aiChatResponseSchema`) — shown as a single muted caveat line, not a
 * blocking/alarming banner, since it's a standing disclaimer, not an error.
 */
function AssistantExtras({ message }: { message: AiChatMessage }) {
  const metadata = message.metadata;
  if (!metadata) return null;

  return (
    <div className="flex max-w-[85%] flex-col gap-1.5 pl-1">
      {metadata.keyPoints.length > 1 && (
        <ul className="text-muted-foreground list-disc space-y-0.5 pl-4 text-xs">
          {metadata.keyPoints.map((point, index) => (
            <li key={index}>{point}</li>
          ))}
        </ul>
      )}
      {metadata.relatedAssets.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {metadata.relatedAssets.map((symbol) => (
            <Badge key={symbol} variant="outline" className="text-[10px]">
              {symbol}
            </Badge>
          ))}
        </div>
      )}
      {metadata.warnings.length > 0 && (
        <p className="text-muted-foreground flex items-start gap-1 text-[11px]">
          <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
          {metadata.warnings[0]}
        </p>
      )}
    </div>
  );
}

function MessageBubble({ message }: { message: AiChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={cn("flex flex-col gap-1", isUser ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
          isUser ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
        )}
      >
        {message.content}
      </div>
      {!isUser && <AssistantExtras message={message} />}
    </div>
  );
}

function TypingIndicator() {
  return (
    <div className="flex justify-start" aria-live="polite" aria-label="Ask Wavjor is responding">
      <div className="bg-muted flex items-center gap-1.5 rounded-2xl px-4 py-3">
        <span className="bg-gold size-1.5 animate-pulse rounded-full" />
        <span className="bg-gold size-1.5 animate-pulse rounded-full [animation-delay:150ms]" />
        <span className="bg-gold size-1.5 animate-pulse rounded-full [animation-delay:300ms]" />
      </div>
    </div>
  );
}

/**
 * Ask Wavjor (Personal Intelligence V2 Phase 4-5) — a minimal chat
 * interface. Deterministic provider by default; production-ready for
 * `AI_PROVIDER=openai` once a real key is configured (see
 * `features/ai-analysis/providers/openai-provider.ts`) — this component
 * never knows or cares which provider answered. Phase 5 stopped sourcing
 * portfolio/watchlist data from the client for the AI context at all
 * (`sendChatMessageAction` now derives it server-side from the database,
 * see that action's own doc comment) — this panel only ever sends the
 * conversation id and the user's typed text. The credit balance shown here
 * always comes from the server response — the send button being disabled
 * at zero credits is a UX convenience only; `sendChatMessageAction`
 * enforces the real check server-side regardless of client state.
 */
export function AskWavjorPanel({ className }: { className?: string } = {}) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [credits, setCredits] = useState<AiChatCreditStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let cancelled = false;
    getOrCreateActiveChatConversationAction().then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setLoadError(result.error);
      } else {
        setConversationId(result.conversation.id);
        setMessages(result.messages);
        setCredits(result.credits);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isSending]);

  // Auto-grow the composer with content (capped by the max-h below, which
  // switches to a scrollbar past that point) instead of a fixed single line.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const hasCredits = credits !== null && credits.balance > 0;
  const canSend =
    !isSending && !isLoading && !!conversationId && hasCredits && draft.trim().length > 0;

  async function handleSend() {
    if (!conversationId || !draft.trim() || isSending) return;
    const content = draft.trim();
    setDraft("");
    setIsSending(true);
    setSendError(null);

    const result = await sendChatMessageAction({ conversationId, content });

    if ("error" in result) {
      setSendError(result.error);
      setDraft(content);
      // The server is the source of truth for credits — if it told us we're
      // out, reflect that immediately instead of waiting for a page reload.
      if (result.code === "insufficient_credits") {
        setCredits((current) => (current ? { ...current, balance: 0 } : current));
      }
    } else {
      setMessages((current) => [...current, result.userMessage, result.assistantMessage]);
      setCredits((current) => (current ? { ...current, balance: result.balance } : current));
    }
    setIsSending(false);
    // Restore focus so the user can keep typing without clicking back in —
    // works for both outcomes, same as the retry path below.
    textareaRef.current?.focus();
  }

  return (
    <Card className={cn("bg-card/70 shadow-md backdrop-blur-xl", className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
            Ask Wavjor
          </CardTitle>
          <CardDescription>Your personal financial intelligence assistant.</CardDescription>
        </div>
        <CreditIndicator credits={credits} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isLoading ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="ml-auto h-10 w-2/3" />
          </div>
        ) : loadError ? (
          <EmptyState icon={Sparkles} title="Ask Wavjor is unavailable" description={loadError} />
        ) : (
          <>
            <div
              ref={scrollRef}
              aria-live="polite"
              aria-relevant="additions"
              className="flex max-h-80 min-h-32 flex-col gap-3 overflow-y-auto pr-1"
            >
              {messages.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title="Ask about your portfolio, watchlist, or today's activity"
                  description='Try "What is happening in my portfolio?" or "What should I pay attention to today?"'
                />
              ) : (
                messages.map((message) => <MessageBubble key={message.id} message={message} />)
              )}
              {isSending && <TypingIndicator />}
            </div>

            {sendError && (
              <div className="flex items-center justify-between gap-2">
                <p className="text-loss text-xs">{sendError}</p>
                {draft.trim().length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 shrink-0 gap-1 px-2 text-xs"
                    onClick={handleSend}
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                    Retry
                  </Button>
                )}
              </div>
            )}

            <div className="flex flex-col gap-1">
              <div className="flex items-end gap-2">
                <Textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder={
                    hasCredits
                      ? "Ask anything about your portfolio... (Enter to send, Shift+Enter for a new line)"
                      : "No Chat credits remaining"
                  }
                  disabled={isSending || !hasCredits}
                  maxLength={MAX_CHAT_MESSAGE_LENGTH}
                  rows={1}
                  className="max-h-32 py-1.5"
                  aria-label="Ask Wavjor a question"
                />
                <Button
                  onClick={handleSend}
                  disabled={!canSend}
                  size="icon"
                  className="shrink-0"
                  aria-label="Send message"
                >
                  <Send className="size-4" aria-hidden="true" />
                </Button>
              </div>
              {draft.length > MAX_CHAT_MESSAGE_LENGTH * 0.8 && (
                <span
                  className={cn(
                    "text-muted-foreground self-end text-[11px] tabular-nums",
                    draft.length >= MAX_CHAT_MESSAGE_LENGTH && "text-loss",
                  )}
                >
                  {draft.length}/{MAX_CHAT_MESSAGE_LENGTH}
                </span>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
