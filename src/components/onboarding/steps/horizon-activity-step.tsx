"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import { saveHorizonAndActivity } from "@/features/investment-profile/actions";
import { ACTIVITY_STYLE_LABEL, EXPERIENCE_LEVEL_LABEL, HORIZON_DESCRIPTION, HORIZON_LABEL } from "@/features/investment-profile/labels";
import { ACTIVITY_STYLES, EXPERIENCE_LEVELS, type ActivityStyle, type ExperienceLevel } from "@/features/investment-profile/types";
import type { InvestmentHorizonPreference } from "@/features/personal-relevance/types";

const HORIZONS: InvestmentHorizonPreference[] = ["SHORT_TERM", "SWING", "MEDIUM_TERM", "LONG_TERM"];

export type HorizonActivityDefaults = {
  investmentHorizon: InvestmentHorizonPreference;
  activityStyle: ActivityStyle | null;
  experienceLevel: ExperienceLevel | null;
};

/** Phase 5/6/13/19 — horizon (how long positions are held), activity style (how often Wavjor should surface decisions), and experience (explanation depth only — never alters market truth) grouped into one screen. */
export function HorizonActivityStep({
  defaults,
  onBack,
  onSaved,
}: {
  defaults: HorizonActivityDefaults;
  onBack: () => void;
  onSaved: (defaults: HorizonActivityDefaults) => void;
}) {
  const [investmentHorizon, setInvestmentHorizon] = useState(defaults.investmentHorizon);
  const [activityStyle, setActivityStyle] = useState(defaults.activityStyle);
  const [experienceLevel, setExperienceLevel] = useState(defaults.experienceLevel);
  const [isPending, startTransition] = useTransition();

  function handleContinue() {
    if (isPending) return;
    startTransition(async () => {
      const result = await saveHorizonAndActivity({ investmentHorizon, activityStyle, experienceLevel });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved({ investmentHorizon, activityStyle, experienceLevel });
    });
  }

  return (
    <OnboardingStepShell
      title="How long do you hold, and how active do you want Wavjor to be?"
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
        <p className="text-sm font-medium">How long do you usually hold a position?</p>
        <ChoiceGrid
          columns={2}
          value={investmentHorizon}
          onChange={setInvestmentHorizon}
          options={HORIZONS.map((option) => ({
            value: option,
            label: HORIZON_LABEL[option],
            description: HORIZON_DESCRIPTION[option],
          }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <div>
          <p className="text-sm font-medium">How actively do you want Wavjor to look for decisions?</p>
          <p className="text-muted-foreground mt-0.5 text-xs">
            Why we ask: so Wavjor doesn&apos;t tell a low-activity investor to react to every small move.
          </p>
        </div>
        <ChoiceGrid
          columns={1}
          value={activityStyle}
          onChange={setActivityStyle}
          options={ACTIVITY_STYLES.map((option) => ({ value: option, label: ACTIVITY_STYLE_LABEL[option] }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <div>
          <p className="text-sm font-medium">How experienced are you with investing?</p>
          <p className="text-muted-foreground mt-0.5 text-xs">
            Why we ask: only changes how much we explain — never the guidance itself.
          </p>
        </div>
        <ChoiceGrid
          columns={3}
          value={experienceLevel}
          onChange={setExperienceLevel}
          options={EXPERIENCE_LEVELS.map((option) => ({ value: option, label: EXPERIENCE_LEVEL_LABEL[option] }))}
        />
      </div>
    </OnboardingStepShell>
  );
}
