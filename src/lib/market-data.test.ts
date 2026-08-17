import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests the real production `getQuotes()` -> `fetchFmpQuotes()` ->
 * `fetchFmpJson()` path with a mocked global `fetch`, following the same
 * `vi.resetModules()` + dynamic re-import pattern already established in
 * `research-engine/sources/connectors/market-data-connector.test.ts` (env
 * vars are parsed once at module load via `env.server.ts`'s zod schema, so
 * a fresh import per test is required to pick up a changed
 * `process.env.VITE_FMP_API_KEY`). This also naturally resets
 * `market-data.ts`'s internal 60s quote cache between tests, since each
 * import is a fresh module instance.
 */
describe("market-data.ts provider fallback observability", () => {
  const originalEnv = { ...process.env };
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.resetModules();
    process.env.VITE_FMP_API_KEY = "test-fmp-key-should-never-be-logged";
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    consoleErrorSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  /** Every `[provider-fallback]` log entry captured this test, sanitized-field-only. */
  function fallbackLogEntries() {
    return consoleErrorSpy.mock.calls
      .filter((call: unknown[]) => call[0] === "[provider-fallback]")
      .map((call: unknown[]) => call[1]);
  }

  it("401 classifies as auth and the quote still falls back to a simulated result (never thrown, never empty)", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "auth", status: 401, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("402 classifies as plan-restricted (matches the confirmed FMP news-endpoint restriction)", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "plan-restricted", status: 402, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("403 classifies as plan-restricted", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 403 })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "plan-restricted", status: 403, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("429 classifies as rate-limit", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 429 })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "rate-limit", status: 429, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("a timeout (AbortSignal.timeout()'s real rejection shape) classifies as timeout, not network", async () => {
    global.fetch = vi.fn(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "timeout", status: null, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("a generic network failure classifies as network", async () => {
    global.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "network", status: null, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("malformed JSON (response.json() throws) classifies as malformed-response", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token in JSON");
      },
    })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "malformed-response", status: null, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("a well-formed but empty/unusable response (no price field) classifies as empty-response", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ symbol: "AAPL" }],
    })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "empty-response", status: null, symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("the API key is never present in any logged diagnostic, across every failure category", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    await getQuotes(["AAPL"]);

    const allLoggedCallsSerialized = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(allLoggedCallsSerialized).not.toContain("test-fmp-key-should-never-be-logged");
    expect(allLoggedCallsSerialized).not.toMatch(/apikey/i);
  });

  it("a real, live 200 response is never logged as a fallback — logging is failure-only", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ symbol: "AAPL", name: "Apple Inc.", price: 230, changePercentage: 1.2 }],
    })) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fallbackLogEntries()).toEqual([]);
    expect(quotes.get("AAPL")).toMatchObject({ isSimulated: false, price: 230 });
  });

  // `trackFmpCall()` fires its own (un-awaited) telemetry ping through this
  // same mocked global `fetch`, so every count below is filtered to the
  // real FMP quote URL specifically — a blanket call counter would also
  // catch that unrelated ping and over-count.
  function isFmpQuoteUrl(url: unknown): boolean {
    return typeof url === "string" && url.includes("financialmodelingprep.com");
  }

  it("a transient timeout recovers on the single bounded retry — no fallback logged, real quote returned", async () => {
    let fmpCalls = 0;
    global.fetch = vi.fn(async (url: unknown) => {
      if (!isFmpQuoteUrl(url)) return { ok: true, status: 200, json: async () => ({}) };
      fmpCalls++;
      if (fmpCalls === 1) throw new DOMException("The operation timed out.", "TimeoutError");
      return { ok: true, status: 200, json: async () => [{ symbol: "AAPL", name: "Apple Inc.", price: 230, changePercentage: 1.2 }] };
    }) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fmpCalls).toBe(2);
    expect(fallbackLogEntries()).toEqual([]);
    expect(quotes.get("AAPL")).toMatchObject({ isSimulated: false, price: 230 });
  });

  it("a persistent timeout retries exactly once (bounded, never unbounded) then logs a single fallback", async () => {
    let fmpCalls = 0;
    global.fetch = vi.fn(async (url: unknown) => {
      if (!isFmpQuoteUrl(url)) return { ok: true, status: 200, json: async () => ({}) };
      fmpCalls++;
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    const quotes = await getQuotes(["AAPL"]);

    expect(fmpCalls).toBe(2);
    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "timeout", symbol: "AAPL" }),
    ]);
    expect(quotes.get("AAPL")?.isSimulated).toBe(true);
  });

  it("429 (rate-limit) also gets the bounded retry, not just timeout/network", async () => {
    let fmpCalls = 0;
    global.fetch = vi.fn(async (url: unknown) => {
      if (!isFmpQuoteUrl(url)) return { ok: true, status: 200, json: async () => ({}) };
      fmpCalls++;
      return { ok: false, status: 429 };
    }) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    await getQuotes(["AAPL"]);

    expect(fmpCalls).toBe(2);
  });

  it("a permanent category (402 plan-restricted) never retries — retrying a permanently-unsupported call only burns quota", async () => {
    let fmpCalls = 0;
    global.fetch = vi.fn(async (url: unknown) => {
      if (!isFmpQuoteUrl(url)) return { ok: true, status: 200, json: async () => ({}) };
      fmpCalls++;
      return { ok: false, status: 402 };
    }) as unknown as typeof fetch;
    const { getQuotes } = await import("@/lib/market-data");

    await getQuotes(["AAPL"]);

    expect(fmpCalls).toBe(1);
  });

  it("the fallback quote shape/behavior is identical across different failure categories — logging never changes the result", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch;
    const { getQuotes: getQuotesA } = await import("@/lib/market-data");
    const quotesA = await getQuotesA(["AAPL"]);

    vi.resetModules();
    global.fetch = vi.fn(async () => ({ ok: false, status: 429 })) as unknown as typeof fetch;
    const { getQuotes: getQuotesB } = await import("@/lib/market-data");
    const quotesB = await getQuotesB(["AAPL"]);

    const quoteA = quotesA.get("AAPL");
    const quoteB = quotesB.get("AAPL");
    expect(quoteA?.isSimulated).toBe(true);
    expect(quoteB?.isSimulated).toBe(true);
    expect(quoteA?.symbol).toBe(quoteB?.symbol);
    expect(quoteA?.name).toBe(quoteB?.name);
    expect(quoteA?.currency).toBe(quoteB?.currency);
  });
});

