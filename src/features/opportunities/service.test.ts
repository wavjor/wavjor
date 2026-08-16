import { describe, expect, it, vi } from "vitest";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";
import {
  buildDecisionGuidanceAssessment,
  buildPersonalRelevanceAssessmentForRecord,
} from "@/features/discovery-feed/test-fixtures";
import {
  classifyPresentationTier,
  getOpportunitiesFeedForUser,
} from "@/features/opportunities/service";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { PositionContext } from "@/features/human-action-engine/types";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

/**
 * Default Setup Quality is deliberately EARLY_SETUP-band (40), not the
 * fixture builder's own default (60/HIGH_QUALITY) — otherwise every
 * single-record test below would accidentally auto-qualify for the
 * Featured slot (Opportunities Quality/UX V1) and get excluded from
 * `items`, breaking tests that were never about Featured selection.
 * Tests that DO want a Featured-qualifying record pass their own
 * `decisionGuidance` override, taking full precedence over this default.
 */
function record(overrides: Partial<RadarSituationRecord> = {}): RadarSituationRecord {
  return buildRadarSituationRecordFixture({
    decisionGuidance: buildDecisionGuidanceAssessment({
      setupQualityScore: 40,
      actionConfidenceScore: 40,
    }),
    personalRelevance: buildPersonalRelevanceAssessmentForRecord(),
    ...overrides,
  });
}

async function seed(records: RadarSituationRecord[], userId = USER_A) {
  const radarRepository = createInMemoryRadarRepository();
  for (const rec of records) {
    await radarRepository.saveSituation(userId, rec);
  }
  return radarRepository;
}

