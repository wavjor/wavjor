import { describe, expect, it } from "vitest";
import {
  estimateIsoFromRelativeTime,
  normalizeNewsItems,
} from "@/features/event-intelligence/normalizer";
import { buildMockNewsItem, buildNewsItem } from "@/features/event-intelligence/test-fixtures";
import type { NewsItem } from "@/lib/news-data";

const NOW = new Date("2026-08-08T12:00:00.000Z");

describe("estimateIsoFromRelativeTime", () => {
  it("parses the news layer's relative formats", () => {
    expect(estimateIsoFromRelativeTime("Just now", NOW)).toBe("2026-08-08T12:00:00.000Z");
    expect(estimateIsoFromRelativeTime("3 hr ago", NOW)).toBe("2026-08-08T09:00:00.000Z");
    expect(estimateIsoFromRelativeTime("30 min ago", NOW)).toBe("2026-08-08T11:30:00.000Z");
    expect(estimateIsoFromRelativeTime("2 days ago", NOW)).toBe("2026-08-06T12:00:00.000Z");
  });

  it("returns null for an unparseable string — never a guessed date", () => {
    expect(estimateIsoFromRelativeTime("yesterday", NOW)).toBeNull();
    expect(estimateIsoFromRelativeTime("", NOW)).toBeNull();
  });
});

describe("normalizeNewsItems", () => {
  it("normalizes a real item, keeping symbols uppercased and deduped", () => {
    const [article] = normalizeNewsItems(
      [buildNewsItem({ symbols: ["aapl", "AAPL", " msft "] })],
      NOW,
    );
    expect(article.symbols).toEqual(["AAPL", "MSFT"]);
    expect(article.publishedAt).toBe("2026-08-08T09:00:00.000Z");
    expect(article.isSimulated).toBe(false);
    expect(article.url).toBe("https://news.example.com/articles/1");
  });

  it("marks mock-pool items simulated and nulls the placeholder URL", () => {
    const [article] = normalizeNewsItems([buildMockNewsItem()], NOW);
    expect(article.isSimulated).toBe(true);
    expect(article.url).toBeNull();
  });

  it("fails closed: a placeholder URL is simulated even when isMock claims false", () => {
    const [article] = normalizeNewsItems([buildNewsItem({ url: "#", isMock: false })], NOW);
    expect(article.isSimulated).toBe(true);
  });

  it("fails closed: a missing isMock flag is treated as simulated", () => {
    const malformed: Omit<NewsItem, "isMock"> & { isMock?: boolean } = { ...buildNewsItem() };
    delete malformed.isMock;
    const [article] = normalizeNewsItems([malformed as NewsItem], NOW);
    expect(article.isSimulated).toBe(true);
  });

  it("drops exact duplicate article ids and items without a usable headline", () => {
    const articles = normalizeNewsItems(
      [
        buildNewsItem({ id: "a1" }),
        buildNewsItem({ id: "a1" }),
        buildNewsItem({ id: "a2", headline: "   " }),
      ],
      NOW,
    );
    expect(articles).toHaveLength(1);
    expect(articles[0].articleId).toBe("a1");
  });

  it("returns empty for empty input", () => {
    expect(normalizeNewsItems([], NOW)).toEqual([]);
  });

  it("News Content Intelligence V1: PROVIDER_SUMMARY when a real summary exists, carried verbatim", () => {
    const [article] = normalizeNewsItems(
      [buildNewsItem({ summary: "Real FMP lede text about the situation." })],
      NOW,
    );
    expect(article.contentLevel).toBe("PROVIDER_SUMMARY");
    expect(article.summary).toBe("Real FMP lede text about the situation.");
  });

  it("News Content Intelligence V1: HEADLINE_ONLY when no summary exists — never fabricated", () => {
    const [article] = normalizeNewsItems([buildNewsItem({ summary: null })], NOW);
    expect(article.contentLevel).toBe("HEADLINE_ONLY");
    expect(article.summary).toBeNull();
  });
});
