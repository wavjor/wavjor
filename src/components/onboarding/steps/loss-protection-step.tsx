"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import { saveLossAndProfitPreferences } from "@/features/investment-profile/actions";
import {
  POSITION_LOSS_TOLERANCE_LABEL,
  PROFIT_PROTECTION_PREFERENCE_DESCRIPTION,
  PROFIT_PROTECTION_PREFERENCE_LABEL,
} from "@/features/investment-profile/labels";
import {
  POSITION_LOSS_TOLERANCE_BANDS,
  PROFIT_PROTECTION_PREFERENCES,
  type PositionLossToleranceBand,
  type ProfitProtectionPreference,
} from "@/features/investment-profile/types";

export type LossProtectionDefaults = {
  positionLossTolerance: PositionLossToleranceBand | null;
  profitProtectionPreference: ProfitProtectionPreference | null;
};

/**
 * Phase 9/10 — stated preferences only, never wired to an automatic
 * stop-loss/sell rule here. The future Human Action Engine combines this
 * with real thesis health and market context before ever suggesting an
 * action.
 */
export function LossProtectionStep({
  defaults,
  onBack,
  onSaved,
}: {
  defaults: LossProtectionDefaults;
  onBack: () => void;
  onSaved: (defaults: LossProtectionDefaults) => void;
}) {
  const [positionLossTolerance, setPositionLossTolerance] = useState(defaults.positionLossTolerance);
  const [profitProtectionPreference, setProfitProtectionPreference] = useState(defaults.profitProtectionPreference);
  const [isPending, startTransition] = useTransition();

  function handleContinue() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveLossAndProfitPreferences({ positionLossTolerance, profitProtectionPreference });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved({ positionLossTolerance, profitProtectionPreference });
    });
  }

  return (
    <OnboardingStepShell
      title="How should Wavjor treat losses and gains?"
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
      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">How much loss on a single position would normally make you uncomfortable?</p>
        <ChoiceGrid
          columns={3}
          value={positionLossTolerance}
          onChange={setPositionLossTolerance}
          options={POSITION_LOSS_TOLERANCE_BANDS.map((option) => ({
            value: option,
            label: POSITION_LOSS_TOLERANCE_LABEL[option],
          }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">
          When a position is already in profit, how do you want Wavjor to behave if confidence starts weakening?
        </p>
        <ChoiceGrid
          columns={1}
          value={profitProtectionPreference}
          onChange={setProfitProtectionPreference}
          options={PROFIT_PROTECTION_PREFERENCES.map((option) => ({
            value: option,
            label: PROFIT_PROTECTION_PREFERENCE_LABEL[option],
            description: PROFIT_PROTECTION_PREFERENCE_DESCRIPTION[option],
          }))}
        />
      </div>
    </OnboardingStepShell>
  );
}
