"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Site-wide Reliability Pass — `onboarding` is authenticated and
 * data-heavy (real Supabase reads/writes building the investment profile)
 * but sits OUTSIDE the `(app)` route group (deliberately, so it can render
 * without the full authenticated shell — see CLAUDE.md), so it never
 * inherited `(app)/error.tsx`'s new safety net. Same contained-blast-radius
 * pattern as every other route boundary in this app.
 */
export default function OnboardingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Onboarding error:", error);
  }, [error]);

  return (
    <div className="border-border/40 bg-card/70 flex min-h-[60vh] flex-col items-center justify-center gap-4 rounded-xl border py-20 text-center backdrop-blur-xl">
      <span className="bg-loss/10 text-loss flex size-12 items-center justify-center rounded-full">
        <AlertTriangle className="size-6" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold">Onboarding couldn&apos;t load</p>
        <p className="text-muted-foreground max-w-sm text-sm">
          Something went wrong setting up your profile. Try again — your progress so far is saved.
        </p>
      </div>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