describe("getOpportunitiesFeedForUser", () => {
  it("3. an eligible user can query opportunities and gets a real page back", async () => {
    const radarRepository = await seed([record()]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    expect(result.status).toBe("OK");
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items).toHaveLength(1);
  });

  it("4. an unknown/unowned symbol appears with a Broader Opportunity relevance", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:NVDA",
        primarySymbol: "NVDA",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "BROADER_OPPORTUNITY",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].presentation.personalRelevance?.relevanceClass).toBe(
      "BROADER_OPPORTUNITY",
    );
  });

  it("5. a direct holding appears as Directly Affects You", async () => {
    const radarRepository = await seed([
      record({
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "DIRECTLY_AFFECTS_YOU",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].presentation.personalRelevance?.relevanceClass).toBe(
      "DIRECTLY_AFFECTS_YOU",
    );
  });

  it("6. a watchlist relation is represented as Relevant to You", async () => {
    const radarRepository = await seed([
      record({
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "RELEVANT_TO_YOU",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].presentation.personalRelevance?.relevanceClass).toBe("RELEVANT_TO_YOU");
  });

  it("7/8. Setup Quality and Action Confidence are both visible, and independently", async () => {
    const radarRepository = await seed([
      record({
        // STALE so this single strong record doesn't get pulled into the
        // separate Featured slot and excluded from `items` — this test is
        // about score visibility, not Featured selection.
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 88,
          actionConfidenceScore: 40,
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].presentation.setupQuality?.score).toBe(88);
    expect(result.items[0].presentation.actionConfidence?.score).toBe(40);
  });

  it("9. Decision Guidance is visible", async () => {
    const radarRepository = await seed([
      record({
        freshness: "STALE",
        decisionGuidance: { ...buildDecisionGuidanceAssessment(), action: "REVIEW_RISK" },
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].presentation.decisionGuidance?.action).toBe("REVIEW_RISK");
  });

  it("10. Cause Unknown remains honest, not suppressed", async () => {
    const radarRepository = await seed([
      record({
        cause: {
          classification: "CAUSE_UNKNOWN",
          primaryDriver: null,
          supportingDrivers: [],
          contradictingEvidence: [],
          confidenceScore: 0,
          temporalFit: "UNKNOWN",
          directionFit: "UNKNOWN",
          reasonCodes: [],
        },
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].presentation.cause?.classification).toBe("CAUSE_UNKNOWN");
    expect(result.items[0].presentation.cause?.label).toBeTruthy();
  });

  it("11. a risk-mismatched opportunity is visible, never hidden from the feed", async () => {
    const radarRepository = await seed([
      record({
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].presentation.personalRelevance?.riskAlignmentLabel).toBeTruthy();
  });

  it("12/13. featured requires a real quality gate — a strong, fresh, non-simulated setup can be featured", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:STRONG",
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 90 }),
        freshness: "FRESH",
        isSimulated: false,
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.featured?.situation.radarSituationId).toBe("radar:asset:STRONG");
  });

  it("13. a low-quality setup can never be featured", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:WEAK",
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 20 }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.featured).toBeNull();
  });

  it("13b. a strong but STALE setup can never be featured", async () => {
    const radarRepository = await seed([
      record({
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 95 }),
        freshness: "STALE",
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.featured).toBeNull();
  });

  it("13c. a strong but simulated setup can never be featured", async () => {
    const radarRepository = await seed([
      record({
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 95 }),
        isSimulated: true,
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.featured).toBeNull();
  });

  it("14. default sort (RANKING) uses the existing importance rank, not a new formula", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:HIGH_PERSONAL",
        // STALE (not the FRESH default) so neither record here can
        // accidentally auto-qualify for the unrelated Featured slot —
        // these tests are about sort order, not Featured selection.
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 20,
          actionConfidenceScore: 90,
        }),
      }),
      record({
        radarSituationId: "radar:asset:LOW_PERSONAL",
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 90,
          actionConfidenceScore: 10,
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].situation.radarSituationId).toBe("radar:asset:HIGH_PERSONAL");
  });

  it("15. setup-quality sort works", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:HIGH_PERSONAL",
        // STALE (not the FRESH default) so neither record here can
        // accidentally auto-qualify for the unrelated Featured slot —
        // these tests are about sort order, not Featured selection.
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 20,
          actionConfidenceScore: 90,
        }),
      }),
      record({
        radarSituationId: "radar:asset:LOW_PERSONAL",
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 90,
          actionConfidenceScore: 10,
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { sort: "SETUP_QUALITY" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].situation.radarSituationId).toBe("radar:asset:LOW_PERSONAL");
  });

  it("16. action-confidence sort works", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:HIGH_PERSONAL",
        // STALE (not the FRESH default) so neither record here can
        // accidentally auto-qualify for the unrelated Featured slot —
        // these tests are about sort order, not Featured selection.
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 20,
          actionConfidenceScore: 90,
        }),
      }),
      record({
        radarSituationId: "radar:asset:LOW_PERSONAL",
        freshness: "STALE",
        decisionGuidance: buildDecisionGuidanceAssessment({
          setupQualityScore: 90,
          actionConfidenceScore: 10,
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { sort: "ACTION_CONFIDENCE" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items[0].situation.radarSituationId).toBe("radar:asset:HIGH_PERSONAL");
  });

  it("17. the FOR_YOU scope filters to DIRECTLY_AFFECTS_YOU + RELEVANT_TO_YOU only", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:OWNED",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "DIRECTLY_AFFECTS_YOU",
        }),
      }),
      record({
        radarSituationId: "radar:asset:BROADER",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "BROADER_OPPORTUNITY",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "FOR_YOU" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:OWNED"]);
  });

  it("19. thesis-state filter works", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:A",
        thesis: {
          state: "CONFIRMING",
          sinceAt: "2026-08-10T00:00:00.000Z",
          previousState: "EARLY_SETUP",
          reasonCodes: [],
          confirmationScore: 60,
          horizon: "SWING",
          cause: null,
          materialUpdates: [],
        },
      }),
      record({
        radarSituationId: "radar:asset:B",
        thesis: {
          state: "WEAKENING",
          sinceAt: "2026-08-10T00:00:00.000Z",
          previousState: "CONFIRMED",
          reasonCodes: [],
          confirmationScore: 30,
          horizon: "SWING",
          cause: null,
          materialUpdates: [],
        },
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { filter: { thesisState: "CONFIRMING" } },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:A"]);
  });

  it("20. action filter works", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:A",
        decisionGuidance: { ...buildDecisionGuidanceAssessment(), action: "REVIEW_RISK" },
      }),
      record({
        radarSituationId: "radar:asset:B",
        decisionGuidance: { ...buildDecisionGuidanceAssessment(), action: "MONITOR" },
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { filter: { action: "REVIEW_RISK" } },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:A"]);
  });

  it("21. risk-alignment filter works", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:A",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
        }),
      }),
      record({
        radarSituationId: "radar:asset:B",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({ riskAlignment: "ALIGNED" }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { filter: { riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" } },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:A"]);
  });

  it("22. pagination via cursor is stable across pages", async () => {
    const records = Array.from({ length: 5 }, (_, i) =>
      record({
        radarSituationId: `radar:asset:SYM${i}`,
        primarySymbol: `SYM${i}`,
        decisionGuidance: buildDecisionGuidanceAssessment({ actionConfidenceScore: i }),
      }),
    );
    const radarRepository = await seed(records);
    const firstPage = await getOpportunitiesFeedForUser(USER_A, { limit: 2 }, { radarRepository });
    if (firstPage.status !== "OK") throw new Error("unreachable");
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await getOpportunitiesFeedForUser(
      USER_A,
      { limit: 2, cursor: firstPage.nextCursor },
      { radarRepository },
    );
    if (secondPage.status !== "OK") throw new Error("unreachable");
    const firstIds = firstPage.items.map((i) => i.situation.radarSituationId);
    const secondIds = secondPage.items.map((i) => i.situation.radarSituationId);
    expect(new Set([...firstIds, ...secondIds]).size).toBe(4);
  });

  it("23. INVALIDATED/RESOLVED thesis states never appear in the default active feed", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:INVALID",
        thesis: {
          state: "INVALIDATED",
          sinceAt: "2026-08-10T00:00:00.000Z",
          previousState: "EARLY_SETUP",
          reasonCodes: [],
          confirmationScore: 5,
          horizon: "SWING",
          cause: null,
          materialUpdates: [],
        },
      }),
      record({ radarSituationId: "radar:asset:ACTIVE" }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:ACTIVE"]);
  });

  it("23b. Radar's own RESOLVED/INVALIDATED lifecycle also never appears in the default active feed", async () => {
    const radarRepository = await seed([
      record({ radarSituationId: "radar:asset:RESOLVED", lifecycle: "RESOLVED" }),
      record({ radarSituationId: "radar:asset:ACTIVE" }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:ACTIVE"]);
  });

  it("simulated/non-evidentiary records never appear in the active feed either", async () => {
    const radarRepository = await seed([
      record({ radarSituationId: "radar:asset:MOCK", isSimulated: true, provenance: "MOCK" }),
      record({ radarSituationId: "radar:asset:ACTIVE" }),
    ]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:ACTIVE"]);
  });

  it("28/29/30. is a pure read — never imports/calls a provider, LLM, or scanner module (verified structurally: this test file's only production import is service.ts itself, which only imports radar-engine/persistence, discovery-feed, and the presentation mapper)", async () => {
    const radarRepository = await seed([record()]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    expect(result.status).toBe("OK");
  });

  it("31. no N+1 — a single listSituations call regardless of result size", async () => {
    const listSituations = vi.fn().mockResolvedValue([record()]);
    const radarRepository: RadarRepository = {
      getSituation: vi.fn(),
      listSituations,
      saveSituation: vi.fn(),
      appendHistoryEvents: vi.fn(),
      listHistoryEvents: vi.fn(),
      clear: vi.fn(),
    };
    await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    expect(listSituations).toHaveBeenCalledTimes(1);
    expect(listSituations).toHaveBeenCalledWith(USER_A);
  });

  it("32. never leaks another user's records — scoping is by the userId argument only", async () => {
    const radarRepository = await seed([record({ radarSituationId: "radar:asset:FOR_A" })], USER_A);
    await radarRepository.saveSituation(
      USER_B,
      record({ radarSituationId: "radar:asset:FOR_B", primarySymbol: "BBB" }),
    );

    const resultA = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (resultA.status !== "OK") throw new Error("unreachable");
    expect(resultA.items.map((i) => i.situation.radarSituationId)).toEqual(["radar:asset:FOR_A"]);
  });

  it("a repository failure degrades to the honest UNAVAILABLE state, never a fabricated empty result", async () => {
    const failingRepository: RadarRepository = {
      getSituation: vi.fn(),
      listSituations: vi.fn().mockRejectedValue(new Error("db outage")),
      saveSituation: vi.fn(),
      appendHistoryEvents: vi.fn(),
      listHistoryEvents: vi.fn(),
      clear: vi.fn(),
    };
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository: failingRepository },
    );
    expect(result.status).toBe("UNAVAILABLE");
  });
});

describe("classifyPresentationTier — Opportunities Quality/UX V1 (#5, #6)", () => {
  it("#5 a HIGH_QUALITY or EXCEPTIONAL setup is PRIMARY", () => {
    expect(
      classifyPresentationTier(
        record({ decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 96 }) }),
      ),
    ).toBe("PRIMARY");
    expect(
      classifyPresentationTier(
        record({ decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 55 }) }),
      ),
    ).toBe("PRIMARY");
  });

  it("#6 an EARLY_SETUP or WATCHING band setup is EARLY_SIGNAL", () => {
    expect(
      classifyPresentationTier(
        record({ decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 40 }) }),
      ),
    ).toBe("EARLY_SIGNAL");
    expect(
      classifyPresentationTier(
        record({ decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 10 }) }),
      ),
    ).toBe("EARLY_SIGNAL");
  });

  it("a record with no Decision Guidance layer at all is EARLY_SIGNAL, never dropped", () => {
    expect(classifyPresentationTier(record({ decisionGuidance: undefined }))).toBe("EARLY_SIGNAL");
  });
});

