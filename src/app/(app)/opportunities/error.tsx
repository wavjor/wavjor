"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * P0 hotfix — `/opportunities` was the one core (app) route with no scoped
 * error boundary (`news`/`settings`/`admin` already have this exact
 * pattern). Without one, ANY thrown exception on this route — however rare
 * or hard to reproduce — falls through to Next.js's own fully generic,
 * unstyled built-in error page instead of a graceful, on-brand, recoverable
 * state. This does not suppress or hide the underlying error (still logged
 * via `console.error`, with `error.digest` for cross-referencing server
 * logs) — it only changes what the user sees while the root cause is
 * tracked down, exactly like the existing sibling routes already do.
 */
export default function OpportunitiesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Opportunities feed error:", error);
  }, [error]);

  return (
    <div className="border-border/40 bg-card/70 flex flex-col items-center justify-center gap-4 rounded-xl border py-20 text-center backdrop-blur-xl">
      <span className="bg-loss/10 text-loss flex size-12 items-center justify-center rounded-full">
        <AlertTriangle className="size-6" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold">Opportunities couldn&apos;t load</p>
        <p className="text-muted-foreground text-sm">
          Something went wrong while loading your opportunities feed.
        </p>
      </div>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
