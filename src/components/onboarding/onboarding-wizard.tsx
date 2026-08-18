"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { OnboardingProgress } from "@/components/onboarding/onboarding-progress";
import { WelcomeStep } from "@/components/onboarding/steps/welcome-step";
import { PersonalPreferencesStep } from "@/components/onboarding/steps/personal-preferences-step";
import { GoalStep } from "@/components/onboarding/steps/goal-step";
import { RiskStep, type RiskStepDefaults } from "@/components/onboarding/steps/risk-step";
import {
  HorizonActivityStep,
  type HorizonActivityDefaults,
} from "@/components/onboarding/steps/horizon-activity-step";
import { CapitalStep, type CapitalStepDefaults } from "@/components/onboarding/steps/capital-step";
import {
  LossProtectionStep,
  type LossProtectionDefaults,
} from "@/components/onboarding/steps/loss-protection-step";
import { InvestmentInterestsStep } from "@/components/onboarding/steps/investment-interests-step";
import { WatchlistStep } from "@/components/onboarding/steps/watchlist-step";
import { PortfolioStep } from "@/components/onboarding/steps/portfolio-step";
import { ReviewStep } from "@/components/onboarding/steps/review-step";
import { FinishStep } from "@/components/onboarding/steps/finish-step";
import type { InvestmentInterest, PreferredCurrency } from "@/types/database.types";
import type { PersonalInvestmentProfile } from "@/features/investment-profile/types";

/**
 * Personal Investment Profile V2 — 12 steps total. Steps 3-8 (Goal / Risk /
 * Horizon & Activity / Capital / Loss & Profit Protection) are new; each
 * commits directly to `user_settings` on Continue (same "commit on every
 * step, resume from the server's own saved state" pattern the wizard
 * already used for Personal Preferences/Interests/Portfolio), so a
 * mid-wizard refresh never loses a completed step — only local
 * `profileDraft` state (used to prefill the Review step) is client-only,
 * matching how `interests`/`portfolioName` already worked before this
 * phase.
 */
