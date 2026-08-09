import { describe, expect, it, vi } from "vitest";

/**
 * `service.ts` statically imports `persistence.ts` (server-only Supabase
 * wiring) — mocked here exactly like `reasoning-engine/service.test.ts`
 * mocks its own persistence module, so no real client construction is ever
 * attempted. Every test injects an explicit repository instead.
 */
vi.mock("@/features/signal-engine/persistence", () => ({
  getSignalRepository: vi.fn(async () => {
    throw new Error("real persistence must not be reached from tests");
  }),
}));

import { runSignalEngine } from "@/features/signal-engine/service";
import { createInMemorySignalRepository } from "@/features/signal-engine/in-memory-repository";
import {
  buildEngineInput,
  buildEventSituation,
  buildSituation,
  FIXTURE_EVALUATED_AT,
} from "@/features/signal-engine/test-fixtures";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";

const USER = "user-1";

function buildContext(
  overrides: Partial<WavjorIntelligenceContext> = {},
): WavjorIntelligenceContext {
  const input = buildEngineInput();
  return {
    stories: [],
    signals: [],
    generatedAt: FIXTURE_EVALUATED_AT,
    brain: null,
    fusedSituations: input.situations,
    fusionMeta: input.fusionMeta,
    ...overrides,
  };
}

function baseParams(repository: SignalRepository) {
  return {
    userId: USER,
    context: buildContext(),
    holdings: [],
    watchlistSymbols: [],
    evaluatedAt: FIXTURE_EVALUATED_AT,
    repository,
  };
}

describe("runSignalEngine", () => {
  it("evaluates, persists current state, and appends history", async () => {
    const repository = createInMemorySignalRepository();
    const result = await runSignalEngine(baseParams(repository));

    expect(result.persisted).toBe(true);
    expect(result.signals).toHaveLength(1);
    expect(result.signals[0].lifecycle).toBe("NEW");
    expect(await repository.listSignalStates(USER)).toHaveLength(1);
    expect(await repository.listHistoryEvents(USER, "sig:asset:AAPL")).toHaveLength(1);
  });

  it("evolves the same signal across runs using persisted previous state", async () => {
    const repository = createInMemorySignalRepository();
    await runSignalEngine({
      ...baseParams(repository),
      context: buildContext({
        fusedSituations: [
          buildSituation({ importance: { score: 50, band: "MEDIUM", reasons: [] } }),
        ],
      }),
    });
    const second = await runSignalEngine({
      ...baseParams(repository),
      context: buildContext({
        fusedSituations: [buildSituation(), buildEventSituation()],
      }),
    });

    expect(second.signals).toHaveLength(1);
    expect(second.signals[0].lifecycle).toBe("STRENGTHENING");
    expect(await repository.listSignalStates(USER)).toHaveLength(1);
    expect(await repository.listHistoryEvents(USER, "sig:asset:AAPL")).toHaveLength(2);
  });

  it("degrades to a stateless, non-persisted run when previous state cannot load — and writes nothing", async () => {
    const inner = createInMemorySignalRepository();
    const saveSpy = vi.fn(inner.saveSignalState);
    const broken: SignalRepository = {
      ...inner,
      listSignalStates: async () => {
        throw new Error("table does not exist");
      },
      saveSignalState: saveSpy,
    };

    const result = await runSignalEngine({ ...baseParams(inner), repository: broken });
    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("previous-state-unavailable");
    expect(result.signals).toHaveLength(1); // evaluation still happened
    expect(saveSpy).not.toHaveBeenCalled(); // nothing written over unknown state
  });

  it("reports a persistence failure without losing the in-memory result", async () => {
    const inner = createInMemorySignalRepository();
    const failing: SignalRepository = {
      ...inner,
      appendHistoryEvents: async () => {
        throw new Error("insert failed");
      },
    };
    const result = await runSignalEngine({ ...baseParams(inner), repository: failing });
    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("persistence-failed");
    expect(result.signals).toHaveLength(1);
  });

  it("a context without fusion output yields no signals and no writes", async () => {
    const repository = createInMemorySignalRepository();
    const result = await runSignalEngine({
      ...baseParams(repository),
      context: buildContext({ fusedSituations: undefined, fusionMeta: undefined }),
    });
    expect(result.signals).toEqual([]);
    expect(result.historyEvents).toEqual([]);
    expect(await repository.listSignalStates(USER)).toEqual([]);
  });
});
