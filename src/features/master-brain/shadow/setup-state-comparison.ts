import type { WavjorSignal } from "@/features/signal-engine/types";
import type { SetupState } from "@/features/master-brain/global/types";
import { toSetupState } from "@/features/master-brain/adapters/signal-engine-adapter";

/**
 * Master Brain — Shadow Equivalence Harness (§2.8/§2.9, supersedes the
 * Phase 0–1 coarse `ShadowComparisonResult`). Compares a legacy
 * `WavjorSignal` (top-level Signal Engine, e.g. from `signal_states`)
 * against a canonical shadow `SetupState` for the same symbol, field by
 * field, on ONLY the fields Phase 0 proved user-invariant. Pure, no I/O —
 * a future (not-this-phase) verification job could call this once per
 * symbol across a sample of users' legacy signals to confirm the
 * invariance proof holds in real production data, without ever writing
 * anything or affecting a live read path.
 *
 * Every field reports one of three outcomes, never a bare boolean:
 * - `EQUIVALENT` — legacy and canonical agree.
 * - `MISMATCH` — legacy and canonical disagree; `reason` explains how.
 * - `INTENTIONALLY_EXCLUDED` — `lifecycle`, which Phase 0 proved is NOT
 *   provably user-invariant end-to-end (`applyLifecycle()` compares
 *   `actionDirection`, a personal field, as one of its own inputs) and is
 *   deliberately never carried onto `SetupState` — a designed exclusion,
 *   never a silent PASS.
 */

export type EquivalenceFieldStatus = "EQUIVALENT" | "MISMATCH" | "INTENTIONALLY_EXCLUDED";

export type EquivalenceFieldResult = {
  field: string;
  status: EquivalenceFieldStatus;
  reason: string | null;
};

export type EquivalenceHarnessResult = {
  symbol: string;
  overall: "EQUIVALENT" | "MISMATCH";
  fields: EquivalenceFieldResult[];
};

function evidenceIdSet(state: SetupState): Set<string> {
  return new Set(state.evidence.map((item) => item.evidenceId));
}

function setsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const value of a) if (!b.has(value)) return false;
  return true;
}

/**
 * Compares a legacy `WavjorSignal` against a canonical `SetupState` that
 * is EITHER freshly derived from that same signal (the default — pass no
 * `existingShadow`) OR an already-persisted shadow record for the same
 * symbol (pass `existingShadow` — the drift-detection use case: "does what
 * we stored still match what we'd derive fresh from this legacy signal
 * today").
 */
export function runShadowEquivalenceHarness(
  legacySignal: WavjorSignal,
  evaluatedAt: string,
  existingShadow?: SetupState,
): EquivalenceHarnessResult {
  const derived = toSetupState(legacySignal, evaluatedAt);
  const shadow = existingShadow ?? derived;
  const fields: EquivalenceFieldResult[] = [];

  function check(field: string, ok: boolean, reason: string) {
    fields.push({ field, status: ok ? "EQUIVALENT" : "MISMATCH", reason: ok ? null : reason });
  }

  check(
    "direction",
    shadow.direction === legacySignal.direction,
    `legacy=${legacySignal.direction} canonical=${shadow.direction}`,
  );
  check(
    "strength",
    shadow.strengthScore === legacySignal.strength.score &&
      shadow.strengthBand === legacySignal.strength.band,
    `legacy=${legacySignal.strength.score}/${legacySignal.strength.band} canonical=${shadow.strengthScore}/${shadow.strengthBand}`,
  );
  check(
    "evidence",
    setsEqual(
      evidenceIdSet(shadow),
      new Set(legacySignal.evidence.map((ref) => `signal-evidence-ref:${ref.refId}`)),
    ),
    `legacy has ${legacySignal.evidence.length} evidence ref(s), canonical has ${shadow.evidence.length}`,
  );
  check(
    "freshness",
    shadow.freshness.dataAvailability ===
      (legacySignal.evidence.length > 0 ? "AVAILABLE" : "UNAVAILABLE"),
    `canonical freshness data-availability does not match legacy evidence presence`,
  );
  check(
    "provenance",
    shadow.provenance === legacySignal.provenance,
    `legacy=${legacySignal.provenance} canonical=${shadow.provenance}`,
  );
  check(
    "timeHorizon",
    shadow.timeHorizon === legacySignal.timeHorizon,
    `legacy=${legacySignal.timeHorizon} canonical=${shadow.timeHorizon}`,
  );

  fields.push({
    field: "lifecycle",
    status: "INTENTIONALLY_EXCLUDED",
    reason:
      "legacy lifecycle transitions compare actionDirection (personal) as one input — not provably user-invariant end-to-end; deliberately never carried onto SetupState (see adapters/signal-engine-adapter.ts)",
  });

  const overall = fields.some((result) => result.status === "MISMATCH") ? "MISMATCH" : "EQUIVALENT";

  return { symbol: legacySignal.symbol, overall, fields };
}