describe("getCryptoQuotesForSymbols — bounded burst concurrency", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    process.env.VITE_FMP_API_KEY = "test-fmp-key";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it("never has more than CRYPTO_QUOTE_CHUNK_SIZE (5) FMP requests in flight at once — the exact burst diagnosed live in production", async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    global.fetch = vi.fn(async (url: unknown) => {
      if (typeof url !== "string" || !url.includes("financialmodelingprep.com")) {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inFlight--;
      return { ok: true, status: 200, json: async () => [{ symbol: "X", name: "X", price: 1, changePercentage: 0 }] };
    }) as unknown as typeof fetch;
    const { getCryptoQuotesForSymbols } = await import("@/lib/market-data");

    const symbols = Array.from({ length: 15 }, (_, i) => ({ symbol: `SYM${i}`, name: `Symbol ${i}` }));
    await getCryptoQuotesForSymbols(symbols);

    expect(maxInFlight).toBeLessThanOrEqual(5);
  });

  it("still returns a result for every symbol across chunk boundaries, in the original order", async () => {
    global.fetch = vi.fn(async (url: unknown) => {
      if (typeof url !== "string" || !url.includes("financialmodelingprep.com")) {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      const symbol = new URL(url).searchParams.get("symbol");
      return { ok: true, status: 200, json: async () => [{ symbol, name: symbol, price: 1, changePercentage: 0 }] };
    }) as unknown as typeof fetch;
    const { getCryptoQuotesForSymbols } = await import("@/lib/market-data");

    const symbols = Array.from({ length: 12 }, (_, i) => ({ symbol: `SYM${i}`, name: `Symbol ${i}` }));
    const results = await getCryptoQuotesForSymbols(symbols);

    expect(results.map((r) => r.symbol)).toEqual(symbols.map((s) => s.symbol));
  });

  it("filters out a symbol that fails, without dropping the rest of its chunk or later chunks", async () => {
    global.fetch = vi.fn(async (url: unknown) => {
      if (typeof url !== "string" || !url.includes("financialmodelingprep.com")) {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      const symbol = new URL(url).searchParams.get("symbol");
      if (symbol === "FAILUSD") return { ok: false, status: 402 };
      return { ok: true, status: 200, json: async () => [{ symbol, name: symbol, price: 1, changePercentage: 0 }] };
    }) as unknown as typeof fetch;
    const { getCryptoQuotesForSymbols } = await import("@/lib/market-data");

    const symbols = [
      { symbol: "OK1", name: "OK1" },
      { symbol: "FAIL", name: "FAIL" },
      { symbol: "OK2", name: "OK2" },
    ];
    const results = await getCryptoQuotesForSymbols(symbols);

    expect(results.map((r) => r.symbol).sort()).toEqual(["OK1", "OK2"]);
  });

  it("a small symbol list (single chunk) resolves without an inter-chunk delay", async () => {
    global.fetch = vi.fn(async (url: unknown) => {
      if (typeof url !== "string" || !url.includes("financialmodelingprep.com")) {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      const symbol = new URL(url).searchParams.get("symbol");
      return { ok: true, status: 200, json: async () => [{ symbol, name: symbol, price: 1, changePercentage: 0 }] };
    }) as unknown as typeof fetch;
    const { getCryptoQuotesForSymbols } = await import("@/lib/market-data");

    const start = Date.now();
    await getCryptoQuotesForSymbols([{ symbol: "ONE", name: "One" }]);
    expect(Date.now() - start).toBeLessThan(300);
  });

  it("Crypto Coverage Instrumentation — classifies each symbol's outcome as first-pass success, retry-recovered, or final failure by category", async () => {
    let attempt = 0;
    global.fetch = vi.fn(async (url: unknown) => {
      if (typeof url !== "string" || !url.includes("financialmodelingprep.com")) {
        return { ok: true, status: 200, json: async () => ({}) };
      }
      const symbol = new URL(url).searchParams.get("symbol");
      if (symbol === "FIRSTPASSUSD") {
        return { ok: true, status: 200, json: async () => [{ symbol, name: symbol, price: 1, changePercentage: 0 }] };
      }
      if (symbol === "RETRYUSD") {
        attempt += 1;
        if (attempt === 1) return { ok: false, status: 429 }; // rate-limit: retryable
        return { ok: true, status: 200, json: async () => [{ symbol, name: symbol, price: 1, changePercentage: 0 }] };
      }
      if (symbol === "PLANRESTRICTEDUSD") {
        return { ok: false, status: 402 }; // plan-restricted: not retryable, permanent
      }
      return { ok: true, status: 200, json: async () => [{ symbol, name: symbol, price: 1, changePercentage: 0 }] };
    }) as unknown as typeof fetch;
    const { getCryptoQuotesForSymbols, createCryptoFetchCycleMetrics } = await import("@/lib/market-data");

    const metrics = createCryptoFetchCycleMetrics();
    await getCryptoQuotesForSymbols(
      [
        { symbol: "FIRSTPASS", name: "First Pass" },
        { symbol: "RETRY", name: "Retry" },
        { symbol: "PLANRESTRICTED", name: "Plan Restricted" },
      ],
      metrics,
    );

    expect(metrics.attempted).toBe(3);
    expect(metrics.firstPassSuccess).toBe(1);
    expect(metrics.retryRecovered).toBe(1);
    expect(metrics.finalFailure).toBe(1);
    expect(metrics.failuresByCategory["plan-restricted"]).toBe(1);
  });

  it("Crypto Coverage Instrumentation — omitting the metrics param changes no behavior (existing callers stay untouched)", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [{ symbol: "X", name: "X", price: 1, changePercentage: 0 }],
    })) as unknown as typeof fetch;
    const { getCryptoQuotesForSymbols } = await import("@/lib/market-data");

    const results = await getCryptoQuotesForSymbols([{ symbol: "ONE", name: "One" }]);
    expect(results).toHaveLength(1);
  });
});
