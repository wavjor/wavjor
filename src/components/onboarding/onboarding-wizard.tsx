"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { OnboardingProgress } from "@/components/onboarding/onboarding-progress";
import { WelcomeStep } from "@/components/onboarding/steps/welcome-step";
import { PersonalPreferencesStep } from "@/components/onboarding/steps/personal-preferences-step";
import { InvestmentInterestsStep } from "@/components/onboarding/steps/investment-interests-step";
import { WatchlistStep } from "@/components/onboarding/steps/watchlist-step";
import { PortfolioStep } from "@/components/onboarding/steps/portfolio-step";
import { FinishStep } from "@/components/onboarding/steps/finish-step";
import type { InvestmentInterest, PreferredCurrency } from "@/types/database.types";

export function OnboardingWizard({
  defaultFullName,
  defaultTimezone,
  defaultPreferredCurrency,
  defaultInterests,
  defaultWatchlistSymbols,
  defaultPortfolioName,
}: {
  defaultFullName: string;
  defaultTimezone: string | null;
  defaultPreferredCurrency: PreferredCurrency;
  defaultInterests: InvestmentInterest[];
  defaultWatchlistSymbols: string[];
  defaultPortfolioName: string | null;
}) {
  const router = useRouter();
  const step = useOnboardingStore((state) => state.step);
  const setStep = useOnboardingStore((state) => state.setStep);
  const resetStep = useOnboardingStore((state) => state.reset);

  const [interests, setInterests] = useState<InvestmentInterest[]>(defaultInterests);
  const [portfolioName, setPortfolioName] = useState<string | null>(defaultPortfolioName);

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
        <InvestmentInterestsStep
          defaultInterests={interests}
          onBack={() => setStep(2)}
          onSkip={() => setStep(4)}
          onSaved={(next) => {
            setInterests(next);
            setStep(4);
          }}
        />
      )}

      {step === 4 && <WatchlistStep onBack={() => setStep(3)} onContinue={() => setStep(5)} />}

      {step === 5 && (
        <PortfolioStep
          defaultPortfolioName={portfolioName}
          onBack={() => setStep(4)}
          onSkip={() => setStep(6)}
          onSaved={(name) => {
            setPortfolioName(name);
            setStep(6);
          }}
        />
      )}

      {step === 6 && (
        <FinishStep
          interests={interests}
          portfolioName={portfolioName}
          onBack={() => setStep(5)}
          onFinished={() => {
            resetStep();
            router.push("/dashboard");
          }}
        />
      )}
    </div>
  );
}
