import { describe, expect, it, vi } from "vitest";
import { runShadowSetupStateGeneration } from "@/features/master-brain/shadow/setup-state-shadow-service";
import { createInMemoryShadowSetupStateRepository } from "@/features/master-brain/shadow/repository";
import type { SignalEvidenceRef, WavjorSignal } from "@/features/signal-engine/types";

function buildSignal(overrides: Partial<WavjorSignal> = {}): WavjorSignal {
  const evidenceRef: SignalEvidenceRef = {
    refId: "sit:1",
    situationType: "ASSET_MOVE",
    subjectKey: overrides.symbol ?? "AAPL",
    direction: "POSITIVE",
    importanceBand: "HIGH",
    confidenceScore: 80,
    window: null,
    role: "PRIMARY",
    evidenceFamilies: ["market"],
    conflictCount: 0,
    observedAt: "2026-08-19T10:00:00.000Z",
    effectiveAt: "2026-08-19T09:00:00.000Z",
    isSimulated: false,
    provenance: "LIVE",
    supportStatus: "SUPPORTING",
    reasonCode: "supporting:primary",
  };

  return {
    signalId: `sig:asset:${overrides.symbol ?? "AAPL"}`,
    entityType: "asset",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: [],
    strength: { score: 72, band: "STRONG", components: [] },
    actionDirection: "WATCH",
    actionReasons: [],
    relevance: {
      tier: "NONE",
      positionWeightPercent: null,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: false,
      reasons: [],
    },
    timeHorizon: "MEDIUM",
    horizonReasons: [],
    review: {
      reviewAfterDays: 30,
      reviewAt: "2026-09-18T10:00:00.000Z",
      basis: "HORIZON_DEFAULT",
      catalystRefId: null,
      reasons: [],
    },
    invalidationConditions: [],
    evidence: [evidenceRef],
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE",
    isSimulated: false,
    compliance: { actionEligible: true, reasons: [] },
    lifecycle: "ACTIVE",
    createdAt: "2026-08-10T10:00:00.000Z",
    updatedAt: "2026-08-19T10:00:00.000Z",
    cause: null,
    ...overrides,
  };
}

const EVALUATED_AT = "2026-08-19T12:00:00.000Z";

describe("runShadowSetupStateGeneration", () => {
  it("processes signals, upserts current state, and does not create history on the first (initial) evaluation", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    const result = await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL" })],
      evaluatedAt: EVALUATED_AT,
      repository,
    });

    expect(result.processed).toBe(1);
    expect(result.materialTransitions).toBe(0);
    expect(result.failures).toBe(0);
    expect((await repository.getLatest("AAPL"))?.state.symbol).toBe("AAPL");
    expect(await repository.listHistoryForSymbol("AAPL")).toEqual([]);
  });

  it("re-running with an unchanged signal does not create a new history event (idempotent)", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    const signal = buildSignal({ symbol: "AAPL" });

    await runShadowSetupStateGeneration({
      signals: [signal],
      evaluatedAt: EVALUATED_AT,
      repository,
    });
    await runShadowSetupStateGeneration({
      signals: [signal],
      evaluatedAt: "2026-08-19T12:15:00.000Z",
      repository,
    });

    expect(await repository.listHistoryForSymbol("AAPL")).toEqual([]);
  });

  it("a genuinely material change appends exactly one history event", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL", direction: "POSITIVE" })],
      evaluatedAt: EVALUATED_AT,
      repository,
    });
    const result = await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL", direction: "NEGATIVE" })],
      evaluatedAt: "2026-08-19T12:15:00.000Z",
      repository,
    });

    expect(result.materialTransitions).toBe(1);
    const history = await repository.listHistoryForSymbol("AAPL");
    expect(history).toHaveLength(1);
    expect(history[0].reasonCodes).toContain("setup:direction-changed");
  });

  it("isolates a per-signal failure — one bad signal does not stop the rest of the batch, and never throws", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    const goodSignal = buildSignal({ symbol: "MSFT" });
    // A malformed signal (missing required nested fields) that will throw
    // inside the adapter — simulates "canonical adapter throws" (§2.15).
    const badSignal = { symbol: "AAPL" } as unknown as WavjorSignal;

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runShadowSetupStateGeneration({
      signals: [badSignal, goodSignal],
      evaluatedAt: EVALUATED_AT,
      repository,
    });
    consoleErrorSpy.mockRestore();

    expect(result.failures).toBe(1);
    expect(result.processed).toBe(1);
    expect((await repository.getLatest("MSFT"))?.state.symbol).toBe("MSFT");
  });

  it("a repository failure for one signal is isolated and does not throw", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    const throwingRepository = {
      ...repository,
      getLatest: vi.fn().mockRejectedValue(new Error("db unavailable")),
    };

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL" })],
      evaluatedAt: EVALUATED_AT,
      repository: throwingRepository,
    });
    consoleErrorSpy.mockRestore();

    expect(result.failures).toBe(1);
    expect(result.processed).toBe(0);
    expect(result.persistenceFailures).toBe(1);
    expect(result.adapterFailures).toBe(0);
  });
});