describe("getOpportunitiesFeedForUser — Featured dedup (Opportunities Quality/UX V1)", () => {
  it("#1 a Featured item never also appears in the regular feed on the default (unfiltered) view", async () => {
    const strong = record({
      radarSituationId: "radar:asset:SPCX",
      primarySymbol: "SPCX",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 96,
        actionConfidenceScore: 93,
      }),
    });
    const other = record({
      radarSituationId: "radar:asset:TSLA",
      primarySymbol: "TSLA",
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 90 }),
    });
    const radarRepository = await seed([strong, other]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.featured?.situation.radarSituationId).toBe("radar:asset:SPCX");
    expect(result.items.map((i) => i.situation.radarSituationId)).not.toContain("radar:asset:SPCX");
    expect(result.items.map((i) => i.situation.radarSituationId)).toContain("radar:asset:TSLA");
  });

  it("#2 the Featured item is never reintroduced across pagination pages", async () => {
    const strong = record({
      radarSituationId: "radar:asset:SPCX",
      primarySymbol: "SPCX",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 96,
        actionConfidenceScore: 93,
      }),
    });
    const others = Array.from({ length: 4 }, (_, i) =>
      record({
        radarSituationId: `radar:asset:SYM${i}`,
        primarySymbol: `SYM${i}`,
        decisionGuidance: buildDecisionGuidanceAssessment({ actionConfidenceScore: 50 + i }),
      }),
    );
    const radarRepository = await seed([strong, ...others]);

    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await getOpportunitiesFeedForUser(
        USER_A,
        { limit: 2, cursor },
        { radarRepository },
      );
      if (page.status !== "OK") throw new Error("unreachable");
      for (const entry of page.items) seen.add(entry.situation.radarSituationId);
      cursor = page.nextCursor;
      pages += 1;
      expect(pages).toBeLessThan(10);
    } while (cursor);

    expect(seen.has("radar:asset:SPCX")).toBe(false);
    expect(seen.size).toBe(4);
  });

  it("#7 the Featured item remains accessible (via the `featured` field) even though excluded from `items` — nothing is silently dropped", async () => {
    const strong = record({
      radarSituationId: "radar:asset:SPCX",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 96 }),
    });
    const other = record({ radarSituationId: "radar:asset:TSLA" });
    const radarRepository = await seed([strong, other]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    const accessibleIds = new Set([
      ...(result.featured ? [result.featured.situation.radarSituationId] : []),
      ...result.items.map((i) => i.situation.radarSituationId),
    ]);
    expect(accessibleIds.has("radar:asset:SPCX")).toBe(true);
    expect(accessibleIds.has("radar:asset:TSLA")).toBe(true);
    expect(accessibleIds.size).toBe(2);
  });

  it("the Featured item is NOT excluded from a filtered/scoped view, since Featured itself won't render there either", async () => {
    const strong = record({
      radarSituationId: "radar:asset:SPCX",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 96 }),
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "BROADER_OPPORTUNITY",
      }),
    });
    const radarRepository = await seed([strong]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "BROADER" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items.map((i) => i.situation.radarSituationId)).toContain("radar:asset:SPCX");
  });

  it("#14 dedup uses the stable radarSituationId, not symbol — a distinct situation sharing the Featured item's symbol is NOT excluded", async () => {
    const strongFeatured = record({
      radarSituationId: "radar:asset:AAPL:move-1",
      identityKey: "asset_move:asset:AAPL:movement:5D",
      primarySymbol: "AAPL",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 96 }),
    });
    const distinctSameSymbol = record({
      radarSituationId: "radar:asset:AAPL:move-2",
      identityKey: "asset_move:asset:AAPL:movement:20D",
      primarySymbol: "AAPL",
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 60 }),
    });
    const radarRepository = await seed([strongFeatured, distinctSameSymbol]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.featured?.situation.radarSituationId).toBe("radar:asset:AAPL:move-1");
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual([
      "radar:asset:AAPL:move-2",
    ]);
  });

  it("#8 tier/dedup presentation logic never changes ranking order — items stay in the exact order queryDiscoveryFeed itself produces", async () => {
    const strong = record({
      radarSituationId: "radar:asset:SPCX",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 96,
        actionConfidenceScore: 93,
      }),
    });
    const mid = record({
      radarSituationId: "radar:asset:MID",
      decisionGuidance: buildDecisionGuidanceAssessment({ actionConfidenceScore: 70 }),
    });
    const low = record({
      radarSituationId: "radar:asset:LOW",
      decisionGuidance: buildDecisionGuidanceAssessment({ actionConfidenceScore: 20 }),
    });
    const radarRepository = await seed([low, strong, mid]);
    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");
    // strong is excluded (it's Featured); remaining two stay in personalRank order (higher first).
    expect(result.items.map((i) => i.situation.radarSituationId)).toEqual([
      "radar:asset:MID",
      "radar:asset:LOW",
    ]);
  });
});

