import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `news-data.ts` reuses `market-data.ts`'s `fetchFmpJson()` (already
 * exhaustively tested in `market-data.test.ts` for every failure category)
 * — this file only needs to confirm the wiring is correct: the right
 * `endpointFamily`/`symbol` reach the shared diagnostic, and the existing
 * mock-news fallback behavior (the confirmed real production case — FMP's
 * news endpoints 402 on this plan) is unchanged.
 */
describe("news-data.ts provider fallback observability", () => {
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

  function fallbackLogEntries() {
    return consoleErrorSpy.mock.calls
      .filter((call: unknown[]) => call[0] === "[provider-fallback]")
      .map((call: unknown[]) => call[1]);
  }

  it("402 (the confirmed real production case for FMP news) logs plan-restricted with the requested symbol and still returns the mock news fallback unchanged", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
    const { getNewsForSymbol } = await import("@/lib/news-data");

    const items = await getNewsForSymbol("AAPL", 5);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({
        provider: "fmp",
        endpointFamily: "news",
        category: "plan-restricted",
        status: 402,
        symbol: "AAPL",
      }),
    ]);
    expect(items.every((item) => item.isMock)).toBe(true);
  });

  it("401 classifies as auth for the news path too", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch;
    const { getNewsForSymbol } = await import("@/lib/news-data");

    await getNewsForSymbol("MSFT", 5);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "auth", status: 401, symbol: "MSFT" }),
    ]);
  });

  it("a timeout on the general-latest (no-symbol) news fetch logs with a null symbol, never a fabricated one", async () => {
    global.fetch = vi.fn(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }) as unknown as typeof fetch;
    const { getLatestNews } = await import("@/lib/news-data");

    const items = await getLatestNews(5);

    expect(fallbackLogEntries()).toEqual([
      expect.objectContaining({ category: "timeout", symbol: null, endpointFamily: "news" }),
    ]);
    expect(items.every((item) => item.isMock)).toBe(true);
  });

  it("the API key is never present in any logged diagnostic", async () => {
    global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
    const { getNewsForSymbol } = await import("@/lib/news-data");

    await getNewsForSymbol("AAPL", 5);

    const serialized = JSON.stringify(consoleErrorSpy.mock.calls);
    expect(serialized).not.toContain("test-fmp-key-should-never-be-logged");
    expect(serialized).not.toMatch(/apikey/i);
  });

  it("a real, live 200 response is never logged as a fallback", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [
        {
          symbol: "AAPL",
          publishedDate: "2026-08-10T12:00:00.000Z",
          title: "Real headline",
          site: "Reuters",
          url: "https://example.com/real-article",
        },
      ],
    })) as unknown as typeof fetch;
    const { getNewsForSymbol } = await import("@/lib/news-data");

    const items = await getNewsForSymbol("AAPL", 5);

    expect(fallbackLogEntries()).toEqual([]);
    expect(items[0]).toMatchObject({ isMock: false, headline: "Real headline" });
  });
});
