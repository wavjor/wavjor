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
    provenance: "LIVE",
    evidenceInformationFamilies: [],
    stateHash: `hash-${symbol}`,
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

describe("createInMemoryShadowSetupStateRepository — history (idempotency, §2.6/§2.7)", () => {
  it("returns an empty history for a symbol with no material events", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    expect(await repo.listHistoryForSymbol("AAPL")).toEqual([]);
  });

  it("appends and reads back a history event, ordered by occurredAt", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    await repo.appendHistoryEvent({
      eventId: "AAPL:h:2",
      symbol: "AAPL",
      mode: "SHADOW",
      previousStateHash: "hash-1",
      newStateHash: "hash-2",
      reasonCodes: ["setup:direction-changed"],
      occurredAt: "2026-08-19T12:00:00.000Z",
    });
    await repo.appendHistoryEvent({
      eventId: "AAPL:h:1",
      symbol: "AAPL",
      mode: "SHADOW",
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: ["initial-state"],
      occurredAt: "2026-08-10T12:00:00.000Z",
    });

    const events = await repo.listHistoryForSymbol("AAPL");
    expect(events.map((e) => e.eventId)).toEqual(["AAPL:h:1", "AAPL:h:2"]);
  });

  it("is idempotent — appending the same eventId twice does not duplicate", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    const event = {
      eventId: "AAPL:h:1",
      symbol: "AAPL",
      mode: "SHADOW" as const,
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: ["setup:direction-changed"],
      occurredAt: "2026-08-19T12:00:00.000Z",
    };
    await repo.appendHistoryEvent(event);
    await repo.appendHistoryEvent(event);

    expect(await repo.listHistoryForSymbol("AAPL")).toHaveLength(1);
  });

  it("scopes history strictly per symbol", async () => {
    const repo = createInMemoryShadowSetupStateRepository();
    await repo.appendHistoryEvent({
      eventId: "AAPL:h:1",
      symbol: "AAPL",
      mode: "SHADOW",
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: [],
      occurredAt: "2026-08-19T12:00:00.000Z",
    });
    await repo.appendHistoryEvent({
      eventId: "MSFT:h:1",
      symbol: "MSFT",
      mode: "SHADOW",
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: [],
      occurredAt: "2026-08-19T12:00:00.000Z",
    });

    expect(await repo.listHistoryForSymbol("AAPL")).toHaveLength(1);
    expect(await repo.listHistoryForSymbol("MSFT")).toHaveLength(1);
  });
});