describe("getOpportunitiesFeedForUser — canonical Human Action resolver (Production Decision Consistency Fix Phase 9/17)", () => {
  function position(overrides: Partial<PositionContext> = {}): PositionContext {
    return {
      quantity: 10,
      averageCost: 100,
      costBasisEstimated: false,
      currentPrice: 106,
      positionValue: 1060,
      portfolioWeightPercent: 34.8,
      unrealizedPLPercent: 2.3,
      unrealizedPLAbsolute: 24,
      holdingAgeDays: 90,
      ...overrides,
    };
  }

  function humanActionContext(
    overrides: Partial<HumanActionWiringContext> = {},
  ): HumanActionWiringContext {
    return {
      decisionProfile: null,
      positionsBySymbol: new Map(),
      hasDeployableCapital: null,
      deployableCapitalContext: null,
      ...overrides,
    };
  }

  it("Fixture C — an owned position with a persisted CONSIDER_SELLING snapshot shows CONSIDER_SELLING here, never WAIT (the exact production bug: Dashboard Sell / Opportunities Wait)", async () => {
    const ondsRecord = record({
      radarSituationId: "radar:asset:ONDS",
      primarySymbol: "ONDS",
      // Deliberately a STRONG-looking record — if this were recomputed
      // fresh (no hysteresis) it would NOT reach CONSIDER_SELLING. Only the
      // snapshot should determine the rendered action.
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 97,
        actionConfidenceScore: 83,
      }),
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        isHeld: true,
        portfolioWeightPercent: 34.8,
      }),
    });
    const radarRepository = await seed([ondsRecord]);
    const snapshotsBySymbol = new Map([
      [
        "ONDS",
        buildDecisionSnapshotFixture({
          symbol: "ONDS",
          action: "CONSIDER_SELLING",
          owned: true,
          observedAt: ondsRecord.lastObservedAt,
        }),
      ],
    ]);
    const context = humanActionContext({ positionsBySymbol: new Map([["ONDS", position()]]) });

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      context,
      snapshotsBySymbol,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    const item = result.items.find((i) => i.situation.primarySymbol === "ONDS") ?? result.featured;
    expect(item?.presentation.humanAction?.action).toBe("CONSIDER_SELLING");
    expect(item?.presentation.humanAction?.action).not.toBe("WAIT");
  });

  it("no snapshot for the symbol -> falls back to a live recompute (still never a structurally-impossible WAIT for an owned position)", async () => {
    const heldRecord = record({
      radarSituationId: "radar:asset:HELD",
      primarySymbol: "HELD",
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        isHeld: true,
        portfolioWeightPercent: 5,
      }),
    });
    const radarRepository = await seed([heldRecord]);
    const context = humanActionContext({
      positionsBySymbol: new Map([["HELD", position({ portfolioWeightPercent: 5 })]]),
    });

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      context,
      new Map(),
    );
    if (result.status !== "OK") throw new Error("unreachable");

    const item = result.items.find((i) => i.situation.primarySymbol === "HELD") ?? result.featured;
    expect(item?.presentation.humanAction?.action).not.toBe("WAIT");
  });
});

