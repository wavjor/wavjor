import type { DecisionUserProfile, PositionLossToleranceBand } from "@/features/investment-profile/types";
import type { ThesisHealth } from "@/features/evidence-engine/health-types";
import { healthStateAtMost, type PolicyThresholds } from "@/features/human-action-engine/policy-thresholds";
import type { ActionReason, PositionContext } from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 Phase 17/18 — deterministic profit/loss protection.
 * Never a fixed "+5% -> sell" rule (Phase 17's explicit instruction):
 * combines current P/L, `profitProtectionStyle`/`lossTolerance`, and the
 * REAL Thesis Health/Trend already computed by V2.2 — this module invents
 * no new market truth, it only decides how eagerly THIS user's stated
 * preference should react to an already-known deterioration.
 */

const LOSS_TOLERANCE_CEILING_PERCENT: Record<PositionLossToleranceBand, number> = {
  TOL_3: 3,
  TOL_5: 5,
  TOL_10: 10,
  TOL_15: 15,
  TOL_20_PLUS: 20,
};
const DEFAULT_LOSS_TOLERANCE_CEILING_PERCENT = 10; // TOL_10 — a middling, non-extreme default absent a stated preference

export type ProtectionSignal = {
  triggersReduce: boolean;
  /** Only ever set by a genuine loss-tolerance breach combined with a thesis that has already fallen to WEAK — a real independent path from the critical-contradiction override in `action-policy.ts` (Phase 32), not a duplicate of it. */
  triggersSell: boolean;
  reasons: ActionReason[];
};

const NONE: ProtectionSignal = { triggersReduce: false, triggersSell: false, reasons: [] };

const DETERIORATING_TRENDS: ReadonlySet<ThesisHealth["trend"]> = new Set([
  "DETERIORATING",
  "RAPIDLY_DETERIORATING",
]);

export function evaluateProfitLossProtection(
  position: PositionContext | null,
  profile: DecisionUserProfile | null,
  health: ThesisHealth,
  thresholds: PolicyThresholds,
): ProtectionSignal {
  if (!position || position.unrealizedPLPercent === null) return NONE;

  const pl = position.unrealizedPLPercent;
  const deteriorating = DETERIORATING_TRENDS.has(health.trend);

  if (pl > 0) {
    if (!deteriorating) return NONE;

    const droppedToPersonalFloor = healthStateAtMost(health.state, thresholds.reduceTriggerHealthFloor);
    const suddenMajorDrop = health.materiality === "MAJOR";

    if (droppedToPersonalFloor || suddenMajorDrop) {
      return {
        triggersReduce: true,
        triggersSell: false,
        reasons: [
          {
            category: "PROFIT_PROTECTION",
            text: `Your position is still profitable (+${pl.toFixed(1)}%), but thesis health has deteriorated materially.`,
          },
        ],
      };
    }
    return NONE;
  }

  // pl <= 0 — a loss (or flat).
  const ceiling = profile?.lossTolerance
    ? LOSS_TOLERANCE_CEILING_PERCENT[profile.lossTolerance]
    : DEFAULT_LOSS_TOLERANCE_CEILING_PERCENT;
  const breachedTolerance = Math.abs(pl) > ceiling;

  if (!breachedTolerance) return NONE;

  // A real paper loss beyond this user's own stated tolerance still does
  // NOT override a genuinely strong, non-deteriorating thesis (Phase 18 —
  // "-3% but thesis strong, long horizon: HOLD may still be valid").
  if (health.state === "STRONG" || health.state === "VERY_STRONG") return NONE;

  const reasons: ActionReason[] = [
    {
      category: "LOSS_TOLERANCE",
      text: `This position is down ${Math.abs(pl).toFixed(1)}%, beyond what you said you're comfortable holding through.`,
    },
  ];

  if (health.state === "WEAK") {
    return { triggersReduce: false, triggersSell: true, reasons };
  }
  return { triggersReduce: true, triggersSell: false, reasons };
}
