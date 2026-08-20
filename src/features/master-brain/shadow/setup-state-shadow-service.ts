import type { WavjorSignal } from "@/features/signal-engine/types";
import { toSetupState } from "@/features/master-brain/adapters/signal-engine-adapter";
import { evaluateSetupStateMaterialChange } from "@/features/master-brain/global/setup-state-material-change";
import { runShadowEquivalenceHarness } from "@/features/master-brain/shadow/setup-state-comparison";
import type { ShadowSetupStateRepository } from "@/features/master-brain/shadow/repository";
import type { SetupState } from "@/features/master-brain/global/types";

/**
 * Master Brain — shadow `SetupState` generation service (§2.14/§2.15,
 * activated for real production data in Phase 3 §3.3–§3.10).
 *
 * The one place that ties the adapter (§2.8), materiality (§2.4), the
 * repository's out-of-order protection (§3.4), and observability (§3.8)
 * together into "given this run's already-computed legacy signals, upsert
 * canonical shadow state and append history only for material transitions
 * that actually applied." Reuses `signalResult.signals` a
 * `background-orchestration` run already computed — NO new provider call,
 * NO new I/O beyond the shadow repository itself, NO LLM call.
 *
 * FAILURE ISOLATION (§2.15/§3.6): every signal is processed in its own
 * try/catch — one symbol's adapter/persistence/observability failure never
 * blocks the rest of the batch, and this function itself is meant to be
 * called from an outer best-effort wrapper (see `background-orchestration/
 * user-pipeline.ts`'s optional `runShadowSetupStateGeneration` dependency)
 * that NEVER lets a failure here affect the live Signal → Radar → Decision
 * Tracking pipeline's own success/failure.
 *
 * OUT-OF-ORDER PROTECTION (§3.4): materiality is evaluated against whatever
 * was persisted BEFORE this call's `save()` (`previous`), then `save()`
 * itself makes the real, DB-atomic (or single-threaded, for the in-memory
 * repository) decision on whether this write is newer-or-equal (applies) or
 * strictly older (rejected). A history event is appended ONLY when the save
 * actually applied AND the transition was material — a rejected (stale)
 * write never fabricates a history entry for a transition that didn't
 * really happen in persisted time order.
 *
 * EQUIVALENCE SELF-CHECK (§3.9): `runShadowEquivalenceHarness()` (self mode
 * — no `existingShadow`) re-derives each invariant field independently from
 * the legacy `WavjorSignal` and compares it against this same signal's
 * freshly-adapted `SetupState`. Under today's correct adapter code this
 * always reports EQUIVALENT (both sides are ultimately derived from the
 * same `toSetupState()` call) — it exists as a forward-looking regression
 * canary: if a future change to the adapter's mapping diverges from the
 * harness's own independent re-derivation, this is what catches it in real
 * production data, not just in a unit test fixture. A mismatch is logged
 * with field-level detail and counted — it NEVER affects `processed`/
 * `failures` or blocks persistence (§3.9 — "mismatch means investigate",
 * never a silent auto-correction of either side).
 */
export type ShadowSetupStateGenerationResult = {
  /** How many signals this call was asked to process. */
  attempted: number;
  /** How many signals the adapter successfully turned into a `SetupState` (attempted − adapterFailures). */
  produced: number;
  /** `toSetupState()` threw for this signal — isolated, the rest of the batch continues. */
  adapterFailures: number;
  /** A repository read/write threw for this signal — isolated, the rest of the batch continues. */
  persistenceFailures: number;
  /** adapterFailures + persistenceFailures — kept for backward compatibility with Phase 2 callers/tests. */
  failures: number;
  /** Signals whose canonical state was successfully upserted (write applied, not rejected as stale). */
  processed: number;
  /** Applied writes whose transition was judged material — a history event was appended. */
  materialTransitions: number;
  /** Applied writes whose transition was evaluated but judged NOT material — no history event. */
  nonMaterialEvaluations: number;
  /** save() rejected the write because a newer evaluatedAt was already stored (§3.4) — never overwrote, never appended history. */
  staleWriteRejections: number;
  /** Legacy↔canonical equivalence self-check (§3.9) agreed on every invariant field. */
  equivalenceMatches: number;
  /** Legacy↔canonical equivalence self-check found a field-level mismatch — logged, never blocking. */
  equivalenceMismatches: number;
  /** How many equivalence runs reported `lifecycle` as INTENTIONALLY_EXCLUDED (§3.9/Phase 2 §B) — one per successful harness run, since every run excludes it. */
  intentionallyExcludedLifecycleCount: number;
  /** Frequency each material-change reason code fired across this batch (§3.10 — measurement only, no threshold changes). */
  reasonCodeCounts: Record<string, number>;
};

function emptyResult(): ShadowSetupStateGenerationResult {
  return {
    attempted: 0,
    produced: 0,
    adapterFailures: 0,
    persistenceFailures: 0,
    failures: 0,
    processed: 0,
    materialTransitions: 0,
    nonMaterialEvaluations: 0,
    staleWriteRejections: 0,
    equivalenceMatches: 0,
    equivalenceMismatches: 0,
    intentionallyExcludedLifecycleCount: 0,
    reasonCodeCounts: {},
  };
}

export async function runShadowSetupStateGeneration(params: {
  signals: WavjorSignal[];
  evaluatedAt: string;
  repository: ShadowSetupStateRepository;
}): Promise<ShadowSetupStateGenerationResult> {
  const { signals, evaluatedAt, repository } = params;
  const result = emptyResult();

  for (const signal of signals) {
    result.attempted += 1;

    let next: SetupState;
    try {
      next = toSetupState(signal, evaluatedAt);
    } catch (error) {
      result.adapterFailures += 1;
      result.failures += 1;
      console.error(
        `[master-brain/shadow-service] adapter failed for signal "${signal?.signalId ?? "unknown"}" — isolated, does not affect the live pipeline`,
        error,
      );
      continue;
    }
    result.produced += 1;

    // Equivalence self-check (§3.9) — pure, in-memory, never throws in
    // practice, but isolated anyway: observability must never be able to
    // affect the core persistence flow below.
    try {
      const harness = runShadowEquivalenceHarness(signal, evaluatedAt);
      if (harness.overall === "EQUIVALENT") {
        result.equivalenceMatches += 1;
      } else {
        result.equivalenceMismatches += 1;
        console.error(
          `[master-brain/shadow-service] legacy↔canonical equivalence MISMATCH for "${signal.symbol}" — investigate, no auto-correction applied`,
          harness.fields.filter((field) => field.status === "MISMATCH"),
        );
      }
      if (
        harness.fields.some(
          (field) => field.field === "lifecycle" && field.status === "INTENTIONALLY_EXCLUDED",
        )
      ) {
        result.intentionallyExcludedLifecycleCount += 1;
      }
    } catch (error) {
      console.error(
        `[master-brain/shadow-service] equivalence self-check failed for "${signal.symbol}" — isolated, observability-only`,
        error,
      );
    }

    try {
      const existing = await repository.getLatest(next.symbol);
      const previous = existing?.state ?? null;
      const evaluation = evaluateSetupStateMaterialChange(previous, next);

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
          eventId: `${next.setupId}:h:${evaluatedAt}`,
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
        `[master-brain/shadow-service] shadow generation failed for signal "${signal.signalId}" — isolated, does not affect the live pipeline`,
        error,
      );
    }
  }

  return result;
}
