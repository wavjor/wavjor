"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { completeInvestmentProfileReview } from "@/features/investment-profile/actions";
import {
  ACTIVITY_STYLE_LABEL,
  CAPITAL_RANGE_LABEL,
  GOAL_LABEL,
  HORIZON_LABEL,
  LIQUIDITY_NEED_LABEL,
  POSITION_LOSS_TOLERANCE_LABEL,
  PROFIT_PROTECTION_PREFERENCE_LABEL,
  RISK_LABEL_LABEL,
} from "@/features/investment-profile/labels";
import type {
  ActivityStyle,
  CapitalRange,
  InvestmentGoal,
  LiquidityNeed,
  PositionLossToleranceBand,
  ProfitProtectionPreference,
} from "@/features/investment-profile/types";
import type { InvestmentHorizonPreference, RiskProfile } from "@/features/personal-relevance/types";

function SummaryRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className={value ? "font-medium" : "text-muted-foreground italic"}>{value ?? "Not set"}</span>
    </div>
  );
}

/**
 * Phase 42 — the explicit contract with the user before Wavjor starts
 * acting on this data. Calling `completeInvestmentProfileReview()` here
 * (not on any individual step) is what flips
 * `investment_profile_completed_at`, the signal `completeness.ts` uses to
 * distinguish "the user actually reviewed this" from "still on defaults."
 */
export function ReviewStep({
  goal,
  effectiveRiskProfile,
  riskProfileConflict,
  investmentHorizon,
  activityStyle,
  investableCapitalRange,
  positionLossTolerance,
  profitProtectionPreference,
  liquidityNeed,
  onBack,
  onSaved,
}: {
  goal: InvestmentGoal | null;
  effectiveRiskProfile: RiskProfile;
  riskProfileConflict: boolean;
  investmentHorizon: InvestmentHorizonPreference;
  activityStyle: ActivityStyle | null;
  investableCapitalRange: CapitalRange | null;
  positionLossTolerance: PositionLossToleranceBand | null;
  profitProtectionPreference: ProfitProtectionPreference | null;
  liquidityNeed: LiquidityNeed | null;
  onBack: () => void;
  onSaved: () => void;
}) {
  const [isPending, startTransition] = useTransition();

  function handleContinue() {
    if (isPending) return;
    startTransition(async () => {
      const result = await completeInvestmentProfileReview();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved();
    });
  }

  return (
    <OnboardingStepShell
      title="Here's how Wavjor will work for you"
      description="Wavjor monitors markets and your positions, then tells you when it believes you should consider buying, waiting, holding, reducing, or selling. It never trades for you."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <Button type="button" onClick={handleContinue} disabled={isPending} className="ml-auto">
            {isPending ? "Saving..." : "Continue"}
          </Button>
        </>
      }
    >
      <div className="divide-border flex flex-col divide-y">
        <SummaryRow label="Goal" value={goal ? GOAL_LABEL[goal] : null} />
        <SummaryRow
          label="Risk"
          value={
            riskProfileConflict
              ? `${RISK_LABEL_LABEL[effectiveRiskProfile]} (adjusted for safety)`
              : RISK_LABEL_LABEL[effectiveRiskProfile]
          }
        />
        <SummaryRow label="Horizon" value={HORIZON_LABEL[investmentHorizon]} />
        <SummaryRow label="Activity" value={activityStyle ? ACTIVITY_STYLE_LABEL[activityStyle] : null} />
        <SummaryRow
          label="Capital context"
          value={investableCapitalRange ? CAPITAL_RANGE_LABEL[investableCapitalRange] : null}
        />
        <SummaryRow
          label="Loss tolerance"
          value={positionLossTolerance ? POSITION_LOSS_TOLERANCE_LABEL[positionLossTolerance] : null}
        />
        <SummaryRow
          label="Profit protection"
          value={profitProtectionPreference ? PROFIT_PROTECTION_PREFERENCE_LABEL[profitProtectionPreference] : null}
        />
        <SummaryRow label="Liquidity need" value={liquidityNeed ? LIQUIDITY_NEED_LABEL[liquidityNeed] : null} />
      </div>
      {riskProfileConflict && (
        <p className="text-muted-foreground text-xs">
          A couple of your answers pointed in different directions, so Wavjor used the more cautious reading. You
          can revisit this anytime in Settings.
        </p>
      )}
    </OnboardingStepShell>
  );
}
