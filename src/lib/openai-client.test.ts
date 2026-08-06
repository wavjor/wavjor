import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * All tests here use a mocked `global.fetch` — no real network call is ever
 * made, matching this phase's explicit "don't run a real OpenAI request"
 * constraint. `serverEnv`/`callOpenAiJson` are re-imported fresh per test
 * (`vi.resetModules` + dynamic `import()`) since `serverEnv` parses
 * `process.env` once at module-load time, and several tests need different
 * env var combinations.
 */
describe("callOpenAiJson", () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = { ...originalEnv };
  });

  it("throws OpenAiConfigError before any network call when OPENAI_API_KEY is unset", async () => {
    delete process.env.OPENAI_API_KEY;
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiConfigError } = await import("@/lib/openai-client");

    await expect(
      callOpenAiJson({
        systemPrompt: "system",
        messages: [{ role: "user", content: "hi" }],
        jsonSchema: { name: "test", schema: {} },
      }),
    ).rejects.toBeInstanceOf(OpenAiConfigError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends system prompt, context, and question as three separate messages (never concatenated)", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    let capturedBody: Record<string, unknown> | null = null;

    global.fetch = vi.fn(async (_url, init) => {
      capturedBody = JSON.parse((init as RequestInit).body as string);
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ answer: "ok" }) } }],
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const { callOpenAiJson } = await import("@/lib/openai-client");

    await callOpenAiJson({
      systemPrompt: "SYSTEM_INSTRUCTIONS",
      messages: [
        { role: "system", content: "CONTEXT_DATA" },
        { role: "user", content: "USER_QUESTION" },
      ],
      jsonSchema: { name: "test", schema: { type: "object" } },
    });

    expect(capturedBody).not.toBeNull();
    const messages = (capturedBody as unknown as { messages: { role: string; content: string }[] })
      .messages;
    expect(messages).toHaveLength(3);
    expect(messages[0]).toEqual({ role: "system", content: "SYSTEM_INSTRUCTIONS" });
    expect(messages[1]).toEqual({ role: "system", content: "CONTEXT_DATA" });
    expect(messages[2]).toEqual({ role: "user", content: "USER_QUESTION" });
  });

  it("parses the model's JSON content out of the completion response", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ answer: "42" }) } }],
      }),
    })) as unknown as typeof fetch;

    const { callOpenAiJson } = await import("@/lib/openai-client");
    const result = await callOpenAiJson({
      systemPrompt: "s",
      messages: [{ role: "user", content: "q" }],
      jsonSchema: { name: "test", schema: {} },
    });

    expect(result).toEqual({ answer: "42" });
  });

  it("throws a clean OpenAiRequestError (not a raw fetch error) on a 5xx response", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      text: async () => "internal provider details that must not leak",
    })) as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiRequestError } = await import("@/lib/openai-client");

    const error = await callOpenAiJson({
      systemPrompt: "s",
      messages: [{ role: "user", content: "q" }],
      jsonSchema: { name: "test", schema: {} },
    }).catch((e) => e);

    expect(error).toBeInstanceOf(OpenAiRequestError);
    expect((error as Error).message).not.toContain("internal provider details");
  });

  it("throws OpenAiConfigError (not OpenAiRequestError) on a 401 — a rejected key is a config problem", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 401,
      text: async () => "invalid_api_key",
    })) as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiConfigError } = await import("@/lib/openai-client");

    await expect(
      callOpenAiJson({
        systemPrompt: "s",
        messages: [{ role: "user", content: "q" }],
        jsonSchema: { name: "test", schema: {} },
      }),
    ).rejects.toBeInstanceOf(OpenAiConfigError);
  });

  it("gives a distinct, user-friendly message on a 429 rate limit", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      text: async () => "rate_limit_exceeded",
    })) as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiRequestError } = await import("@/lib/openai-client");

    const error = await callOpenAiJson({
      systemPrompt: "s",
      messages: [{ role: "user", content: "q" }],
      jsonSchema: { name: "test", schema: {} },
    }).catch((e) => e);

    expect(error).toBeInstanceOf(OpenAiRequestError);
    expect((error as Error).message.toLowerCase()).toContain("too many requests");
  });

  it("throws OpenAiRequestError on a 400 bad request", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: false,
      status: 400,
      text: async () => "invalid request",
    })) as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiRequestError } = await import("@/lib/openai-client");

    await expect(
      callOpenAiJson({
        systemPrompt: "s",
        messages: [{ role: "user", content: "q" }],
        jsonSchema: { name: "test", schema: {} },
      }),
    ).rejects.toBeInstanceOf(OpenAiRequestError);
  });

  it("sends the default model (gpt-5.4-mini) and a bounded max_completion_tokens when unset", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    delete process.env.OPENAI_CHAT_MODEL;
    let capturedBody: { model: string; max_completion_tokens: number } | null = null;
    global.fetch = vi.fn(async (_url, init) => {
      capturedBody = JSON.parse((init as RequestInit).body as string);
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ answer: "ok" }) } }],
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const { callOpenAiJson } = await import("@/lib/openai-client");
    await callOpenAiJson({
      systemPrompt: "s",
      messages: [{ role: "user", content: "q" }],
      jsonSchema: { name: "test", schema: {} },
    });

    expect(capturedBody!.model).toBe("gpt-5.4-mini");
    expect(capturedBody!.max_completion_tokens).toBeGreaterThan(0);
    expect(capturedBody!.max_completion_tokens).toBeLessThanOrEqual(1000);
  });

  it("respects an explicit OPENAI_CHAT_MODEL override", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    process.env.OPENAI_CHAT_MODEL = "gpt-5.4-nano";
    let capturedBody: { model: string } | null = null;
    global.fetch = vi.fn(async (_url, init) => {
      capturedBody = JSON.parse((init as RequestInit).body as string);
      return {
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ answer: "ok" }) } }],
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const { callOpenAiJson } = await import("@/lib/openai-client");
    await callOpenAiJson({
      systemPrompt: "s",
      messages: [{ role: "user", content: "q" }],
      jsonSchema: { name: "test", schema: {} },
    });

    expect(capturedBody!.model).toBe("gpt-5.4-nano");
  });

  it("throws OpenAiRequestError when the model content isn't valid JSON", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "not json" } }] }),
    })) as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiRequestError } = await import("@/lib/openai-client");

    await expect(
      callOpenAiJson({
        systemPrompt: "s",
        messages: [{ role: "user", content: "q" }],
        jsonSchema: { name: "test", schema: {} },
      }),
    ).rejects.toBeInstanceOf(OpenAiRequestError);
  });

  it("throws OpenAiRequestError (never a raw network exception) when fetch itself rejects", async () => {
    process.env.OPENAI_API_KEY = "test-key";
    global.fetch = vi.fn(async () => {
      throw new Error("ECONNRESET");
    }) as unknown as typeof fetch;

    const { callOpenAiJson, OpenAiRequestError } = await import("@/lib/openai-client");

    await expect(
      callOpenAiJson({
        systemPrompt: "s",
        messages: [{ role: "user", content: "q" }],
        jsonSchema: { name: "test", schema: {} },
      }),
    ).rejects.toBeInstanceOf(OpenAiRequestError);
  });
});
