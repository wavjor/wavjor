import { describe, expect, it, vi } from "vitest";
import { createInMemorySignalRepository } from "@/features/signal-engine/in-memory-repository";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import {
  getBackgroundIntelligenceForUser,
  resolveWatermarkAdvance,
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
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { PositionContext } from "@/features/human-action-engine/types";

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

  it("Radar Intelligence Presentation V2 — radarPresentations is built for every radar-origin item in radarHighlights, keyed by item id", async () => {
    const situation = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      relevance: { tier: "WATCHLIST", personalImpact: 50, reasons: [] },
      severity: { score: 40, band: "NORMAL", components: [] },
    });
    const { signalRepository, radarRepository } = await seedRepos({ situations: [situation] });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.radarHighlights.length).toBeGreaterThan(0);
    const item = result.radarHighlights[0];
    expect(result.radarPresentations[item.id]).toBeDefined();
    expect(result.radarPresentations[item.id].symbol).toBe("NVDA");
  });

  it("radarPresentations is empty when nothing radar-origin is selected into any bucket", async () => {
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [buildSignalRecordFixture()],
    });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.radarPresentations).toEqual({});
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

  it("Dashboard V2 consolidation — a signal item and a radar item for the same symbol in whileYouWereAway collapse to just the richer radar one", async () => {
    const signalAapl = buildSignalRecordFixture({
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 30,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
    });
    const radarAapl = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset_move:asset:AAPL:movement:5D:v2",
      primarySymbol: "AAPL",
      relevance: { tier: "OWNED", personalImpact: 90, reasons: ["fixture"] },
    });
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [signalAapl],
      situations: [radarAapl],
    });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toHaveLength(1);
    expect(result.whileYouWereAway[0].sourceEngine).toBe("radar");
    expect(result.whileYouWereAway[0].symbol).toBe("AAPL");
  });

  it("Dashboard V2 consolidation — the same collapse rule applies to wavjorIsWatching", async () => {
    const signalMsft = buildSignalRecordFixture({
      signalId: "sig:asset:MSFT",
      symbol: "MSFT",
      relevance: {
        tier: "NONE",
        positionWeightPercent: null,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      },
    });
    const radarMsft = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset_move:asset:MSFT:movement:5D",
      primarySymbol: "MSFT",
      relevance: { tier: "GENERAL", personalImpact: 10, reasons: ["fixture"] },
      severity: { score: 20, band: "NORMAL", components: ["fixture"] },
    });
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [signalMsft],
      situations: [radarMsft],
    });
    const result = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    const msftItems = result.wavjorIsWatching.filter((item) => item.symbol === "MSFT");
    expect(msftItems).toHaveLength(1);
    expect(msftItems[0].sourceEngine).toBe("radar");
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

/**
 * Presentation acknowledgement — the follow-up to `shouldAdvanceWatermark`:
 * once findings ARE actually rendered client-side, this is the pure logic
 * `acknowledgeBackgroundIntelligenceAction` (actions.ts) uses to decide the
 * safe value to write, shared with the calm-read auto-advance path.
 */
