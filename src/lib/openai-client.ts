import "server-only";
import { serverEnv } from "@/lib/env.server";

const OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
/** The only fallback if `OPENAI_CHAT_MODEL` is unset — see that env var's own doc comment in `env.server.ts`. Chosen for this phase's real-activation pass as the reasoning/quality-vs-cost balance point (see `.env.example`); not hardcoded anywhere else. */
const DEFAULT_MODEL = "gpt-5.4-mini";
const REQUEST_TIMEOUT_MS = 20_000;
/** Cost/verbosity control (Phase 5 real-activation pass): bounds a single Ask Wavjor turn's completion length regardless of how verbose the model would otherwise be. Generous enough for a short answer + up to 5 short key points/warnings/related assets, deliberately not large enough for a runaway multi-paragraph response. */
const DEFAULT_MAX_OUTPUT_TOKENS = 600;

/** Thrown for a configuration problem — no key at all (before any network call), or the API itself rejecting the configured key (401/403). Both mean "this deployment's OpenAI setup is wrong," not "OpenAI is having a bad moment," so callers/logs can tell the two apart. */
export class OpenAiConfigError extends Error {}

/** Thrown for anything that goes wrong once a request is actually attempted and reaches/fails at OpenAI's service (network failure, timeout, rate limiting, a bad request, a 5xx, an unreadable/malformed body) — always a short, user-safe message; the real cause (status code, response body, raw exception) is logged server-side via `console.error`, never surfaced to the caller. */
export class OpenAiRequestError extends Error {}

type OpenAiChatMessage = { role: "system" | "user"; content: string };

type OpenAiJsonSchemaSpec = {
  name: string;
  schema: Record<string, unknown>;
};

/**
 * Thin `fetch`-based client for a single JSON-mode chat completion call — no
 * `openai` SDK dependency added, since this is the only call shape Ask
 * Wavjor needs and this app already has a server-only-`fetch` convention for
 * third-party APIs (`lib/market-data.ts`'s FMP calls). Never invoked unless
 * `AI_PROVIDER=openai` (`features/ai-analysis/service.ts`'s `getProvider()`).
 * Exercised in tests only via a mocked `global.fetch` (see
 * `openai-client.test.ts`/`openai-provider.test.ts`) — this module itself
 * never makes a real network call during development/CI.
 *
 * `OPENAI_API_KEY` is read once per call, only here, only server-side
 * (`import "server-only"` above is a build-time guard — importing this file
 * from a Client Component fails the build rather than leaking the key into
 * a bundle). Never logged, never included in a thrown error message.
 *
 * One call = one request: no retry loop of any kind lives here. A transient
 * failure (timeout, 429, 5xx) surfaces as a single `OpenAiRequestError`,
 * which `sendChatMessageAction`'s existing catch/refund path already turns
 * into a refunded credit + a user-facing "try again" message — retrying
 * automatically here would risk a silent multi-call cost spike per user
 * message, which this phase explicitly rules out.
 */
export async function callOpenAiJson(params: {
  systemPrompt: string;
  messages: OpenAiChatMessage[];
  jsonSchema: OpenAiJsonSchemaSpec;
  maxOutputTokens?: number;
}): Promise<unknown> {
  const apiKey = serverEnv.OPENAI_API_KEY;
  if (!apiKey) {
    throw new OpenAiConfigError(
      "OPENAI_API_KEY is not configured. Set AI_PROVIDER=deterministic (the default) or configure an API key before selecting the openai provider.",
    );
  }
  const model = serverEnv.OPENAI_CHAT_MODEL ?? DEFAULT_MODEL;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: params.systemPrompt }, ...params.messages],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: params.jsonSchema.name,
            strict: true,
            schema: params.jsonSchema.schema,
          },
        },
        max_completion_tokens: params.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    const isTimeout = error instanceof Error && error.name === "AbortError";
    console.error(
      isTimeout ? "[openai-client] request timed out" : "[openai-client] request failed",
      error,
    );
    throw new OpenAiRequestError(
      isTimeout
        ? "Ask Wavjor's AI provider took too long to respond."
        : "Ask Wavjor's AI provider is temporarily unavailable.",
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("[openai-client] non-OK response", response.status, body);

    // Differentiated by status code (Phase 5 real-activation pass) so a bad
    // key (401/403) reads as a config problem, a rate limit (429) reads as
    // "try again shortly" rather than a generic failure, and a request the
    // API itself rejected (400) doesn't get conflated with a transient
    // outage (5xx) — every branch still returns a short, user-safe message,
    // never the raw response body captured above (that only goes to the log).
    if (response.status === 401 || response.status === 403) {
      throw new OpenAiConfigError("Ask Wavjor's AI provider rejected the configured credentials.");
    }
    if (response.status === 429) {
      throw new OpenAiRequestError(
        "Ask Wavjor's AI provider is receiving too many requests right now — please try again shortly.",
      );
    }
    if (response.status === 400) {
      throw new OpenAiRequestError("Ask Wavjor's AI provider couldn't process this request.");
    }
    throw new OpenAiRequestError("Ask Wavjor's AI provider is temporarily unavailable.");
  }

  let payload: { choices?: { message?: { content?: string } }[] };
  try {
    payload = await response.json();
  } catch (error) {
    console.error("[openai-client] invalid JSON body", error);
    throw new OpenAiRequestError("Ask Wavjor's AI provider returned an unreadable response.");
  }

  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new OpenAiRequestError("Ask Wavjor's AI provider returned an empty response.");
  }

  try {
    return JSON.parse(content);
  } catch (error) {
    console.error("[openai-client] model returned non-JSON content", error);
    throw new OpenAiRequestError("Ask Wavjor's AI provider returned a malformed response.");
  }
}

export const OPENAI_DEFAULT_MODEL = DEFAULT_MODEL;