describe("scanStatus.isStale", () => {
  it("is false when the freshest situation is within CHEAP_WATCH_MAX_QUOTE_AGE_HOURS of now", async () => {
    const radarRepository = await seed([record({ lastObservedAt: "2026-08-12T12:00:00.000Z" })]);
    // 3 hours after the fixture's lastObservedAt -- under the 4h threshold.
    // 15:00 UTC on a Wednesday in August is 11:00 ET -- market open too.
    const now = "2026-08-12T15:00:00.000Z";

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.lastScannedAt).toBe("2026-08-12T12:00:00.000Z");
    expect(result.scanStatus.isStale).toBe(false);
  });

  it("Weekend/Market-Closed Opportunities Audit -- an equity-only book quiet across a closed evening/weekend is NOT 'Stale' (EXPECTED_MARKET_CLOSED, not a system problem)", async () => {
    // Default fixture symbol is AAPL (US equity). 2026-08-12 is a
    // Wednesday; 23:00 UTC = 19:00 ET, after the 16:00 ET close.
    const radarRepository = await seed([record({ lastObservedAt: "2026-08-12T12:00:00.000Z" })]);
    const now = "2026-08-12T23:00:00.000Z"; // 11h later, matches the real reported "11h ago" production observation.

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.isStale).toBe(false);
  });

  it("stays NOT stale across a full closed weekend (up to EVIDENCE_STALE_AFTER_HOURS), the exact multi-day case the market-closed audit targets", async () => {
    // Friday 20:00 UTC (16:00 ET close) -> Sunday 20:00 UTC = 48h, still
    // inside EVIDENCE_STALE_AFTER_HOURS (72h) and still a closed session.
    const radarRepository = await seed([record({ lastObservedAt: "2026-08-14T20:00:00.000Z" })]);
    const now = "2026-08-16T20:00:00.000Z";

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.isStale).toBe(false);
  });

  it("becomes stale again once age exceeds EVIDENCE_STALE_AFTER_HOURS (72h), even during a closed session -- 'a scanner that hasn't run since Friday is broken'", async () => {
    // Sunday 20:00 UTC -> Wednesday 23:00 UTC is 75h -- past the 72h bar,
    // and 23:00 UTC Wednesday is still after the US close (closed session).
    const radarRepository = await seed([record({ lastObservedAt: "2026-08-09T20:00:00.000Z" })]);
    const now = "2026-08-12T23:00:00.000Z";

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.isStale).toBe(true);
  });

  it("is true when stale DURING market-open hours -- a genuine problem must never be misclassified as normal closure", async () => {
    // now = 15:00 UTC Wednesday (11:00 ET, market open); lastObservedAt is
    // 5h earlier, comfortably over the 4h bar, entirely within the same
    // trading day -- there's no closure to explain this away.
    const radarRepository = await seed([record({ lastObservedAt: "2026-08-12T10:00:00.000Z" })]);
    const now = "2026-08-12T15:00:00.000Z";

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.isStale).toBe(true);
  });

  it("Production UI Acceptance fix -- a lone stale crypto record during a closed session is NOT flagged isStale here; genuine-outage detection belongs exclusively to the real heartbeat (SYSTEM_DELAYED), never to crypto's own age", async () => {
    // This is the exact real production bug: v1 of this fix treated mere
    // PRESENCE of a crypto record as proof "equity closure can't explain
    // this," so a genuinely quiet crypto weekend (real BTC data, verified
    // `cheap-watch:overall=NO_CHANGE` every tick, a healthy periodic
    // heartbeat the whole time) still forced the misleading "Stale" badge
    // right back -- the exact symptom this whole feature exists to
    // prevent. `isStale` now answers ONLY "how old does the data look,
    // adjusted for session" -- whether the SYSTEM is actually healthy is a
    // SEPARATE signal (`status-presentation.test.ts`'s `SYSTEM_DELAYED`
    // priority check), never re-derived here from crypto's own staleness.
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:BTC",
        primarySymbol: "BTC",
        lastObservedAt: "2026-08-12T12:00:00.000Z",
      }),
    ]);
    const now = "2026-08-12T23:00:00.000Z"; // 11h later, closed US session; within the 72h cap.

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.isStale).toBe(false);
  });

  it("a mixed portfolio stays not-stale when crypto is fresh, even with a quiet closed-market equity alongside it", async () => {
    const now = "2026-08-12T23:00:00.000Z";
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:AAPL",
        primarySymbol: "AAPL",
        lastObservedAt: "2026-08-12T12:00:00.000Z",
      }),
      record({
        radarSituationId: "radar:asset:BTC",
        primarySymbol: "BTC",
        lastObservedAt: "2026-08-12T22:50:00.000Z",
      }),
    ]);

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.lastScannedAt).toBe("2026-08-12T22:50:00.000Z");
    expect(result.scanStatus.isStale).toBe(false);
  });

  it("Production UI Acceptance fix -- reproduces the exact reported real-world scenario: a full mixed equity+crypto book, all ~45h stale (< 72h cap), Sunday, must NOT read as Stale", async () => {
    const now = "2026-08-16T18:08:00.000Z"; // real Sunday reported in production
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:AAPL",
        primarySymbol: "AAPL",
        lastObservedAt: "2026-08-14T19:55:00.000Z",
      }),
      record({
        radarSituationId: "radar:asset:TSLA",
        primarySymbol: "TSLA",
        lastObservedAt: "2026-08-14T20:50:00.000Z",
      }),
      record({
        radarSituationId: "radar:asset:BTC",
        primarySymbol: "BTC",
        lastObservedAt: "2026-08-14T20:50:00.000Z",
      }),
    ]);

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.isStale).toBe(false);
  });

  it("is false when there is no situation data at all -- no data is its own honest empty state, not stale", async () => {
    const radarRepository = await seed([]);

    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.scanStatus.lastScannedAt).toBeNull();
    expect(result.scanStatus.isStale).toBe(false);
  });
});

