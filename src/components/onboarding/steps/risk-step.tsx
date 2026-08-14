"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import { saveRiskPreferences } from "@/features/investment-profile/actions";
import {
  BEHAVIORAL_RISK_REACTION_LABEL,
  CONCENTRATION_COMFORT_LABEL,
  PORTFOLIO_DECLINE_TOLERANCE_LABEL,
  RISK_LABEL_LABEL,
} from "@/features/investment-profile/labels";
import {
  BEHAVIORAL_RISK_REACTIONS,
  CONCENTRATION_COMFORTS,
  PORTFOLIO_DECLINE_TOLERANCE_BANDS,
  type BehavioralRiskReaction,
  type ConcentrationComfort,
  type PortfolioDeclineToleranceBand,
} from "@/features/investment-profile/types";
import type { RiskProfile } from "@/features/personal-relevance/types";

const RISK_LABELS: RiskProfile[] = ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"];

function QuestionBlock({
  question,
  why,
  children,
}: {
  question: string;
  why: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <p className="text-sm font-medium">{question}</p>
        <p className="text-muted-foreground mt-0.5 text-xs">Why we ask: {why}</p>
      </div>
      {children}
    </div>
  );
}

export type RiskStepDefaults = {
  statedRiskLabel: RiskProfile | null;
  behavioralRiskReaction: BehavioralRiskReaction | null;
  portfolioDeclineTolerance: PortfolioDeclineToleranceBand | null;
  concentrationComfort: ConcentrationComfort | null;
};

/**
 * Phase 4/11/19 — one screen answers three risk-adjacent questions instead
 * of three separate screens: a quick self-label (familiar, fast) plus two
 * real behavioral questions the profile actually derives the trustworthy
 * risk value from (Phase 4's "don't rely only on labels"), plus
 * concentration comfort (Phase 11, folded in here rather than a dedicated
 * screen). At least one risk-adjacent answer is required to continue.
 */
export function RiskStep({
  defaults,
  onBack,
  onSaved,
}: {
  defaults: RiskStepDefaults;
  onBack: () => void;
  onSaved: (defaults: RiskStepDefaults) => void;
}) {
  const [statedRiskLabel, setStatedRiskLabel] = useState(defaults.statedRiskLabel);
  const [behavioralRiskReaction, setBehavioralRiskReaction] = useState(defaults.behavioralRiskReaction);
  const [portfolioDeclineTolerance, setPortfolioDeclineTolerance] = useState(defaults.portfolioDeclineTolerance);
  const [concentrationComfort, setConcentrationComfort] = useState(defaults.concentrationComfort);
  const [isPending, startTransition] = useTransition();

  const canContinue = Boolean(statedRiskLabel || behavioralRiskReaction || portfolioDeclineTolerance);

  function handleContinue() {
    if (!canContinue || isPending) return;
    startTransition(async () => {
      const result = await saveRiskPreferences({
        statedRiskLabel,
        behavioralRiskReaction,
        portfolioDeclineTolerance,
        concentrationComfort,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved({ statedRiskLabel, behavioralRiskReaction, portfolioDeclineTolerance, concentrationComfort });
    });
  }

  return (
    <OnboardingStepShell
      title="How much risk can you actually take?"
      description="A quick label alone isn't enough — a couple of real scenarios help Wavjor get this right."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <Button type="button" onClick={handleContinue} disabled={isPending || !canContinue} className="ml-auto">
            {isPending ? "Saving..." : "Continue"}
          </Button>
        </>
      }
    >
      <QuestionBlock question="How would you describe yourself?" why="a starting point we check against your real answers below.">
        <ChoiceGrid
          columns={3}
          value={statedRiskLabel}
          onChange={setStatedRiskLabel}
          options={RISK_LABELS.map((option) => ({ value: option, label: RISK_LABEL_LABEL[option] }))}
        />
      </QuestionBlock>

      <QuestionBlock
        question="If your portfolio fell 10% in a short period, what would you most likely do?"
        why="this decides how quickly Wavjor reacts when a position weakens."
      >
        <ChoiceGrid
          columns={1}
          value={behavioralRiskReaction}
          onChange={setBehavioralRiskReaction}
          options={BEHAVIORAL_RISK_REACTIONS.map((option) => ({
            value: option,
            label: BEHAVIORAL_RISK_REACTION_LABEL[option],
          }))}
        />
      </QuestionBlock>

      <QuestionBlock
        question="What temporary decline could you realistically tolerate without panicking?"
        why="this catches a mismatch between how you see yourself and what you can actually stomach."
      >
        <ChoiceGrid
          columns={3}
          value={portfolioDeclineTolerance}
          onChange={setPortfolioDeclineTolerance}
          options={PORTFOLIO_DECLINE_TOLERANCE_BANDS.map((option) => ({
            value: option,
            label: PORTFOLIO_DECLINE_TOLERANCE_LABEL[option],
          }))}
        />
      </QuestionBlock>

      <QuestionBlock
        question="How comfortable are you with one investment becoming a large part of your portfolio?"
        why="this shapes how Wavjor flags concentration risk for you specifically."
      >
        <ChoiceGrid
          columns={1}
          value={concentrationComfort}
          onChange={setConcentrationComfort}
          options={CONCENTRATION_COMFORTS.map((option) => ({
            value: option,
            label: CONCENTRATION_COMFORT_LABEL[option],
          }))}
        />
      </QuestionBlock>
    </OnboardingStepShell>
  );
}
