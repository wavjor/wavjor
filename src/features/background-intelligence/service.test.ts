import { describe, expect, it, vi } from "vitest";
import { createInMemorySignalRepository } from "@/features/signal-engine/in-memory-repository";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import {
  getBackgroundIntelligenceForUser,
  shouldAdvanceWatermark,
} from "@/features/background-intelligence/service";
import {
  EMPTY_BACKGROUND_INTELLIGENCE,
  UNAVAILABLE_BACKGROUND_INTELLIGENCE,
} from "@/features/background-intelligence/types";
import {
  buildRadarSituationRecordFixture,
  buildSignalRecordFixture,
} from "@/features/background-intelligence/test-fixtures";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

async function seedRepos(opts: {
  signals?: Parameters<SignalRepository["saveSignalState"]>[1][];
  situations?: Parameters<RadarRepository["saveSituation"]>[1][];
  userId?: string;
}) {
  const signalRepository = createInMemorySignalRepository();
  const radarRepository = createInMemoryRadarRepository();
  const userId = opts.userId ?? USER_A;
  for (const record of opts.signals ?? []) {
    await signalRepository.saveSignalState(userId, record);
  }
  for (const record of opts.situations ?? []) {
    await radarRepository.saveSituation(userId, record);
  }
  return { signalRepository, radarRepository };
}

describe("getBackgroundIntelligenceForUser", () => {
  it("a brand-new user with zero rows in either engine gets the honest empty-but-available state", async () => {
    const { signalRepository, radarRepository } = await seedRepos({});
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result).toEqual(EMPTY_BACKGROUND_INTELLIGENCE);
  });

  it("a CRITICAL, new signal surfaces in whileYouWereAway", async () => {
    const critical = buildSignalRecordFixture({
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 30,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [critical] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(1);
    expect(result.whileYouWereAway[0].attentionClass).toBe("CRITICAL");
    expect(result.hasAnyBackgroundHistory).toBe(true);
  });

  it("a low-priority WATCHING item does not clutter whileYouWereAway — it appears only in wavjorIsWatching", async () => {
    const watching = buildSignalRecordFixture({
      relevance: {
        tier: "NONE",
        positionWeightPercent: null,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [watching] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toHaveLength(1);
  });

  it("a resolved/invalidated (BACKGROUND_ONLY) item never appears in either bucket, even though it counts toward hasAnyBackgroundHistory", async () => {
    const resolved = buildRadarSituationRecordFixture({ lifecycle: "RESOLVED" });
    const { signalRepository, radarRepository } = await seedRepos({ situations: [resolved] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toEqual([]);
    expect(result.hasAnyBackgroundHistory).toBe(true);
  });

  it("a recurring, unchanged NOTABLE-eligible item does not appear as new in whileYouWereAway (watermark after its observedAt)", async () => {
    const unchanged = buildSignalRecordFixture({
      lifecycle: "ACTIVE",
      strength: { score: 55, band: "MODERATE", components: [] },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [unchanged] });
    const result = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T13:00:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
  });

  it("simulated/mock evidence can never produce a trusted whileYouWereAway or wavjorIsWatching item", async () => {
    const mock = buildSignalRecordFixture({ isSimulated: true, provenance: "MOCK" });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [mock] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toEqual([]);
  });

  it("DATA_UNAVAILABLE-flavored evidence (UNAVAILABLE provenance) never appears as a market conclusion", async () => {
    const unavailableEvidence = buildSignalRecordFixture({
      provenance: "UNAVAILABLE",
      evidence: [],
    });
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [unavailableEvidence],
    });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toEqual([]);
  });

  it("caps whileYouWereAway at 3 and wavjorIsWatching at 6, keeping the highest-attention items first", async () => {
    const criticalSignals = Array.from({ length: 5 }, (_, i) =>
      buildSignalRecordFixture({
        signalId: `sig:asset:SYM${i}`,
        symbol: `SYM${i}`,
        relevance: {
          tier: "HOLDING",
          positionWeightPercent: 10,
          portfolioConcentrationFlag: true,
          assetConcentrationFlag: true,
          reasons: [],
        },
      }),
    );
    const watchingSignals = Array.from({ length: 8 }, (_, i) =>
      buildSignalRecordFixture({
        signalId: `sig:asset:WATCH${i}`,
        symbol: `WATCH${i}`,
        relevance: {
          tier: "NONE",
          positionWeightPercent: null,
          portfolioConcentrationFlag: false,
          assetConcentrationFlag: false,
          reasons: [],
        },
      }),
    );
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [...criticalSignals, ...watchingSignals],
    });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(3);
    expect(result.wavjorIsWatching).toHaveLength(6);
  });

  it("a repository failure degrades to the honest 'unavailable' state, never a fabricated empty/clean result", async () => {
    const failingSignalRepository: SignalRepository = {
      getSignalState: vi.fn(),
      listSignalStates: vi.fn().mockRejectedValue(new Error("db outage")),
      saveSignalState: vi.fn(),
      appendHistoryEvents: vi.fn(),
      listHistoryEvents: vi.fn(),
      clear: vi.fn(),
    };
    const radarRepository = createInMemoryRadarRepository();
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository: failingSignalRepository,
      radarRepository,
    });
    expect(result.unavailable).toBe(true);
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toEqual([]);
    expect(result.monitoringStatus.status).toBe("UNAVAILABLE");
    expect(result.monitoringStatus.hasReliableFindings).toBe(false);
  });

  it("never leaks another user's records — scoping is by the userId argument only", async () => {
    const forUserA = buildSignalRecordFixture({ signalId: "sig:asset:AAA", symbol: "AAA" });
    const forUserB = buildSignalRecordFixture({ signalId: "sig:asset:BBB", symbol: "BBB" });
    const signalRepository = createInMemorySignalRepository();
    const radarRepository = createInMemoryRadarRepository();
    await signalRepository.saveSignalState(USER_A, forUserA);
    await signalRepository.saveSignalState(USER_B, forUserB);

    const resultA = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    const idsA = [...resultA.whileYouWereAway, ...resultA.wavjorIsWatching].map(
      (item) => item.symbol,
    );
    expect(idsA).not.toContain("BBB");
  });

  it("only calls the two bounded repository list methods — never re-runs Signal/Radar/Intelligence engines or any provider", async () => {
    const listSignalStates = vi.fn().mockResolvedValue([]);
    const listSituations = vi.fn().mockResolvedValue([]);
    const signalRepository: SignalRepository = {
      getSignalState: vi.fn(),
      listSignalStates,
      saveSignalState: vi.fn(),
      appendHistoryEvents: vi.fn(),
      listHistoryEvents: vi.fn(),
      clear: vi.fn(),
    };
    const radarRepository: RadarRepository = {
      getSituation: vi.fn(),
      listSituations,
      saveSituation: vi.fn(),
      appendHistoryEvents: vi.fn(),
      listHistoryEvents: vi.fn(),
      clear: vi.fn(),
    };
    await getBackgroundIntelligenceForUser(USER_A, null, { signalRepository, radarRepository });
    expect(listSignalStates).toHaveBeenCalledTimes(1);
    expect(listSituations).toHaveBeenCalledTimes(1);
    expect(listSignalStates).toHaveBeenCalledWith(USER_A);
    expect(listSituations).toHaveBeenCalledWith(USER_A);
  });
});

