import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  RadarFreshnessState,
  RadarRouting,
  RadarSeverityBand,
  RadarTimeSensitivity,
} from "@/features/radar-engine/types";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";

/**
 * Routing — delivery ELIGIBILITY metadata only; Radar never sends anything.
 *
 * Locked semantics:
 *   NORMAL    → Dashboard Radar only.
 *   IMPORTANT → Dashboard + Notification Center eligible.
 *   CRITICAL  → Dashboard + Notification Center + push eligible ONLY when
 *               genuinely time-sensitive.
 *
 * HIGH SCORE ALONE IS NEVER ENOUGH FOR PUSH. Push additionally requires:
 * - `timeSensitivity === "IMMEDIATE"` (genuine urgency),
 * - `freshness === "FRESH"` (strict currency),
 * - live evidentiary provenance and not simulated (strict trust).
 * The product promise this enforces: "when a push arrives, it is worth
 * looking."
 *
 * Notification Center eligibility also requires live, non-stale evidence —
 * a mock-only or stale situation may still be VISIBLE on the dashboard
 * (with its trust state exposed) but is never delivery-eligible.
 */
export function computeRadarRouting(params: {
  severityBand: RadarSeverityBand;
  timeSensitivity: RadarTimeSensitivity;
  freshness: RadarFreshnessState;
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
}): RadarRouting {
  const { severityBand, timeSensitivity, freshness, provenance, isSimulated } = params;
  const reasons: string[] = [`routing:severity=${severityBand}`];

  const trusted = isEvidentiaryProvenance(provenance) && !isSimulated;
  if (!trusted) reasons.push("routing:untrusted-provenance-blocks-delivery");

  const currentEnough = freshness === "FRESH" || freshness === "AGING";
  if (!currentEnough) reasons.push(`routing:freshness-${freshness.toLowerCase()}-blocks-delivery`);

  const notificationCenterEligible =
    (severityBand === "IMPORTANT" || severityBand === "CRITICAL") && trusted && currentEnough;

  const pushEligible =
    severityBand === "CRITICAL" &&
    timeSensitivity === "IMMEDIATE" &&
    freshness === "FRESH" &&
    trusted;
  if (severityBand === "CRITICAL" && !pushEligible) {
    reasons.push("routing:push-requires-immediate-fresh-trusted");
  }
  if (pushEligible) reasons.push("routing:push-eligible-critical-immediate-fresh");

  return {
    dashboardEligible: true,
    notificationCenterEligible,
    pushEligible,
    reasons,
  };
}
