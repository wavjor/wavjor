"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { ChoiceGrid } from "@/components/onboarding/choice-grid";
import {
  saveAssetClassPreferences,
  saveHorizonAndActivity,
  saveInvestmentGoal,
  saveLossAndProfitPreferences,
  saveRiskPreferences,
  savePositionSizingPreferences,
} from "@/features/investment-profile/actions";
import {
  ACTIVITY_STYLE_LABEL,
  EXPERIENCE_LEVEL_LABEL,
  GOAL_LABEL,
  HORIZON_LABEL,
  POSITION_LOSS_TOLERANCE_LABEL,
  PROFIT_PROTECTION_PREFERENCE_LABEL,
  RISK_LABEL_LABEL,
} from "@/features/investment-profile/labels";
import {
  ACTIVITY_STYLES,
  EXPERIENCE_LEVELS,
  INVESTMENT_GOALS,
  POSITION_LOSS_TOLERANCE_BANDS,
  PROFIT_PROTECTION_PREFERENCES,
  type ActivityStyle,
  type ExperienceLevel,
  type InvestmentGoal,
  type PositionLossToleranceBand,
  type ProfitProtectionPreference,
} from "@/features/investment-profile/types";
import type { RiskProfile, InvestmentHorizonPreference } from "@/features/personal-relevance/types";
import type { InvestmentInterest } from "@/types/database.types";

const RISK_LABELS: RiskProfile[] = ["CONSERVATIVE", "BALANCED", "AGGRESSIVE"];
const HORIZONS: InvestmentHorizonPreference[] = ["SHORT_TERM", "MEDIUM_TERM", "LONG_TERM", "SWING"];
const ASSET_CLASS_OPTIONS: { value: InvestmentInterest; label: string }[] = [
  { value: "stocks", label: "Stocks" },
  { value: "crypto", label: "Crypto" },
  { value: "etfs", label: "ETFs" },
];

export type InvestmentSnapshotDefaults = {
  experienceLevel: ExperienceLevel | null;
  statedRiskLabel: RiskProfile | null;
  investmentHorizon: InvestmentHorizonPreference;
  preferredAssetClasses: InvestmentInterest[];
  maxSinglePositionWeightPercent: number | null;
  targetPositionCount: number | null;
  goal: InvestmentGoal | null;
  activityStyle: ActivityStyle | null;
  positionLossTolerance: PositionLossToleranceBand | null;
  profitProtectionPreference: ProfitProtectionPreference | null;
};

/**
 * Onboarding Finalization V1 — Step 1 of 5 ("Let's get to know you").
 * Consolidates what used to be 4 separate screens (Goal / Risk / Horizon &
 * Activity / Loss & Profit Protection / part of Capital & Interests) into
 * one screen — same 5-step count, same deeper behavioral-risk questions,
 * capital range/contribution, and liquidity need genuinely deferred to
 * Settings > Investment Preferences (`investment-profile-form.tsx`), still
 * independently editable at any time.
 *
 * Goal / Activity style / Loss tolerance / Profit protection preference ARE
 * collected here (not deferred): `investment-profile/completeness.ts`'s
 * `isDecisionReadyProfile()` — a real, deliberately-protected product gate
 * (Phase 24) used by Dashboard, Radar, and Settings — requires all four.
 * An earlier version of this consolidation dropped them from the first-run
 * funnel (hardcoded `activityStyle: null`, never called `saveInvestmentGoal`/
 * `saveLossAndProfitPreferences`), which made `decisionReadyProfile`
 * structurally unreachable for every new user immediately after onboarding
 * even though `ReadyStep` told them they were done — surfacing as Radar's
 * "Complete your investment profile" nag on every owned position forever.
 * Restored here rather than loosening the gate itself, since that gate is
 * explicitly out of this fix's authority (see
 * WAVJOR_FINAL_DESIGN_IMPLEMENTATION_REPORT.md's own note on the same gate).
 *
 * Each field still writes through its own existing, unmodified action
 * (`saveRiskPreferences`/`saveHorizonAndActivity`/`saveAssetClassPreferences`/
 * `savePositionSizingPreferences`/`saveInvestmentGoal`/
 * `saveLossAndProfitPreferences`) — this step is orchestration around old,
 * tested backend logic, never new backend logic. `saveRiskPreferences` is
 * only called when a risk label was actually chosen, since its schema
 * requires at least one risk-adjacent answer and this step doesn't collect
 * the other two. `saveInvestmentGoal` is only called when a goal was
 * actually chosen, since its schema requires one (unlike the others, which
 * are independently nullable/skippable).
 */
