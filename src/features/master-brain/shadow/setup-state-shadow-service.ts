import type { WavjorSignal } from "@/features/signal-engine/types";
import { toSetupState } from "@/features/master-brain/adapters/signal-engine-adapter";
import { evaluateSetupStateMaterialChange } from "@/features/master-brain/global/setup-state-material-change";
import type { ShadowSetupStateRepository } from "@/features/master-brain/shadow/repository";

/**
 * Master Brain — shadow `SetupState` generation service (§2.14/§2.15).
 *
 * The one place that ties the adapter (§2.8), materiality (§2.4), and
 * repository (§2.7) together into "given this run's already-computed
 * legacy signals, upsert canonical shadow state and append history only
 * for material transitions." Reuses `signalResult.signals` a
 * `background-orchestration` run already computed — NO new provider call,
 * NO new I/O beyond the shadow repository itself, NO LLM call.
 *
 * FAILURE ISOLATION (§2.15): every signal is processed in its own
 * try/catch — one symbol's adapter/persistence failure never blocks the
 * rest of the batch, and this function itself is meant to be called from
 * an outer best-effort wrapper (see `background-orchestration/user-
 * pipeline.ts`'s optional `runShadowSetupStateGeneration` dependency) that
 * NEVER lets a failure here affect the live Signal → Radar → Decision
 * Tracking pipeline's own success/failure.
 */
export type ShadowSetupStateGenerationResult = {
  processed: number;
  materialTransitions: number;
  failures: number;
};

export async function runShadowSetupStateGeneration(params: {
  signals: WavjorSignal[];
  evaluatedAt: string;
  repository: ShadowSetupStateRepository;
}): Promise<ShadowSetupStateGenerationResult> {
  const { signals, evaluatedAt, repository } = params;
  let processed = 0;
  let materialTransitions = 0;
  let failures = 0;

  for (const signal of signals) {
    try {
      const next = toSetupState(signal, evaluatedAt);
      const existing = await repository.getLatest(next.symbol);
      const previous = existing?.state ?? null;

      const evaluation = evaluateSetupStateMaterialChange(previous, next);

      await repository.save({ mode: "SHADOW", state: next });

      if (evaluation.material) {
        await repository.appendHistoryEvent({
          eventId: `${next.setupId}:h:${evaluatedAt}`,
          symbol: next.symbol,
          mode: "SHADOW",
          previousStateHash: previous?.stateHash ?? null,
          newStateHash: next.stateHash,
          reasonCodes: evaluation.reasonCodes,
          occurredAt: evaluatedAt,
        });
        materialTransitions += 1;
      }

      processed += 1;
    } catch (error) {
      failures += 1;
      console.error(
        `[master-brain/shadow-service] shadow generation failed for signal "${signal.signalId}" — isolated, does not affect the live pipeline`,
        error,
      );
    }
  }

  return { processed, materialTransitions, failures };
}
