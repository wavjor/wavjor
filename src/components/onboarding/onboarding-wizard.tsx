"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { OnboardingProgress } from "@/components/onboarding/onboarding-progress";
import {
  InvestmentSnapshotStep,
  type InvestmentSnapshotDefaults,
} from "@/components/onboarding/steps/investment-snapshot-step";
import { MoneySnapshotStep } from "@/components/onboarding/steps/money-snapshot-step";
import { PortfolioImportStep } from "@/components/onboarding/steps/portfolio-import-step";
import { WatchlistStep } from "@/components/onboarding/steps/watchlist-step";
import { ReadyStep } from "@/components/onboarding/steps/ready-step";
import type { PersonalInvestmentProfile } from "@/features/investment-profile/types";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";

/**
 * Onboarding Finalization V1 — the approved 5-step wizard:
 * 1. InvestmentSnapshotStep ("Let's get to know you")
 * 2. MoneySnapshotStep ("Let's get to know your money")
 * 3. PortfolioImportStep ("Add your portfolio")
 * 4. WatchlistStep ("What do you want to track") — reused verbatim from the
 *    old 12-step wizard, already correct (real `addWatchlistSymbol`, optional).
 * 5. ReadyStep ("You're all set")
 *
 * Replaces the old 12-step wizard (Welcome / Personal Preferences / Goal /
 * Risk / Horizon & Activity / Capital / Loss & Profit Protection /
 * Investment Interests / Portfolio / Watchlist / Review / Finish). See
 * WAVJOR-FINALIZATION-REPORT.md for the full field-by-field old->new
 * mapping — every field the old wizard collected is still a real, persisted,
 * independently-editable field via Settings > Investment Preferences; this
 * consolidation only changes what the first-run funnel itself asks for.
 * `fullName`/`timezone`/`preferredCurrency` (the old Welcome + Personal
 * Preferences steps) are dropped from the wizard entirely — `full_name` is
 * already set at signup (`handle_new_user()` trigger), and timezone/currency
 * both have safe defaults and are editable in Settings > Profile.
 */
export function OnboardingWizard({
  defaultProfile,
  defaultWatchlistSymbols,
  defaultCashBalance,
  defaultReservedCash,
  defaultActivePortfolioId,
  defaultHoldings,
}: {
  defaultProfile: PersonalInvestmentProfile;
  defaultWatchlistSymbols: string[];
  defaultCashBalance: number;
  defaultReservedCash: number;
  defaultActivePortfolioId: string | null;
  defaultHoldings: PortfolioHolding[];
}) {
  const router = useRouter();
  const step = useOnboardingStore((state) => state.step);
  const setStep = useOnboardingStore((state) => state.setStep);
  const resetStep = useOnboardingStore((state) => state.reset);

  // Resuming onboarding after a refresh should reflect whatever was already
  // saved — same "hydrate from server data" pattern as AppDataHydrator in
  // (app)/layout.tsx, just scoped to this wizard's own stores.
  useEffect(() => {
    useWatchlistStore.getState().setSymbols(defaultWatchlistSymbols);
    usePortfolioStore.getState().setCashBalance(defaultCashBalance);
    usePortfolioStore.getState().setReservedCash(defaultReservedCash);
    usePortfolioStore.getState().setHoldings(defaultHoldings);
    if (defaultActivePortfolioId) {
      usePortfolioStore.getState().setActivePortfolio(defaultActivePortfolioId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const investmentSnapshotDefaults: InvestmentSnapshotDefaults = {
    experienceLevel: defaultProfile.experienceLevel,
    statedRiskLabel: defaultProfile.statedRiskLabel,
    investmentHorizon: defaultProfile.investmentHorizon,
    preferredAssetClasses: defaultProfile.preferredAssetClasses,
    maxSinglePositionWeightPercent: defaultProfile.maxSinglePositionWeightPercent,
    targetPositionCount: defaultProfile.targetPositionCount,
    goal: defaultProfile.goal,
    activityStyle: defaultProfile.activityStyle,
    positionLossTolerance: defaultProfile.positionLossTolerance,
    profitProtectionPreference: defaultProfile.profitProtectionPreference,
  };

  return (
    <div className="flex w-full max-w-lg flex-col gap-6">
      <OnboardingProgress step={step} />

      {step === 1 && (
        <InvestmentSnapshotStep
          defaults={investmentSnapshotDefaults}
          onBack={() => setStep(1)}
          onSaved={() => setStep(2)}
        />
      )}

      {step === 2 && <MoneySnapshotStep onBack={() => setStep(1)} onSaved={() => setStep(3)} />}

      {step === 3 && (
        <PortfolioImportStep
          onBack={() => setStep(2)}
          onSkip={() => setStep(4)}
          onSaved={() => setStep(4)}
        />
      )}

      {step === 4 && <WatchlistStep onBack={() => setStep(3)} onContinue={() => setStep(5)} />}

      {step === 5 && (
        <ReadyStep
          onBack={() => setStep(4)}
          onFinished={() => {
            resetStep();
            router.push("/today");
          }}
        />
      )}
    </div>
  );
}