describe("resolveWatermarkAdvance", () => {
  const NOW = "2026-08-10T12:00:00.000Z";

  it("(#2) a presented finding can be acknowledged — candidate strictly after currentWatermark advances", () => {
    expect(
      resolveWatermarkAdvance({
        candidate: "2026-08-10T11:00:00.000Z",
        currentWatermark: "2026-08-10T10:00:00.000Z",
        nowIso: NOW,
      }),
    ).toBe("2026-08-10T11:00:00.000Z");
  });

  it("a null currentWatermark (first-ever acknowledgement) always advances to a valid past candidate", () => {
    expect(
      resolveWatermarkAdvance({
        candidate: "2026-08-10T11:00:00.000Z",
        currentWatermark: null,
        nowIso: NOW,
      }),
    ).toBe("2026-08-10T11:00:00.000Z");
  });

  it("(#8) the watermark never moves backward — candidate at/before currentWatermark is rejected", () => {
    expect(
      resolveWatermarkAdvance({
        candidate: "2026-08-10T09:00:00.000Z",
        currentWatermark: "2026-08-10T10:00:00.000Z",
        nowIso: NOW,
      }),
    ).toBeNull();
    expect(
      resolveWatermarkAdvance({
        candidate: "2026-08-10T10:00:00.000Z",
        currentWatermark: "2026-08-10T10:00:00.000Z",
        nowIso: NOW,
      }),
    ).toBeNull();
  });

  it("(#9) a duplicate acknowledgement with the same candidate is a safe, idempotent no-op the second time", () => {
    const first = resolveWatermarkAdvance({
      candidate: "2026-08-10T11:00:00.000Z",
      currentWatermark: "2026-08-10T10:00:00.000Z",
      nowIso: NOW,
    });
    expect(first).toBe("2026-08-10T11:00:00.000Z");

    const second = resolveWatermarkAdvance({
      candidate: "2026-08-10T11:00:00.000Z",
      currentWatermark: first,
      nowIso: NOW,
    });
    expect(second).toBeNull();
  });

  it("(#13, #7) a client-supplied candidate in the future is clamped to server now — never advances past what the server can vouch for", () => {
    expect(
      resolveWatermarkAdvance({
        candidate: "2099-01-01T00:00:00.000Z",
        currentWatermark: "2026-08-10T10:00:00.000Z",
        nowIso: NOW,
      }),
    ).toBe(NOW);
  });

  it("(#6) a genuinely older, real candidate (e.g. a calm read's evaluated-through timestamp) is used as-is, never bumped up to wall-clock now", () => {
    expect(
      resolveWatermarkAdvance({
        candidate: "2026-08-10T11:30:00.000Z",
        currentWatermark: "2026-08-10T10:00:00.000Z",
        nowIso: NOW,
      }),
    ).toBe("2026-08-10T11:30:00.000Z");
  });

  it("a malformed candidate is rejected fail-closed, never partially parsed", () => {
    expect(
      resolveWatermarkAdvance({
        candidate: "not-a-real-timestamp",
        currentWatermark: "2026-08-10T10:00:00.000Z",
        nowIso: NOW,
      }),
    ).toBeNull();
  });
});

