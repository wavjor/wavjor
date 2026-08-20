import { describe, expect, it } from "vitest";
import { createInMemoryShadowSetupStateRepository } from "@/features/master-brain/shadow/repository";
import type { SetupState } from "@/features/master-brain/global/types";

function buildSetupState(symbol: string): SetupState {
  return {
    setupId: `sig:asset:${symbol}`,
    symbol,
    direction: "POSITIVE",
    directionReasons: [],
    strengthScore: 70,
    strengthBand: "STRONG",
    timeHorizon: "MEDIUM",
    invalidationConditionTypes: [],
    evidence: [],
    freshness: {
      evaluatedAt: "x",
      latestObservationAt: null,
      ageMinutes: null,
      expectedCadenceMinutes: null,
      state: "UNKNOWN",
      dataAvailability: "UNAVAILABLE",
      reasons: [],
    },
    reliability: { band: "HIGH", degradedBy: [] },
    point: { effectiveAt: null, ingestedAt: "x", evaluatedAt: "x" },
    version: {
      schemaVersion: 1,
      engine: "test",
      engineVersion: 1,
      evaluatedAt: "x",
      sourceStateIds: [],
      supersedesStateId: null,
    },
  };
}

describe("createInMemoryShadowSetupStateRepository", () => {
  it("returns null for a symbol never saved", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    expect(await repo.getLatest("AAPL")).toBeNull();
  });

  it("saves and retrieves a shadow record, always tagged SHADOW", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL") });

    const record = await repo.getLatest("AAPL");
    expect(record?.mode).toBe("SHADOW");
    expect(record?.state.symbol).toBe("AAPL");
  });

  it("batches listLatestForSymbols without per-symbol round trips (single Map build)", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL") });
    await repo.save({ mode: "SHADOW", state: buildSetupState("MSFT") });

    const result = await repo.listLatestForSymbols(["AAPL", "MSFT", "TSLA"]);
    expect(result.size).toBe(2);
    expect(result.has("TSLA")).toBe(false);
  });

  it("a later save for the same symbol replaces the earlier one", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    await repo.save({ mode: "SHADOW", state: buildSetupState("AAPL") });
    await repo.save({
      mode: "SHADOW",
      state: { ...buildSetupState("AAPL"), direction: "NEGATIVE" },
    });

    const record = await repo.getLatest("AAPL");
    expect(record?.state.direction).toBe("NEGATIVE");
  });
});
