"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { setupPortfolio } from "@/features/portfolio/actions";

const DEFAULT_PORTFOLIO_NAME = "Main Portfolio";

export function PortfolioStep({
  defaultPortfolioName,
  onBack,
  onSkip,
  onSaved,
}: {
  defaultPortfolioName: string | null;
  onBack: () => void;
  onSkip: () => void;
  onSaved: (name: string | null) => void;
}) {
  const [name, setName] = useState(defaultPortfolioName ?? DEFAULT_PORTFOLIO_NAME);
  const [createdName, setCreatedName] = useState<string | null>(defaultPortfolioName);
  const [isPending, startTransition] = useTransition();

  function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed || isPending) return;
    startTransition(async () => {
      const result = await setupPortfolio({ name: trimmed });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setCreatedName(trimmed);
      toast.success("Portfolio created.");
    });
  }

  return (
    <OnboardingStepShell
      title="Set up your portfolio"
      description="Create your first portfolio now, or skip and add positions anytime."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <div className="ml-auto flex gap-2">
            {!createdName && (
              <Button type="button" variant="outline" onClick={onSkip} disabled={isPending}>
                Skip
              </Button>
            )}
            <Button type="button" onClick={() => onSaved(createdName)} disabled={isPending}>
              Continue
            </Button>
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="portfolioName">Portfolio name</Label>
        <Input
          id="portfolioName"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
        />
      </div>
      {createdName ? (
        <div className="text-gain flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>&ldquo;{createdName}&rdquo; is ready.</span>
        </div>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        onClick={handleCreate}
        disabled={isPending || !name.trim()}
        className="w-fit"
      >
        {isPending ? "Saving..." : createdName ? "Update name" : "Create portfolio"}
      </Button>
    </OnboardingStepShell>
  );
}