describe("runShadowSetupStateGeneration — Phase 3 observability (§3.8)", () => {
  it("tracks attempted/produced/equivalenceMatches/intentionallyExcludedLifecycleCount for a clean batch", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    const result = await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL" }), buildSignal({ symbol: "MSFT" })],
      evaluatedAt: EVALUATED_AT,
      repository,
    });

    expect(result.attempted).toBe(2);
    expect(result.produced).toBe(2);
    expect(result.equivalenceMatches).toBe(2);
    expect(result.equivalenceMismatches).toBe(0);
    expect(result.intentionallyExcludedLifecycleCount).toBe(2);
    expect(result.nonMaterialEvaluations).toBe(2); // first evaluation of each — not a "transition"
  });

  it("a genuinely material change's reason codes are tallied in reasonCodeCounts", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL", direction: "POSITIVE" })],
      evaluatedAt: EVALUATED_AT,
      repository,
    });
    const result = await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL", direction: "NEGATIVE" })],
      evaluatedAt: "2026-08-19T12:15:00.000Z",
      repository,
    });

    expect(result.reasonCodeCounts["setup:direction-changed"]).toBe(1);
  });
});

describe("runShadowSetupStateGeneration — out-of-order / stale-write protection (§3.4)", () => {
  it("an older evaluatedAt than what's already stored is rejected — no overwrite, no history event, counted as staleWriteRejections", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL", direction: "POSITIVE" })],
      evaluatedAt: "2026-08-19T12:15:00.000Z",
      repository,
    });

    // A straggler worker finishes late, evaluating an OLDER instant with a
    // different (materially different, if it were allowed to apply) direction.
    const result = await runShadowSetupStateGeneration({
      signals: [buildSignal({ symbol: "AAPL", direction: "NEGATIVE" })],
      evaluatedAt: EVALUATED_AT, // earlier than the already-stored evaluation above
      repository,
    });

    expect(result.staleWriteRejections).toBe(1);
    expect(result.materialTransitions).toBe(0);
    expect(result.processed).toBe(0);
    expect((await repository.getLatest("AAPL"))?.state.direction).toBe("POSITIVE");
    expect(await repository.listHistoryForSymbol("AAPL")).toEqual([]);
  });

  it("an equal evaluatedAt (retried evaluation of the same tick) is harmless — applies, never counted as a stale rejection", async () => {
    const repository = createInMemoryShadowSetupStateRepository();
    const signal = buildSignal({ symbol: "AAPL" });
    await runShadowSetupStateGeneration({
      signals: [signal],
      evaluatedAt: EVALUATED_AT,
      repository,
    });
    const result = await runShadowSetupStateGeneration({
      signals: [signal],
      evaluatedAt: EVALUATED_AT,
      repository,
    });

    expect(result.staleWriteRejections).toBe(0);
    expect(result.processed).toBe(1);
  });
});
