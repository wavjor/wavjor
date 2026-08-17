import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NewsItem } from "@/lib/news-data";

const mockGetNewsForSymbol = vi.fn<(symbol: string, limit?: number) => Promise<NewsItem[]>>();
vi.mock("@/lib/news-data", () => ({
  getNewsForSymbol: (symbol: string, limit?: number) => mockGetNewsForSymbol(symbol, limit),
}));

import { checkNewsRelevanceForSymbols } from "@/features/background-orchestration/news-relevance-check";

const SINCE = "2026-08-17T09:00:00.000Z";
const NOW = "2026-08-17T09:20:00.000Z";

function article(overrides: Partial<NewsItem> = {}): NewsItem {
  return {
    id: "https://example.com/1",
    headline: "Company announces routine update",
    source: "Example Wire",
    url: "https://example.com/1",
    imageUrl: null,
    publishedAt: "recently",
    publishedAtIso: NOW,
    symbols: ["AAPL"],
    isMock: false,
    summary: null,
    ...overrides,
  };
}

describe("checkNewsRelevanceForSymbols -- Closed-Market Non-Price Reevaluation (Part 5 §10-17)", () => {
  beforeEach(() => {
    mockGetNewsForSymbol.mockReset();
  });

  it("no tracked symbols -> not relevant, no fetch attempted", async () => {
    const result = await checkNewsRelevanceForSymbols({ symbols: [], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(false);
    expect(result.reasons).toContain("news-relevance:no-tracked-symbols");
    expect(mockGetNewsForSymbol).not.toHaveBeenCalled();
  });

  it("baseline (no previous snapshot) -> not relevant, never fabricates relevance from a symbol's whole history", async () => {
    const result = await checkNewsRelevanceForSymbols({ symbols: ["AAPL"], previousSnapshotCapturedAt: null });
    expect(result.relevant).toBe(false);
    expect(result.reasons).toContain("news-relevance:baseline-no-since-bound");
    expect(mockGetNewsForSymbol).not.toHaveBeenCalled();
  });

  it("market closed + low-materiality news -> no relevance (an ANALYST/PRODUCT-type headline stays LOW even when novel)", async () => {
    mockGetNewsForSymbol.mockResolvedValue([
      article({ headline: "Analyst reiterates price target on strong fundamentals" }),
    ]);
    const result = await checkNewsRelevanceForSymbols({ symbols: ["AAPL"], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(false);
  });

  it("market closed + material supporting news (real GUIDANCE-shaped headline, novel) -> relevant", async () => {
    mockGetNewsForSymbol.mockResolvedValue([
      article({
        headline: "Company raises full-year guidance on strong demand, updates outlook for next quarter",
      }),
    ]);
    const result = await checkNewsRelevanceForSymbols({ symbols: ["AAPL"], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(true);
    expect(result.reasons.some((r) => r.startsWith("news-relevance:material-event:AAPL"))).toBe(true);
  });

  it("market closed + duplicate/stale article (published before the previous cycle) -> no relevance, no duplicate reevaluation", async () => {
    mockGetNewsForSymbol.mockResolvedValue([
      article({
        headline: "Company raises full-year guidance on strong demand",
        publishedAtIso: "2026-08-17T08:00:00.000Z", // before SINCE (09:00) -- already seen last cycle
      }),
    ]);
    const result = await checkNewsRelevanceForSymbols({ symbols: ["AAPL"], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(false);
  });

  it("headline-only weak/simulated evidence never triggers -- mock articles are always excluded regardless of content", async () => {
    mockGetNewsForSymbol.mockResolvedValue([
      article({ headline: "Company raises full-year guidance on strong demand", isMock: true }),
    ]);
    const result = await checkNewsRelevanceForSymbols({ symbols: ["AAPL"], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(false);
  });

  it("crypto symbols are checked identically -- no equity-session dependency anywhere in this module", async () => {
    mockGetNewsForSymbol.mockResolvedValue([
      article({ headline: "SEC charges major crypto exchange in new enforcement action", symbols: ["BTC"] }),
    ]);
    const result = await checkNewsRelevanceForSymbols({ symbols: ["BTC"], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(true);
  });

  it("fails closed: a thrown fetch error for one symbol is skipped, the rest of the check still runs", async () => {
    mockGetNewsForSymbol
      .mockRejectedValueOnce(new Error("provider unavailable"))
      .mockResolvedValueOnce([
        article({ headline: "Company raises full-year guidance on strong demand", symbols: ["MSFT"] }),
      ]);
    const result = await checkNewsRelevanceForSymbols({
      symbols: ["AAPL", "MSFT"],
      previousSnapshotCapturedAt: SINCE,
    });
    expect(result.relevant).toBe(true);
  });

  it("bounds the number of symbols checked per cycle (cost control)", async () => {
    mockGetNewsForSymbol.mockResolvedValue([]);
    const manySymbols = Array.from({ length: 25 }, (_, i) => `SYM${i}`);
    await checkNewsRelevanceForSymbols({ symbols: manySymbols, previousSnapshotCapturedAt: SINCE });
    expect(mockGetNewsForSymbol.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("no material news anywhere -> not relevant", async () => {
    mockGetNewsForSymbol.mockResolvedValue([article({ headline: "Stock ticks up slightly in afternoon trading" })]);
    const result = await checkNewsRelevanceForSymbols({ symbols: ["AAPL"], previousSnapshotCapturedAt: SINCE });
    expect(result.relevant).toBe(false);
    expect(result.reasons).toContain("news-relevance:no-material-news");
  });
});
