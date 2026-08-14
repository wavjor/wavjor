"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { saveAssetClassPreferences } from "@/features/investment-profile/actions";
import type { InvestmentInterest } from "@/types/database.types";

const INTEREST_OPTIONS: { value: InvestmentInterest; label: string }[] = [
  { value: "stocks", label: "Stocks" },
  { value: "etfs", label: "ETFs" },
  { value: "crypto", label: "Crypto" },
  { value: "forex", label: "Forex" },
  { value: "commodities", label: "Commodities" },
  { value: "indices", label: "Indices" },
];

/** Phase 14 — this step now writes BOTH lists in one call via `saveAssetClassPreferences` (which also owns the pre-existing `investment_interests` column), replacing the old interests-only `saveInvestmentInterests` action for this step specifically; that action still exists unchanged for any other caller. */
export function InvestmentInterestsStep({
  defaultInterests,
  defaultExcluded,
  onBack,
  onSkip,
  onSaved,
}: {
  defaultInterests: InvestmentInterest[];
  defaultExcluded: InvestmentInterest[];
  onBack: () => void;
  onSkip: () => void;
  onSaved: (interests: InvestmentInterest[], excluded: InvestmentInterest[]) => void;
}) {
  const [selected, setSelected] = useState<InvestmentInterest[]>(defaultInterests);
  const [excluded, setExcluded] = useState<InvestmentInterest[]>(defaultExcluded);
  const [isPending, startTransition] = useTransition();

  function toggle(value: InvestmentInterest) {
    setSelected((prev) => (prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]));
    // A class can't be both interested-in and excluded at once.
    setExcluded((prev) => prev.filter((item) => item !== value));
  }

  function toggleExcluded(value: InvestmentInterest) {
    setExcluded((prev) => (prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]));
    setSelected((prev) => prev.filter((item) => item !== value));
  }

  function handleContinue() {
    startTransition(async () => {
      const result = await saveAssetClassPreferences({ preferred: selected, excluded });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved(selected, excluded);
    });
  }

  return (
    <OnboardingStepShell
      title="Which markets are you interested in?"
      description="Pick the markets you care about most — select as many as you like."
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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {INTEREST_OPTIONS.map((option) => {
          const isSelected = selected.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggle(option.value)}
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

      <div className="flex flex-col gap-2">
        <div>
          <p className="text-sm font-medium">Any markets you&apos;d rather not see at all?</p>
          <p className="text-muted-foreground mt-0.5 text-xs">Optional — this only excludes, it never hides anything unless you say so here.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {INTEREST_OPTIONS.map((option) => {
            const isExcluded = excluded.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isExcluded}
                onClick={() => toggleExcluded(option.value)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors",
                  isExcluded
                    ? "border-loss bg-loss/10 text-loss"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>
    </OnboardingStepShell>
  );
}
