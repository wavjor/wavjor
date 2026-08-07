import { describe, expect, it } from "vitest";
import { rankMemories } from "@/features/memory-engine/ranking";
import {
  buildMarketWideScope,
  buildMemoryRecord,
  buildRetrievalQuery,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 24 * 60 * 60 * 1000).toISOString();
}

describe("rankMemories", () => {
  it("ranks EXPLICIT_PREFERENCE above an otherwise-similar INFERRED_PREFERENCE", () => {
    const explicit = buildMemoryRecord({
      id: "explicit-1",
      type: "EXPLICIT_PREFERENCE",
      confidence: { score: 60, basis: "explicit-user-statement", observationCount: 1 },
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const inferred = buildMemoryRecord({
      id: "inferred-1",
      type: "INFERRED_PREFERENCE",
      confidence: { score: 60, basis: "single-observation", observationCount: 1 },
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const query = buildRetrievalQuery();
    const ranked = rankMemories([inferred, explicit], query, FIXED_TIMESTAMP);
    expect(ranked[0].record.id).toBe("explicit-1");
  });

  it("ranks a recently-observed record above a stale-but-otherwise-equal one", () => {
    const recent = buildMemoryRecord({ id: "recent-1", lastObservedAt: FIXED_TIMESTAMP });
    const old = buildMemoryRecord({ id: "old-1", lastObservedAt: addDays(FIXED_TIMESTAMP, -60) });
    const query = buildRetrievalQuery();
    const ranked = rankMemories([old, recent], query, FIXED_TIMESTAMP);
    expect(ranked[0].record.id).toBe("recent-1");
  });

  it("ranks a more scope-specific record above a less specific one, all else equal", () => {
    const portfolioSpecific = buildMemoryRecord({
      id: "portfolio-1",
      scope: { kind: "portfolio-specific", userId: "user-1", portfolioId: "portfolio-1" },
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const marketWide = buildMemoryRecord({
      id: "market-1",
      scope: buildMarketWideScope(),
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const query = buildRetrievalQuery();
    // Rank each against itself alone to compare specificity contribution directly.
    const rankedPortfolio = rankMemories([portfolioSpecific], query, FIXED_TIMESTAMP)[0];
    const rankedMarket = rankMemories([marketWide], query, FIXED_TIMESTAMP)[0];
    expect(rankedPortfolio.score).toBeGreaterThan(rankedMarket.score);
  });

  it("ranks a record matching the query's related entity above a non-matching one", () => {
    const matching = buildMemoryRecord({
      id: "matching-1",
      relatedEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const nonMatching = buildMemoryRecord({
      id: "non-matching-1",
      relatedEntities: [{ type: "holding", symbol: "AAPL", label: "AAPL" }],
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const query = buildRetrievalQuery({
      relatedEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const ranked = rankMemories([nonMatching, matching], query, FIXED_TIMESTAMP);
    expect(ranked[0].record.id).toBe("matching-1");
  });

  it("produces a deterministic order for identical input, breaking ties by id", () => {
    const a = buildMemoryRecord({ id: "aaa", lastObservedAt: FIXED_TIMESTAMP });
    const b = buildMemoryRecord({ id: "bbb", lastObservedAt: FIXED_TIMESTAMP });
    const query = buildRetrievalQuery();
    const first = rankMemories([b, a], query, FIXED_TIMESTAMP).map((entry) => entry.record.id);
    const second = rankMemories([a, b], query, FIXED_TIMESTAMP).map((entry) => entry.record.id);
    expect(first).toEqual(second);
    expect(first).toEqual(["aaa", "bbb"]);
  });
});
