"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Site-wide Reliability Pass — the shared safety net for every `(app)`
 * route that doesn't already have its own more specific `error.tsx`
 * (`opportunities`/`news`/`settings`/`admin` keep their own bespoke copy;
 * Next.js always picks the NEAREST error boundary in the tree, so this
 * file only ever catches dashboard/portfolio/activity/assets/watchlist/
 * alerts/ai-analysis/onboarding — every route that previously had NONE).
 *
 * Root cause this closes: without ANY boundary between a leaf route and
 * `global-error.tsx`, a real (however rare) thrown exception on one of
 * these pages replaced the ENTIRE document — losing the sidebar/nav, not
 * just the one broken section — which is almost certainly what the
 * reported "Wavjor encountered an unexpected error" full-page takeover
 * actually was. This never suppresses or hides the underlying error (still
 * logged via `console.error`, with `error.digest` for cross-referencing
 * server logs) — it only contains the blast radius to the one route,
 * keeping the rest of the app (sidebar, topbar, navigation) usable.
 */
export default function AppRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Wavjor route error:", error);
  }, [error]);

  return (
    <div className="border-border/40 bg-card/70 flex flex-col items-center justify-center gap-4 rounded-xl border py-20 text-center backdrop-blur-xl">
      <span className="bg-loss/10 text-loss flex size-12 items-center justify-center rounded-full">
        <AlertTriangle className="size-6" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold">This page couldn&apos;t load</p>
        <p className="text-muted-foreground max-w-sm text-sm">
          Something went wrong loading this page. Try again, or head back to your dashboard.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button onClick={reset}>Try again</Button>
        <Link href="/dashboard" className={cn(buttonVariants({ variant: "outline" }))}>
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