export function InvestmentSnapshotStep({
  defaults,
  onBack,
  onSaved,
}: {
  defaults: InvestmentSnapshotDefaults;
  onBack: () => void;
  onSaved: (defaults: InvestmentSnapshotDefaults) => void;
}) {
  const [experienceLevel, setExperienceLevel] = useState(defaults.experienceLevel);
  const [statedRiskLabel, setStatedRiskLabel] = useState(defaults.statedRiskLabel);
  const [investmentHorizon, setInvestmentHorizon] = useState(defaults.investmentHorizon);
  const [preferredAssetClasses, setPreferredAssetClasses] = useState<InvestmentInterest[]>(
    defaults.preferredAssetClasses,
  );
  const [maxWeight, setMaxWeight] = useState(
    defaults.maxSinglePositionWeightPercent?.toString() ?? "",
  );
  const [targetCount, setTargetCount] = useState(defaults.targetPositionCount?.toString() ?? "");
  const [goal, setGoal] = useState(defaults.goal);
  const [activityStyle, setActivityStyle] = useState(defaults.activityStyle);
  const [positionLossTolerance, setPositionLossTolerance] = useState(
    defaults.positionLossTolerance,
  );
  const [profitProtectionPreference, setProfitProtectionPreference] = useState(
    defaults.profitProtectionPreference,
  );
  const [isPending, startTransition] = useTransition();

  function toggleAssetClass(value: InvestmentInterest) {
    setPreferredAssetClasses((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
  }

  function handleContinue() {
    if (isPending) return;
    const parsedWeight = maxWeight.trim() === "" ? null : Number(maxWeight);
    const parsedCount = targetCount.trim() === "" ? null : Number(targetCount);

    startTransition(async () => {
      const calls: Promise<{ error: string } | { success: true }>[] = [
        saveHorizonAndActivity({ investmentHorizon, activityStyle, experienceLevel }),
        saveAssetClassPreferences({ preferred: preferredAssetClasses, excluded: [] }),
        savePositionSizingPreferences({
          maxSinglePositionWeightPercent: parsedWeight,
          targetPositionCount: parsedCount,
        }),
        saveLossAndProfitPreferences({ positionLossTolerance, profitProtectionPreference }),
      ];
      if (statedRiskLabel) {
        calls.push(
          saveRiskPreferences({
            statedRiskLabel,
            behavioralRiskReaction: null,
            portfolioDeclineTolerance: null,
            concentrationComfort: null,
          }),
        );
      }
      if (goal) {
        calls.push(saveInvestmentGoal({ goal, secondaryGoal: null }));
      }

      const results = await Promise.all(calls);
      const failed = results.find((result): result is { error: string } => "error" in result);
      if (failed) {
        toast.error(failed.error);
        return;
      }

      onSaved({
        experienceLevel,
        statedRiskLabel,
        investmentHorizon,
        preferredAssetClasses,
        maxSinglePositionWeightPercent: parsedWeight,
        targetPositionCount: parsedCount,
        goal,
        activityStyle,
        positionLossTolerance,
        profitProtectionPreference,
      });
    });
  }

  return (
    <OnboardingStepShell
      title="Let's get to know you"
      description="Wavjor uses this to size positions, set risk limits, and shape your investment plans."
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
        <p className="text-sm font-medium">Primary goal</p>
        <ChoiceGrid
          columns={2}
          value={goal}
          onChange={setGoal}
          options={INVESTMENT_GOALS.map((option) => ({ value: option, label: GOAL_LABEL[option] }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">Investment experience</p>
        <ChoiceGrid
          columns={3}
          value={experienceLevel}
          onChange={setExperienceLevel}
          options={EXPERIENCE_LEVELS.map((option) => ({
            value: option,
            label: EXPERIENCE_LEVEL_LABEL[option],
          }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">Risk level</p>
        <ChoiceGrid
          columns={3}
          value={statedRiskLabel}
          onChange={setStatedRiskLabel}
          options={RISK_LABELS.map((option) => ({
            value: option,
            label: RISK_LABEL_LABEL[option],
          }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">How active do you want to be?</p>
        <ChoiceGrid
          columns={1}
          value={activityStyle}
          onChange={setActivityStyle}
          options={ACTIVITY_STYLES.map((option) => ({
            value: option,
            label: ACTIVITY_STYLE_LABEL[option],
          }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">Investment horizon</p>
        <ChoiceGrid
          columns={2}
          value={investmentHorizon}
          onChange={setInvestmentHorizon}
          options={HORIZONS.map((option) => ({ value: option, label: HORIZON_LABEL[option] }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-sm font-medium">
          How much could a single position drop before you&apos;d reconsider it?
        </p>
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
        <p className="text-sm font-medium">When a position is up, what&apos;s your instinct?</p>
        <ChoiceGrid
          columns={3}
          value={profitProtectionPreference}
          onChange={setProfitProtectionPreference}
          options={PROFIT_PROTECTION_PREFERENCES.map((option) => ({
            value: option,
            label: PROFIT_PROTECTION_PREFERENCE_LABEL[option],
          }))}
        />
      </div>

      <div className="flex flex-col gap-2.5">
        <div>
          <p className="text-sm font-medium">Preferred asset types</p>
          <p className="text-muted-foreground mt-0.5 text-xs">Select as many as apply.</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {ASSET_CLASS_OPTIONS.map((option) => {
            const isSelected = preferredAssetClasses.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => toggleAssetClass(option.value)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                  isSelected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onboarding-max-weight">Maximum single position weight (%)</Label>
          <Input
            id="onboarding-max-weight"
            type="number"
            min={0}
            max={100}
            inputMode="decimal"
            placeholder="e.g. 15"
            value={maxWeight}
            onChange={(event) => setMaxWeight(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onboarding-target-count">Target position count</Label>
          <Input
            id="onboarding-target-count"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            placeholder="e.g. 12"
            value={targetCount}
            onChange={(event) => setTargetCount(event.target.value)}
          />
        </div>
      </div>
    </OnboardingStepShell>
  );
}
