import { describe, expect, it } from "vitest";
import { createInMemoryShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-repository";
import { buildMarketState } from "@/features/master-brain/market-intelligence/engine";
import { HEALTHY_BROAD_UPTREND_FIXTURE } from "@/features/master-brain/market-intelligence/test-fixtures";

function stateAt(evaluatedAt: string) {
  return buildMarketState({ ...HEALTHY_BROAD_UPTREND_FIXTURE, now: evaluatedAt });
}

describe("createInMemoryShadowMarketStateRepository — out-of-order protection", () => {
  it("no row yet + first write applies", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    const result = await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    expect(result.applied).toBe(true);
    expect((await repo.getLatest())?.state.version.evaluatedAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("a strictly newer evaluatedAt supersedes an older stored row", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    const result = await repo.save({ mode: "SHADOW", state: stateAt("2026-01-02T00:00:00.000Z") });
    expect(result.applied).toBe(true);
    expect((await repo.getLatest())?.state.version.evaluatedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("a strictly older evaluatedAt is rejected and never overwrites the newer current row", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await repo.save({ mode: "SHADOW", state: stateAt("2026-01-05T00:00:00.000Z") });
    const late = await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    expect(late.applied).toBe(false);
    expect((await repo.getLatest())?.state.version.evaluatedAt).toBe("2026-01-05T00:00:00.000Z");
  });

  it("an equal evaluatedAt retry is idempotent-safe", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    const retry = await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    expect(retry.applied).toBe(true);
  });
});

describe("createInMemoryShadowMarketStateRepository — history", () => {
  it("appendHistoryEvent is idempotent by eventId, and retries do not duplicate material-history events", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    const event = {
      eventId: "GLOBAL:h:2026-01-01T00:00:00.000Z",
      marketId: "GLOBAL",
      mode: "SHADOW" as const,
      previousStateHash: null,
      newStateHash: "abc",
      reasonCodes: ["market:risk-appetite-changed"],
      occurredAt: "2026-01-01T00:00:00.000Z",
    };
    await repo.appendHistoryEvent(event);
    await repo.appendHistoryEvent(event);
    expect(await repo.listHistory()).toHaveLength(1);
  });

  it("does not carry any user-owned field", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await repo.save({ mode: "SHADOW", state: stateAt("2026-01-01T00:00:00.000Z") });
    const record = await repo.getLatest();
    expect(JSON.stringify(record)).not.toContain("user_id");
    expect(JSON.stringify(record)).not.toContain("userId");
  });
});
