import { describe, expect, it } from "vitest";
import { clusterArticles, type ClassifiedArticle } from "@/features/event-intelligence/dedup";
import type { EventClassification } from "@/features/event-intelligence/taxonomy";
import type {
  FinancialEventType,
  NormalizedNewsArticle,
} from "@/features/event-intelligence/types";

const DETECTED_AT = "2026-08-08T12:00:00.000Z";

function classified(overrides: {
  articleId: string;
  title?: string;
  eventType?: FinancialEventType;
  primarySymbol?: string | null;
  publishedAt?: string | null;
  isSimulated?: boolean;
}): ClassifiedArticle {
  const article: NormalizedNewsArticle = {
    articleId: overrides.articleId,
    title: overrides.title ?? "Acme reports quarterly earnings",
    sourceFamily: "Reuters",
    url: `https://news.example.com/${overrides.articleId}`,
    symbols: [],
    publishedAt:
      overrides.publishedAt === undefined ? "2026-08-08T09:00:00.000Z" : overrides.publishedAt,
    isSimulated: overrides.isSimulated ?? false,
    summary: null,
    contentLevel: "HEADLINE_ONLY",
  };
  const primarySymbol = overrides.primarySymbol === undefined ? "ACME" : overrides.primarySymbol;
  const classification: EventClassification = {
    eventType: overrides.eventType ?? "EARNINGS",
    direction: "UNKNOWN",
    confidence: "MODERATE",
    matchedRuleIds: [],
  };
  return {
    article,
    resolution: {
      primaryEntity: primarySymbol ? { symbol: primarySymbol, name: null } : null,
      affectedAssets: primarySymbol ? [primarySymbol] : [],
    },
    classification,
  };
}

describe("clusterArticles", () => {
  it("merges multiple articles about one situation into one cluster", () => {
    const clusters = clusterArticles(
      Array.from({ length: 8 }, (_, i) =>
        classified({ articleId: `a${i}`, title: `Acme earnings coverage ${i}` }),
      ),
      DETECTED_AT,
    );
    expect(clusters).toHaveLength(1);
    expect(clusters[0].articles).toHaveLength(8);
  });

  it("keeps different event types for the same company separate", () => {
    const clusters = clusterArticles(
      [
        classified({ articleId: "a1", eventType: "EARNINGS" }),
        classified({ articleId: "a2", eventType: "LAWSUIT", title: "Acme faces lawsuit" }),
      ],
      DETECTED_AT,
    );
    expect(clusters).toHaveLength(2);
  });

  it("keeps different companies separate even for the same event type", () => {
    const clusters = clusterArticles(
      [
        classified({ articleId: "a1", primarySymbol: "ACME" }),
        classified({ articleId: "a2", primarySymbol: "OTHR" }),
      ],
      DETECTED_AT,
    );
    expect(clusters).toHaveLength(2);
  });

  it("never merges articles published outside the clustering window", () => {
    const clusters = clusterArticles(
      [
        classified({ articleId: "a1", publishedAt: "2026-08-01T09:00:00.000Z" }),
        classified({ articleId: "a2", publishedAt: "2026-08-08T09:00:00.000Z" }),
      ],
      DETECTED_AT,
    );
    expect(clusters).toHaveLength(2);
  });

  it("never merges simulated and live articles into one cluster", () => {
    const clusters = clusterArticles(
      [
        classified({ articleId: "a1", isSimulated: false }),
        classified({ articleId: "a2", isSimulated: true }),
      ],
      DETECTED_AT,
    );
    expect(clusters).toHaveLength(2);
  });

  it("clusters unresolved articles only on near-exact title identity", () => {
    const clusters = clusterArticles(
      [
        classified({ articleId: "a1", primarySymbol: null, title: "Markets rally on rate hopes" }),
        classified({ articleId: "a2", primarySymbol: null, title: "Markets rally on rate hopes!" }),
        classified({ articleId: "a3", primarySymbol: null, title: "A completely different story" }),
      ],
      DETECTED_AT,
    );
    expect(clusters).toHaveLength(2);
    const merged = clusters.find((cluster) => cluster.articles.length === 2);
    expect(merged?.articles.map((item) => item.article.articleId)).toEqual(["a1", "a2"]);
  });

  it("orders cluster articles earliest-first with the canonical article at index 0", () => {
    const clusters = clusterArticles(
      [
        classified({ articleId: "later", publishedAt: "2026-08-08T10:00:00.000Z" }),
        classified({ articleId: "earlier", publishedAt: "2026-08-08T08:00:00.000Z" }),
      ],
      DETECTED_AT,
    );
    expect(clusters[0].articles[0].article.articleId).toBe("earlier");
  });

  it("is deterministic regardless of input order", () => {
    const items = [
      classified({ articleId: "b", publishedAt: "2026-08-08T10:00:00.000Z" }),
      classified({ articleId: "a", publishedAt: "2026-08-08T08:00:00.000Z" }),
      classified({ articleId: "c", eventType: "LAWSUIT", title: "Acme faces lawsuit" }),
    ];
    const forward = clusterArticles(items, DETECTED_AT);
    const reversed = clusterArticles([...items].reverse(), DETECTED_AT);
    expect(forward).toEqual(reversed);
  });
});
