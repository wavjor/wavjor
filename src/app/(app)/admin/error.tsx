"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin panel error:", error);
  }, [error]);

  return (
    <div className="border-border/40 bg-card/70 flex flex-col items-center justify-center gap-4 rounded-xl border py-20 text-center backdrop-blur-xl">
      <span className="bg-loss/10 text-loss flex size-12 items-center justify-center rounded-full">
        <AlertTriangle className="size-6" aria-hidden="true" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold">Admin panel couldn&apos;t load</p>
        <p className="text-muted-foreground text-sm">
          Something went wrong while fetching admin data. This didn&apos;t affect the rest of the
          app.
        </p>
      </div>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
