import { describe, expect, it } from "vitest";
import { createInMemoryShadowAssetStateRepository } from "@/features/master-brain/shadow/asset-state-repository";
import { buildAssetState } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetState } from "@/features/master-brain/global/types";
import {
  buildMinimalMarketState,
  flatRangingCloses,
  healthyUptrendCloses,
  strongFundamentals,
} from "@/features/master-brain/asset-intelligence/test-fixtures";

function buildState(symbol: string, evaluatedAt = "2026-08-20T12:00:00.000Z"): AssetState {
  const input: AssetIntelligenceEngineInput = {
    now: evaluatedAt,
    symbol,
    assetCloses: healthyUptrendCloses(),
    indexSymbol: "SPX",
    marketBenchmarkCloses: flatRangingCloses(),
    sectorBenchmarkCloses: null,
    marketState: buildMinimalMarketState(),
    fundamentals: strongFundamentals(),
    financialEvents: [],
    previous: null,
  };
  return buildAssetState(input);
}

describe("createInMemoryShadowAssetStateRepository", () => {
  it("returns null for a symbol never saved", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    expect(await repo.getLatest("AAPL")).toBeNull();
  });

  it("saves and retrieves a shadow record, always tagged SHADOW", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    await repo.save({ mode: "SHADOW", state: buildState("AAPL") });

    const record = await repo.getLatest("AAPL");
    expect(record?.mode).toBe("SHADOW");
    expect(record?.state.symbol).toBe("AAPL");
  });

  it("batches listLatestForSymbols without per-symbol round trips (single Map build)", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    await repo.save({ mode: "SHADOW", state: buildState("AAPL") });
    await repo.save({ mode: "SHADOW", state: buildState("MSFT") });

    const result = await repo.listLatestForSymbols(["AAPL", "MSFT", "TSLA"]);
    expect(result.size).toBe(2);
    expect(result.has("TSLA")).toBe(false);
  });
});

describe("createInMemoryShadowAssetStateRepository — out-of-order / stale-write protection (§5.24, mirrors §3.4)", () => {
  it("save() reports applied: true and applied: false correctly, and a strictly newer evaluatedAt supersedes an older one", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    const first = await repo.save({
      mode: "SHADOW",
      state: buildState("AAPL", "2026-08-20T12:00:00.000Z"),
    });
    expect(first.applied).toBe(true);

    const second = await repo.save({
      mode: "SHADOW",
      state: buildState("AAPL", "2026-08-20T12:05:00.000Z"),
    });
    expect(second.applied).toBe(true);
    expect((await repo.getLatest("AAPL"))?.state.version.evaluatedAt).toBe(
      "2026-08-20T12:05:00.000Z",
    );
  });

  it("a strictly older evaluatedAt is rejected (applied: false) and never overwrites the newer current state", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    await repo.save({ mode: "SHADOW", state: buildState("AAPL", "2026-08-20T12:05:00.000Z") });

    const late = await repo.save({
      mode: "SHADOW",
      state: buildState("AAPL", "2026-08-20T12:00:00.000Z"),
    });

    expect(late.applied).toBe(false);
    expect((await repo.getLatest("AAPL"))?.state.version.evaluatedAt).toBe(
      "2026-08-20T12:05:00.000Z",
    );
  });

  it("an equal evaluatedAt is treated as safe/idempotent — applies harmlessly, never rejected", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    await repo.save({ mode: "SHADOW", state: buildState("AAPL", "2026-08-20T12:00:00.000Z") });

    const retry = await repo.save({
      mode: "SHADOW",
      state: buildState("AAPL", "2026-08-20T12:00:00.000Z"),
    });

    expect(retry.applied).toBe(true);
  });
});

describe("createInMemoryShadowAssetStateRepository — history (idempotency)", () => {
  it("returns an empty history for a symbol with no material events", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    expect(await repo.listHistoryForSymbol("AAPL")).toEqual([]);
  });

  it("appends and reads back a history event, ordered by occurredAt", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
    await repo.appendHistoryEvent({
      eventId: "AAPL:h:2",
      symbol: "AAPL",
      mode: "SHADOW",
      previousStateHash: "hash-1",
      newStateHash: "hash-2",
      reasonCodes: ["asset:archetype-transition"],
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
    const repo = createInMemoryShadowAssetStateRepository();
    const event = {
      eventId: "AAPL:h:1",
      symbol: "AAPL",
      mode: "SHADOW" as const,
      previousStateHash: null,
      newStateHash: "hash-1",
      reasonCodes: ["asset:archetype-transition"],
      occurredAt: "2026-08-19T12:00:00.000Z",
    };
    await repo.appendHistoryEvent(event);
    await repo.appendHistoryEvent(event);

    expect(await repo.listHistoryForSymbol("AAPL")).toHaveLength(1);
  });

  it("scopes history strictly per symbol", async () => {
    const repo = createInMemoryShadowAssetStateRepository();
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