export function OnboardingWizard({
  defaultFullName,
  defaultTimezone,
  defaultPreferredCurrency,
  defaultInterests,
  defaultProfile,
  defaultWatchlistSymbols,
  defaultPortfolioName,
}: {
  defaultFullName: string;
  defaultTimezone: string | null;
  defaultPreferredCurrency: PreferredCurrency;
  defaultInterests: InvestmentInterest[];
  defaultProfile: PersonalInvestmentProfile;
  defaultWatchlistSymbols: string[];
  defaultPortfolioName: string | null;
}) {
  const router = useRouter();
  const step = useOnboardingStore((state) => state.step);
  const setStep = useOnboardingStore((state) => state.setStep);
  const resetStep = useOnboardingStore((state) => state.reset);

  const [interests, setInterests] = useState<InvestmentInterest[]>(defaultInterests);
  const [excludedAssetClasses, setExcludedAssetClasses] = useState<InvestmentInterest[]>(
    defaultProfile.excludedAssetClasses,
  );
  const [portfolioName, setPortfolioName] = useState<string | null>(defaultPortfolioName);
  const [profileDraft, setProfileDraft] = useState<PersonalInvestmentProfile>(defaultProfile);

  // Seed the (otherwise (app)-shell-only) watchlist store from the server
  // props once on mount — resuming onboarding after a refresh should show
  // whatever was already added, same "hydrate from server data" pattern as
  // AppDataHydrator in (app)/layout.tsx.
  useEffect(() => {
    useWatchlistStore.getState().setSymbols(defaultWatchlistSymbols);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex w-full max-w-lg flex-col gap-6">
      <OnboardingProgress step={step} />

      {step === 1 && <WelcomeStep onContinue={() => setStep(2)} />}

      {step === 2 && (
        <PersonalPreferencesStep
          defaultFullName={defaultFullName}
          defaultTimezone={defaultTimezone}
          defaultPreferredCurrency={defaultPreferredCurrency}
          onBack={() => setStep(1)}
          onSaved={() => setStep(3)}
        />
      )}

      {step === 3 && (
        <GoalStep
          defaultGoal={profileDraft.goal}
          onBack={() => setStep(2)}
          onSaved={(goal) => {
            setProfileDraft((prev) => ({ ...prev, goal }));
            setStep(4);
          }}
        />
      )}

      {step === 4 && (
        <RiskStep
          defaults={{
            statedRiskLabel: profileDraft.statedRiskLabel,
            behavioralRiskReaction: profileDraft.behavioralRiskReaction,
            portfolioDeclineTolerance: profileDraft.portfolioDeclineTolerance,
            concentrationComfort: profileDraft.concentrationComfort,
          }}
          onBack={() => setStep(3)}
          onSaved={(defaults: RiskStepDefaults) => {
            setProfileDraft((prev) => ({ ...prev, ...defaults }));
            setStep(5);
          }}
        />
      )}

      {step === 5 && (
        <HorizonActivityStep
          defaults={{
            investmentHorizon: profileDraft.investmentHorizon,
            activityStyle: profileDraft.activityStyle,
            experienceLevel: profileDraft.experienceLevel,
          }}
          onBack={() => setStep(4)}
          onSaved={(defaults: HorizonActivityDefaults) => {
            setProfileDraft((prev) => ({ ...prev, ...defaults }));
            setStep(6);
          }}
        />
      )}

      {step === 6 && (
        <CapitalStep
          defaults={{
            investableCapitalRange: profileDraft.investableCapitalRange,
            monthlyContributionRange: profileDraft.monthlyContributionRange,
            liquidityNeed: profileDraft.liquidityNeed,
          }}
          onBack={() => setStep(5)}
          onSkip={() => setStep(7)}
          onSaved={(defaults: CapitalStepDefaults) => {
            setProfileDraft((prev) => ({ ...prev, ...defaults }));
            setStep(7);
          }}
        />
      )}

      {step === 7 && (
        <LossProtectionStep
          defaults={{
            positionLossTolerance: profileDraft.positionLossTolerance,
            profitProtectionPreference: profileDraft.profitProtectionPreference,
          }}
          onBack={() => setStep(6)}
          onSaved={(defaults: LossProtectionDefaults) => {
            setProfileDraft((prev) => ({ ...prev, ...defaults }));
            setStep(8);
          }}
        />
      )}

      {step === 8 && (
        <InvestmentInterestsStep
          defaultInterests={interests}
          defaultExcluded={excludedAssetClasses}
          onBack={() => setStep(7)}
          onSkip={() => setStep(9)}
          onSaved={(next, excluded) => {
            setInterests(next);
            setExcludedAssetClasses(excluded);
            setStep(9);
          }}
        />
      )}

      {step === 9 && (
        <PortfolioStep
          defaultPortfolioName={portfolioName}
          onBack={() => setStep(8)}
          onSkip={() => setStep(10)}
          onSaved={(name) => {
            setPortfolioName(name);
            setStep(10);
          }}
        />
      )}

      {step === 10 && <WatchlistStep onBack={() => setStep(9)} onContinue={() => setStep(11)} />}

      {step === 11 && (
        <ReviewStep
          goal={profileDraft.goal}
          effectiveRiskProfile={profileDraft.effectiveRiskProfile}
          riskProfileConflict={profileDraft.riskProfileConflict}
          investmentHorizon={profileDraft.investmentHorizon}
          activityStyle={profileDraft.activityStyle}
          investableCapitalRange={profileDraft.investableCapitalRange}
          positionLossTolerance={profileDraft.positionLossTolerance}
          profitProtectionPreference={profileDraft.profitProtectionPreference}
          liquidityNeed={profileDraft.liquidityNeed}
          onBack={() => setStep(10)}
          onSaved={() => setStep(12)}
        />
      )}

      {step === 12 && (
        <FinishStep
          interests={interests}
          portfolioName={portfolioName}
          onBack={() => setStep(11)}
          onFinished={() => {
            resetStep();
            // Today Experience V1 (Phase 5) is now the app's main landing
            // page — onboarding's own closing promise ("your plan is
            // ready, let's go") should land there, not the old Dashboard.
            router.push("/today");
          }}
        />
      )}
    </div>
  );
}
