"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import { saveCapitalContext } from "@/features/investment-profile/actions";
import { CAPITAL_RANGE_LABEL, CONTRIBUTION_RANGE_LABEL, LIQUIDITY_NEED_LABEL } from "@/features/investment-profile/labels";
import {
  CAPITAL_RANGES,
  CONTRIBUTION_RANGES,
  LIQUIDITY_NEEDS,
  type CapitalRange,
  type ContributionRange,
  type LiquidityNeed,
} from "@/features/investment-profile/types";

export type CapitalStepDefaults = {
  investableCapitalRange: CapitalRange | null;
  monthlyContributionRange: ContributionRange | null;
  liquidityNeed: LiquidityNeed | null;
};

/** Phase 7/8/12/19 — capital range, contribution habit, and liquidity need (folded in) grouped into one screen. Every field is skippable; this whole step is skippable. */
export function CapitalStep({
  defaults,
  onBack,
  onSkip,
  onSaved,
}: {
  defaults: CapitalStepDefaults;
  onBack: () => void;
  onSkip: () => void;
  onSaved: (defaults: CapitalStepDefaults) => void;
}) {
  const [investableCapitalRange, setInvestableCapitalRange] = useState(defaults.investableCapitalRange);
  const [monthlyContributionRange, setMonthlyContributionRange] = useState(defaults.monthlyContributionRange);
  const [liquidityNeed, setLiquidityNeed] = useState(defaults.liquidityNeed);
  const [isPending, startTransition] = useTransition();

  function handleContinue() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveCapitalContext({ investableCapitalRange, monthlyContributionRange, liquidityNeed });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved({ investableCapitalRange, monthlyContributionRange, liquidityNeed });
    });
  }

  return (
    <OnboardingStepShell
      title="What's your capital context?"
      description="Rough ranges only — never an exact figure, never shared, never used for anything but sizing guidance."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="outline" onClick={onSkip} disabled={isPending}>
              Skip
            </Button>
            <Button type="button" onClick={handleContinue} disabled={isPending}>
              {isPending ? "Saving..." : "Continue"}
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">Approximately how much capital are you currently willing to invest?</p>
        <ChoiceGrid
          columns={2}
          value={investableCapitalRange}
          onChange={setInvestableCapitalRange}
          options={CAPITAL_RANGES.map((option) => ({ value: option, label: CAPITAL_RANGE_LABEL[option] }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">Do you regularly add money to your investments?</p>
        <ChoiceGrid
          columns={2}
          value={monthlyContributionRange}
          onChange={setMonthlyContributionRange}
          options={CONTRIBUTION_RANGES.map((option) => ({ value: option, label: CONTRIBUTION_RANGE_LABEL[option] }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">Could you need this invested money back unexpectedly?</p>
        <ChoiceGrid
          columns={1}
          value={liquidityNeed}
          onChange={setLiquidityNeed}
          options={LIQUIDITY_NEEDS.map((option) => ({ value: option, label: LIQUIDITY_NEED_LABEL[option] }))}
        />
      </div>
    </OnboardingStepShell>
  );
}