describe("getBackgroundIntelligenceForUser — since-last-visit watermark semantics", () => {
  it("first-ever visit (null watermark) shows a currently-eligible item as new, even though it is not this evaluation's freshest change", async () => {
    const item = buildSignalRecordFixture({ lifecycle: "ACTIVE" });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [item] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(1);
  });

  it("a watermark strictly before the item's observedAt still shows it as new", async () => {
    const item = buildSignalRecordFixture({ lifecycle: "ACTIVE" }); // observedAt 2026-08-10T12:00:00.000Z
    const { signalRepository, radarRepository } = await seedRepos({ signals: [item] });
    const result = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T11:00:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(1);
  });

  it("a watermark at/after the item's observedAt hides it — the user already saw this", async () => {
    const item = buildSignalRecordFixture({ lifecycle: "ACTIVE" });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [item] });
    const result = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T12:00:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
  });

  it("the exact gap the watermark fixes: a signal that changed and then stabilized between two visits still shows as new — lifecycle/novelty alone would have hidden it", async () => {
    // observedAt reflects when it LAST genuinely changed (2026-08-10T14:00) even
    // though lifecycle has since settled back to ACTIVE (novelty proxy = UNCHANGED).
    const stabilizedAfterChange = buildSignalRecordFixture({
      lifecycle: "ACTIVE",
      updatedAt: "2026-08-10T14:00:00.000Z",
    });
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [stabilizedAfterChange],
    });
    // User's last visit was BEFORE the change happened.
    const result = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T13:00:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(1);
    expect(result.whileYouWereAway[0].isNewSinceLastView).toBe(false); // engine-truth proxy alone says "not new"
  });

  it("a user opening the Dashboard twice in quick succession with an advancing watermark sees the item once, not twice", async () => {
    const item = buildSignalRecordFixture({ lifecycle: "ACTIVE" }); // observedAt 12:00:00
    const { signalRepository, radarRepository } = await seedRepos({ signals: [item] });

    const firstVisit = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(firstVisit.whileYouWereAway).toHaveLength(1);

    // Second visit's watermark is now "after" the item's observedAt (simulating
    // actions.ts having advanced it to "now" following the first, successful visit).
    const secondVisit = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T12:05:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(secondVisit.whileYouWereAway).toEqual([]);
  });

  it("an item that changes again after the user acknowledged the first change becomes new again", async () => {
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [
        buildSignalRecordFixture({ lifecycle: "ACTIVE", updatedAt: "2026-08-10T12:00:00.000Z" }),
      ],
    });

    // User visits after the first change — no longer new.
    const afterFirstChange = await getBackgroundIntelligenceForUser(
      USER_A,
      "2026-08-10T12:30:00.000Z",
      { signalRepository, radarRepository },
    );
    expect(afterFirstChange.whileYouWereAway).toEqual([]);

    // The signal materially changes again, later.
    await signalRepository.saveSignalState(
      USER_A,
      buildSignalRecordFixture({
        lifecycle: "STRENGTHENING",
        updatedAt: "2026-08-10T13:00:00.000Z",
      }),
    );

    // Same watermark as the user's last visit (12:30) — the new change (13:00) is after it.
    const afterSecondChange = await getBackgroundIntelligenceForUser(
      USER_A,
      "2026-08-10T12:30:00.000Z",
      { signalRepository, radarRepository },
    );
    expect(afterSecondChange.whileYouWereAway).toHaveLength(1);
  });
});

