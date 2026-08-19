"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { completeInvestmentProfileReview } from "@/features/investment-profile/actions";
import { completeOnboarding } from "@/features/onboarding/actions";

/**
 * Onboarding Finalization V1 — Step 5 of 5 ("You're all set"). No user
 * inputs. Runs the two existing completion writes this app already had —
 * `completeInvestmentProfileReview()` (flips `investment_profile_completed_at`,
 * unchanged from the old Review step) and `completeOnboarding()` (flips
 * `onboarding_complete`, and is what already triggers
 * `triggerUserContextBootstrap()` — the real "prepare Signal/Radar state for
 * this new user" call). No new orchestration, no Decision Engine call: this
 * step only sequences two pre-existing actions and reflects their real
 * completion as a two-phase "preparing -> ready" reveal instead of the old
 * static review screen.
 */
export function ReadyStep({ onBack, onFinished }: { onBack: () => void; onFinished: () => void }) {
  const [isReady, setIsReady] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    startTransition(async () => {
      const reviewResult = await completeInvestmentProfileReview();
      if ("error" in reviewResult) {
        toast.error(reviewResult.error);
        return;
      }
      const completeResult = await completeOnboarding();
      if ("error" in completeResult) {
        toast.error(completeResult.error);
        return;
      }
      setIsReady(true);
    });
    // Runs once, on mount only — `startTransition` is stable across renders.
  }, [startTransition]);

  return (
    <OnboardingStepShell
      title={isReady ? "Your plan is ready" : "Setting things up"}
      description={
        isReady
          ? "Wavjor has your portfolio, your money, your investment preferences, and what you want to track."
          : "I've got your portfolio, your money, your investment preferences, and what you want to track. Now I'm preparing your first plan."
      }
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <Button
            type="button"
            onClick={onFinished}
            disabled={!isReady || isPending}
            className="ml-auto"
          >
            Go to Today
          </Button>
        </>
      }
    >
      <div className="flex flex-col items-center justify-center gap-3 py-6 text-center">
        {isReady ? (
          <Sparkles className="text-gold size-8" aria-hidden="true" />
        ) : (
          <Loader2 className="text-muted-foreground size-8 animate-spin" aria-hidden="true" />
        )}
        <p className="text-muted-foreground text-sm">
          {isReady ? "Everything is ready." : "Preparing your first plan..."}
        </p>
      </div>
    </OnboardingStepShell>
  );
}
