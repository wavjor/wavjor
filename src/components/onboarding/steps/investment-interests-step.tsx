"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { saveInvestmentInterests } from "@/features/onboarding/actions";
import type { InvestmentInterest } from "@/types/database.types";

const INTEREST_OPTIONS: { value: InvestmentInterest; label: string }[] = [
  { value: "stocks", label: "Stocks" },
  { value: "etfs", label: "ETFs" },
  { value: "crypto", label: "Crypto" },
  { value: "forex", label: "Forex" },
  { value: "commodities", label: "Commodities" },
  { value: "indices", label: "Indices" },
];

export function InvestmentInterestsStep({
  defaultInterests,
  onBack,
  onSkip,
  onSaved,
}: {
  defaultInterests: InvestmentInterest[];
  onBack: () => void;
  onSkip: () => void;
  onSaved: (interests: InvestmentInterest[]) => void;
}) {
  const [selected, setSelected] = useState<InvestmentInterest[]>(defaultInterests);
  const [isPending, startTransition] = useTransition();

  function toggle(value: InvestmentInterest) {
    setSelected((prev) =>
      prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
    );
  }

  function handleContinue() {
    startTransition(async () => {
      const result = await saveInvestmentInterests({ interests: selected });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onSaved(selected);
    });
  }

  return (
    <OnboardingStepShell
      title="Investment interests"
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
    </OnboardingStepShell>
  );
}