describe("getBackgroundIntelligenceForUser — monitoringStatus wiring", () => {
  it("a brand-new user (no history) gets NEVER_RUN, matching EMPTY_BACKGROUND_INTELLIGENCE (#4 never-run → starting state)", async () => {
    const { signalRepository, radarRepository } = await seedRepos({});
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.monitoringStatus.status).toBe("NEVER_RUN");
  });

  it("real history with fully live evidence produces a HEALTHY monitoringStatus alongside real findings (#9 findings still surface)", async () => {
    const critical = buildSignalRecordFixture({
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 30,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [critical] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });

    expect(result.whileYouWereAway).toHaveLength(1);
    expect(result.monitoringStatus.status).toBe("HEALTHY");
    expect(result.monitoringStatus.hasReliableFindings).toBe(true);
    expect(result.monitoringStatus.monitoredAssetCount).toBeGreaterThan(0);
    expect(result.monitoringStatus.lastCheckedAt).not.toBeNull();
  });

  it("hasReliableFindings is false when whileYouWereAway is empty, even though real background history exists (#7 healthy + no findings → calm)", async () => {
    const unchanged = buildSignalRecordFixture({ lifecycle: "ACTIVE" });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [unchanged] });
    const result = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T13:00:00.000Z", {
      signalRepository,
      radarRepository,
    });

    expect(result.whileYouWereAway).toEqual([]);
    expect(result.monitoringStatus.hasReliableFindings).toBe(false);
  });
});

/**
 * Root cause fix (production controlled-user verification): the watermark
 * previously advanced on EVERY successful read, including ones that DID
 * surface findings — so a read whose response never actually reached the
 * user's screen (duplicate request, prefetch, lost network response) could
 * permanently hide real findings from every later visit. Only a genuinely
 * calm read (nothing left to show) is safe to acknowledge.
 */
describe("shouldAdvanceWatermark", () => {
  it("(#3) a genuinely calm, available read is safe to advance", () => {
    expect(shouldAdvanceWatermark(EMPTY_BACKGROUND_INTELLIGENCE)).toBe(true);
  });

  it("(#3) a read that surfaced whileYouWereAway findings must NOT self-acknowledge", async () => {
    const critical = buildSignalRecordFixture({
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 30,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [critical] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(1);
    expect(shouldAdvanceWatermark(result)).toBe(false);
  });

  it("never advances on an unavailable read, regardless of content", () => {
    expect(shouldAdvanceWatermark(UNAVAILABLE_BACKGROUND_INTELLIGENCE)).toBe(false);
  });

  it("(#4) filtered/background-only items alone (nothing reaches whileYouWereAway) still allow the watermark to advance", async () => {
    const resolved = buildRadarSituationRecordFixture({ lifecycle: "RESOLVED" });
    const { signalRepository, radarRepository } = await seedRepos({ situations: [resolved] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(shouldAdvanceWatermark(result)).toBe(true);
  });

  it("(#5) idempotency: since a non-empty read never mutates the watermark, an identical follow-up read reproduces the same item instead of losing it", async () => {
    const critical = buildSignalRecordFixture({
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 30,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [critical] });

    const firstRead = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T11:00:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(firstRead.whileYouWereAway).toHaveLength(1);
    expect(shouldAdvanceWatermark(firstRead)).toBe(false);

    // Simulates a duplicate/retried read arriving with the SAME
    // (correctly un-advanced) watermark — the finding must still be there.
    const secondRead = await getBackgroundIntelligenceForUser(USER_A, "2026-08-10T11:00:00.000Z", {
      signalRepository,
      radarRepository,
    });
    expect(secondRead.whileYouWereAway).toHaveLength(1);
    expect(secondRead.whileYouWereAway[0].id).toBe(firstRead.whileYouWereAway[0].id);
  });
});
