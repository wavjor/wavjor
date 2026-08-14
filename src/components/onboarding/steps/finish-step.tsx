"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { completeOnboarding } from "@/features/onboarding/actions";
import type { InvestmentInterest } from "@/types/database.types";

function SummaryRow({ done, label }: { done: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      {done ? (
        <CheckCircle2 className="text-gain size-4 shrink-0" aria-hidden="true" />
      ) : (
        <Circle className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
      )}
      <span className={done ? "text-foreground" : "text-muted-foreground"}>{label}</span>
    </div>
  );
}

export function FinishStep({
  interests,
  portfolioName,
  onBack,
  onFinished,
}: {
  interests: InvestmentInterest[];
  portfolioName: string | null;
  onBack: () => void;
  onFinished: () => void;
}) {
  const watchlistCount = useWatchlistStore((state) => state.symbols.length);
  const [isPending, startTransition] = useTransition();

  function handleFinish() {
    if (isPending) return;
    startTransition(async () => {
      const result = await completeOnboarding();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      onFinished();
    });
  }

  return (
    <OnboardingStepShell
      title="You're all set"
      description="Here's a quick summary before you head to your dashboard."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <Button type="button" onClick={handleFinish} disabled={isPending} className="ml-auto">
            {isPending ? "Setting up..." : "Enter Wavjor"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <SummaryRow done label="Profile configured" />
        <SummaryRow done label="Investment profile completed" />
        <SummaryRow
          done={interests.length > 0}
          label={
            interests.length > 0
              ? `Investment interests selected (${interests.length})`
              : "Investment interests skipped"
          }
        />
        <SummaryRow
          done={watchlistCount > 0}
          label={
            watchlistCount > 0
              ? `Watchlist configured (${watchlistCount} asset${watchlistCount === 1 ? "" : "s"})`
              : "Watchlist skipped"
          }
        />
        <SummaryRow
          done={Boolean(portfolioName)}
          label={portfolioName ? `Portfolio configured ("${portfolioName}")` : "Portfolio skipped"}
        />
      </div>
    </OnboardingStepShell>
  );
}