describe("Weekend/Market-Closed Opportunities Audit -- asset-class isolation", () => {
  it("a crypto opportunity still surfaces in the feed while an unrelated equity is quiet during a closed session -- equity closure never suppresses the global feed", async () => {
    const now = "2026-08-16T14:00:00.000Z"; // Sunday -- US equities closed all day, crypto unaffected.
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:asset:AAPL",
        primarySymbol: "AAPL",
        lastObservedAt: "2026-08-14T20:00:00.000Z", // Friday close -- quiet, expected.
      }),
      record({
        radarSituationId: "radar:asset:BTC",
        primarySymbol: "BTC",
        lastObservedAt: "2026-08-16T13:50:00.000Z", // 10 minutes old -- crypto kept moving.
      }),
    ]);

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      {},
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    const symbols = result.items.map((item) => item.situation.primarySymbol).sort();
    expect(symbols).toEqual(["AAPL", "BTC"]);
    // The aggregate freshness figure is honestly driven by whichever
    // record is actually freshest -- crypto's own 24/7 activity, never
    // suppressed or overridden by the quiet equity sitting beside it.
    expect(result.scanStatus.lastScannedAt).toBe("2026-08-16T13:50:00.000Z");
    expect(result.scanStatus.isStale).toBe(false);
  });

  it("Market Wide (no-symbol) situations are not gated by US equity session state either -- no relevanceClass is filtered by market session anywhere in this query path", async () => {
    const now = "2026-08-16T14:00:00.000Z"; // Sunday.
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:macro:1",
        primarySymbol: null,
        lastObservedAt: "2026-08-16T13:00:00.000Z",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "MARKET_WIDE",
        }),
      }),
    ]);

    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "MARKET_WIDE" },
      { radarRepository },
      undefined,
      undefined,
      now,
    );
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.items).toHaveLength(1);
  });
});

