import { describe, expect, it } from "vitest";
import { runShadowMarketStateGeneration } from "@/features/master-brain/shadow/market-state-shadow-service";
import { createInMemoryShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-repository";
import type { ShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-repository";
import { buildMarketState } from "@/features/master-brain/market-intelligence/engine";
import {
  HEALTHY_BROAD_UPTREND_FIXTURE,
  RISK_OFF_FIXTURE,
} from "@/features/master-brain/market-intelligence/test-fixtures";

function stateAt(evaluatedAt: string) {
  return buildMarketState({ ...HEALTHY_BROAD_UPTREND_FIXTURE, now: evaluatedAt });
}

describe("runShadowMarketStateGeneration", () => {
  it("first-ever evaluation processes but is not material (no history event)", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    const result = await runShadowMarketStateGeneration({
      marketState: stateAt("2026-01-01T00:00:00.000Z"),
      repository: repo,
    });
    expect(result.processed).toBe(true);
    expect(result.material).toBe(false);
    expect(await repo.listHistory()).toHaveLength(0);
  });

  it("a material transition appends exactly one history event", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await runShadowMarketStateGeneration({
      marketState: stateAt("2026-01-01T00:00:00.000Z"),
      repository: repo,
    });

    const riskOff = buildMarketState({ ...RISK_OFF_FIXTURE, now: "2026-01-02T00:00:00.000Z" });
    const result = await runShadowMarketStateGeneration({ marketState: riskOff, repository: repo });
    expect(result.material).toBe(true);
    expect(await repo.listHistory()).toHaveLength(1);
  });

  it("a stale (out-of-order) write is rejected and never fabricates a history entry", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await runShadowMarketStateGeneration({
      marketState: stateAt("2026-01-05T00:00:00.000Z"),
      repository: repo,
    });

    const late = buildMarketState({ ...RISK_OFF_FIXTURE, now: "2026-01-01T00:00:00.000Z" });
    const result = await runShadowMarketStateGeneration({ marketState: late, repository: repo });
    expect(result.staleWriteRejected).toBe(true);
    expect(result.processed).toBe(false);
    expect(await repo.listHistory()).toHaveLength(0);
  });

  it("a repository failure is isolated — caught, counted, never thrown", async () => {
    const throwingRepo: ShadowMarketStateRepository = {
      getLatest: async () => {
        throw new Error("boom");
      },
      save: async () => ({ applied: true }),
      appendHistoryEvent: async () => {},
      listHistory: async () => [],
    };
    const result = await runShadowMarketStateGeneration({
      marketState: stateAt("2026-01-01T00:00:00.000Z"),
      repository: throwingRepo,
    });
    expect(result.persistenceFailure).toBe(true);
    expect(result.processed).toBe(false);
  });

  it("retrying the exact same material transition does not duplicate the history event (idempotent by eventId)", async () => {
    const repo = createInMemoryShadowMarketStateRepository();
    await runShadowMarketStateGeneration({
      marketState: stateAt("2026-01-01T00:00:00.000Z"),
      repository: repo,
    });

    const riskOff = buildMarketState({ ...RISK_OFF_FIXTURE, now: "2026-01-02T00:00:00.000Z" });
    await runShadowMarketStateGeneration({ marketState: riskOff, repository: repo });
    // A retried run with an EQUAL evaluatedAt against the now-current state (comparing riskOff to itself) — save() applies idempotently, and evaluateMarketStateMaterialChange(riskOff, riskOff) reports unchanged, so no duplicate event.
    const retry = await runShadowMarketStateGeneration({ marketState: riskOff, repository: repo });
    expect(retry.material).toBe(false);
    expect(await repo.listHistory()).toHaveLength(1);
  });
});