describe("acknowledgement end-to-end (via getBackgroundIntelligenceForUser + resolveWatermarkAdvance)", () => {
  it("(#3) once acknowledged, the same unchanged finding does not reappear on the next read", async () => {
    const item = buildSignalRecordFixture({ lifecycle: "ACTIVE" }); // observedAt 2026-08-10T12:00:00.000Z
    const { signalRepository, radarRepository } = await seedRepos({ signals: [item] });

    const presented = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(presented.whileYouWereAway).toHaveLength(1);

    const presentedThrough = presented.whileYouWereAway[0].observedAt;
    const acknowledgedWatermark = resolveWatermarkAdvance({
      candidate: presentedThrough,
      currentWatermark: null,
      nowIso: "2026-08-10T12:00:01.000Z",
    });
    expect(acknowledgedWatermark).not.toBeNull();

    const nextRead = await getBackgroundIntelligenceForUser(USER_A, acknowledgedWatermark, {
      signalRepository,
      radarRepository,
    });
    expect(nextRead.whileYouWereAway).toEqual([]);
  });

  it("(#4) a genuinely newer finding created after acknowledgement still shows as new", async () => {
    const first = buildSignalRecordFixture({ lifecycle: "ACTIVE" }); // observedAt 2026-08-10T12:00:00.000Z
    const { signalRepository, radarRepository } = await seedRepos({ signals: [first] });

    const acknowledgedWatermark = resolveWatermarkAdvance({
      candidate: "2026-08-10T12:00:00.000Z",
      currentWatermark: null,
      nowIso: "2026-08-10T12:00:01.000Z",
    })!;

    // A second, later signal appears.
    await signalRepository.saveSignalState(
      USER_A,
      buildSignalRecordFixture({
        signalId: "sig:asset:LATER",
        symbol: "LATER",
        lifecycle: "ACTIVE",
        updatedAt: "2026-08-10T12:05:00.000Z",
      }),
    );

    const nextRead = await getBackgroundIntelligenceForUser(USER_A, acknowledgedWatermark, {
      signalRepository,
      radarRepository,
    });
    expect(nextRead.whileYouWereAway).toHaveLength(1);
    expect(nextRead.whileYouWereAway[0].symbol).toBe("LATER");
  });

  it("(#5) a calm read's evaluated-through candidate (lastCheckedAt) never includes a finding created AFTER that read — a later read still sees it", async () => {
    const { signalRepository, radarRepository } = await seedRepos({});

    // Calm read: no history yet at all.
    const calmRead = await getBackgroundIntelligenceForUser(USER_A, null, {
      signalRepository,
      radarRepository,
    });
    expect(calmRead.whileYouWereAway).toEqual([]);
    // NEVER_RUN has no lastCheckedAt — the calm-path in actions.ts falls
    // back to a caller-supplied "now" only in this specific no-history
    // case, which is what we simulate here as the auto-advance candidate.
    const calmCandidate = calmRead.monitoringStatus.lastCheckedAt ?? "2026-08-10T12:00:00.000Z";
    const calmWatermark = resolveWatermarkAdvance({
      candidate: calmCandidate,
      currentWatermark: null,
      nowIso: "2026-08-10T12:00:00.000Z",
    })!;

    // A real finding is created AFTER the calm read's evaluated-through point.
    await signalRepository.saveSignalState(
      USER_A,
      buildSignalRecordFixture({ lifecycle: "ACTIVE", updatedAt: "2026-08-10T12:05:00.000Z" }),
    );

    const nextRead = await getBackgroundIntelligenceForUser(USER_A, calmWatermark, {
      signalRepository,
      radarRepository,
    });
    expect(nextRead.whileYouWereAway).toHaveLength(1);
  });

  it("(#14) a finding that materially changes again after acknowledgement becomes new again", async () => {
    const { signalRepository, radarRepository } = await seedRepos({
      signals: [
        buildSignalRecordFixture({ lifecycle: "ACTIVE", updatedAt: "2026-08-10T12:00:00.000Z" }),
      ],
    });

    const acknowledgedWatermark = resolveWatermarkAdvance({
      candidate: "2026-08-10T12:00:00.000Z",
      currentWatermark: null,
      nowIso: "2026-08-10T12:00:01.000Z",
    })!;

    const afterAck = await getBackgroundIntelligenceForUser(USER_A, acknowledgedWatermark, {
      signalRepository,
      radarRepository,
    });
    expect(afterAck.whileYouWereAway).toEqual([]);

    await signalRepository.saveSignalState(
      USER_A,
      buildSignalRecordFixture({
        lifecycle: "STRENGTHENING",
        updatedAt: "2026-08-10T13:00:00.000Z",
      }),
    );

    const afterChange = await getBackgroundIntelligenceForUser(USER_A, acknowledgedWatermark, {
      signalRepository,
      radarRepository,
    });
    expect(afterChange.whileYouWereAway).toHaveLength(1);
  });
});

describe("getBackgroundIntelligenceForUser — canonical Human Action resolver (Production Decision Consistency Fix Phase 4/18)", () => {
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

  function humanActionContext(overrides: Partial<HumanActionWiringContext> = {}): HumanActionWiringContext {
    return {
      decisionProfile: null,
      positionsBySymbol: new Map(),
      hasDeployableCapital: null,
      deployableCapitalContext: null,
      ...overrides,
    };
  }

  it("Fixture C — the Radar card / While You Were Away presentation for an owned CONSIDER_SELLING position matches the persisted snapshot, not a fresh strong-looking recompute", async () => {
    const ondsRecord = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset_move:asset:ONDS:movement:5D",
      primarySymbol: "ONDS",
      relevance: { tier: "OWNED", personalImpact: 90, reasons: ["fixture"] },
      lastObservedAt: "2026-08-14T18:05:00.000Z",
    });
    const { radarRepository } = await seedRepos({ situations: [ondsRecord] });
    const context = humanActionContext({ positionsBySymbol: new Map([["ONDS", position()]]) });
    const snapshotsBySymbol = new Map([
      ["ONDS", buildDecisionSnapshotFixture({ symbol: "ONDS", action: "CONSIDER_SELLING", owned: true, observedAt: "2026-08-14T18:05:00.000Z" })],
    ]);

    const result = await getBackgroundIntelligenceForUser(
      USER_A,
      null,
      { radarRepository, signalRepository: createInMemorySignalRepository() },
      context,
      new Map(),
      snapshotsBySymbol,
    );

    const presentation = Object.values(result.radarPresentations).find((p) => p.symbol === "ONDS");
    expect(presentation?.humanAction?.action).toBe("CONSIDER_SELLING");
    expect(presentation?.humanActionSource).toBe("SNAPSHOT");
  });
});