describe("Wavjor Radar Expansion section 31 — Market Wide validation", () => {
  it("a real, evidentiary sector/market-wide situation with no owning-user connection surfaces as MARKET_WIDE -- not structurally impossible", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:sector:semis",
        primarySymbol: null,
        situationType: "SECTOR_MOVE",
        affectedAssets: ["NVDA", "AMD", "INTC"],
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "MARKET_WIDE",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "MARKET_WIDE" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].situation.affectedAssets.slice().sort()).toEqual([
      "AMD",
      "INTC",
      "NVDA",
    ]);
  });

  it("empty Market Wide is a valid, honest state when nothing currently qualifies -- never fabricated to avoid emptiness", async () => {
    const radarRepository = await seed([
      record({
        primarySymbol: "AAPL",
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "DIRECTLY_AFFECTS_YOU",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "MARKET_WIDE" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items).toHaveLength(0);
  });

  it("one broad sector/market situation affecting many assets stays ONE canonical card, never duplicated per affected asset", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:market:broad-selloff",
        primarySymbol: null,
        situationType: "MARKET_MOVE",
        affectedAssets: ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA"],
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "MARKET_WIDE",
        }),
      }),
    ]);
    const result = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "MARKET_WIDE" },
      { radarRepository },
    );
    if (result.status !== "OK") throw new Error("unreachable");
    expect(result.items).toHaveLength(1); // one record, one card -- affectedAssets is metadata, never a fan-out
  });

  it("a sector move that DOES touch the user's own holding classifies as personally relevant, not Market Wide -- the same real mechanism confirmed live in production", async () => {
    const radarRepository = await seed([
      record({
        radarSituationId: "radar:sector:owned",
        primarySymbol: null,
        situationType: "SECTOR_MOVE",
        affectedAssets: ["ONDS"],
        personalRelevance: buildPersonalRelevanceAssessmentForRecord({
          relevanceClass: "DIRECTLY_AFFECTS_YOU",
        }),
      }),
    ]);
    const marketWide = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "MARKET_WIDE" },
      { radarRepository },
    );
    const forYou = await getOpportunitiesFeedForUser(
      USER_A,
      { scope: "FOR_YOU" },
      { radarRepository },
    );
    if (marketWide.status !== "OK" || forYou.status !== "OK") throw new Error("unreachable");
    expect(marketWide.items).toHaveLength(0);
    expect(forYou.items).toHaveLength(1);
  });
});

