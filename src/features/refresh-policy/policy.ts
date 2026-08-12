/**
 * Market Intelligence V2 Phase 9 — Refresh semantics. A "Refresh"/"Latest"
 * control's default behavior is ALWAYS to read already-persisted
 * intelligence (`radar_situations`, `global_candidates`, etc.) — never to
 * trigger new computation. This module decides ONLY whether that default
 * is still good enough, or whether the persisted state is old enough to
 * warrant a priority reevaluation.
 *
 * Deliberately narrow: `decideRefreshAction` returns a decision, nothing
 * more. It has no reference to `runMarketScanner()`
 * (`features/market-scanner/service.ts`) or `runRadarEngine()`
 * (`features/radar-engine/service.ts`) at all — a caller that wires
 * `PRIORITY_REEVALUATE` to the full Global Market Universe scan instead of
 * a bounded, already-tracked-situations reevaluation would be violating
 * this phase's own "refresh cost explosion" rule, not following it. The
 * intended caller is a per-user, already-bounded reevaluation (e.g. the
 * Personal Fast Lane, `features/market-scanner/personal-fast-lane.ts`),
 * never the shared universe scan.
 */

export type RefreshAction = "READ_PERSISTED" | "PRIORITY_REEVALUATE";

export type RefreshDecision = {
  action: RefreshAction;
  reasonCode: string;
};

/** Below this age, persisted intelligence is treated as fresh enough for a plain read — no reevaluation offered. */
export const REFRESH_PRIORITY_REEVALUATION_THRESHOLD_MINUTES = 15;

export function decideRefreshAction(
  lastEvaluatedAt: string,
  now: string,
  thresholdMinutes: number = REFRESH_PRIORITY_REEVALUATION_THRESHOLD_MINUTES,
): RefreshDecision {
  const lastEvaluatedMs = new Date(lastEvaluatedAt).getTime();
  const nowMs = new Date(now).getTime();
  const ageMs = nowMs - lastEvaluatedMs;

  // A malformed timestamp or one somehow in the future is never grounds to
  // trigger reevaluation — fail closed to the cheap, safe default.
  if (!Number.isFinite(ageMs) || ageMs < 0) {
    return { action: "READ_PERSISTED", reasonCode: "refresh:invalid-or-future-timestamp" };
  }

  const thresholdMs = thresholdMinutes * 60_000;
  if (ageMs >= thresholdMs) {
    return {
      action: "PRIORITY_REEVALUATE",
      reasonCode: `refresh:persisted-state-older-than-${thresholdMinutes}m`,
    };
  }

  return { action: "READ_PERSISTED", reasonCode: "refresh:persisted-state-fresh-enough" };
}
