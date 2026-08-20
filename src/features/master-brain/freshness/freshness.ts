import { decideRefreshAction } from "@/features/refresh-policy/policy";
import type {
  CanonicalFreshness,
  DataAvailabilityState,
  FreshnessState,
} from "@/features/master-brain/freshness/types";

/**
 * Master Brain — canonical freshness computation (§1.8). Pure, deterministic,
 * zero I/O. Reuses `refresh-policy/policy.ts`'s `decideRefreshAction()` for
 * the actual age/threshold math (ADAPT, not a reimplementation — see
 * `types.ts`'s doc comment) rather than inventing new date-diff logic.
 */

/** Below this fraction of the expected cadence, still FRESH. Above it but under 1x cadence, AGING. At/above 1x cadence (or refresh-policy's own reevaluation threshold when no cadence is supplied), STALE. */
const AGING_THRESHOLD_FRACTION = 0.5;

export function computeCanonicalFreshness(params: {
  evaluatedAt: string;
  latestObservationAt: string | null;
  expectedCadenceMinutes: number | null;
  dataAvailability: DataAvailabilityState;
}): CanonicalFreshness {
  const { evaluatedAt, latestObservationAt, expectedCadenceMinutes, dataAvailability } = params;

  if (dataAvailability === "UNAVAILABLE" || !latestObservationAt) {
    return {
      evaluatedAt,
      latestObservationAt: null,
      ageMinutes: null,
      expectedCadenceMinutes,
      state: "UNKNOWN",
      dataAvailability: "UNAVAILABLE",
      reasons: ["freshness:no-observation-to-measure"],
    };
  }

  const cadenceMinutes = expectedCadenceMinutes ?? 60;
  const decision = decideRefreshAction(latestObservationAt, evaluatedAt, cadenceMinutes);

  const observedMs = Date.parse(latestObservationAt);
  const evaluatedMs = Date.parse(evaluatedAt);
  const ageMinutes =
    Number.isFinite(observedMs) && Number.isFinite(evaluatedMs)
      ? Math.max(0, Math.round((evaluatedMs - observedMs) / 60_000))
      : null;

  if (ageMinutes === null) {
    return {
      evaluatedAt,
      latestObservationAt,
      ageMinutes: null,
      expectedCadenceMinutes,
      state: "UNKNOWN",
      dataAvailability,
      reasons: ["freshness:invalid-timestamp"],
    };
  }

  let state: FreshnessState;
  if (decision.action === "PRIORITY_REEVALUATE") {
    state = "STALE";
  } else if (ageMinutes >= cadenceMinutes * AGING_THRESHOLD_FRACTION) {
    state = "AGING";
  } else {
    state = "FRESH";
  }

  return {
    evaluatedAt,
    latestObservationAt,
    ageMinutes,
    expectedCadenceMinutes,
    state,
    dataAvailability,
    reasons: [decision.reasonCode],
  };
}
