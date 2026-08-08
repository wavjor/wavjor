import { describe, expect, it } from "vitest";
import { buildFinancialEvents } from "@/features/event-intelligence/builder";
import {
  buildMockNewsItem,
  buildNewsItem,
  FIXTURE_OBSERVED_AT,
} from "@/features/event-intelligence/test-fixtures";

const KNOWN_ASSETS = [
  { symbol: "AAPL", name: "Apple Inc." },
  { symbol: "TSLA", name: "Tesla, Inc." },
];

function build(
  newsItems = [buildNewsItem()],
  overrides: Partial<Parameters<typeof buildFinancialEvents>[0]> = {},
) {
  return buildFinancialEvents({
    newsItems,
    knownAssets: KNOWN_ASSETS,
    portfolioSymbols: [],
    watchlistSymbols: [],
    observedAt: FIXTURE_OBSERVED_AT,
    ...overrides,
  });
}

describe("buildFinancialEvents", () => {
  it("collapses many articles about one situation into ONE event with full source provenance", () => {
    const items = Array.from({ length: 8 }, (_, i) =>
      buildNewsItem({
        id: `https://news.example.com/aapl-earnings-${i}`,
        headline: `Apple reports record quarterly earnings — take ${i}`,
        source: i % 2 === 0 ? "Reuters" : "Bloomberg",
        symbols: ["AAPL"],
      }),
    );
    const events = build(items);
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event.eventType).toBe("EARNINGS");
    expect(event.sourceCount).toBe(8);
    expect(event.sourceArticleIds).toHaveLength(8);
    expect(event.sourceArticleIds).toEqual([...event.sourceArticleIds].sort());
    expect(event.sourceFamilies).toEqual(["Bloomberg", "Reuters"]);
    expect(event.primaryEntity).toEqual({ symbol: "AAPL", name: "Apple Inc." });
  });

  it("keeps same-company different-situation articles as separate events", () => {
    const events = build([
      buildNewsItem({
        id: "https://news.example.com/e1",
        headline: "Apple reports quarterly earnings",
      }),
      buildNewsItem({
        id: "https://news.example.com/l1",
        headline: "Apple faces class action lawsuit",
      }),
    ]);
    expect(events).toHaveLength(2);
    expect(new Set(events.map((event) => event.eventType))).toEqual(
      new Set(["EARNINGS", "LAWSUIT"]),
    );
  });

  it("dedupes an exactly duplicated article into one event with sourceCount 1", () => {
    const item = buildNewsItem();
    const events = build([item, { ...item }]);
    expect(events).toHaveLength(1);
    expect(events[0].sourceCount).toBe(1);
  });

  it("produces stable, deterministic event ids and payloads across runs", () => {
    const items = [
      buildNewsItem(),
      buildNewsItem({
        id: "https://news.example.com/tsla-1",
        headline: "Tesla Q3 deliveries fall short of Street estimates",
        symbols: ["TSLA"],
      }),
    ];
    const first = build(items);
    const second = build(items);
    expect(first).toEqual(second);
    expect(first[0].id).toMatch(/^fev:/);
  });

  it("normalizes affectedAssets — uppercase, deduped, sorted", () => {
    const events = build([buildNewsItem({ symbols: ["tsla", "AAPL", "aapl"] })]);
    expect(events[0].affectedAssets).toEqual(["AAPL", "TSLA"]);
  });

  it("propagates simulated provenance — a mock article can never become a LIVE event", () => {
    const events = build([buildMockNewsItem({ headline: "Apple raises full-year guidance" })]);
    expect(events).toHaveLength(1);
    expect(events[0].isSimulated).toBe(true);
    expect(events[0].provenance).toBe("MOCK");
  });

  it("never mixes live and mock articles into one event", () => {
    const events = build([
      buildNewsItem({ id: "https://news.example.com/live-1" }),
      buildMockNewsItem({ id: "mock-1" }),
    ]);
    expect(events).toHaveLength(2);
    const [live, mock] = [
      events.find((event) => !event.isSimulated),
      events.find((event) => event.isSimulated),
    ];
    expect(live?.provenance).toBe("LIVE");
    expect(mock?.provenance).toBe("MOCK");
  });

  it("keeps materiality independent of personal relevance — owning the asset changes relevance only", () => {
    const items = [buildNewsItem()];
    const unowned = build(items)[0];
    const owned = build(items, { portfolioSymbols: ["AAPL"] })[0];

    expect(owned.materiality).toBe(unowned.materiality);
    expect(owned.materialityReasons).toEqual(unowned.materialityReasons);
    expect(owned.eventType).toBe(unowned.eventType);
    expect(owned.direction).toBe(unowned.direction);

    expect(unowned.relevance.affectsHolding).toBe(false);
    expect(owned.relevance.affectsHolding).toBe(true);
    expect(owned.relevance.heldAffectedSymbols).toEqual(["AAPL"]);
  });

  it("flags watchlist relevance separately from holdings", () => {
    const event = build([buildNewsItem()], { watchlistSymbols: ["AAPL"] })[0];
    expect(event.relevance.affectsWatchlist).toBe(true);
    expect(event.relevance.affectsHolding).toBe(false);
    expect(event.relevance.watchedAffectedSymbols).toEqual(["AAPL"]);
  });

  it("marks recent situations NEW and undatable/older ones UNKNOWN", () => {
    const recent = build([buildNewsItem({ publishedAt: "3 hr ago" })])[0];
    expect(recent.novelty).toBe("NEW");

    const old = build([buildNewsItem({ publishedAt: "5 days ago" })])[0];
    expect(old.novelty).toBe("UNKNOWN");

    const undated = build([buildNewsItem({ publishedAt: "recently" })])[0];
    expect(undated.novelty).toBe("UNKNOWN");
    expect(undated.publishedAt).toBeNull();
  });

  it("classifies honestly: an ambiguous headline becomes an UNCLASSIFIED event, direction UNKNOWN", () => {
    const event = build([buildNewsItem({ headline: "Apple in the spotlight this week" })])[0];
    expect(event.eventType).toBe("UNCLASSIFIED");
    expect(event.direction).toBe("UNKNOWN");
    expect(event.materiality).toBe("LOW");
  });

  it("degrades gracefully: no news means no events, malformed items are skipped", () => {
    expect(build([])).toEqual([]);
    const events = build([buildNewsItem({ headline: "" }), buildNewsItem({ id: "" })]);
    expect(events).toEqual([]);
  });

  it("uses the batch clock for detectedAt and derives effectiveAt from publication", () => {
    const [event] = build([buildNewsItem({ publishedAt: "3 hr ago" })]);
    expect(event.detectedAt).toBe(FIXTURE_OBSERVED_AT);
    expect(event.publishedAt).toBe("2026-08-08T09:00:00.000Z");
    expect(event.effectiveAt).toBe(event.publishedAt);
  });
});