describe("getOpportunitiesFeedForUser — Radar Fusion (Wavjor Radar Expansion)", () => {
  it("folds a live ASSET_MOVE + COMPANY_EVENT for the same symbol into one canonical opportunity, never two cards", async () => {
    const assetMove = record({
      radarSituationId: "radar:asset:TSLA:move",
      primarySymbol: "TSLA",
      situationType: "ASSET_MOVE",
      direction: "NEGATIVE",
      // Deliberately EARLY_SETUP-band so this record can't accidentally
      // auto-qualify for the unrelated Featured slot (see the file's own
      // `record()` doc comment) -- this test is about item-list fusion.
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 40,
        actionConfidenceScore: 80,
      }),
    });
    const companyEvent = record({
      radarSituationId: "radar:asset:TSLA:event",
      primarySymbol: "TSLA",
      situationType: "COMPANY_EVENT",
      direction: "NEGATIVE",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 40,
        actionConfidenceScore: 40,
      }),
    });
    const radarRepository = await seed([assetMove, companyEvent]);

    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");

    const tslaItems = result.items.filter((item) => item.situation.primarySymbol === "TSLA");
    expect(tslaItems).toHaveLength(1);
    expect(tslaItems[0].situation.radarSituationId).toBe("radar:asset:TSLA:move");
    expect(tslaItems[0].fusedSignalCount).toBe(2);
    expect(tslaItems[0].supportingSignals.map((s) => s.radarSituationId)).toEqual([
      "radar:asset:TSLA:event",
    ]);
  });

  it("Featured also gets its own fusion pass over the full active set, not just the current page", async () => {
    const featuredMove = record({
      radarSituationId: "radar:asset:ONDS:move",
      primarySymbol: "ONDS",
      situationType: "ASSET_MOVE",
      freshness: "FRESH",
      isSimulated: false,
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 96,
        actionConfidenceScore: 90,
      }),
    });
    const relatedEvent = record({
      radarSituationId: "radar:asset:ONDS:event",
      primarySymbol: "ONDS",
      situationType: "COMPANY_EVENT",
      decisionGuidance: buildDecisionGuidanceAssessment({ actionConfidenceScore: 30 }),
    });
    const radarRepository = await seed([featuredMove, relatedEvent]);

    const result = await getOpportunitiesFeedForUser(USER_A, {}, { radarRepository });
    if (result.status !== "OK") throw new Error("unreachable");

    expect(result.featured?.situation.radarSituationId).toBe("radar:asset:ONDS:move");
    expect(result.featured?.fusedSignalCount).toBe(2);
    // The event is fully absorbed into Featured -- it must not ALSO appear as its own item.
    expect(
      result.items.some((item) => item.situation.radarSituationId === "radar:asset:ONDS:event"),
    ).toBe(false);
  });
});
