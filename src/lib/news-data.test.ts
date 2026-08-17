import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `news-data.ts` reuses `market-data.ts`'s `fetchFmpJson()` (already
 * exhaustively tested in `market-data.test.ts` for every failure category)
 * — this file confirms (1) the wiring to that shared fetch/diagnostic layer
 * is correct, and (2) the symbol-specific news routing fix: targeted
 * requests hit the correct per-asset-class FMP endpoint
 * (`news/stock`/`news/crypto`/`news/forex`, never the unfiltered `-latest`
 * feeds), normalize the symbol the same way `market-data.ts` does for
 * quotes, and reject any returned article FMP itself doesn't attribute to
 * the requested symbol — so two different symbols can never surface the
 * same unrelated article set, and a provider failure still fails closed to
 * the honest mock pool while a real-but-empty result stays honestly empty.
 */
describe("news-data.ts", () => {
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

  function fmpArticle(overrides: Partial<Record<string, unknown>> = {}) {
    return {
      symbol: "AAPL",
      publishedDate: "2026-08-10T12:00:00.000Z",
      title: "Real headline",
      site: "Reuters",
      url: "https://example.com/real-article",
      ...overrides,
    };
  }

  describe("provider fallback observability", () => {
    it("402 (plan-restricted) on the targeted stock endpoint logs plan-restricted with the requested symbol and still returns the mock news fallback unchanged", async () => {
      global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(fallbackLogEntries()).toEqual([
        expect.objectContaining({
          provider: "fmp",
          endpointFamily: "news-stock",
          category: "plan-restricted",
          status: 402,
          symbol: "AAPL",
        }),
      ]);
      expect(items.every((item) => item.isMock)).toBe(true);
    });

    it("401 classifies as auth for the targeted news path too", async () => {
      global.fetch = vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      await getNewsForSymbol("MSFT", 5);

      expect(fallbackLogEntries()).toEqual([
        expect.objectContaining({
          category: "auth",
          status: 401,
          symbol: "MSFT",
          endpointFamily: "news-stock",
        }),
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
  });

  describe("endpoint routing", () => {
    it("(1) an equity symbol (AAPL) is routed to the stock-targeted endpoint, never the unfiltered -latest feed", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "AAPL" })],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      await getNewsForSymbol("AAPL", 5);

      const requestedUrl = fetchMock.mock.calls[0][0] as string;
      expect(requestedUrl).toContain("/stable/news/stock?");
      expect(requestedUrl).toContain("symbols=AAPL");
      expect(requestedUrl).not.toContain("stock-latest");
    });

    it("(2) a crypto symbol (BTC) is routed to the crypto-targeted endpoint, never the stock endpoint", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "BTCUSD" })],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      await getNewsForSymbol("BTC", 5);

      const requestedUrl = fetchMock.mock.calls[0][0] as string;
      expect(requestedUrl).toContain("/stable/news/crypto?");
      expect(requestedUrl).not.toContain("/stable/news/stock?");
    });

    it("(3) getForexNews routes to the forex-targeted endpoint", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "EURUSD" })],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getForexNews } = await import("@/lib/news-data");

      await getForexNews("EURUSD", 5);

      const requestedUrl = fetchMock.mock.calls[0][0] as string;
      expect(requestedUrl).toContain("/stable/news/forex?");
      expect(requestedUrl).toContain("symbols=EURUSD");
    });

    it("(4b) a crypto article is tagged with the app's own symbol (BTC), never the provider-native request form (BTCUSD) — the request goes out as BTCUSD but the returned NewsItem stays BTC, so downstream event-intelligence entity resolution never creates a phantom BTCUSD entity distinct from the user's real BTC holding", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "BTCUSD", title: "Bitcoin rallies" })],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("BTC", 5);

      expect(items).toEqual([
        expect.objectContaining({ headline: "Bitcoin rallies", isMock: false, symbols: ["BTC"] }),
      ]);
    });

    it("(4c) a BIST article is tagged with the app's own bare symbol (THYAO), never the provider-suffixed request form (THYAO.IS)", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "THYAO.IS", title: "Turkish Airlines news" })],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("THYAO", 5);

      expect(items).toEqual([
        expect.objectContaining({ headline: "Turkish Airlines news", symbols: ["THYAO"] }),
      ]);
    });

    it("(4d) general/non-targeted news (getLatestNews) still uses the provider's own article symbol — there is no single app-facing identity to prefer for a multi-symbol feed", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "NVDA", title: "General market wrap" })],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getLatestNews } = await import("@/lib/news-data");

      const items = await getLatestNews(5);

      expect(items).toEqual([
        expect.objectContaining({ headline: "General market wrap", symbols: ["NVDA"] }),
      ]);
    });

    it("(4) symbol normalization: BTC is normalized to BTCUSD in the outgoing request, reusing market-data.ts's own toFmpSymbol — no one-off BTC special case", async () => {
      const fetchMock = vi.fn(async (_url: string) => ({
        ok: true,
        status: 200,
        json: async () => [],
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      await getNewsForSymbol("btc", 5);

      const requestedUrl = fetchMock.mock.calls[0][0] as string;
      expect(requestedUrl).toContain("symbols=BTCUSD");
    });
  });

  describe("relevance guard", () => {
    it("(5) an article the targeted endpoint returns for a DIFFERENT symbol is rejected, never relabeled as relevant", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "MSFT", url: "https://example.com/msft-1" })],
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items).toEqual([]);
    });

    it("(6) an article FMP attributes to the exact requested symbol is accepted as real, non-mock evidence", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "AAPL", title: "Apple beats estimates" })],
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items).toEqual([
        expect.objectContaining({
          headline: "Apple beats estimates",
          isMock: false,
          symbols: ["AAPL"],
        }),
      ]);
    });

    it("an article with no symbol field at all is rejected, never assumed relevant", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: undefined })],
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items).toEqual([]);
    });

    it("(7) a successful fetch with zero relevant matches returns an honest empty result, NOT the mock fallback", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ symbol: "TSLA" })],
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("GOOGL", 5);

      expect(items).toEqual([]);
      expect(fallbackLogEntries()).toEqual([]);
    });

    it("(8) a genuine provider failure (network error) still fails closed to the mock pool, distinct from an honest empty result", async () => {
      global.fetch = vi.fn(async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items.length).toBeGreaterThan(0);
      expect(items.every((item) => item.isMock)).toBe(true);
    });

    it("(9) mock-fallback items are always isMock:true and never carry a real article URL, so they can never be mistaken for live evidence downstream", async () => {
      global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items.length).toBeGreaterThan(0);
      for (const item of items) {
        expect(item.isMock).toBe(true);
        expect(item.url).toBe("#");
      }
    });

    it("(10) AAPL and MSFT each only ever receive articles attributed to themselves, even when the underlying feed returns the SAME overlapping raw batch regardless of request — reproduces and closes the original identical-feed bug", async () => {
      // Deliberately returns the identical raw batch for every request,
      // simulating the exact production bug this phase fixes (the -latest
      // feed didn't filter server-side at all). filterRelevantEntries is
      // what must now do the isolating, client-side, per request.
      const sharedRawBatch = [
        fmpArticle({ symbol: "AAPL", url: "https://example.com/aapl-1" }),
        fmpArticle({ symbol: "MSFT", url: "https://example.com/msft-1" }),
      ];
      const fetchMock = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => sharedRawBatch,
      }));
      global.fetch = fetchMock as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const aaplItems = await getNewsForSymbol("AAPL", 5);
      const msftItems = await getNewsForSymbol("MSFT", 5);

      expect(aaplItems).toEqual([
        expect.objectContaining({ url: "https://example.com/aapl-1", symbols: ["AAPL"] }),
      ]);
      expect(msftItems).toEqual([
        expect.objectContaining({ url: "https://example.com/msft-1", symbols: ["MSFT"] }),
      ]);
    });
  });

  it("a real, live 200 response is never logged as a fallback", async () => {
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => [fmpArticle()],
    })) as unknown as typeof fetch;
    const { getNewsForSymbol } = await import("@/lib/news-data");

    const items = await getNewsForSymbol("AAPL", 5);

    expect(fallbackLogEntries()).toEqual([]);
    expect(items[0]).toMatchObject({ isMock: false, headline: "Real headline" });
  });

  describe("News Content Intelligence V1 — summary field", () => {
    it("maps FMP's real `text` field to NewsItem.summary, never discarding it", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [
          fmpArticle({
            text: "Rhythm Pharmaceuticals is expanding commercialization of its rare-disease treatment while advancing its pipeline, the CFO said during a fireside chat.",
          }),
        ],
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items[0].summary).toBe(
        "Rhythm Pharmaceuticals is expanding commercialization of its rare-disease treatment while advancing its pipeline, the CFO said during a fireside chat.",
      );
    });

    it("is honestly null when FMP returns no text field at all", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle()], // fmpArticle() never sets `text`
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items[0].summary).toBeNull();
    });

    it("is honestly null when FMP's text field is present but empty/whitespace-only — never a fabricated empty-string summary", async () => {
      global.fetch = vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => [fmpArticle({ text: "   " })],
      })) as unknown as typeof fetch;
      const { getNewsForSymbol } = await import("@/lib/news-data");

      const items = await getNewsForSymbol("AAPL", 5);

      expect(items[0].summary).toBeNull();
    });

    it("mock-pool fallback items always have summary: null — never a fabricated summary for illustrative content", async () => {
      global.fetch = vi.fn(async () => ({ ok: false, status: 402 })) as unknown as typeof fetch;
      const { getLatestNews } = await import("@/lib/news-data");

      const items = await getLatestNews(5);

      expect(items.length).toBeGreaterThan(0);
      expect(items.every((item) => item.summary === null)).toBe(true);
    });
  });
});
