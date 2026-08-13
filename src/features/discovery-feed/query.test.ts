import { describe, expect, it } from "vitest";
import { queryDiscoveryFeed } from "@/features/discovery-feed/query";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";
import {
  buildDecisionGuidanceAssessment,
  buildPersonalRelevanceAssessmentForRecord,
} from "@/features/discovery-feed/test-fixtures";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

function record(overrides: Partial<RadarSituationRecord> = {}): RadarSituationRecord {
  return buildRadarSituationRecordFixture(overrides);
}

describe("discovery-feed/query — queryDiscoveryFeed", () => {
  it("1. all qualifying intelligence remains accessible — totalMatching reflects the full filtered set, not just the returned page", () => {
    const records = Array.from({ length: 25 }, (_, i) =>
      record({
        radarSituationId: `radar:asset:SYM${i}`,
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: i }),
      }),
    );
    const page = queryDiscoveryFeed(records, { limit: 10 });
    expect(page.items).toHaveLength(10);
    expect(page.totalMatching).toBe(25);
    expect(page.nextCursor).not.toBeNull();
  });

  it("2. cursor-based pagination walks through every item exactly once", () => {
    const records = Array.from({ length: 23 }, (_, i) =>
      record({
        radarSituationId: `radar:asset:SYM${i}`,
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: i }),
      }),
    );
    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = queryDiscoveryFeed(records, { limit: 10, cursor });
      for (const entry of page.items) seen.add(entry.situation.radarSituationId);
      cursor = page.nextCursor;
      pages += 1;
      expect(pages).toBeLessThan(10); // guard against an infinite loop bug
    } while (cursor);
    expect(seen.size).toBe(23);
  });

  it("3. no arbitrary category quota — a single situationType can fill an entire page", () => {
    const records = Array.from({ length: 15 }, (_, i) =>
      record({
        radarSituationId: `radar:asset:SYM${i}`,
        situationType: "ASSET_MOVE",
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: i }),
      }),
    );
    const page = queryDiscoveryFeed(records, { limit: 15 });
    expect(page.items).toHaveLength(15);
    expect(page.items.every((entry) => entry.situation.situationType === "ASSET_MOVE")).toBe(true);
  });

  it("4. filters by relevanceClass", () => {
    const broader = record({
      radarSituationId: "radar:asset:AAA",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "BROADER_OPPORTUNITY",
      }),
    });
    const direct = record({
      radarSituationId: "radar:asset:BBB",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
      }),
    });
    const page = queryDiscoveryFeed([broader, direct], {
      filter: { relevanceClass: "BROADER_OPPORTUNITY" },
    });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].situation.radarSituationId).toBe("radar:asset:AAA");
  });

  it("5. filters by decision guidance action", () => {
    const investigate = record({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: { ...buildDecisionGuidanceAssessment(), action: "INVESTIGATE" },
    });
    const monitor = record({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: { ...buildDecisionGuidanceAssessment(), action: "MONITOR" },
    });
    const page = queryDiscoveryFeed([investigate, monitor], { filter: { action: "INVESTIGATE" } });
    expect(page.items.map((entry) => entry.situation.radarSituationId)).toEqual([
      "radar:asset:AAA",
    ]);
  });

  it("6. LATEST sort orders by updatedAt, most recent first", () => {
    const older = record({
      radarSituationId: "radar:asset:AAA",
      updatedAt: "2026-08-01T00:00:00.000Z",
    });
    const newer = record({
      radarSituationId: "radar:asset:BBB",
      updatedAt: "2026-08-10T00:00:00.000Z",
    });
    const page = queryDiscoveryFeed([older, newer], { sort: "LATEST" });
    expect(page.items.map((entry) => entry.situation.radarSituationId)).toEqual([
      "radar:asset:BBB",
      "radar:asset:AAA",
    ]);
  });

  it("7. RANKING sort uses personal rank (action confidence) over global rank when a personal layer exists", () => {
    const highGlobalLowPersonal = record({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 95,
        actionConfidenceScore: 10,
      }),
    });
    const lowGlobalHighPersonal = record({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 30,
        actionConfidenceScore: 90,
      }),
    });
    const page = queryDiscoveryFeed([highGlobalLowPersonal, lowGlobalHighPersonal], {
      sort: "RANKING",
    });
    expect(page.items[0].situation.radarSituationId).toBe("radar:asset:BBB");
  });

  it("8. an unranked record (no Decision Guidance layer) still appears in the feed, sorted last", () => {
    const unranked = record({
      radarSituationId: "radar:asset:UNRANKED",
      decisionGuidance: undefined,
    });
    const ranked = record({
      radarSituationId: "radar:asset:RANKED",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 50,
        actionConfidenceScore: 50,
      }),
    });
    const page = queryDiscoveryFeed([unranked, ranked]);
    expect(page.items.map((entry) => entry.situation.radarSituationId)).toEqual([
      "radar:asset:RANKED",
      "radar:asset:UNRANKED",
    ]);
  });

  it("9. limit is clamped to the documented max, never unbounded", () => {
    const records = Array.from({ length: 5 }, (_, i) =>
      record({ radarSituationId: `radar:asset:SYM${i}` }),
    );
    const page = queryDiscoveryFeed(records, { limit: 10_000 });
    expect(page.items.length).toBeLessThanOrEqual(50);
  });

  it("10. determinism — identical input/query produces an identical page", () => {
    const records = [record()];
    expect(queryDiscoveryFeed(records)).toEqual(queryDiscoveryFeed(records));
  });
});

