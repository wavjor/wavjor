import type { WavjorSignal } from "@/features/signal-engine/types";
import type { SetupState } from "@/features/master-brain/global/types";
import { toSetupState } from "@/features/master-brain/adapters/signal-engine-adapter";

/**
 * Master Brain — shadow comparison utility (§1.5). Compares a legacy
 * per-user `WavjorSignal` (from `signal_states`) against an existing
 * shadow `SetupState` for the same symbol, on ONLY the fields proven
 * user-invariant. Pure, no I/O — a future (not-this-phase) verification
 * job could call this once per symbol across a sample of users' legacy
 * signals to confirm the invariance proof holds in real production data,
 * without ever writing anything or affecting a live read path.
 */
export type ShadowComparisonResult = {
  symbol: string;
  equivalent: boolean;
  mismatchedFields: string[];
};

export function compareLegacySignalToShadowSetupState(
  legacySignal: WavjorSignal,
  shadow: SetupState,
  evaluatedAt: string,
): ShadowComparisonResult {
  const derived = toSetupState(legacySignal, evaluatedAt);
  const mismatchedFields: string[] = [];

  if (derived.symbol !== shadow.symbol) mismatchedFields.push("symbol");
  if (derived.direction !== shadow.direction) mismatchedFields.push("direction");
  if (derived.strengthScore !== shadow.strengthScore) mismatchedFields.push("strengthScore");
  if (derived.strengthBand !== shadow.strengthBand) mismatchedFields.push("strengthBand");
  if (derived.timeHorizon !== shadow.timeHorizon) mismatchedFields.push("timeHorizon");
  if (derived.evidence.length !== shadow.evidence.length) mismatchedFields.push("evidence.length");

  return {
    symbol: legacySignal.symbol,
    equivalent: mismatchedFields.length === 0,
    mismatchedFields,
  };
}
