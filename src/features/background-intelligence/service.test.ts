import { describe, expect, it, vi } from "vitest";
import { createInMemorySignalRepository } from "@/features/signal-engine/in-memory-repository";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import { getBackgroundIntelligenceForUser } from "@/features/background-intelligence/service";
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
    const result = await getBackgroundIntelligenceForUser(USER_A, {
      signalRepository,
      radarRepository,
    });
    expect(result).toEqual({
      whileYouWereAway: [],
      wavjorIsWatching: [],
      hasAnyBackgroundHistory: false,
      unavailable: false,
    });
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
    const result = await getBackgroundIntelligenceForUser(USER_A, {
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
    const result = await getBackgroundIntelligenceForUser(USER_A, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toHaveLength(1);
  });

  it("a resolved/invalidated (BACKGROUND_ONLY) item never appears in either bucket, even though it counts toward hasAnyBackgroundHistory", async () => {
    const resolved = buildRadarSituationRecordFixture({ lifecycle: "RESOLVED" });
    const { signalRepository, radarRepository } = await seedRepos({ situations: [resolved] });
    const result = await getBackgroundIntelligenceForUser(USER_A, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toEqual([]);
    expect(result.hasAnyBackgroundHistory).toBe(true);
  });

  it("a recurring, unchanged NOTABLE-eligible item does not appear as new in whileYouWereAway", async () => {
    const unchanged = buildSignalRecordFixture({
      lifecycle: "ACTIVE",
      strength: { score: 55, band: "MODERATE", components: [] },
    });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [unchanged] });
    const result = await getBackgroundIntelligenceForUser(USER_A, {
      signalRepository,
      radarRepository,
    });
    expect(result.whileYouWereAway).toEqual([]);
  });

  it("simulated/mock evidence can never produce a trusted whileYouWereAway or wavjorIsWatching item", async () => {
    const mock = buildSignalRecordFixture({ isSimulated: true, provenance: "MOCK" });
    const { signalRepository, radarRepository } = await seedRepos({ signals: [mock] });
    const result = await getBackgroundIntelligenceForUser(USER_A, {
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
    const result = await getBackgroundIntelligenceForUser(USER_A, {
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
    const result = await getBackgroundIntelligenceForUser(USER_A, {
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
    const result = await getBackgroundIntelligenceForUser(USER_A, {
      signalRepository: failingSignalRepository,
      radarRepository,
    });
    expect(result.unavailable).toBe(true);
    expect(result.whileYouWereAway).toEqual([]);
    expect(result.wavjorIsWatching).toEqual([]);
  });

  it("never leaks another user's records — scoping is by the userId argument only", async () => {
    const forUserA = buildSignalRecordFixture({ signalId: "sig:asset:AAA", symbol: "AAA" });
    const forUserB = buildSignalRecordFixture({ signalId: "sig:asset:BBB", symbol: "BBB" });
    const signalRepository = createInMemorySignalRepository();
    const radarRepository = createInMemoryRadarRepository();
    await signalRepository.saveSignalState(USER_A, forUserA);
    await signalRepository.saveSignalState(USER_B, forUserB);

    const resultA = await getBackgroundIntelligenceForUser(USER_A, {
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
    await getBackgroundIntelligenceForUser(USER_A, { signalRepository, radarRepository });
    expect(listSignalStates).toHaveBeenCalledTimes(1);
    expect(listSituations).toHaveBeenCalledTimes(1);
    expect(listSignalStates).toHaveBeenCalledWith(USER_A);
    expect(listSituations).toHaveBeenCalledWith(USER_A);
  });
});
