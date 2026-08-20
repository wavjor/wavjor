import type { MarketState } from "@/features/master-brain/global/types";
import { evaluateMarketStateMaterialChange } from "@/features/master-brain/market-intelligence/market-state-material-change";
import type { ShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-repository";

/**
 * Master Brain Phase 4 — shadow `MarketState` persistence service, mirroring
 * `setup-state-shadow-service.ts`'s own discipline: reads `previous` →
 * evaluates materiality against it → attempts `save()` → only if `applied`
 * AND `material` does it append a history event. A rejected (stale) write
 * never fabricates a history entry.
 *
 * Deliberately takes an ALREADY-BUILT `MarketState` (from
 * `market-intelligence/engine.ts`'s `buildMarketState()`), never builds one
 * itself — `MarketState` is a per-tick singleton (not a batch like
 * `WavjorSignal[]`), so "compute" and "persist" are cleanly separated here
 * rather than combined the way the SetupState service combines adapting a
 * batch with persisting it. A future production caller wires both calls
 * (`buildMarketState()` then this) inside ONE outer try/catch, exactly
 * mirroring `user-pipeline.ts`'s existing `runShadowSetupStateGeneration`
 * hook — not wired in this phase (§4.20/§4.25 scope: shadow persistence is
 * built and tested, production activation is a deliberate, separate future
 * decision, matching the Phase 2 → Phase 3 precedent for SetupState).
 *
 * FAILURE ISOLATION: the read/save/append sequence is wrapped in ONE
 * try/catch — any failure here is caught, counted, logged, and returned as
 * a normal result value, never thrown to a caller. Whatever wires this
 * into production later inherits this isolation for free.
 */
export type MarketStateShadowGenerationResult = {
  attempted: 1;
  /** `false` only if the write attempt itself threw before reaching `save()` — see `persistenceFailure`. */
  produced: boolean;
  /** Write applied (not rejected as stale). */
  processed: boolean;
  material: boolean;
  staleWriteRejected: boolean;
  persistenceFailure: boolean;
  reasonCodes: string[];
};

function emptyResult(
  overrides: Partial<MarketStateShadowGenerationResult>,
): MarketStateShadowGenerationResult {
  return {
    attempted: 1,
    produced: false,
    processed: false,
    material: false,
    staleWriteRejected: false,
    persistenceFailure: false,
    reasonCodes: [],
    ...overrides,
  };
}

export async function runShadowMarketStateGeneration(params: {
  marketState: MarketState;
  repository: ShadowMarketStateRepository;
}): Promise<MarketStateShadowGenerationResult> {
  try {
    const existing = await params.repository.getLatest();
    const previous = existing?.state ?? null;
    const evaluation = evaluateMarketStateMaterialChange(previous, params.marketState);

    const saveResult = await params.repository.save({ mode: "SHADOW", state: params.marketState });
    if (!saveResult.applied) {
      return emptyResult({ produced: true, staleWriteRejected: true });
    }

    if (evaluation.material) {
      await params.repository.appendHistoryEvent({
        eventId: `${params.marketState.marketId}:h:${params.marketState.version.evaluatedAt}`,
        marketId: params.marketState.marketId,
        mode: "SHADOW",
        previousStateHash: previous?.stateHash ?? null,
        newStateHash: params.marketState.stateHash,
        reasonCodes: evaluation.reasonCodes,
        occurredAt: params.marketState.version.evaluatedAt,
      });
    }

    return emptyResult({
      produced: true,
      processed: true,
      material: evaluation.material,
      reasonCodes: evaluation.reasonCodes,
    });
  } catch (error) {
    console.error(
      "[master-brain/shadow-service] MarketState shadow generation failed — isolated, does not affect the live pipeline",
      error,
    );
    return emptyResult({ persistenceFailure: true });
  }
}
