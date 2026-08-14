"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import { saveInvestmentGoal } from "@/features/investment-profile/actions";
import { GOAL_DESCRIPTION, GOAL_LABEL } from "@/features/investment-profile/labels";
import { INVESTMENT_GOALS, type InvestmentGoal } from "@/features/investment-profile/types";

/** Phase 3 — every downstream decision (opportunity preference, exit aggressiveness, position protection) starts here, so this is the first real profile question in the wizard. */
export function GoalStep({
  defaultGoal,
  onBack,
  onSaved,
}: {
  defaultGoal: InvestmentGoal | null;
  onBack: () => void;
  onSaved: (goal: InvestmentGoal) => void;
}) {
  const [goal, setGoal] = useState<InvestmentGoal | null>(defaultGoal);
  const [isPending, startTransition] = useTransition();

  function handleContinue() {
    if (!goal || isPending) return;
    startTransition(async () => {
      const result = await saveInvestmentGoal({ goal });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved(goal);
    });
  }

  return (
    <OnboardingStepShell
      title="What are you trying to do here?"
      description="This is the single biggest thing that shapes how Wavjor works for you."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <Button type="button" onClick={handleContinue} disabled={isPending || !goal} className="ml-auto">
            {isPending ? "Saving..." : "Continue"}
          </Button>
        </>
      }
    >
      <ChoiceGrid
        columns={1}
        value={goal}
        onChange={setGoal}
        options={INVESTMENT_GOALS.map((option) => ({
          value: option,
          label: GOAL_LABEL[option],
          description: GOAL_DESCRIPTION[option],
        }))}
      />
    </OnboardingStepShell>
  );
}
