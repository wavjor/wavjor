import { buildAssetState } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import { evaluateAssetStateMaterialChange } from "@/features/master-brain/asset-intelligence/asset-state-material-change";
import type { ShadowAssetStateRepository } from "@/features/master-brain/shadow/asset-state-repository";
import type { AssetState } from "@/features/master-brain/global/types";

/**
 * Master Brain Phase 5 — shadow `AssetState` generation service, mirroring
 * `shadow/setup-state-shadow-service.ts`'s discipline: the one place that
 * ties `buildAssetState()`, materiality, and the repository's out-of-order
 * protection together into "given this run's already-fetched real inputs,
 * upsert canonical shadow state and append history only for material
 * transitions that actually applied."
 *
 * NOT wired into any background-orchestration path this phase (§5.23) —
 * exists so activation (a future "Phase 5.1", mirroring the SetupState
 * Phase 2 → Phase 3 and MarketState Phase 4 → Phase 4.1 precedent) has a
 * single, already-tested entry point to call, rather than requiring a new
 * one to be written from scratch alongside the wiring itself.
 *
 * FAILURE ISOLATION: every symbol is processed in its own try/catch — one
 * symbol's engine/persistence failure never blocks the rest of the batch.
 */
export type ShadowAssetStateGenerationResult = {
  attempted: number;
  produced: number;
  engineFailures: number;
  persistenceFailures: number;
  failures: number;
  processed: number;
  materialTransitions: number;
  nonMaterialEvaluations: number;
  staleWriteRejections: number;
  reasonCodeCounts: Record<string, number>;
};

function emptyResult(): ShadowAssetStateGenerationResult {
  return {
    attempted: 0,
    produced: 0,
    engineFailures: 0,
    persistenceFailures: 0,
    failures: 0,
    processed: 0,
    materialTransitions: 0,
    nonMaterialEvaluations: 0,
    staleWriteRejections: 0,
    reasonCodeCounts: {},
  };
}

export async function runShadowAssetStateGeneration(params: {
  inputs: AssetIntelligenceEngineInput[];
  evaluatedAt: string;
  repository: ShadowAssetStateRepository;
}): Promise<ShadowAssetStateGenerationResult> {
  const { inputs, evaluatedAt, repository } = params;
  const result = emptyResult();

  for (const rawInput of inputs) {
    result.attempted += 1;

    let next: AssetState;
    try {
      next = buildAssetState(rawInput);
    } catch (error) {
      result.engineFailures += 1;
      result.failures += 1;
      console.error(
        `[master-brain/asset-state-shadow-service] engine failed for symbol "${rawInput?.symbol ?? "unknown"}" — isolated, does not affect the live pipeline`,
        error,
      );
      continue;
    }
    result.produced += 1;

    try {
      const existing = await repository.getLatest(next.symbol);
      const previous = existing?.state ?? null;
      const evaluation = evaluateAssetStateMaterialChange(previous, next);

      const saveResult = await repository.save({ mode: "SHADOW", state: next });
      if (!saveResult.applied) {
        result.staleWriteRejections += 1;
        continue;
      }
      result.processed += 1;

      if (evaluation.material) {
        for (const code of evaluation.reasonCodes) {
          result.reasonCodeCounts[code] = (result.reasonCodeCounts[code] ?? 0) + 1;
        }
        await repository.appendHistoryEvent({
          eventId: `${next.symbol}:h:${evaluatedAt}`,
          symbol: next.symbol,
          mode: "SHADOW",
          previousStateHash: previous?.stateHash ?? null,
          newStateHash: next.stateHash,
          reasonCodes: evaluation.reasonCodes,
          occurredAt: evaluatedAt,
        });
        result.materialTransitions += 1;
      } else {
        result.nonMaterialEvaluations += 1;
      }
    } catch (error) {
      result.persistenceFailures += 1;
      result.failures += 1;
      console.error(
        `[master-brain/asset-state-shadow-service] shadow generation failed for symbol "${next.symbol}" — isolated, does not affect the live pipeline`,
        error,
      );
    }
  }

  return result;
}
