import { directionsOppose } from "@/features/intelligence-fusion/conflicts";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type { CauseDirectionFit } from "@/features/cause-attribution/types";

/**
 * Phase 3E — deterministic direction-fit, reusing `intelligence-fusion`'s
 * own `directionsOppose()` (Phase 3H: "reuse existing contradiction logic
 * where semantically valid") rather than a second opposition rule. Never
 * infers direction from headline text — every direction here was already
 * classified upstream (event-intelligence's taxonomy rules, or the sign of
 * an already-computed return), this module only compares already-real
 * values.
 */
export function computeDirectionFit(
  situationDirection: FinancialEventDirection,
  driverDirections: FinancialEventDirection[],
): { fit: CauseDirectionFit; reasonCode: string } {
  if (situationDirection === "UNKNOWN") {
    return { fit: "UNKNOWN", reasonCode: "direction:situation-direction-unknown" };
  }

  const known = driverDirections.filter((direction) => direction !== "UNKNOWN");
  if (known.length === 0) {
    return { fit: "UNKNOWN", reasonCode: "direction:no-directional-drivers" };
  }

  if (known.some((direction) => directionsOppose(situationDirection, direction))) {
    return { fit: "CONTRADICTORY", reasonCode: "direction:driver-opposes-situation" };
  }
  if (known.every((direction) => direction === situationDirection)) {
    return { fit: "ALIGNED", reasonCode: "direction:drivers-align-with-situation" };
  }
  // A MIXED-direction driver, or a mix of aligned + non-opposing-but-not-
  // identical reads — real disagreement, never averaged away (Phase 3H:
  // contradictions/disagreement must be preserved, never hidden).
  return { fit: "MIXED", reasonCode: "direction:drivers-partially-align" };
}
