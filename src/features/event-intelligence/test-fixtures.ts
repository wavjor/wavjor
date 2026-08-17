import type { NewsItem } from "@/lib/news-data";

/**
 * Test-only fixture builders for `event-intelligence` — never imported by
 * production code (same convention as `research-engine/test-fixtures.ts`).
 */

export const FIXTURE_OBSERVED_AT = "2026-08-08T12:00:00.000Z";

export function buildNewsItem(overrides: Partial<NewsItem> = {}): NewsItem {
  const id = overrides.id ?? "https://news.example.com/articles/1";
  return {
    id,
    headline: "Apple raises full-year guidance",
    source: "Reuters",
    url: id.startsWith("http") ? id : "https://news.example.com/articles/1",
    imageUrl: null,
    publishedAt: "3 hr ago",
    publishedAtIso: null,
    symbols: ["AAPL"],
    isMock: false,
    summary: null,
    ...overrides,
  };
}

/** A mock-pool-shaped item — placeholder URL and `isMock: true`, exactly what `MOCK_NEWS_POOL` produces. */
export function buildMockNewsItem(overrides: Partial<NewsItem> = {}): NewsItem {
  return buildNewsItem({
    id: "mock-news-1",
    url: "#",
    isMock: true,
    ...overrides,
  });
}
