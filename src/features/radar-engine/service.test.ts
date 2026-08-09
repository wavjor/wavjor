import { describe, expect, it, vi } from "vitest";

/**
 * `service.ts` statically imports `persistence.ts` (server-only Supabase
 * wiring) — mocked exactly like the signal/reasoning engine service tests
 * mock theirs, so no real client construction is ever attempted. Every
 * test injects an explicit repository instead.
 */
vi.mock("@/features/radar-engine/persistence", () => ({
  getRadarRepository: vi.fn(async () => {
    throw new Error("real persistence must not be reached from tests");
  }),
}));

import { runRadarEngine } from "@/features/radar-engine/service";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import {
  buildRadarFusedSituation,
  buildRadarInput,
  RADAR_FIXTURE_EVALUATED_AT,
} from "@/features/radar-engine/test-fixtures";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";

const USER = "user-1";
const SITUATION_ID = "radar:asset-move:AAPL:POSITIVE";

function buildContext(
  overrides: Partial<WavjorIntelligenceContext> = {},
): WavjorIntelligenceContext {
  const input = buildRadarInput();
  return {
    stories: [],
    signals: [],
    generatedAt: RADAR_FIXTURE_EVALUATED_AT,
    brain: null,
    fusedSituations: input.situations,
    fusionMeta: input.fusionMeta,
    ...overrides,
  };
}

function baseParams(repository: RadarRepository) {
  return {
    userId: USER,
    context: buildContext(),
    wavjorSignals: [],
    holdings: [],
    watchlistSymbols: [],
    evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
    repository,
  };
}

describe("runRadarEngine", () => {
  it("evaluates, persists current state, and appends history", async () => {
    const repository = createInMemoryRadarRepository();
    const result = await runRadarEngine(baseParams(repository));

    expect(result.persisted).toBe(true);
    expect(result.situations).toHaveLength(1);
    expect(result.situations[0].lifecycle).toBe("NEW");
    expect(await repository.listSituations(USER)).toHaveLength(1);
    expect(await repository.listHistoryEvents(USER, SITUATION_ID)).toHaveLength(1);
  });

  it("evolves the same canonical situation across runs — one record every surface can reference", async () => {
    const repository = createInMemoryRadarRepository();
    await runRadarEngine(baseParams(repository));
    const second = await runRadarEngine({
      ...baseParams(repository),
      evaluatedAt: "2026-08-10T13:00:00.000Z",
    });

    expect(second.situations).toHaveLength(1);
    expect(second.situations[0].radarSituationId).toBe(SITUATION_ID);
    expect(second.situations[0].lifecycle).toBe("ACTIVE");
    const stored = await repository.listSituations(USER);
    expect(stored).toHaveLength(1); // one canonical record, not one per surface
    expect(await repository.listHistoryEvents(USER, SITUATION_ID)).toHaveLength(2);
  });

  it("degrades to a stateless, non-persisted run when previous state cannot load — and writes nothing", async () => {
    const inner = createInMemoryRadarRepository();
    const saveSpy = vi.fn(inner.saveSituation);
    const broken: RadarRepository = {
      ...inner,
      listSituations: async () => {
        throw new Error("table does not exist");
      },
      saveSituation: saveSpy,
    };

    const result = await runRadarEngine({ ...baseParams(inner), repository: broken });
    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("previous-state-unavailable");
    expect(result.situations).toHaveLength(1); // detection still ran
    expect(saveSpy).not.toHaveBeenCalled(); // nothing written over unknown state
  });

  it("reports a persistence failure without losing the in-memory result", async () => {
    const inner = createInMemoryRadarRepository();
    const failing: RadarRepository = {
      ...inner,
      appendHistoryEvents: async () => {
        throw new Error("insert failed");
      },
    };
    const result = await runRadarEngine({ ...baseParams(inner), repository: failing });
    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("persistence-failed");
    expect(result.situations).toHaveLength(1);
  });

  it("a context without fusion output yields no situations and no writes — and never resolves stored ones", async () => {
    const repository = createInMemoryRadarRepository();
    await runRadarEngine(baseParams(repository));
    const empty = await runRadarEngine({
      ...baseParams(repository),
      context: buildContext({ fusedSituations: [], fusionMeta: undefined }),
      evaluatedAt: "2026-08-10T13:00:00.000Z",
    });
    expect(empty.situations).toEqual([]);
    expect(empty.historyEvents).toEqual([]);
    // The stored situation survives the empty scan untouched.
    const stored = await repository.getSituation(USER, SITUATION_ID);
    expect(stored?.lifecycle).toBe("NEW");
  });

  it("personalized inputs change relevance, not the canonical identity", async () => {
    const repository = createInMemoryRadarRepository();
    const result = await runRadarEngine({
      ...baseParams(repository),
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      context: buildContext({ fusedSituations: [buildRadarFusedSituation()] }),
    });
    expect(result.situations[0].radarSituationId).toBe(SITUATION_ID);
    expect(result.situations[0].relevance.tier).toBe("OWNED");
    expect(result.situations[0].area).toBe("PORTFOLIO_IMPACT");
  });
});