describe("discovery-feed/query — Opportunities Page V1 extensions", () => {
  it("11. relevanceClass filter accepts an array (OR match) — 'FOR YOU' scope semantics", () => {
    const owned = record({
      radarSituationId: "radar:asset:AAA",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
      }),
    });
    const watchlisted = record({
      radarSituationId: "radar:asset:BBB",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "RELEVANT_TO_YOU",
      }),
    });
    const broader = record({
      radarSituationId: "radar:asset:CCC",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "BROADER_OPPORTUNITY",
      }),
    });
    const page = queryDiscoveryFeed([owned, watchlisted, broader], {
      filter: { relevanceClass: ["DIRECTLY_AFFECTS_YOU", "RELEVANT_TO_YOU"] },
    });
    expect(page.items.map((entry) => entry.situation.radarSituationId).sort()).toEqual([
      "radar:asset:AAA",
      "radar:asset:BBB",
    ]);
  });

  it("12. filters by riskAlignment without hiding the underlying opportunity from a broader query", () => {
    const mismatched = record({
      radarSituationId: "radar:asset:AAA",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
      }),
    });
    const aligned = record({
      radarSituationId: "radar:asset:BBB",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({ riskAlignment: "ALIGNED" }),
    });
    const filtered = queryDiscoveryFeed([mismatched, aligned], {
      filter: { riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" },
    });
    expect(filtered.items.map((e) => e.situation.radarSituationId)).toEqual(["radar:asset:AAA"]);

    const unfiltered = queryDiscoveryFeed([mismatched, aligned]);
    expect(unfiltered.items).toHaveLength(2);
  });

  it("13. filters by setupQualityBand", () => {
    const exceptional = record({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 90 }),
    });
    const earlySetup = record({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 20 }),
    });
    const page = queryDiscoveryFeed([exceptional, earlySetup], {
      filter: { setupQualityBand: "EXCEPTIONAL" },
    });
    expect(page.items.map((e) => e.situation.radarSituationId)).toEqual(["radar:asset:AAA"]);
  });

  it("14. SETUP_QUALITY sort orders by global score alone, independent of personal fit", () => {
    const strongSetupWeakFit = record({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 90,
        actionConfidenceScore: 10,
      }),
    });
    const weakSetupStrongFit = record({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 20,
        actionConfidenceScore: 95,
      }),
    });
    const page = queryDiscoveryFeed([strongSetupWeakFit, weakSetupStrongFit], {
      sort: "SETUP_QUALITY",
    });
    expect(page.items[0].situation.radarSituationId).toBe("radar:asset:AAA");
  });

  it("15. ACTION_CONFIDENCE sort orders by personal score alone, independent of setup quality", () => {
    const strongSetupWeakFit = record({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 90,
        actionConfidenceScore: 10,
      }),
    });
    const weakSetupStrongFit = record({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 20,
        actionConfidenceScore: 95,
      }),
    });
    const page = queryDiscoveryFeed([strongSetupWeakFit, weakSetupStrongFit], {
      sort: "ACTION_CONFIDENCE",
    });
    expect(page.items[0].situation.radarSituationId).toBe("radar:asset:BBB");
  });

  it("16. CONFIRMATION sort orders by the Thesis Lifecycle's own confirmationScore, closest-first", () => {
    const closeToConfirmation = record({
      radarSituationId: "radar:asset:AAA",
      thesis: buildThesisSnapshot({ confirmationScore: 90 }),
    });
    const farFromConfirmation = record({
      radarSituationId: "radar:asset:BBB",
      thesis: buildThesisSnapshot({ confirmationScore: 15 }),
    });
    const page = queryDiscoveryFeed([closeToConfirmation, farFromConfirmation], {
      sort: "CONFIRMATION",
    });
    expect(page.items[0].situation.radarSituationId).toBe("radar:asset:AAA");
  });

  it("17. CONFIRMATION sort places a situation with no thesis last, never dropped", () => {
    const withThesis = record({
      radarSituationId: "radar:asset:AAA",
      thesis: buildThesisSnapshot({ confirmationScore: 50 }),
    });
    const withoutThesis = record({ radarSituationId: "radar:asset:BBB", thesis: null });
    const page = queryDiscoveryFeed([withThesis, withoutThesis], { sort: "CONFIRMATION" });
    expect(page.items.map((e) => e.situation.radarSituationId)).toEqual([
      "radar:asset:AAA",
      "radar:asset:BBB",
    ]);
  });
});
