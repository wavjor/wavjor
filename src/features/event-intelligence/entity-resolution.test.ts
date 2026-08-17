import { describe, expect, it } from "vitest";
import {
  resolveArticleEntities,
  type KnownAsset,
} from "@/features/event-intelligence/entity-resolution";
import type { NormalizedNewsArticle } from "@/features/event-intelligence/types";

function article(overrides: Partial<NormalizedNewsArticle> = {}): NormalizedNewsArticle {
  return {
    articleId: "a1",
    title: "Acme announces results",
    sourceFamily: "Reuters",
    url: "https://news.example.com/a1",
    symbols: [],
    publishedAt: "2026-08-08T09:00:00.000Z",
    isSimulated: false,
    summary: null,
    contentLevel: "HEADLINE_ONLY",
    ...overrides,
  };
}

const KNOWN: KnownAsset[] = [
  { symbol: "AAPL", name: "Apple Inc." },
  { symbol: "MSFT", name: "Microsoft Corporation" },
  { symbol: "TSLA", name: null },
];

describe("resolveArticleEntities", () => {
  it("priority 1: trusts provider-supplied symbols, first as primary", () => {
    const result = resolveArticleEntities(article({ symbols: ["MSFT", "AAPL"] }), KNOWN);
    expect(result.primaryEntity).toEqual({ symbol: "MSFT", name: "Microsoft Corporation" });
    expect(result.affectedAssets).toEqual(["AAPL", "MSFT"]);
  });

  it("keeps a provider symbol even when it is not in the known universe", () => {
    const result = resolveArticleEntities(article({ symbols: ["ZZZZ"] }), KNOWN);
    expect(result.primaryEntity).toEqual({ symbol: "ZZZZ", name: null });
    expect(result.affectedAssets).toEqual(["ZZZZ"]);
  });

  it("priority 2: resolves an explicit ticker token only when it names a known asset", () => {
    const known = resolveArticleEntities(
      article({ title: "Breaking: $AAPL hits new milestone" }),
      KNOWN,
    );
    expect(known.primaryEntity?.symbol).toBe("AAPL");

    const paren = resolveArticleEntities(
      article({ title: "Chipmaker update (NASDAQ: MSFT) raises questions" }),
      KNOWN,
    );
    expect(paren.primaryEntity?.symbol).toBe("MSFT");

    const unknown = resolveArticleEntities(
      article({ title: "Breaking: $ZZZZ hits new milestone" }),
      KNOWN,
    );
    expect(unknown.primaryEntity).toBeNull();
    expect(unknown.affectedAssets).toEqual([]);
  });

  it("priority 3: resolves an exact known company-name match, suffix-stripped", () => {
    const result = resolveArticleEntities(
      article({ title: "Apple unveils next-generation chip" }),
      KNOWN,
    );
    expect(result.primaryEntity).toEqual({ symbol: "AAPL", name: "Apple Inc." });
    expect(result.affectedAssets).toEqual(["AAPL"]);
  });

  it("supports multiple affected assets when the headline clearly names several known companies", () => {
    const result = resolveArticleEntities(
      article({ title: "Apple and Microsoft announce interoperability pact" }),
      KNOWN,
    );
    expect(result.affectedAssets).toEqual(["AAPL", "MSFT"]);
    // Earliest position in the headline is primary.
    expect(result.primaryEntity?.symbol).toBe("AAPL");
  });

  it("never fuzzy-matches: an unrelated headline stays honestly unresolved", () => {
    const result = resolveArticleEntities(
      article({ title: "Markets drift ahead of holiday weekend" }),
      KNOWN,
    );
    expect(result.primaryEntity).toBeNull();
    expect(result.affectedAssets).toEqual([]);
  });

  it("never matches on a partial word — 'Applesauce' is not Apple", () => {
    const result = resolveArticleEntities(
      article({ title: "Applesauce maker expands into new markets" }),
      KNOWN,
    );
    expect(result.primaryEntity).toBeNull();
  });

  it("is deterministic for the same input", () => {
    const input = article({ title: "Apple and Microsoft announce interoperability pact" });
    expect(resolveArticleEntities(input, KNOWN)).toEqual(resolveArticleEntities(input, KNOWN));
  });
});
