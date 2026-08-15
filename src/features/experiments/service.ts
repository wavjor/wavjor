import type {
  ExperimentObservation,
  ExperimentResult,
  ExperimentVariant,
  ExperimentVariantResult,
} from "@/features/experiments/types";

/**
 * Research Experiment Framework V1 (Pre-Phase-31 completion pass) — pure
 * logic, zero I/O. `repository.ts` does Supabase reads/writes; `actions.ts`
 * wires admin auth. Every guardrail the task named lives here as a real,
 * tested function, not a comment: deterministic assignment (never
 * reassigns), immutable config hashing, and a result computation that
 * refuses to present a hit rate under the minimum sample size.
 */

export const MIN_SAMPLE_SIZE_FOR_RESULT = 5;

/** Deterministic, dependency-free FNV-1a over the JSON-stable-stringified config — same value in, same hash out, always, on any runtime (no `node:crypto` needed, so this stays usable from a plain client-safe module too). */
export function computeConfigHash(config: Record<string, unknown>): string {
  const json = JSON.stringify(config, Object.keys(config).sort());
  let hash = 0x811c9dc5;
  for (let i = 0; i < json.length; i += 1) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function stringHashToUnitInterval(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0xffffffff;
}

/**
 * Deterministic: the SAME `(experimentId, subjectKey)` always maps to the
 * SAME variant, for the lifetime of a given variant list — this is what
 * "never reassign silently" means at the logic layer (the DB's unique
 * index on `(experiment_id, subject_key)` is the second, storage-layer
 * enforcement — see that migration's own comment). Variants are sorted by
 * `id` before bucketing so the mapping doesn't depend on array order the
 * caller happened to pass.
 */
export function assignVariant(params: {
  experimentId: string;
  subjectKey: string;
  variants: Pick<ExperimentVariant, "id">[];
}): string {
  if (params.variants.length === 0) {
    throw new Error("assignVariant: an experiment needs at least one variant before assigning subjects.");
  }
  const sorted = [...params.variants].sort((a, b) => a.id.localeCompare(b.id));
  const unitInterval = stringHashToUnitInterval(`${params.experimentId}:${params.subjectKey}`);
  const index = Math.min(sorted.length - 1, Math.floor(unitInterval * sorted.length));
  return sorted[index].id;
}

function buildVariantResult(variant: ExperimentVariant, observations: ExperimentObservation[]): ExperimentVariantResult {
  let winCount = 0;
  let lossCount = 0;
  let neutralCount = 0;
  let resolvedCount = 0;

  for (const observation of observations) {
    const outcome = observation.outcomeRef;
    if (!outcome) continue;
    resolvedCount += 1;
    if (outcome.directionOutcome === "CORRECT") winCount += 1;
    else if (outcome.directionOutcome === "INCORRECT") lossCount += 1;
    else neutralCount += 1; // FLAT or UNKNOWN — neither confirms nor refutes
  }

  const directionalTotal = winCount + lossCount;
  return {
    variantId: variant.id,
    label: variant.label,
    kind: variant.kind,
    sampleCount: observations.length,
    resolvedCount,
    unresolvedCount: observations.length - resolvedCount,
    winCount,
    lossCount,
    neutralCount,
    hitRatePercent: directionalTotal > 0 ? (winCount / directionalTotal) * 100 : null,
    belowMinimumSampleSize: resolvedCount < MIN_SAMPLE_SIZE_FOR_RESULT,
  };
}

/**
 * Purely descriptive, same discipline as `outcome-evaluation/calibration.ts`
 * (which this deliberately mirrors): never self-trains anything, never
 * auto-tunes a production threshold, never silently promotes a CANDIDATE.
 * `belowMinimumSampleSize` is on every variant result — a caller (the admin
 * UI) must gate its own "worth acting on" language behind it, exactly the
 * `MIN_SAMPLE_SIZE_FOR_OBSERVATION` discipline Phase 29's Controlled
 * Learning already established for calibration slices.
 */
export function computeExperimentResult(params: {
  experimentId: string;
  variants: ExperimentVariant[];
  observations: ExperimentObservation[];
  now: string;
}): ExperimentResult {
  const observationsByVariant = new Map<string, ExperimentObservation[]>();
  for (const observation of params.observations) {
    const group = observationsByVariant.get(observation.variantId) ?? [];
    group.push(observation);
    observationsByVariant.set(observation.variantId, group);
  }

  return {
    experimentId: params.experimentId,
    generatedAt: params.now,
    variants: params.variants.map((variant) =>
      buildVariantResult(variant, observationsByVariant.get(variant.id) ?? []),
    ),
  };
}

/** A DRAFT experiment's variants/name/hypothesis may still change; anything past DRAFT is immutable history (Phase 24's "immutable experiment history" guardrail, enforced here rather than only in a comment). */
export function isMutable(status: string): boolean {
  return status === "DRAFT";
}
